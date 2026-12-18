"use strict";

/**
 * HAS-132 — SdI esito / receipt ingestion (RC/NS/MC/NE/DT/AT).
 * Maps notifications into existing havkar_finance_sdi_receipt_events shape + queue updates.
 * Never fakes acceptance. Owner-only persistence assumed at DB layer (RLS).
 */

const crypto = require("crypto");
const { SDI_ESITO_CODES, describeSdiEsitoCatalog } = require("./havkar-fatturapa-issuance-ops.cjs");
const { isResendAllowed } = require("./havkar-sdi-outbound-queue.cjs");

const HAS132_ESITO_VERSION = "has132-sdi-esito-ingest-1";

const LIFECYCLE_FROM_ESITO = Object.freeze({
  RC: "accepted",
  NS: "needs_correction",
  MC: "sent",
  NE: "sent",
  DT: "sent",
  AT: "sent"
});

function normalizeEsitoCode(code) {
  return String(code || "")
    .trim()
    .toUpperCase();
}

function mapEsitoToReceiptEvent(input) {
  const i = input || {};
  const code = normalizeEsitoCode(i.receipt_code || i.esito || i.code);
  const catalog = SDI_ESITO_CODES[code];
  if (!catalog) {
    return {
      ok: false,
      error: "unsupported_esito_code",
      allowed: Object.keys(SDI_ESITO_CODES)
    };
  }
  const lifecycle =
    LIFECYCLE_FROM_ESITO[code] || catalog.lifecycle || "sent";
  const payload = i.payload && typeof i.payload === "object" ? i.payload : {};
  const evidence =
    String(i.evidence_ref || payload.message_id || payload.file_name || "").trim() ||
    null;

  return {
    ok: true,
    event: {
      document_id: i.document_id != null ? i.document_id : null,
      submission_id: i.submission_id != null ? i.submission_id : null,
      receipt_code: code,
      lifecycle_status: lifecycle,
      evidence_ref: evidence,
      assigned_sdi_pec: i.assigned_sdi_pec || payload.assigned_sdi_pec || null,
      payload: Object.assign({}, payload, {
        ingested_by: "has132_esito_ingest",
        test_only: i.test_only === true,
        source: i.source || "pec_or_provider_notification"
      }),
      registered_by: i.registered_by || null
    },
    catalog: catalog,
    resend: isResendAllowed(code, i),
    queue_status_patch: {
      RC: { status: "accepted" },
      NS: { status: "needs_correction" },
      MC: { status: "submitted" },
      NE: { status: "submitted" },
      DT: { status: "submitted" },
      AT: { status: "submitted" }
    }[code]
  };
}

/**
 * Parse a minimal notification descriptor (from PEC subject/body metadata or provider webhook).
 * Does not execute network I/O.
 */
function parseEsitoNotificationDescriptor(raw) {
  const r = raw || {};
  const code = normalizeEsitoCode(r.receipt_code || r.esito || r.tipo || r.code);
  if (!SDI_ESITO_CODES[code]) {
    return { ok: false, error: "unrecognized_esito", code: code || null };
  }
  return {
    ok: true,
    receipt_code: code,
    evidence_ref: r.evidence_ref || r.message_id || null,
    assigned_sdi_pec: r.assigned_sdi_pec || null,
    document_number: r.document_number || null,
    payload: {
      raw_type: r.tipo || r.type || null,
      file_name: r.file_name || null,
      sha256: r.xml_sha256 || null
    },
    test_only: r.test_only === true
  };
}

/**
 * In-memory apply: append receipt event + patch queue row.
 * Returns audit entry (no secrets).
 */
function applyEsitoInMemory(state, notification) {
  const s = state || { receipts: [], queue: [] };
  const parsed =
    notification && notification.ok === true
      ? notification
      : parseEsitoNotificationDescriptor(notification);
  if (!parsed.ok) return { ok: false, error: parsed.error, state: s };

  const mapped = mapEsitoToReceiptEvent(
    Object.assign({}, parsed, {
      document_id: notification && notification.document_id,
      submission_id: notification && notification.submission_id,
      test_only: parsed.test_only
    })
  );
  if (!mapped.ok) return { ok: false, error: mapped.error, state: s };

  const receipts = s.receipts.slice();
  receipts.push(
    Object.assign({}, mapped.event, {
      id: receipts.length + 1,
      created_at: new Date().toISOString()
    })
  );

  const queue = (s.queue || []).map(function (row) {
    if (
      notification &&
      notification.idempotency_key &&
      row.idempotency_key === notification.idempotency_key
    ) {
      return Object.assign({}, row, mapped.queue_status_patch, {
        last_esito: mapped.event.receipt_code,
        updated_at: new Date().toISOString()
      });
    }
    if (
      notification &&
      notification.document_number &&
      row.document_number === notification.document_number
    ) {
      return Object.assign({}, row, mapped.queue_status_patch, {
        last_esito: mapped.event.receipt_code,
        updated_at: new Date().toISOString()
      });
    }
    return row;
  });

  const audit = {
    action: "esito_ingested",
    receipt_code: mapped.event.receipt_code,
    lifecycle_status: mapped.event.lifecycle_status,
    at: new Date().toISOString(),
    evidence_sha256: mapped.event.evidence_ref
      ? crypto.createHash("sha256").update(String(mapped.event.evidence_ref)).digest("hex")
      : null
  };

  return {
    ok: true,
    event: mapped.event,
    resend: mapped.resend,
    audit: audit,
    state: { receipts: receipts, queue: queue }
  };
}

function describeEsitoIngest() {
  return {
    version: HAS132_ESITO_VERSION,
    codes: describeSdiEsitoCatalog(),
    lifecycle_map: LIFECYCLE_FROM_ESITO,
    never_auto_fake_acceptance: true,
    target_table: "havkar_finance_sdi_receipt_events"
  };
}

module.exports = {
  HAS132_ESITO_VERSION,
  LIFECYCLE_FROM_ESITO,
  mapEsitoToReceiptEvent,
  parseEsitoNotificationDescriptor,
  applyEsitoInMemory,
  describeEsitoIngest
};
