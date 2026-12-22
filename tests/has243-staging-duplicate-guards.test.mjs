import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const sdi = require("../lib/havkar-sdi-submission-ops.cjs");
const staging = require("../lib/havkar-finance-staging-record.cjs");
const billing = fs.readFileSync(path.join(root, "lib/havkar-ads-billing.cjs"), "utf8");
const launch = fs.readFileSync(path.join(root, "lib/havkar-ads-commercial-launch.cjs"), "utf8");
const bridge = fs.readFileSync(path.join(root, "lib/havkar-ads-finance-bridge.cjs"), "utf8");
const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261223120000_has243_staging_duplicate_guards.sql"),
  "utf8"
);
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));

assert.equal(sdi.mapSdiStatusForDb("sent"), "queued");
assert.equal(sdi.mapSdiStatusForDb("needs_correction"), "rejected");
assert.equal(sdi.mapSdiStatusForDb("accepted"), "accepted");

assert.match(migration, /havkar_finance_sdi_receipt_doc_code_uidx/);
assert.match(migration, /havkar_finance_sdi_outq_open_document_uidx/);
assert.match(migration, /havkar_finance_sdi_submissions_open_document_uidx/);
assert.match(migration, /REVOKE ALL ON FUNCTION public.havkar_finance_enqueue_blocked_send/);
assert.doesNotMatch(migration, /tax_invoicing_enabled = true/);

assert.doesNotMatch(billing, /no PEC mailbox API credentials/);
assert.doesNotMatch(launch, /No PEC mailbox API credentials/);
assert.doesNotMatch(bridge, /no PEC API credentials/);
assert.match(billing, /AUTH\/NOOP was owner-confirmed/);
assert.match(launch, /not permission to send/);
assert.match(bridge, /not permission to send/);

assert.equal((vercel.crons || []).length, 2);
assert.equal(vercel.crons[0].path, "/api/jobs-xlm-auto-settle");
assert.equal(vercel.crons[1].path, "/api/travel-life?action=dispatch_reminders");

const refused = await staging.enqueueBlockedSend(
  { rpc: async () => ({ data: { ok: true } }) },
  { document_id: 1, idempotency_key: "x" },
  { VERCEL_ENV: "production" }
);
assert.equal(refused.ok, false);
assert.equal(refused.error, "production_recording_forbidden");

const calls = [];
const recorded = await staging.recordIsolatedReceipt(
  {
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: { ok: true, live_mailbox_read: false } };
    }
  },
  { document_id: 7, receipt_code: "RC", imap_uid: 4 },
  { VERCEL_ENV: "preview" }
);
assert.equal(recorded.ok, true);
assert.equal(calls[0].name, "havkar_finance_record_isolated_receipt");

console.log("HAS243_STAGING_DUPLICATE_GUARDS_TEST_OK");
