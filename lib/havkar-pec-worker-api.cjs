"use strict";

/**
 * HAS-133 — Authenticated PEC queue + IMAP poll worker.
 * Routed via vercel rewrite → create-event-checkout (Hobby ≤12 serverless fns;
 * a dedicated api/havkar-pec-worker.js would be the 13th and fail deploy).
 * Auth: Authorization: Bearer $HAVKAR_PEC_WORKER_SECRET
 * auth_noop: owner session Bearer only. Mailbox credentials stay inside the function.
 * Scheduling: NOT registered in vercel.json on Hobby (2 daily cron slots used).
 * Dormant: refuses live send unless sdi_live_submit + tax gates are on.
 * Never prints secrets. Short-lived IMAP only.
 */

const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { publicConfigView } = require("./havkar-aruba-pec-config.cjs");
const { probeSmtpAuth } = require("./havkar-aruba-pec-smtp.cjs");
const {
  probeImapAuth,
  pollPecReceiptHeaders
} = require("./havkar-aruba-pec-imap.cjs");
const { buildHas133Report } = require("./havkar-has133-aruba-pec.cjs");
const {
  createMemoryQueueStore,
  processQueueRow
} = require("./havkar-sdi-outbound-queue.cjs");
const { applyEsitoInMemory } = require("./havkar-sdi-esito-ingest.cjs");
const {
  authorizeReceiptScheduler,
  planTestReceiptIntake,
  runIsolatedReceiptTick
} = require("./havkar-pec-receipt-schedule.cjs");
const { authorizePage } = require("./havkar-page-gate.cjs");

const AUTH_NOOP_ERRORS = new Set([
  "pec_app_password_expired",
  "smtp_credentials_incomplete",
  "smtp_auth_failed",
  "smtp_probe_failed",
  "imap_credentials_incomplete",
  "imap_auth_failed",
  "imap_probe_failed",
  "imap_select_failed"
]);

function env(name) {
  return String(process.env[name] || "").trim();
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function tokenMatches(provided, expected) {
  const left = crypto.createHash("sha256").update(String(provided || "")).digest();
  const right = crypto.createHash("sha256").update(String(expected || "")).digest();
  return crypto.timingSafeEqual(left, right) && String(provided || "").length > 0;
}

function safeProbeError(result, fallback) {
  const code = String((result && result.error) || "");
  if (AUTH_NOOP_ERRORS.has(code)) return code;
  return fallback;
}

function authNoopView(smtp, imap) {
  const smtpOk = smtp && smtp.ok === true;
  const imapOk = imap && imap.ok === true;
  return {
    ok: smtpOk && imapOk,
    auth_noop: true,
    probe_only: true,
    message_sent: false,
    messages_fetched: 0,
    sdi_contacted: false,
    smtp: {
      ok: smtpOk,
      authenticated: smtp && smtp.authenticated === true,
      noop: smtp && smtp.noop === true,
      error: smtpOk ? null : safeProbeError(smtp, "smtp_probe_failed")
    },
    imap: {
      ok: imapOk,
      authenticated: imap && imap.authenticated === true,
      noop: imap && imap.noop === true,
      messages_fetched: 0,
      error: imapOk ? null : safeProbeError(imap, "imap_probe_failed")
    }
  };
}

async function authorizeOwnerAuthNoop(req) {
  const header = String((req && req.headers && req.headers.authorization) || "");
  if (!header.toLowerCase().startsWith("bearer ") || !header.slice(7).trim()) {
    return { ok: false, status: 401, error: "sign_in_required" };
  }
  try {
    const gate = await authorizePage(req, "owner-finance.html");
    if (!gate || gate.ok !== true) {
      return {
        ok: false,
        status: (gate && gate.status) || 401,
        error: (gate && gate.error) || "sign_in_required"
      };
    }
    if (gate.role !== "owner") {
      return { ok: false, status: 403, error: "forbidden" };
    }
    return { ok: true };
  } catch (_err) {
    return { ok: false, status: 401, error: "sign_in_required" };
  }
}

function authorize(req) {
  const expected = env("HAVKAR_PEC_WORKER_SECRET");
  if (!expected) {
    return { ok: false, error: "worker_secret_not_configured" };
  }
  const hdr = String(req.headers.authorization || "");
  const token = hdr.toLowerCase().startsWith("bearer ")
    ? hdr.slice(7).trim()
    : String(req.headers["x-havkar-pec-worker"] || "").trim();
  if (!tokenMatches(token, expected)) {
    return { ok: false, error: "unauthorized" };
  }
  return { ok: true };
}

function getAdmin() {
  const preview = require("./havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime()) {
    const admin = preview.previewAdminClient();
    return admin.ok ? admin.client : null;
  }
  const url = env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return json(res, 405, { error: "method_not_allowed" });
  }

  const url = new URL(req.url || "/", "http://localhost");
  const action = String(url.searchParams.get("action") || "status").trim();

  // Unauthenticated callers get only a liveness flag. Hosts, mailbox,
  // password-presence, and worker-secret presence stay behind worker auth.
  if (action === "public_status") {
    return json(res, 200, {
      ok: true,
      worker: "havkar-pec-worker",
      gated: true
    });
  }

  // Receipt schedule authentication is separate from mailbox actions.
  // x-vercel-cron alone is not sufficient. Production live intake stays off.
  if (action === "receipt_schedule") {
    const schedAuth = authorizeReceiptScheduler(req, process.env);
    if (!schedAuth.ok) {
      return json(res, schedAuth.error === "cron_secret_not_configured" ? 503 : 401, {
        error: schedAuth.error,
        live_mailbox_read: false,
        production_schedule: false
      });
    }
    let vercelConfig = { crons: [] };
    try {
      vercelConfig = require("../vercel.json");
    } catch (err) {
      vercelConfig = { crons: [] };
    }
    const plan = planTestReceiptIntake(process.env, vercelConfig);
    if (!plan.ok) {
      return json(res, 200, {
        ok: false,
        ran: false,
        live_mailbox_read: false,
        production_schedule: false,
        error: plan.error
      });
    }
    // Even in a non-production test gate, this HTTP path does not read a mailbox
    // and does not accept caller-supplied live messages.
    const tick = await runIsolatedReceiptTick({
      env: process.env,
      vercelConfig: vercelConfig,
      messages: []
    });
    return json(res, 200, {
      ok: tick.ok === true,
      ran: tick.ran === true,
      live_mailbox_read: false,
      production_schedule: false,
      processed: 0,
      confirmed: 0,
      error: tick.error || null
    });
  }

  // AUTH/NOOP is owner-authenticated. The worker secret alone is not enough.
  // Credentials already stored in Vercel are used only inside this function.
  if (action === "auth_noop") {
    const owner = await authorizeOwnerAuthNoop(req);
    if (!owner.ok) {
      return json(res, owner.status || 401, {
        error: owner.error || "sign_in_required",
        auth_noop: false,
        message_sent: false,
        messages_fetched: 0
      });
    }
    if (req.method !== "POST") {
      return json(res, 405, { error: "method_not_allowed" });
    }
    const smtp = await probeSmtpAuth(process.env, { timeout_ms: 15000 });
    const imap = await probeImapAuth(process.env, { timeout_ms: 15000 });
    return json(res, 200, authNoopView(smtp, imap));
  }

  const auth = authorize(req);
  if (!auth.ok) {
    return json(res, auth.error === "unauthorized" ? 401 : 503, {
      error: auth.error
    });
  }

  if (action === "status") {
    const db = getAdmin();
    let gates = {};
    if (db) {
      const g = await db
        .from("havkar_finance_issuance_gates")
        .select("*")
        .eq("id", true)
        .maybeSingle();
      gates = g.data || {};
    }
    return json(res, 200, buildHas133Report(gates, process.env, {}));
  }

  if (action === "probe") {
    // Connection-only; never sends mail / never contacts SdI destination for DATA
    const smtp = await probeSmtpAuth(process.env, { timeout_ms: 15000 });
    const imap = await probeImapAuth(process.env, { timeout_ms: 15000 });
    return json(res, 200, {
      ok: smtp.ok === true && imap.ok === true,
      probe_only: true,
      message_sent: false,
      sdi_contacted: false,
      smtp: smtp,
      imap: imap
    });
  }

  if (action === "poll_imap") {
    const cfg = publicConfigView(process.env);
    if (!cfg.imap_ready) {
      return json(res, 503, { error: "imap_credentials_incomplete" });
    }
    const polled = await pollPecReceiptHeaders(process.env, { limit: 20 });
    // Map esiti in-memory shape for logging counts only
    let mapped = 0;
    const state = { receipts: [], queue: [] };
    (polled.items || []).forEach(function (it) {
      // Header poll never confirms an invoice. XML validation is required
      // and is not performed by this header-only path.
      if (it.receipt_validated === true && it.ingest_as_sdi_esito === true && it.receipt_code) {
        const applied = applyEsitoInMemory(state, {
          receipt_code: it.receipt_code,
          evidence_ref: it.message_id,
          test_only: false
        });
        if (applied.ok) {
          mapped += 1;
          state.receipts = applied.state.receipts;
        }
      }
    });
    return json(res, 200, {
      ok: polled.ok === true,
      scanned: polled.scanned || 0,
      esito_candidates: mapped,
      items: (polled.items || []).map(function (it) {
        return {
          uid: it.uid,
          kind: it.kind,
          receipt_code: it.receipt_code,
          receipt_layer: it.receipt_layer || null,
          invoice_flow: it.invoice_flow || null,
          ingest_as_sdi_esito: it.ingest_as_sdi_esito === true,
          subject: it.subject,
          message_id: it.message_id
        };
      }),
      error: polled.error || null
    });
  }

  if (action === "process_queue") {
    // Live processing requires feature flag; default memory store if DB queue absent
    const db = getAdmin();
    let sdiLive = false;
    if (db) {
      const feat = await db
        .from("havkar_finance_center_features")
        .select("enabled")
        .eq("feature_key", "sdi_live_submit")
        .maybeSingle();
      sdiLive = feat.data && feat.data.enabled === true;
      const gates = await db
        .from("havkar_finance_issuance_gates")
        .select("tax_invoicing_enabled,accountant_approved_at")
        .eq("id", true)
        .maybeSingle();
      if (
        !gates.data ||
        gates.data.tax_invoicing_enabled !== true ||
        !gates.data.accountant_approved_at
      ) {
        return json(res, 200, {
          ok: false,
          processed: 0,
          error: "tax_gates_off_worker_dormant"
        });
      }
    } else {
      return json(res, 200, {
        ok: false,
        processed: 0,
        error: "supabase_admin_unavailable_or_gates_unknown"
      });
    }

    if (!sdiLive) {
      return json(res, 200, {
        ok: false,
        processed: 0,
        error: "sdi_live_submit_off_worker_dormant"
      });
    }

    // DB-backed processing can be added after Owner applies HAS-132/133 migrations.
    // Until then refuse rather than inventing sends.
    const q = await db
      .from("havkar_finance_sdi_outbound_queue")
      .select("id")
      .eq("status", "pending")
      .limit(1);
    if (q.error) {
      return json(res, 200, {
        ok: false,
        processed: 0,
        error: "queue_table_missing_or_error",
        detail: String(q.error.message || q.error).slice(0, 120)
      });
    }

    return json(res, 200, {
      ok: true,
      processed: 0,
      note:
        "Queue table present but durable XML blob fetch + lock claim path awaits Owner-applied migrations + explicit enablement; refusing silent live send."
    });
  }

  // Keep a touchpoint for unit tests without side effects
  if (action === "memory_smoke") {
    const store = createMemoryQueueStore();
    return json(res, 200, {
      ok: true,
      store: store.kind,
      processQueueRow: typeof processQueueRow === "function"
    });
  }

  return json(res, 400, { error: "unknown_action" });
}

module.exports = {
  handler: function previewIsolatedPecWorkerHandler(req, res) {
    return require("./havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
  }
};
