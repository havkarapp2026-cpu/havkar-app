import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiSource = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");
const {
  sdiReceiptSubmissionPayloadHash,
  buildSdiReceiptSubmissionInsert
} = require("../lib/havkar-finance-api.cjs");

assert.match(
  apiSource,
  /havkar_finance_register_sdi_receipt_atomic/,
  "sdi_register_receipt must write through the atomic database function"
);
assert.match(
  apiSource,
  /payload_hash:\s*sdiReceiptSubmissionPayloadHash/,
  "receipt submission helper must still compute payload_hash"
);
assert.doesNotMatch(
  apiSource,
  /from\("havkar_finance_sdi_submissions"\)\.insert\(\{\s*document_id: docId,\s*status:/,
  "legacy insert without payload_hash must not remain"
);
assert.match(apiSource, /receipt_atomic_write_failed/);
assert.doesNotMatch(
  apiSource,
  /from\("havkar_finance_sdi_submissions"\)\s*\.insert\(buildSdiReceiptSubmissionInsert/,
  "receipt registration must not insert the submission outside the atomic function"
);

const registered = {
  ok: true,
  receipt_code: "RC",
  accepted: true,
  rejected: false,
  intermediate: false,
  status: "accepted",
  lifecycle_status: "accepted",
  evidence_ref: "owner-evidence-1",
  assigned_sdi_pec: null,
  channel: "pec"
};

const hash = sdiReceiptSubmissionPayloadHash(6, registered);
assert.equal(hash.length, 64);
assert.match(hash, /^[0-9a-f]{64}$/);
assert.equal(hash, sdiReceiptSubmissionPayloadHash(6, registered));
assert.notEqual(
  hash,
  sdiReceiptSubmissionPayloadHash(6, Object.assign({}, registered, { receipt_code: "NS" }))
);
assert.equal(
  hash,
  createHash("sha256")
    .update(
      JSON.stringify({
        document_id: 6,
        receipt_code: "RC",
        evidence_ref: "owner-evidence-1",
        lifecycle_status: "accepted",
        assigned_sdi_pec: null,
        accepted: true
      }),
      "utf8"
    )
    .digest("hex")
);

const insertRow = buildSdiReceiptSubmissionInsert(6, registered);
assert.equal(insertRow.document_id, 6);
assert.equal(insertRow.payload_hash, hash);
assert.equal(insertRow.status, "accepted");
assert.equal(insertRow.receipt_code, "RC");
assert.equal(insertRow.evidence_ref, "owner-evidence-1");
assert.equal(insertRow.metadata.receipt_code, "RC");

const rejected = buildSdiReceiptSubmissionInsert(6, {
  receipt_code: "NS",
  accepted: false,
  lifecycle_status: "needs_correction",
  status: "rejected",
  evidence_ref: "scarto-1"
});
assert.equal(rejected.status, "rejected");
assert.equal(rejected.payload_hash.length, 64);

const intermediate = buildSdiReceiptSubmissionInsert(6, {
  receipt_code: "MC",
  accepted: false,
  lifecycle_status: "sent",
  status: "submitted_by_owner",
  evidence_ref: "mc-1"
});
assert.equal(intermediate.status, "queued");
assert.equal(intermediate.payload_hash.length, 64);

console.log("HAVKAR_FINANCE_RECEIPT_PAYLOAD_HASH_TEST_OK");
