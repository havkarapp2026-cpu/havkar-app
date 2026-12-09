import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const issuance = require("../lib/havkar-fatturapa-issuance-ops.cjs");
const sdi = require("../lib/havkar-sdi-submission-ops.cjs");
const has126 = require("../lib/havkar-has126-fatturapa-sdi.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

test("HAS-128 Owner-only allocate RPC is declared SECURITY DEFINER + caller_is_owner", () => {
  const mig = fs.readFileSync(
    path.join(root, "supabase/migrations/20261209120000_has126_fatturapa_xsd_issuance.sql"),
    "utf8"
  );
  assert.match(mig, /SECURITY DEFINER/);
  assert.match(mig, /IF NOT havkar_private\.caller_is_owner\(\)/);
  assert.match(mig, /RAISE EXCEPTION 'owner_only'/);
  assert.match(mig, /REVOKE ALL ON FUNCTION public\.havkar_finance_allocate_document_number/);
  assert.match(mig, /GRANT EXECUTE[\s\S]*TO authenticated/);
});

test("HAS-128 RLS policies are Owner SELECT-only on new tables", () => {
  const mig = fs.readFileSync(
    path.join(root, "supabase/migrations/20261209120000_has126_fatturapa_xsd_issuance.sql"),
    "utf8"
  );
  for (const table of [
    "havkar_finance_document_sequences",
    "havkar_finance_sdi_receipt_events",
    "havkar_finance_conservazione_archive"
  ]) {
    assert.match(mig, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`));
    assert.match(
      mig,
      new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM PUBLIC, anon, authenticated`)
    );
    assert.match(mig, new RegExp(`GRANT SELECT ON TABLE public\\.${table} TO authenticated`));
    assert.match(mig, new RegExp(`ON public\\.${table} FOR SELECT TO authenticated`));
  }
  assert.equal((mig.match(/USING \(havkar_private\.caller_is_owner\(\)\)/g) || []).length >= 3, true);
});

test("HAS-128 continuous numbering allocates FT/NC without gaps in memory", () => {
  let state = {};
  const a = issuance.allocateDocumentNumber(state, "tax_invoice", { year: 2026 });
  assert.equal(a.ok, true);
  assert.equal(a.document_number, "FT-2026-000001");
  const b = issuance.allocateDocumentNumber(a.next_state, "tax_invoice", { year: 2026 });
  assert.equal(b.document_number, "FT-2026-000002");
  const c = issuance.allocateDocumentNumber(b.next_state, "credit_note", { year: 2026 });
  assert.equal(c.document_number, "NC-2026-000001");
});

test("HAS-128 duplicate issuance / idempotency blocks second open tax invoice", () => {
  const existing = [
    {
      id: 1,
      document_kind: "tax_invoice",
      source_object_id: "has128_test_source",
      status: "issued",
      document_number: "FT-2026-000099",
      metadata: {}
    }
  ];
  const blocked = issuance.assertIssuanceIdempotent(existing, {
    document_kind: "tax_invoice",
    source_object_id: "has128_test_source"
  });
  assert.equal(blocked.allow_issue, false);
  assert.equal(blocked.error, "duplicate_open_tax_invoice");

  const mig = fs.readFileSync(
    path.join(root, "supabase/migrations/20261209120000_has126_fatturapa_xsd_issuance.sql"),
    "utf8"
  );
  assert.match(mig, /havkar_finance_docs_open_tax_source_uidx/);
  assert.match(mig, /status IS DISTINCT FROM 'void'/);
});

test("HAS-128 SdI esito registration covers RC/NS/MC/NE/DT/AT without fake accept", () => {
  assert.equal(sdi.registerSdiReceipt({ force_accepted: true, receipt_code: "RC" }).ok, false);
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "RC" }).lifecycle_status, "accepted");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "NS" }).lifecycle_status, "needs_correction");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "MC" }).lifecycle_status, "sent");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "NE" }).lifecycle_status, "sent");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "DT" }).lifecycle_status, "sent");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "AT" }).lifecycle_status, "sent");
  const catalog = issuance.describeSdiEsitoCatalog();
  assert.deepEqual(catalog.implemented_registration.sort(), [
    "AT",
    "DT",
    "MC",
    "NE",
    "NS",
    "RC"
  ]);
});

test("HAS-128 keeps tax/SdI gates OFF in migrations and capability snapshot", () => {
  const mig = fs.readFileSync(
    path.join(root, "supabase/migrations/20261209120000_has126_fatturapa_xsd_issuance.sql"),
    "utf8"
  );
  const prereq = fs.readFileSync(
    path.join(root, "supabase/migrations/20261209115900_has128_finance_prereqs_if_missing.sql"),
    "utf8"
  );
  assert.match(mig, /tax_invoicing_enabled = false/);
  assert.match(mig, /sdi_enabled = false/);
  assert.match(mig, /feature_key = 'sdi_live_submit'/);
  assert.match(prereq, /tax_invoicing_enabled = false/);
  assert.match(prereq, /sdi_enabled = false/);
  const snap = issuance.buildHas126CapabilitySnapshot({
    tax_invoicing_enabled: false,
    accountant_approved_at: null
  });
  assert.equal(snap.sdi_live_submit, false);
  assert.equal(snap.live_tax_invoice, "NOT_LIVE");
  const report = has126.buildHas126Report({
    tax_invoicing_enabled: false,
    sdi_enabled: false
  });
  assert.equal(report.sdi_connection.production_live_submit, false);
  assert.equal(report.sdi_ops.live_submit, false);
});
