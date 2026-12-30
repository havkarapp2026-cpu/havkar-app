import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
const compliance = require("../lib/havkar-ads-invoicing-tax-compliance.cjs");
const billing = require("../lib/havkar-ads-billing.cjs");
const launch = require("../lib/havkar-ads-commercial-launch.cjs");

const PRICE_ENV = {
  STRIPE_ADS_PRICE_BASIC: "price_1UhYTLECWiUpELSPlu5DeT0t",
  STRIPE_ADS_PRICE_STANDARD: "price_1UhYTLECWiUpELSPsOxRVzoJ",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_1UhYTMECWiUpELSPxrRtWExC",
  STRIPE_ADS_PRICE_PREMIUM: "price_1UhYTMECWiUpELSPuc3NaxCZ",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_1UhYTMECWiUpELSPt1gMF1xi",
  STRIPE_ADS_PRICE_GLOBAL: "price_1UhYTNECWiUpELSPCqKZhx9T",
  STRIPE_SECRET_KEY: "sk_live_dummy_for_gates",
  HAVKAR_ADS_SALES_ENABLED: "false",
  HAVKAR_ADS_CHECKOUT_ENABLED: "false",
  HAVKAR_ADS_BILLING_ENABLED: "false",
  HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
  HAVKAR_ADS_AUTOMATIC_TAX: "false"
};

test("HAS-61/72 inventory preserves HAS-59; unarmed env READY_TO_ARM; SdI still OFF", () => {
  const report = compliance.adsInvoicingTaxCompliance(PRICE_ENV);
  assert.equal(report.ok, true);
  assert.equal(report.checkout_arm_decision, "READY_TO_ARM_IT_EU_B2B_EU_B2C_THRESHOLD_US");
  assert.equal(report.safe_commercial_launch, false);
  assert.equal(report.live_charges_this_release, false);
  assert.equal(report.has59_live_evidence_preserved, true);
  assert.equal(
    report.has59_live_evidence.payment_intent,
    "pi_3UhmkFECWiUpELSP0WgC9OGf"
  );
  assert.equal(
    report.has59_live_evidence.refund,
    "re_3UhmkFECWiUpELSP01doMl7g"
  );
  assert.equal(report.public_payment.sales_enabled, false);
  assert.equal(report.public_payment.checkout_enabled, false);
  assert.equal(report.public_payment.billing_enabled, false);
  assert.equal(report.public_payment.auto_renew_enabled, false);
  assert.equal(report.public_payment.automatic_tax_enabled, false);
  assert.equal(report.public_payment.armed, false);
  assert.equal(billing.TARIFF_VERSION_CODE, "ads-v2-owner-final");
});

test("HAS-61 reports SdI gated off with no legal provider connected", () => {
  const report = compliance.adsInvoicingTaxCompliance(PRICE_ENV);
  assert.equal(report.sdi_path.italian_sdi_einvoice, false);
  assert.equal(report.sdi_path.live_sdi_connection, false);
  assert.equal(report.sdi_path.fatturapa_xml_generator_in_repo, true);
  assert.equal(
    report.providers.stripe_native_fatturapa_sdi_transmitter.present,
    false
  );
  assert.equal(
    report.providers.italian_sdi_intermediary_api_in_repo.present,
    false
  );
  assert.equal(
    report.providers.stripe_marketplace_einvoice_app_connected_in_repo.present,
    false
  );
  assert.equal(report.providers.havkar_finance_sdi_queue.present, true);
  assert.equal(report.providers.havkar_finance_sdi_queue.live_transmission, false);
  assert.equal(report.providers.ads_to_finance_sdi_bridge.present, true);
  assert.equal(report.providers.ads_to_finance_sdi_bridge.live_sdi_submit, false);
  assert.equal(
    report.readiness.LEGAL_INVOICE_PROVIDER,
    "NONE_CONNECTED_ADE_PORTALE_MANUAL"
  );
});

test("HAS-61 marks forfettario unknowns and EU VAT as format-only", () => {
  const report = compliance.adsInvoicingTaxCompliance(PRICE_ENV);
  const fields = report.forfettario_legal_invoice_fields;
  assert.ok(fields.seller_fields_verified_in_repo.length >= 4);
  assert.ok(
    fields.seller_fields_verified_in_repo.some(
      (f) =>
        f.field === "seller_partita_iva" &&
        f.status === "published_format_valid_11_checksum_redacted"
    )
  );
  assert.ok(
    fields.seller_fields_verified_in_repo.some(
      (f) =>
        f.field === "seller_codice_fiscale" &&
        f.status === "visura_verified_format_valid_16_redacted_not_public"
    )
  );
  assert.ok(
    fields.seller_fields_verified_in_repo.some(
      (f) => f.field === "seller_pec" && f.status === "visura_verified_pec_format_redacted"
    )
  );
  assert.ok(
    fields.seller_fields_verified_in_repo.some(
      (f) => f.field === "seller_ateco_primary" && f.status === "visura_verified"
    )
  );
  assert.ok(
    fields.seller_fields_verified_in_repo.some(
      (f) =>
        f.field === "seller_regime_internal" &&
        f.status === "owner_declared_aa9_12_not_accountant_confirmed"
    )
  );
  assert.equal(compliance.PROD_FINANCE_GATES_INSPECTED.regime_fiscale_confirmed, false);
  assert.equal(compliance.PROD_FINANCE_GATES_INSPECTED.aa9_12_owner_declared, true);
  assert.equal(
    fields.seller_fields_unknown_or_blocked.some(
      (f) => f.field === "seller_partita_iva"
    ),
    false
  );
  if (process.env.HAVKAR_TEST_FORBIDDEN_OWNER_CF) {
    const escaped = process.env.HAVKAR_TEST_FORBIDDEN_OWNER_CF.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    assert.doesNotMatch(JSON.stringify(report), new RegExp(escaped, "i"));
  }
  assert.doesNotMatch(JSON.stringify(report), /amirjalilnia@pec\.it/i);
  assert.ok(
    fields.seller_fields_unknown_or_blocked.some(
      (f) => f.field === "invoice_legal_footer_text"
    )
  );
  assert.equal(report.sdi_path.finance_gates.partita_iva_published_present, true);
  assert.equal(report.sdi_path.finance_gates.tax_invoicing_enabled, false);
  assert.equal(report.sdi_path.finance_gates.sdi_enabled, false);
  assert.equal(report.eu_b2b_vat_validation.validation_mode, "format_only_not_vies");
  assert.equal(report.eu_b2b_vat_validation.vies_live_claimed, false);
  assert.ok(report.accountant_decisions_required.length >= 6);
  if (process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME) {
    const escaped = process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    assert.doesNotMatch(JSON.stringify(report), new RegExp(escaped, "i"));
  }
  assert.doesNotMatch(JSON.stringify(report), /04086440791/);
});

test("HAS-61 live finance gate enrichment never exposes Partita digits", () => {
  const report = compliance.adsInvoicingTaxCompliance(PRICE_ENV, {
    finance_gates: {
      tax_invoicing_enabled: false,
      sdi_enabled: false,
      accountant_approved_at: null,
      partita_iva_published: "IT12345678901"
    }
  });
  assert.equal(report.sdi_path.finance_gates.partita_iva_published_present, true);
  assert.equal(report.sdi_path.finance_gates.partita_iva_digits_exposed, false);
  assert.doesNotMatch(JSON.stringify(report), /IT12345678901/);
});

test("API + UI wire HAS-61 action without inventing SdI", () => {
  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  assert.match(api, /ads_invoicing_tax_compliance/);
  assert.match(api, /do NOT live-read havkar_finance_issuance_gates/);

  const checkout = fs.readFileSync(
    path.join(root, "api/create-event-checkout.js"),
    "utf8"
  );
  assert.match(checkout, /ads_invoicing_tax_compliance/);

  const adsHtml = fs.readFileSync(path.join(root, "ads.html"), "utf8");
  assert.match(adsHtml, /ads_invoicing_tax_compliance/);
  if (process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME) {
    const escaped = process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    assert.doesNotMatch(adsHtml, new RegExp(escaped, "i"));
  }

  const commercial = launch.adsCommercialLaunchReadiness(PRICE_ENV);
  assert.equal(commercial.tax_invoice.legal_invoice_provider_connected, false);
  assert.equal(commercial.tax_invoice.finance_sdi_live_transmission, false);
  assert.equal(
    commercial.tax_invoice.has61_inventory_action,
    "ads_invoicing_tax_compliance"
  );
});
