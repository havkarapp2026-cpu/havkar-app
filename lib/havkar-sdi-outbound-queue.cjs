"use strict";

/**
 * HAS-132 — Outbound SdI submission queue: idempotency, backoff, resend rules.
 * In-memory operations always work for tests. DB helpers are optional (migration).
 *
 * Legal resend rules encoded here:
 * - Never enqueue a second live submit for the same open tax invoice / same idempotency key.
 * - After NS (scarto) or allowed MC correction path: require NEW idempotency key AND
 *   typically a new ProgressivoInvio / corrected XML (caller supplies); never reuse
 *   a rejected submission's idempotency key for a "successful duplicate".
 * - Document numbers are allocated once; NS reissue may need a new document number
 *   when legally required (caller + accountant policy) — queue refuses silent renumber.
 */

const crypto = require("crypto");
const { SDI_ESITO_CODES } = require("./havkar-fatturapa-issuance-ops.cjs");
const { selectTransmitter, CHANNEL_IDS } = require("./havkar-sdi-transmitter.cjs");

const HAS132_QUEUE_VERSION = "has132-sdi-outbound-queue-1";

const QUEUE_STATUSES = Object.freeze([
  "pending",
  "processing",
  "submitted",
  "accepted",
  "rejected",
  "needs_correction",
  "failed_backoff",
  "cancelled",
  "blocked_gate"
]);

const DEFAULT_BACKOFF_SECONDS = Object.freeze([60, 300, 900, 3600, 14400]);

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value || ""), "utf8").digest("hex");
}

function buildIdempotencyKey(parts) {
  const p = parts || {};
  const raw = [
    String(p.document_kind || "tax_invoice"),
    String(p.document_number || ""),
    String(p.source_object_id || ""),
    String(p.progressivo_invio || ""),
    String(p.attempt_group || "initial")
  ].join("|");
  return "sdi:" + sha256Hex(raw).slice(0, 40);
}

function isResendAllowed(lastEsitoCode, options) {
  const opts = options || {};
  const code = String(lastEsitoCode || "").trim().toUpperCase();
  if (code === "NS") {
    return {
      ok: true,
      reason: "ns_scarto_requires_corrected_reissue",
      require_new_idempotency_key: true,
      require_new_progressivo_invio: true,
      allow_same_document_number: opts.allow_same_document_number === true
    };
  }
  if (code === "MC") {
    return {
      ok: true,
      reason: "mc_mancata_consegna_manual_resend_allowed",
      require_new_idempotency_key: true,
      require_new_progressivo_invio: false,
      allow_same_document_number: true,
      note: "MC is delivery failure to recipient — resend with new idempotency key; do not invent acceptance."
    };
  }
  if (code === "RC" || code === "AT" || code === "DT" || code === "NE") {
    return {
      ok: false,
      reason: "terminal_or_non_resend_esito_" + code,
      require_new_idempotency_key: true
    };
  }
  return {
    ok: false,
    reason: "resend_not_allowed_without_ns_or_mc",
    require_new_idempotency_key: true
  };
}

function createMemoryQueueStore() {
  /** @type {Map<string, object>} */
  const byId = new Map();
  /** @type {Map<string, string>} */
  const byIdem = new Map();
  let seq = 0;
  return {
    kind: "memory",
    async insert(row) {
      const idem = String(row.idempotency_key || "");
      if (idem && byIdem.has(idem)) {
        const existingId = byIdem.get(idem);
        return { ok: false, error: "duplicate_idempotency_key", existing: byId.get(existingId) };
      }
      seq += 1;
      const id = "q_" + seq;
      const stored = Object.assign({}, row, {
        id: id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        attempts: Number(row.attempts || 0)
      });
      byId.set(id, stored);
      if (idem) byIdem.set(idem, id);
      return { ok: true, row: stored };
    },
    async getByIdempotency(key) {
      const id = byIdem.get(String(key || ""));
      return id ? byId.get(id) : null;
    },
    async update(id, patch) {
      const cur = byId.get(id);
      if (!cur) return { ok: false, error: "not_found" };
      const next = Object.assign({}, cur, patch, { updated_at: new Date().toISOString() });
      byId.set(id, next);
      return { ok: true, row: next };
    },
    async tryLock(id, lockerId, ttlMs) {
      const cur = byId.get(id);
      if (!cur) return { ok: false, error: "not_found" };
      const now = Date.now();
      const lockedUntil = cur.locked_until ? Date.parse(cur.locked_until) : 0;
      if (cur.locked_by && lockedUntil > now && cur.locked_by !== lockerId) {
        return { ok: false, error: "lock_held", locked_by: cur.locked_by };
      }
      const next = Object.assign({}, cur, {
        locked_by: lockerId,
        locked_until: new Date(now + (ttlMs || 60000)).toISOString(),
        updated_at: new Date().toISOString()
      });
      byId.set(id, next);
      return { ok: true, row: next };
    },
    async unlock(id, lockerId) {
      const cur = byId.get(id);
      if (!cur) return { ok: false, error: "not_found" };
      if (cur.locked_by && cur.locked_by !== lockerId) {
        return { ok: false, error: "lock_not_owned" };
      }
      const next = Object.assign({}, cur, {
        locked_by: null,
        locked_until: null,
        updated_at: new Date().toISOString()
      });
      byId.set(id, next);
      return { ok: true, row: next };
    },
    async list(filter) {
      const f = filter || {};
      return Array.from(byId.values()).filter(function (r) {
        if (f.status && r.status !== f.status) return false;
        if (f.document_number && r.document_number !== f.document_number) return false;
        return true;
      });
    }
  };
}

function assertGatesAllowEnqueue(gates, options) {
  const g = gates || {};
  const opts = options || {};
  if (opts.bypass_gates_for_test_queue === true) {
    return { ok: true, test_bypass: true };
  }
  if (g.tax_invoicing_enabled !== true) {
    return { ok: false, error: "tax_invoicing_enabled_off" };
  }
  if (!g.accountant_approved_at) {
    return { ok: false, error: "accountant_approved_at_missing" };
  }
  if (g.regime_fiscale_confirmed !== true) {
    return { ok: false, error: "regime_fiscale_unconfirmed" };
  }
  if (g.natura_policy_confirmed !== true && !g.natura_code) {
    return { ok: false, error: "natura_unconfirmed" };
  }
  if (g.bollo_policy_confirmed !== true && opts.require_bollo_policy !== false) {
    // Bollo policy still required as one-time confirmation even if amount below threshold
    // (policy decides applicability). Allow override only for explicit test bypass above.
    return { ok: false, error: "bollo_policy_unconfirmed" };
  }
  return { ok: true };
}

/**
 * Enqueue outbound submit. Idempotent on idempotency_key.
 */
async function enqueueOutboundSubmission(input, store, options) {
  const i = input || {};
  const opts = options || {};
  const st = store || createMemoryQueueStore();
  const gateCheck = assertGatesAllowEnqueue(opts.gates, opts);
  const idem =
    String(i.idempotency_key || "").trim() ||
    buildIdempotencyKey({
      document_kind: i.document_kind,
      document_number: i.document_number,
      source_object_id: i.source_object_id,
      progressivo_invio: i.progressivo_invio,
      attempt_group: i.attempt_group || "initial"
    });

  const existing = await st.getByIdempotency(idem);
  if (existing) {
    return {
      ok: true,
      duplicate: true,
      enqueued: false,
      row: existing,
      idempotency_key: idem,
      note: "idempotent_hit_no_duplicate_submit"
    };
  }

  if (i.resend_of_esito) {
    const allowed = isResendAllowed(i.resend_of_esito, opts);
    if (!allowed.ok) {
      return { ok: false, error: "resend_forbidden", detail: allowed };
    }
    if (allowed.require_new_idempotency_key && i.attempt_group === "initial") {
      return {
        ok: false,
        error: "resend_requires_new_attempt_group_idempotency_key",
        detail: allowed
      };
    }
  }

  if (!gateCheck.ok) {
    const blocked = await st.insert({
      idempotency_key: idem,
      document_number: i.document_number || null,
      document_kind: i.document_kind || "tax_invoice",
      source_object_id: i.source_object_id || null,
      progressivo_invio: i.progressivo_invio || null,
      xml_sha256: i.xml ? sha256Hex(i.xml) : null,
      status: "blocked_gate",
      last_error: gateCheck.error,
      channel_id: null,
      attempts: 0
    });
    return {
      ok: false,
      error: gateCheck.error,
      enqueued: false,
      row: blocked.row || null,
      idempotency_key: idem,
      gates_blocked: true
    };
  }

  if (!i.xml || !i.document_number) {
    return { ok: false, error: "xml_and_document_number_required" };
  }

  const inserted = await st.insert({
    idempotency_key: idem,
    document_number: i.document_number,
    document_kind: i.document_kind || "tax_invoice",
    source_object_id: i.source_object_id || null,
    progressivo_invio: i.progressivo_invio || null,
    xml_sha256: sha256Hex(i.xml),
    xml: opts.persist_xml_in_memory === true ? i.xml : undefined,
    status: "pending",
    channel_id: null,
    attempts: 0,
    next_attempt_at: new Date().toISOString(),
    meta: i.meta || {}
  });
  if (!inserted.ok) {
    if (inserted.error === "duplicate_idempotency_key") {
      return {
        ok: true,
        duplicate: true,
        enqueued: false,
        row: inserted.existing,
        idempotency_key: idem
      };
    }
    return inserted;
  }
  return {
    ok: true,
    duplicate: false,
    enqueued: true,
    row: inserted.row,
    idempotency_key: idem
  };
}

function nextBackoffSeconds(attempts) {
  const idx = Math.max(0, Math.min(DEFAULT_BACKOFF_SECONDS.length - 1, Number(attempts) || 0));
  return DEFAULT_BACKOFF_SECONDS[idx];
}

/**
 * Process one queue row through selected transmitter.
 * Never marks accepted from mock when live gate is on.
 */
async function processQueueRow(row, store, options) {
  const opts = options || {};
  const st = store || createMemoryQueueStore();
  const r = row || {};
  if (!r.id) return { ok: false, error: "row_id_required" };
  if (r.status === "submitted" || r.status === "accepted") {
    return { ok: true, skipped: true, reason: "already_terminal_success", row: r };
  }
  if (r.status === "blocked_gate") {
    return { ok: false, error: "blocked_gate", row: r };
  }

  const lockerId = String(opts.locker_id || "worker-" + Math.random().toString(16).slice(2));
  if (typeof st.tryLock === "function") {
    const locked = await st.tryLock(r.id, lockerId, opts.lock_ttl_ms || 60000);
    if (!locked.ok) {
      return { ok: false, error: "concurrency_lock_held", detail: locked };
    }
  }

  const live = opts.sdi_live_submit === true;
  const transmitter = selectTransmitter(opts.env, {
    forceMock: opts.forceMock === true || (live !== true && opts.use_mock_when_gates_off === true),
    test_only: opts.forceMock === true,
    mock: opts.mock
  });

  if (live && transmitter.test_only === true) {
    if (typeof st.unlock === "function") await st.unlock(r.id, lockerId);
    return {
      ok: false,
      error: "refusing_mock_transmitter_when_sdi_live_submit",
      row: r
    };
  }

  // Auth expiry / non-retryable blocked errors must not create retry storms
  await st.update(r.id, { status: "processing", attempts: Number(r.attempts || 0) + 1 });
  const xml = r.xml || opts.xml || null;
  if (!xml) {
    await st.update(r.id, { status: "failed_backoff", last_error: "xml_missing_for_submit" });
    if (typeof st.unlock === "function") await st.unlock(r.id, lockerId);
    return { ok: false, error: "xml_missing_for_submit" };
  }

  const result = await transmitter.submit(
    {
      idempotency_key: r.idempotency_key,
      document_number: r.document_number,
      xml: xml,
      assigned_sdi_pec: opts.assigned_sdi_pec,
      partita_iva: opts.partita_iva,
      progressivo_invio: r.progressivo_invio,
      meta: r.meta
    },
    {
      sdi_live_submit: live,
      allow_mock_only: opts.forceMock === true
    }
  );

  if (result && result.ok && result.status === "mock_accepted") {
    const updated = await st.update(r.id, {
      status: "submitted",
      channel_id: CHANNEL_IDS.MOCK,
      provider_message_id: result.provider_message_id,
      last_error: null,
      test_only: true
    });
    if (typeof st.unlock === "function") await st.unlock(r.id, lockerId);
    return { ok: true, result: result, row: updated.row, test_only: true };
  }

  if (result && result.ok && (result.status === "submitted" || result.status === "queued")) {
    const updated = await st.update(r.id, {
      status: "submitted",
      channel_id: result.channel_id,
      provider_message_id: result.provider_message_id || null,
      last_error: null
    });
    if (typeof st.unlock === "function") await st.unlock(r.id, lockerId);
    return { ok: true, result: result, row: updated.row };
  }

  const attempts = Number(r.attempts || 0) + 1;
  const nonRetry =
    result &&
    (result.retryable === false ||
      result.error === "smtp_auth_failed" ||
      result.error === "pec_app_password_expired" ||
      result.error === "imap_auth_failed");
  const backoff = nonRetry ? 86400 : nextBackoffSeconds(attempts);
  const updated = await st.update(r.id, {
    status:
      result && result.status === "blocked"
        ? "blocked_gate"
        : nonRetry
          ? "blocked_gate"
          : "failed_backoff",
    channel_id: result && result.channel_id,
    last_error: (result && result.error) || "submit_failed",
    next_attempt_at: new Date(Date.now() + backoff * 1000).toISOString(),
    attempts: attempts,
    owner_alert: (result && result.owner_alert) || null
  });
  if (typeof st.unlock === "function") await st.unlock(r.id, lockerId);
  return {
    ok: false,
    error: (result && result.error) || "submit_failed",
    backoff_seconds: backoff,
    non_retryable: nonRetry === true,
    result: result,
    row: updated.row
  };
}

/**
 * Concurrent enqueue of the same idempotency key must collapse to one row.
 */
async function enqueueConcurrentSafe(input, store, options) {
  const results = await Promise.all([
    enqueueOutboundSubmission(input, store, options),
    enqueueOutboundSubmission(input, store, options),
    enqueueOutboundSubmission(input, store, options)
  ]);
  const ids = results
    .map(function (r) {
      return r && r.row && r.row.id;
    })
    .filter(Boolean);
  const unique = Array.from(new Set(ids));
  return {
    ok: unique.length === 1,
    unique_row_ids: unique,
    results: results
  };
}

module.exports = {
  HAS132_QUEUE_VERSION,
  QUEUE_STATUSES,
  DEFAULT_BACKOFF_SECONDS,
  SDI_ESITO_CODES,
  sha256Hex,
  buildIdempotencyKey,
  isResendAllowed,
  createMemoryQueueStore,
  assertGatesAllowEnqueue,
  enqueueOutboundSubmission,
  processQueueRow,
  enqueueConcurrentSafe,
  nextBackoffSeconds
};
