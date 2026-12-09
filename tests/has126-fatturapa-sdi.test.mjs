import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const einvoice = require("../lib/havkar-finance-einvoice.cjs");
const xsd = require("../lib/havkar-fatturapa-xsd.cjs");
const issuance = require("../lib/havkar-fatturapa-issuance-ops.cjs");
const sdi = require("../lib/havkar-sdi-submission-ops.cjs");
const has126 = require("../lib/havkar-has126-fatturapa-sdi.cjs");
const docs = require("../lib/havkar-finance-documents.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

test("HAS-126 official FPR12 XSD 1.2.3 is bundled with local xmldsig import", () => {
  const presence = xsd.schemaFilesPresent();
  assert.equal(presence.fpr12_present, true);
  assert.equal(presence.xmldsig_present, true);
  assert.equal(presence.schema_version, "1.2.3");
  const body = fs.readFileSync(presence.fpr12_xsd, "utf8");
  assert.match(body, /schemaLocation="xmldsig-core-schema\.xsd"/);
  assert.match(body, /version="1\.2\.3"/);
  assert.ok(fs.existsSync(path.join(root, "schemas/fatturapa/README.md")));
});

test("HAS-126 sample XML is fictional, structurally valid, and XSD-valid", () => {
  const sample = einvoice.buildFatturaPaXmlSample({
    amount_cents: 2500,
    validate_xsd: true
  });
  assert.equal(sample.sample_only, true);
  assert.equal(sample.never_for_sdi, true);
  assert.equal(sample.parties_are_fictional, true);
  assert.equal(sample.invent_havkar_tax_data, false);
  assert.equal(sample.submitted, false);
  assert.equal(sample.accepted, false);
  assert.equal(sample.validation.ok, true);
  assert.equal(sample.xsd_validation.ok, true);
  assert.equal(sample.xsd_validation.xsd_validated, true);
  assert.equal(sample.xsd_validation.sdi_accepted, false);
  assert.equal(sample.xsd_validation.schema_version, "1.2.3");
  // Must not embed live HAVKAR Visura partita from OPERATOR_DEFAULTS
  const { OPERATOR_DEFAULTS } = docs;
  assert.equal(sample.xml.includes(String(OPERATOR_DEFAULTS.partitaIva || "___none___")), false);
  assert.equal(sample.xml.includes("01234567890"), true);
  assert.equal(sample.xml.includes("SAMPLE_TEST_ONLY"), true);
});

test("HAS-126 sample with bollo validates against official XSD", () => {
  const sample = einvoice.buildFatturaPaXmlSample({
    amount_cents: 10000,
    with_bollo: true,
    validate_xsd: true
  });
  assert.equal(sample.ok, true);
  assert.equal(sample.bollo_applicable, true);
  assert.equal(sample.xml.includes("<DatiBollo>"), true);
  assert.equal(sample.xml.includes("<TipoDato>TBOLLO</TipoDato>"), true);
  assert.equal(sample.xsd_validation.ok, true);
});

test("HAS-126 credit-note sample places DatiFattureCollegate outside DatiGeneraliDocumento", () => {
  const sample = einvoice.buildFatturaPaXmlSample({
    credit_note: true,
    related_invoice_number: "SAMPLE-FT-0",
    related_invoice_date: "2026-12-01",
    validate_xsd: true
  });
  assert.equal(sample.tipo_documento, "TD04");
  assert.equal(sample.xsd_validation.ok, true);
  const xml = sample.xml;
  const docClose = xml.indexOf("</DatiGeneraliDocumento>");
  const collegate = xml.indexOf("<DatiFattureCollegate>");
  assert.ok(docClose > 0 && collegate > docClose);
});

test("HAS-126 gated draft still blocks when tax gates OFF", () => {
  const blocked = einvoice.buildFatturaPaXmlDraft(
    {
      document_number: "FT-2026-000001",
      amount_cents: 1000,
      description: "test"
    },
    {
      tax_invoicing_enabled: false,
      accountant_approved_at: null,
      partita_iva_published: "01234567890"
    },
    {
      regime_fiscale_confirmed: true,
      regime_fiscale: "RF19",
      natura_policy_confirmed: true,
      natura_code: "N2.2"
    }
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "tax_invoicing_gated_off");
  assert.equal(blocked.xml, null);
});

test("HAS-126 gated draft with confirmations produces XSD-valid XML (still not SdI)", () => {
  const draft = einvoice.buildFatturaPaXmlDraft(
    {
      document_number: "FT-2026-000042",
      amount_cents: 1000,
      description: "Ads package",
      issue_date: "2026-12-09",
      customer_name: "Cliente Test",
      customer_vat_id: "09876543210",
      customer_address: "VIA ROMA 1",
      customer_cap: "00100",
      customer_city: "ROMA",
      customer_province: "RM",
      customer_country: "IT",
      customer_sdi_code: "0000000"
    },
    {
      tax_invoicing_enabled: true,
      accountant_approved_at: "2026-12-01T00:00:00Z",
      partita_iva_published: "01234567890",
      codice_fiscale_published: "RSSMRA80A01H501U",
      pec_published: "sample.cedente@example.com",
      regime_fiscale_confirmed: true,
      natura_policy_confirmed: true
    },
    {
      regime_fiscale_confirmed: true,
      regime_fiscale: "RF19",
      natura_policy_confirmed: true,
      natura_code: "N2.2",
      classification: "exempt_forfettario_domestic"
    }
  );
  assert.equal(draft.ok, true);
  assert.equal(draft.submitted, false);
  assert.equal(draft.sdi_live_submit, false);
  const xsdResult = xsd.validateFatturaPaXmlAgainstXsd(draft.xml);
  assert.equal(xsdResult.ok, true, xsdResult.issues && xsdResult.issues.join("\n"));
  // IscrizioneREA before Contatti
  const rea = draft.xml.indexOf("<IscrizioneREA>");
  const contatti = draft.xml.indexOf("<Contatti>");
  assert.ok(rea > 0 && contatti > rea);
});

test("HAS-126 continuous numbering allocates without gaps in memory snapshot", () => {
  let state = {};
  const a = issuance.allocateDocumentNumber(state, "tax_invoice", { year: 2026 });
  assert.equal(a.ok, true);
  assert.equal(a.document_number, "FT-2026-000001");
  state = a.next_state;
  const b = issuance.allocateDocumentNumber(state, "tax_invoice", { year: 2026 });
  assert.equal(b.document_number, "FT-2026-000002");
  const c = issuance.allocateDocumentNumber(b.next_state, "credit_note", { year: 2026 });
  assert.equal(c.document_number, "NC-2026-000001");
});

test("HAS-126 idempotency blocks duplicate open tax invoice for same source", () => {
  const existing = [
    {
      id: 9,
      document_kind: "tax_invoice",
      source_object_id: "pi_abc",
      status: "issued",
      document_number: "FT-2026-000007",
      metadata: { issuance_idempotency_key: "will-not-match" }
    }
  ];
  const blocked = issuance.assertIssuanceIdempotent(existing, {
    document_kind: "tax_invoice",
    source_object_id: "pi_abc"
  });
  assert.equal(blocked.allow_issue, false);
  assert.equal(blocked.error, "duplicate_open_tax_invoice");

  const key = issuance.buildIssuanceIdempotencyKey({
    document_kind: "tax_invoice",
    source_object_id: "pi_new"
  });
  const replayDocs = [
    {
      id: 3,
      document_kind: "tax_invoice",
      source_object_id: "pi_new",
      status: "issued",
      document_number: "FT-2026-000003",
      metadata: { issuance_idempotency_key: key.idempotency_key }
    }
  ];
  // duplicate guard fires first for open tax invoice
  const replay = issuance.assertIssuanceIdempotent(replayDocs, {
    document_kind: "tax_invoice",
    source_object_id: "pi_new"
  });
  assert.equal(replay.allow_issue, false);
});

test("HAS-126 SdI esito codes RC/NS/MC/NE/DT/AT register without fake accept", () => {
  assert.equal(sdi.registerSdiReceipt({ force_accepted: true, receipt_code: "RC" }).ok, false);
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "RC" }).lifecycle_status, "accepted");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "NS" }).lifecycle_status, "needs_correction");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "MC" }).lifecycle_status, "sent");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "DT" }).lifecycle_status, "sent");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "AT" }).lifecycle_status, "sent");
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "NE" }).lifecycle_status, "sent");
  assert.equal(
    sdi.registerSdiReceipt({ receipt_code: "NE", customer_accepted: true }).lifecycle_status,
    "accepted"
  );
  assert.equal(sdi.registerSdiReceipt({ receipt_code: "ZZ" }).ok, false);
});

test("HAS-126 conservazione policy is 10 years and does not claim accredited provider", () => {
  const policy = issuance.buildConservazionePolicy({});
  assert.equal(policy.retention_years, 10);
  assert.equal(policy.accredited_conservazione_sostitutiva.claimed, false);
  assert.equal(policy.sdi_live_submit, false);
});

test("HAS-126 report keeps live submit OFF and sample XSD green", () => {
  const report = has126.buildHas126Report({
    tax_invoicing_enabled: false,
    sdi_enabled: false,
    regime_fiscale_confirmed: false
  });
  assert.equal(report.ok, true);
  assert.equal(report.sdi_connection.production_live_submit, false);
  assert.equal(report.sdi_ops.live_submit, false);
  assert.equal(report.sample_xml.xsd_ok, true);
  assert.equal(report.implemented.official_xsd_validation, true);
  assert.equal(report.implemented.conservazione_accredited_provider, false);
  assert.deepEqual(report.implemented.esito_registration_rc_ns_mc_ne_dt_at, true);
  assert.equal(report.implemented.db_schema_deferred, false);
  assert.equal(report.implemented.db_migration_in_repo, true);
  assert.equal(report.db_schema.deferred, false);
  assert.equal(report.db_schema.migration_in_repo, true);
  assert.equal(report.db_schema.backup_branch, "backup/has126-fatturapa-with-migration");
});

test("HAS-128 restores HAS-126 migration in-repo; DB helpers stay crash-safe if absent", async () => {
  const migPath = path.join(
    root,
    "supabase/migrations/20261209120000_has126_fatturapa_xsd_issuance.sql"
  );
  const prereqPath = path.join(
    root,
    "supabase/migrations/20261209115900_has128_finance_prereqs_if_missing.sql"
  );
  const schema = issuance.describeHas126DbSchemaStatus();
  assert.equal(schema.deferred, false);
  assert.equal(schema.migration_in_repo, true);
  assert.equal(schema.backup_branch, "backup/has126-fatturapa-with-migration");
  assert.equal(schema.sdi_live_submit, false);
  assert.equal(schema.tax_invoicing_auto_enabled, false);
  assert.equal(fs.existsSync(migPath), true);
  assert.equal(fs.existsSync(prereqPath), true);

  // Without DB client → clear gated error, never throw
  const viaDb = await issuance.allocateDocumentNumberViaDb(null, "tax_invoice", {
    year: 2026
  });
  assert.equal(viaDb.ok, false);
  assert.equal(viaDb.deferred, true);

  // Missing RPC / relation → deferred, never crash
  const missingRpc = await issuance.allocateDocumentNumberViaDb(
    {
      rpc: async () => ({
        data: null,
        error: { message: "Could not find the function", code: "PGRST202" }
      })
    },
    "tax_invoice",
    { year: 2026 }
  );
  assert.equal(missingRpc.ok, false);
  assert.equal(missingRpc.error, "has126_db_schema_deferred");
  assert.equal(missingRpc.deferred, true);

  const probe = await issuance.probeHas126DbObjects({
    from: () => ({
      select: () =>
        Promise.resolve({
          data: null,
          error: { message: "relation does not exist", code: "42P01" }
        })
    })
  });
  assert.equal(probe.present, false);
  assert.equal(probe.deferred, true);

  const mig = fs.readFileSync(migPath, "utf8");
  assert.match(mig, /havkar_finance_document_sequences/);
  assert.match(mig, /havkar_finance_sdi_receipt_events/);
  assert.match(mig, /havkar_finance_conservazione_archive/);
  assert.match(mig, /sdi_live_submit/);
  assert.match(mig, /tax_invoicing_enabled = false/);
  assert.match(mig, /enabled = false/);
  assert.match(mig, /LIKE '%HAS-126:%'/);
  assert.match(mig, /CREATE TABLE IF NOT EXISTS/);
  assert.match(mig, /CREATE UNIQUE INDEX IF NOT EXISTS/);
  assert.match(mig, /ON CONFLICT \(feature_key\) DO UPDATE/);
  assert.match(mig, /caller_is_owner/);

  const prereq = fs.readFileSync(prereqPath, "utf8");
  assert.match(prereq, /HAS-128/);
  assert.match(prereq, /tax_invoicing_enabled = false/);
  assert.match(prereq, /sdi_enabled = false/);
});

test("HAS-126 conservazione policy cites AdE free SdI-only scope without claiming portal adesione", () => {
  const policy = issuance.buildConservazionePolicy({});
  assert.equal(policy.ade_free_conservazione_service.covers_only_sdi_transited_invoices, true);
  assert.equal(policy.ade_free_conservazione_service.requires_adesione_accordo, true);
  assert.equal(policy.ade_free_conservazione_service.ade_stated_retention_years, 15);
  assert.equal(policy.accredited_conservazione_sostitutiva.claimed, false);
});
