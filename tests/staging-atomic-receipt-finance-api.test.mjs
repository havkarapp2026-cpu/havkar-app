/**
 * PR #540: Staging atomic SdI receipt registration caller (from PR #528).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const apiPath = new URL("../lib/havkar-finance-api.cjs", import.meta.url);
const src = readFileSync(apiPath, "utf8");

test("finance API registers receipts via atomic RPC on Staging", () => {
  assert.match(src, /havkar_finance_register_sdi_receipt_atomic/);
  assert.match(src, /persistSdiReceiptRegistration/);
  assert.match(src, /staging_receipt_test_register/);
  assert.match(src, /isProductionSupabaseUrl/);
});

test("staging finance tester module is not restored", () => {
  assert.doesNotMatch(src, /havkar-staging-finance-tester/);
  assert.doesNotMatch(src, /isStagingFinanceTester/);
});

test("staging owner gate uses env-backed email helper", () => {
  const ownerPath = new URL("../lib/havkar-staging-owner.cjs", import.meta.url);
  const ownerSrc = readFileSync(ownerPath, "utf8");
  assert.match(ownerSrc, /resolveOwnerPersonalEmail/);
  assert.doesNotMatch(ownerSrc, /@gmail\.com/);
});

test("persist helper selects atomic path when supabase URL is Staging", async () => {
  const preview = require("../lib/havkar-preview-supabase.cjs");
  const { persistSdiReceiptRegistration } = require("../lib/havkar-finance-api.cjs");
  const stagingUrl = preview.STAGING_SUPABASE_URL;
  let rpcName = "";
  const fakeDb = {
    rpc(name) {
      rpcName = name;
      return Promise.resolve({ data: { ok: true }, error: null });
    },
    from() {
      throw new Error("legacy path should not run for staging url");
    }
  };
  const registered = {
    ok: true,
    receipt_code: "RC",
    evidence_ref: "ev",
    lifecycle_status: "accepted",
    assigned_sdi_pec: null,
    accepted: true,
    rejected: false
  };
  const result = await persistSdiReceiptRegistration(
    fakeDb,
    9,
    registered,
    { id: "user" },
    stagingUrl
  );
  assert.equal(result.ok, true);
  assert.equal(rpcName, "havkar_finance_register_sdi_receipt_atomic");
});