import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const has129 = require("../lib/havkar-has129-einvoice-ui.cjs");
const billing = require("../lib/havkar-ads-billing.cjs");
const readiness = require("../lib/havkar-legal-invoicing-readiness.cjs");
const compliance = require("../lib/havkar-ads-invoicing-tax-compliance.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

test("HAS-129 Codice Destinatario validation: 7 alphanumeric + B2C only 0000000", () => {
  assert.equal(has129.validateCodiceDestinatario("ABC12DE", { customer_type: "b2b" }).ok, true);
  assert.equal(has129.validateCodiceDestinatario("abc12de", { customer_type: "b2b" }).normalized, "ABC12DE");
  assert.equal(has129.validateCodiceDestinatario("SHORT", { customer_type: "b2b" }).ok, false);
  assert.equal(has129.validateCodiceDestinatario("TOOLONG1", { customer_type: "b2b" }).ok, false);
  assert.equal(
    has129.validateCodiceDestinatario("ABCDEFG", { customer_type: "b2c" }).error,
    "b2c_codice_must_be_0000000"
  );
  const b2cDefault = has129.validateCodiceDestinatario("", { customer_type: "b2c" });
  assert.equal(b2cDefault.ok, true);
  assert.equal(b2cDefault.normalized, "0000000");
  assert.equal(b2cDefault.defaulted, true);
});

test("HAS-129 PEC validation rejects SdI mailbox and bad format", () => {
  assert.equal(has129.validateCustomerPec("cliente@pec.example.it").ok, true);
  assert.equal(has129.validateCustomerPec("not-an-email").ok, false);
  assert.equal(
    has129.validateCustomerPec("sdi01@pec.fatturapa.it").error,
    "customer_pec_must_not_be_sdi_mailbox"
  );
  assert.equal(has129.validateCustomerPec("", { required: false }).ok, true);
  assert.equal(has129.validateCustomerPec("", { required: true }).ok, false);
});

test("HAS-129 Ads routing: B2C defaults; B2B needs Codice or PEC", () => {
  const b2c = has129.normalizeAdsInvoiceRouting({ customer_type: "b2c" });
  assert.equal(b2c.ok, true);
  assert.equal(b2c.codice_destinatario, "0000000");
  assert.equal(b2c.legal_issuance_enabled, false);

  const b2bFail = has129.normalizeAdsInvoiceRouting({ customer_type: "b2b" });
  assert.equal(b2bFail.ok, false);
  assert.equal(b2bFail.error, "b2b_requires_codice_destinatario_or_pec");

  const b2bCode = has129.normalizeAdsInvoiceRouting({
    customer_type: "b2b",
    codice_destinatario: "SUBMPE3"
  });
  assert.equal(b2bCode.ok, true);
  assert.equal(b2bCode.codice_destinatario, "SUBMPE3");

  const b2bPec = has129.normalizeAdsInvoiceRouting({
    customer_type: "b2b",
    customer_pec: "azienda@pec.example.it"
  });
  assert.equal(b2bPec.ok, true);
  assert.equal(b2bPec.customer_pec, "azienda@pec.example.it");
});

test("HAS-129 redacts PII for audits/logs", () => {
  const redacted = has129.redactCustomerInvoicePii({
    customer_pec: "secret@pec.example.it",
    codice_destinatario: "ABCDEFG",
    vat_id: "IT12345678901",
    status: "ok"
  });
  assert.equal(redacted.pii_redacted, true);
  assert.equal(redacted.status, "ok");
  assert.equal(redacted.customer_pec_present, true);
  assert.equal(Object.prototype.hasOwnProperty.call(redacted, "customer_pec"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(redacted, "codice_destinatario"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(redacted, "vat_id"), false);
});

test("HAS-129 TEST-ONLY XML export is non-submittable and XSD-valid", () => {
  const pack = has129.buildTestOnlyXmlExport({
    amount_cents: 1500,
    validate_xsd: true,
    suffix: "unit"
  });
  assert.equal(pack.ok, true);
  assert.equal(pack.test_only, true);
  assert.equal(pack.non_submittable, true);
  assert.equal(pack.real_numbering, false);
  assert.equal(pack.legal_issuance_enabled, false);
  assert.equal(pack.sdi_live_submit, false);
  assert.equal(pack.candidate_tax_not_final, true);
  assert.equal(pack.validation.ok, true);
  assert.equal(pack.xsd_validation.ok, true);
  assert.match(pack.xml, /SAMPLE_TEST_ONLY|TEST-ONLY/);
  assert.match(pack.filename, /TEST-ONLY/);
  assert.equal(pack.candidate_policy.status, "candidate_pending_accountant_giovanni_fazio");
});

test("HAS-129 draft/status views stay gated and mask customer PII", () => {
  const draft = has129.buildInvoiceDraftView(
    {
      id: 42,
      document_number: "FT-TEST-1",
      document_kind: "tax_invoice",
      status: "draft",
      sdi_status: "ready",
      amount_cents: 499,
      customer_name: "Acme",
      customer_pec: "acme@pec.example.it",
      customer_sdi_code: "ABCDEFG"
    },
    { tax_invoicing_enabled: false, sdi_enabled: false }
  );
  assert.equal(draft.legal_issuance.legal_issuance_enabled, false);
  assert.equal(draft.customer_summary.pec_present, true);
  assert.equal(draft.customer_summary.codice_destinatario_present, true);
  assert.ok(String(draft.customer_summary.pec_masked).indexOf("***") >= 0);
  assert.equal(String(draft.customer_summary.pec_masked).includes("acme@pec.example.it"), false);

  const status = has129.buildSubmissionStatusView(
    { id: 42, sdi_status: "ready" },
    [],
    { schema_deferred: true, error: "has126_db_schema_deferred" }
  );
  assert.equal(status.schema_deferred, true);
  assert.equal(status.schema_error, "has126_db_schema_deferred");
  assert.equal(status.sdi_live_submit, false);
});

test("HAS-129 UI status reports collection + DISABLED gates", () => {
  const status = has129.buildHas129UiStatus({
    tax_invoicing_enabled: false,
    sdi_enabled: false
  });
  assert.equal(status.ok, true);
  assert.equal(status.legal_issuance.legal_issuance_enabled, false);
  assert.equal(status.ui.ads_codice_destinatario_collection, true);
  assert.equal(status.ui.xml_test_only_export, true);
  assert.equal(status.production_changes, false);
  assert.equal(status.migration_touched, false);
  assert.equal(status.ads_routing_policy.b2c_codice_only_0000000, true);
});

test("HAS-129 Ads checkout wiring validates routing before Stripe params", () => {
  const env = {
    HAVKAR_ADS_SALES_ENABLED: "true",
    HAVKAR_ADS_CHECKOUT_ENABLED: "true",
    HAVKAR_ADS_BILLING_ENABLED: "true",
    HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
    HAVKAR_ADS_AUTOMATIC_TAX: "false",
    STRIPE_ADS_PRICE_BASIC: "price_test_basic"
  };
  const bad = billing.buildCheckoutSessionParams({
    env,
    origin: "https://havkar.online",
    userId: "user-1",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 99,
    customerCountry: "IT",
    customerType: "b2b",
    companyName: "Acme SRL",
    vatId: "IT12345678901"
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "b2b_requires_codice_destinatario_or_pec");

  const ok = billing.buildCheckoutSessionParams({
    env,
    origin: "https://havkar.online",
    userId: "user-1",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 99,
    customerCountry: "IT",
    customerType: "b2c",
    companyName: null,
    vatId: null,
    codiceDestinatario: "0000000"
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.params.metadata.customer_sdi_code, "0000000");
  assert.equal(ok.params.metadata.italian_sdi_claimed, "false");
  assert.equal(ok.params.metadata.legal_issuance_enabled, "false");
  assert.equal(ok.security.legal_issuance_enabled, false);
  assert.equal(ok.invoice_routing.legal_issuance_enabled, false);
});

test("HAS-129 readiness/compliance reflect Ads UI collection without claiming live SdI", () => {
  const report = readiness.buildLegalInvoicingReadiness({
    gates: { tax_invoicing_enabled: false, sdi_enabled: false },
    features: {
      ads_public_checkout: { enabled: false },
      sdi_live_submit: { enabled: false }
    }
  });
  assert.ok(
    report.proven_blockers.includes(
      "customer_codice_destinatario_pec_collected_in_ads_ui_stripe_metadata_only_until_dedicated_columns"
    )
  );
  assert.equal(
    report.proven_blockers.includes("customer_codice_destinatario_pec_not_collected_in_ads"),
    false
  );

  const inv = compliance.adsInvoicingTaxCompliance({
    HAVKAR_ADS_SALES_ENABLED: "false",
    HAVKAR_ADS_CHECKOUT_ENABLED: "false",
    HAVKAR_ADS_BILLING_ENABLED: "false"
  });
  assert.ok(
    inv.forfettario_legal_invoice_fields.seller_fields_unknown_or_blocked.some(
      (f) =>
        f.field === "codice_destinatario_or_pec_for_b2b" &&
        f.status === "COLLECTED_IN_ADS_UI_STRIPE_METADATA"
    )
  );
  assert.ok(
    inv.forfettario_legal_invoice_fields.customer_fields_collected_for_ads.some(
      (f) => f.field === "codice_destinatario"
    )
  );
});

test("HAS-129 wires Owner Finance + Ads UI without touching supabase migrations", () => {
  const page = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
  assert.match(page, /has129_einvoice_ui/);
  assert.match(page, /einvoice_draft_view/);
  assert.match(page, /einvoice_submission_status/);
  assert.match(page, /einvoice_xml_test_export/);
  assert.match(page, /LEGAL ISSUANCE DISABLED/);
  assert.match(page, /TEST-ONLY/);

  const adView = fs.readFileSync(path.join(root, "ad-view.html"), "utf8");
  assert.match(adView, /payCodiceDestinatario/);
  assert.match(adView, /payCustomerPec/);
  assert.match(adView, /codice_destinatario/);
  assert.match(adView, /validateAdsSdiRoutingClient/);

  const api = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");
  assert.match(api, /einvoice_xml_test_export/);
  assert.match(api, /has129_einvoice_ui/);
  assert.match(api, /has126_db_schema_deferred/);

  const i18n = fs.readFileSync(path.join(root, "havkar-ads-i18n.js"), "utf8");
  assert.match(i18n, /codice_destinatario/);
  assert.match(i18n, /customer_pec/);
  assert.match(i18n, /B2C: فقط پیش‌فرض 0000000/);

  const migrationsTouched = fs
    .readdirSync(path.join(root, "supabase/migrations"))
    .some((name) => /has129/i.test(name));
  assert.equal(migrationsTouched, false);
});
