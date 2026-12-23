"use strict";

/**
 * Automatic isolated PEC receipt intake.
 * Processes a provided synthetic batch, validates MIME and XML, records
 * confirmed receipts, and advances a supplied cursor.
 * This is not a manual owner form.
 * It never reads a live mailbox, never sends mail, never enables a scheduler,
 * and never targets Production.
 */

const { runIsolatedReceiptTick } = require("./havkar-pec-receipt-schedule.cjs");
const {
  recordIsolatedReceipt,
  advanceImapCursor,
  isProductionEnv
} = require("./havkar-finance-staging-record.cjs");

function refuseLiveOrProduction(env, input) {
  const e = env || {};
  const i = input || {};
  if (isProductionEnv(e) || String(e.VERCEL_ENV || "").toLowerCase() === "production") {
    return {
      ok: false,
      ran: false,
      mode: "automatic_isolated_intake",
      error: "production_intake_forbidden",
      live_mailbox_read: false,
      live_send: false,
      production_schedule: false,
      manual_registration: false
    };
  }
  if (i.live_mailbox === true || i.read_mailbox === true || i.imap === true) {
    return {
      ok: false,
      ran: false,
      mode: "automatic_isolated_intake",
      error: "live_mailbox_read_forbidden",
      live_mailbox_read: false,
      live_send: false,
      production_schedule: false,
      manual_registration: false
    };
  }
  if (i.send_mail === true || i.live_send === true) {
    return {
      ok: false,
      ran: false,
      mode: "automatic_isolated_intake",
      error: "live_send_forbidden",
      live_mailbox_read: false,
      live_send: false,
      production_schedule: false,
      manual_registration: false
    };
  }
  return null;
}

function receiptCodeOf(result) {
  return (
    (result && result.receipt && result.receipt.receipt_code) ||
    null
  );
}

/**
 * Automatic intake of a synthetic message batch.
 * Each confirmed FPR12 receipt is recorded through the Staging helper.
 * Duplicate codes are rejected by the database guard.
 */
async function runAutomaticSyntheticReceiptIntake(input) {
  const i = input || {};
  const env = i.env || {};
  const blocked = refuseLiveOrProduction(env, i);
  if (blocked) return blocked;

  if (i.isolated_test !== true) {
    return {
      ok: false,
      ran: false,
      mode: "automatic_isolated_intake",
      error: "isolated_test_required",
      live_mailbox_read: false,
      live_send: false,
      production_schedule: false,
      manual_registration: false
    };
  }

  const messages = Array.isArray(i.messages) ? i.messages : [];
  const tick = await runIsolatedReceiptTick({
    env: Object.assign({}, env, { HAVKAR_PEC_SCHEDULE_TEST: env.HAVKAR_PEC_SCHEDULE_TEST || "1" }),
    vercelConfig: i.vercelConfig || { crons: [] },
    messages: messages,
    seen_keys: i.seen_keys
  });
  if (!tick.ok) {
    return {
      ok: false,
      ran: false,
      mode: "automatic_isolated_intake",
      error: tick.error || "isolated_tick_failed",
      live_mailbox_read: false,
      live_send: false,
      production_schedule: false,
      manual_registration: false,
      tick: tick
    };
  }

  const recordings = [];
  let recorded = 0;
  let duplicatesRejected = 0;
  for (let n = 0; n < tick.results.length; n += 1) {
    const result = tick.results[n];
    const message = messages[n] || {};
    if (!result || result.confirm_invoice !== true) {
      recordings.push({
        recorded: false,
        skipped: true,
        reasons: (result && result.reasons) || [],
        error: (result && result.error) || "receipt_not_confirmed"
      });
      continue;
    }
    const code = receiptCodeOf(result);
    const saved = await recordIsolatedReceipt(
      i.db,
      {
        document_id: message.document_id,
        receipt_code: code,
        evidence_ref: message.evidence_ref || ("synthetic-uid-" + String(message.imap_uid || n + 1)),
        imap_uid: message.imap_uid == null ? n + 1 : message.imap_uid,
        mailbox_folder: message.mailbox_folder || "INBOX"
      },
      env
    );
    const duplicate =
      saved &&
      (saved.error === "duplicate_receipt" ||
        saved.error === "duplicate_receipt_registration" ||
        String(saved.detail || "").indexOf("havkar_finance_sdi_receipt_doc_code_uidx") >= 0 ||
        saved.duplicate === true);
    if (duplicate) duplicatesRejected += 1;
    if (saved && saved.ok === true) recorded += 1;
    recordings.push({
      recorded: saved && saved.ok === true,
      duplicate: duplicate === true,
      receipt_code: code,
      result: saved
    });
  }

  let cursor = null;
  if (i.last_uid != null) {
    cursor = await advanceImapCursor(
      i.db,
      {
        mailbox_folder: i.mailbox_folder || "INBOX",
        last_uid: i.last_uid
      },
      env
    );
  }

  return {
    ok: true,
    ran: true,
    mode: "automatic_isolated_intake",
    manual_registration: false,
    live_mailbox_read: false,
    live_send: false,
    production_schedule: false,
    paid_plan: false,
    processed: tick.processed,
    confirmed: tick.confirmed,
    recorded: recorded,
    duplicates_rejected: duplicatesRejected + (tick.duplicates_rejected || 0),
    recordings: recordings,
    cursor: cursor,
    tick: {
      ok: tick.ok,
      processed: tick.processed,
      confirmed: tick.confirmed,
      duplicates_rejected: tick.duplicates_rejected,
      live_mailbox_read: tick.live_mailbox_read,
      production_schedule: tick.production_schedule
    }
  };
}

module.exports = {
  runAutomaticSyntheticReceiptIntake
};
