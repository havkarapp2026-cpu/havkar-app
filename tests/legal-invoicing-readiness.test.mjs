import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const readiness = require("../lib/havkar-legal-invoicing-readiness.cjs");
const {
  buildFatturaPaXmlDraft,
  validateFatturaPaXml,
  shouldApplyBollo,
  BOLLO_THRESHOLD_CENTS
} = require("../lib/havkar-finance-einvoice.cjs");
const {
  nextDocumentNumber,
  DOCUMENT_KINDS,
  describeDocumentNumberingPolicy
} = require("../lib/havkar-finance-documents.cjs");
const {
  classifyCustomerMarket,
  REGIME_FORFETTARIO_CANDIDATE
} = require("../lib/havkar-finance-tax-engine.cjs");

test("HAS-91 readiness keeps tax/SdI/Ads hard locks OFF and records AA9/12 Owner-declared without confirming regime", () => {
  const { OPERATOR_DEFAULTS, operatorDefaultsWithSecrets } = require(
    "../lib/havkar-finance-documents.cjs"
  );
  const priorCf = process.env.HAVKAR_OWNER_CODICE_FISCALE;
  process.env.HAVKAR_OWNER_CODICE_FISCALE =
    process.env.HAVKAR_OWNER_CODICE_FISCALE || "HVKRPL00A00H000X";
  const resolvedCf = operatorDefaultsWithSecrets({ env: process.env }).codiceFiscale;
  const report = readiness.buildLegalInvoicingReadiness({
    env: process.env,
    gates: {
      tax_invoicing_enabled: false,
      sdi_enabled: false,
      accountant_approved_at: null,
      /* Presence fixtures only — report must never echo digits. */
      partita_iva_published: OPERATOR_DEFAULTS.partitaIva,
      codice_fiscale_published: resolvedCf,
      pec_published: OPERATOR_DEFAULTS.pecEmail,
      ateco_primary: OPERATOR_DEFAULTS.atecoPrimary,
      ateco_secondary: OPERATOR_DEFAULTS.atecoSecondary,
      legal_entity_name: OPERATOR_DEFAULTS.legalEntityName,
      owner_name: OPERATOR_DEFAULTS.ownerName,
      legal_form: OPERATOR_DEFAULTS.legalForm,
      impresa_status: OPERATOR_DEFAULTS.impresaStatus,
      registered_address: OPERATOR_DEFAULTS.registeredAddress,
      rea_published: OPERATOR_DEFAULTS.reaNumber,
      tax_start_date: OPERATOR_DEFAULTS.taxStartDate,
      activity_start_date: OPERATOR_DEFAULTS.activityStartDate,
      company_registration_date: OPERATOR_DEFAULTS.companyRegistrationDate,
      visura_extract_date: OPERATOR_DEFAULTS.visuraExtractDate,
      aa9_12_option: "2",
      aa9_12_regime_requested: "regime_forfettario",
      aa9_12_declared_by: "owner",
      aa9_12_source: "AA9/12",
      regime_fiscale_confirmed: false,
      natura_policy_confirmed: false,
      bollo_policy_confirmed: false
    },
    features: {
      ads_public_checkout: { enabled: false },
      sdi_live_submit: { enabled: false },
      vies_live: { enabled: false }
    }
  });
  assert.equal(report.ok, true);
  assert.equal(report.reask_visura_fields, false);
  assert.equal(report.invent_fiscal_codes, false);
  assert.equal(report.visura_preserved, true);
  assert.equal(report.gates_presence.tax_invoicing_enabled, false);
  assert.equal(report.gates_presence.sdi_enabled, false);
  assert.equal(report.gates_presence.partita_present, true);
  assert.equal(report.gates_presence.cf_present, true);
  assert.equal(report.gates_presence.pec_present, true);
  assert.equal(report.gates_presence.ateco_secondary_count, 6);
  assert.equal(report.gates_presence.aa9_12_option, "2");
  assert.equal(report.gates_presence.aa9_12_declared_by_owner, true);
  assert.equal(report.gates_presence.regime_fiscale_confirmed, false);
  assert.equal(report.gates_presence.natura_policy_confirmed, false);
  assert.equal(report.gates_presence.bollo_policy_confirmed, false);
  assert.equal(report.gates_presence.digits_exposed, false);
  assert.equal(report.operator_defaults_presence.aa9_12_owner_declared, true);
  assert.equal(report.operator_defaults_presence.digits_exposed, false);
  const dumped = JSON.stringify(report);
  assert.equal(dumped.includes(String(OPERATOR_DEFAULTS.partitaIva)), false);
  assert.equal(
    resolvedCf ? dumped.includes(String(resolvedCf)) : false,
    false
  );
  assert.equal(dumped.includes(String(OPERATOR_DEFAULTS.pecEmail)), false);
  assert.equal(report.hard_locks.ads_public_checkout, "OFF");
  assert.equal(report.hard_locks.sdi_live_submit, "OFF");
  assert.equal(report.hard_locks.tax_invoicing_enabled, "OFF");
  assert.equal(report.sdi_purchase_executed, false);
  assert.ok(report.sdi_send_options.length >= 4);
  assert.equal(
    report.sdi_send_options.every((o) => o.purchased_by_havkar === false),
    true
  );
  assert.equal(report.issuance_evaluation.can_issue_tax_invoice, false);
  assert.equal(REGIME_FORFETTARIO_CANDIDATE.status, "candidate_not_accountant_confirmed");
  assert.equal(REGIME_FORFETTARIO_CANDIDATE.aa9_12_option, "2");
  assert.equal(
    REGIME_FORFETTARIO_CANDIDATE.aa9_12_status,
    "owner_declared_not_accountant_confirmed"
  );
  assert.equal(OPERATOR_DEFAULTS.aa912Declaration.option, "2");
  assert.ok(
    report.completed.includes("aa9_12_option2_owner_declared_not_accountant_confirmed")
  );
  assert.ok(report.completed.includes("visura_registry_dates_synced"));
  assert.ok(
    report.needs_legal_confirm.some((x) => x.id === "regime_fiscale_rf19")
  );
  assert.ok(report.proven_blockers.includes("tax_invoicing_and_accountant_arm_off"));
  assert.equal(report.status_mark, "🟡");
});

test("HAS-71 FatturaPA structural validation + credit note TD04 + no auto RF19", () => {
  const self = readiness.runStructuralXmlSelfCheck();
  assert.equal(self.tax_invoice_draft_ok, true);
  assert.equal(self.tax_invoice_validation_ok, true);
  assert.equal(self.tax_invoice_sdi_accepted, false);
  assert.equal(self.credit_note_ok, true);
  assert.equal(self.credit_note_tipo, "TD04");
  assert.equal(self.unconfirmed_regime_blocks, true);
  assert.equal(self.candidate_not_registered_as_definitive, true);

  const credit = buildFatturaPaXmlDraft(
    {
      document_number: "NC-2026-000002",
      document_kind: "credit_note",
      amount_cents: 9000,
      currency: "EUR",
      issue_date: "2026-12-01",
      related_invoice_number: "FT-2026-000002",
      related_invoice_date: "2026-11-30",
      customer_name: "Cliente Demo",
      customer_vat_id: "IT12345678901",
      customer_country: "IT",
      customer_address: "Via Roma 1",
      customer_city: "Roma",
      customer_cap: "00100",
      line_items: [{ description: "Credit Ads", amount_cents: 9000 }]
    },
    {
      tax_invoicing_enabled: true,
      accountant_approved_at: "2026-12-01",
      partita_iva_published: "12345678901",
      regime_fiscale_confirmed: true
    },
    {
      regime_fiscale: "RF19",
      regime_fiscale_confirmed: true,
      natura_code: "N2.2",
      classification: "exempt_forfettario_domestic",
      bollo_policy_confirmed: true
    }
  );
  assert.equal(credit.ok, true);
  assert.match(credit.xml, /<TipoDocumento>TD04<\/TipoDocumento>/);
  assert.match(credit.xml, /DatiFattureCollegate/);
  assert.equal(validateFatturaPaXml(credit.xml).ok, true);
  assert.equal(validateFatturaPaXml(credit.xml).sdi_accepted, false);
  assert.equal(shouldApplyBollo(BOLLO_THRESHOLD_CENTS + 1, { classification: "exempt_forfettario_domestic" }), false);
});

test("HAS-71 market split without OSS/VIES arm + numbering series", () => {
  assert.equal(classifyCustomerMarket({ customer_country: "IT", customer_type: "b2c" }).market, "IT_B2C");
  assert.equal(classifyCustomerMarket({ customer_country: "IT", customer_type: "b2b" }).market, "IT_B2B");
  assert.equal(classifyCustomerMarket({ customer_country: "DE", customer_type: "b2b" }).market, "EU_B2B");
  assert.equal(classifyCustomerMarket({ customer_country: "DE", customer_type: "b2c" }).market, "EU_B2C");
  assert.equal(classifyCustomerMarket({ customer_country: "US", customer_type: "b2c" }).market, "EXTRA_EU");
  assert.equal(classifyCustomerMarket({ customer_country: "DE", customer_type: "b2c" }).oss_armed, false);
  assert.equal(classifyCustomerMarket({ customer_country: "DE", customer_type: "b2b" }).vies_live_armed, false);

  const matrix = readiness.buildMarketSplitMatrix();
  assert.ok(matrix.length >= 5);
  assert.equal(matrix.every((row) => row.oss_armed === false && row.vies_live_armed === false), true);

  assert.ok(DOCUMENT_KINDS.includes("tax_invoice"));
  assert.ok(DOCUMENT_KINDS.includes("credit_note"));
  assert.match(nextDocumentNumber("tax_invoice", 1, { year: 2026 }), /^FT-2026-000001$/);
  assert.match(nextDocumentNumber("credit_note", 2, { year: 2026 }), /^NC-2026-000002$/);
  const policy = describeDocumentNumberingPolicy();
  assert.equal(policy.series.tax_invoice.prefix, "FT");
  assert.equal(policy.currency_default, "EUR");
});
