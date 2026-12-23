"use strict";

/**
 * Staging-only recording helpers for isolated PEC receipt intake.
 * Never sends mail, never reads a live mailbox, and never targets Production.
 */

function isProductionEnv(env) {
  return String((env && env.VERCEL_ENV) || "").toLowerCase() === "production";
}

function refuseIfProduction(env) {
  if (isProductionEnv(env)) {
    return {
      ok: false,
      error: "production_recording_forbidden",
      live_send: false,
      live_mailbox_read: false
    };
  }
  return null;
}

async function callRpc(db, name, args) {
  if (!db || typeof db.rpc !== "function") {
    return { ok: false, error: "staging_db_unavailable" };
  }
  const result = await db.rpc(name, args);
  if (result && result.error) {
    return {
      ok: false,
      error: "staging_rpc_failed",
      detail: String(result.error.message || result.error).slice(0, 160)
    };
  }
  return result && result.data ? result.data : { ok: false, error: "staging_rpc_empty" };
}

async function enqueueBlockedSend(db, input, env) {
  const blocked = refuseIfProduction(env);
  if (blocked) return blocked;
  const i = input || {};
  return callRpc(db, "havkar_finance_enqueue_blocked_send", {
    p_document_id: i.document_id,
    p_idempotency_key: i.idempotency_key,
    p_document_number: i.document_number || null
  });
}

async function recordIsolatedReceipt(db, input, env) {
  const blocked = refuseIfProduction(env);
  if (blocked) return blocked;
  const i = input || {};
  return callRpc(db, "havkar_finance_record_isolated_receipt", {
    p_document_id: i.document_id,
    p_receipt_code: i.receipt_code,
    p_evidence_ref: i.evidence_ref || null,
    p_imap_uid: i.imap_uid == null ? null : i.imap_uid,
    p_mailbox_folder: i.mailbox_folder || "INBOX"
  });
}

async function advanceImapCursor(db, input, env) {
  const blocked = refuseIfProduction(env);
  if (blocked) return blocked;
  const i = input || {};
  return callRpc(db, "havkar_finance_advance_imap_cursor", {
    p_mailbox_folder: i.mailbox_folder || "INBOX",
    p_last_uid: i.last_uid
  });
}

module.exports = {
  isProductionEnv,
  enqueueBlockedSend,
  recordIsolatedReceipt,
  advanceImapCursor
};
