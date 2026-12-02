import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const has73 = require("../lib/havkar-has73-international-sales.cjs");
const sdi = require("../lib/havkar-sdi-submission-ops.cjs");
const tax = require("../lib/havkar-ads-tax-sellability.cjs");
const taxEngine = require("../lib/havkar-finance-tax-engine.cjs");
const einvoice = require("../lib/havkar-finance-einvoice.cjs");
const launch = require("../lib/havkar-ads-commercial-launch.cjs");
const billing = require("../lib/havkar-ads-billing.cjs");

const PRICE_ENV = {
  STRIPE_ADS_PRICE_BASIC: "price_1UhYTLECWiUpELSPlu5DeT0t",
  STRIPE_ADS_PRICE_STANDARD: "price_1UhYTLECWiUpELSPsOxRVzoJ",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_1UhYTMECWiUpELSPxrRtWExC",
  STRIPE_ADS_PRICE_PREMIUM: "price_1UhYTMECWiUpELSPuc3NaxCZ",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_1UhYTMECWiUpELSPt1gMF1xi",
  STRIPE_ADS_PRICE_GLOBAL: "price_1UhYTNECWiUpELSPCqKZhx9T",
  STRIPE_SECRET_KEY: "sk_live_dummy_for_gates",
  HAVKAR_ADS_SALES_ENABLED: "true",
  HAVKAR_ADS_CHECKOUT_ENABLED: "true",
  HAVKAR_ADS_BILLING_ENABLED: "true",
  HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
  HAVKAR_ADS_AUTOMATIC_TAX: "false",
  HAVKAR_ADS_EU_B2C_THRESHOLD_ORIGIN: "true",
  HAVKAR_ADS_NON_EU_US_ENABLED: "true",
  HAVKAR_ADS_OSS_ENROLLED: "false"
};

test("HAS-73 OSS threshold under €10k from Prod snapshot", () => {
  const th = has73.evaluateOssThreshold();
  assert.equal(th.under_threshold, true);
  assert.ok(th.sum_cents < has73.OSS_THRESHOLD_EUR_CENTS);
  assert.equal(th.prior_year_cents, 0);
});

test("HAS-73 EU B2C DE sellable under threshold; events not auto-bucketed", () => {
  const sell = tax.evaluateSellability({
    country: "DE",
    customer_type: "b2c",
    env: PRICE_ENV,
    liveGatesArmed: true
  });
  assert.equal(sell.sellable_when_armed, true);
  assert.equal(sell.tax_status, "DOCUMENTED_EU_B2C_ORIGIN_UNDER_10K_THRESHOLD");

  const events = taxEngine.classifyTransactionTax({
    customer_country: "DE",
    customer_type: "b2c",
    revenue_stream: "events"
  });
  assert.equal(events.ok, false);
  assert.equal(events.ten_k_threshold_applicable, false);
});

test("HAS-73 Non-EU US armed; GB blocked; unlisted blocked", () => {
  const us = tax.evaluateSellability({
    country: "US",
    customer_type: "b2c",
    env: PRICE_ENV,
    liveGatesArmed: true
  });
  assert.equal(us.sellable_when_armed, true);

  const gb = tax.evaluateSellability({
    country: "GB",
    customer_type: "b2c",
    env: PRICE_ENV,
    liveGatesArmed: true
  });
  assert.equal(gb.sellable_when_armed, false);

  const zz = has73.evaluateNonEuCountry("BR", "b2c");
  assert.equal(zz.supportable, false);
});

test("HAS-73 SdI prepare never transmits; force accept forbidden", () => {
  const prepared = sdi.prepareSdiSendPackage(
    { document_number: "FT-2026-000001", xml_body: "<x/>" },
    { ok: true },
    {
      tax_invoicing_enabled: true,
      regime_fiscale_confirmed: true,
      natura_policy_confirmed: true,
      xml: "<x/>"
    }
  );
  assert.equal(prepared.transmitted, false);
  assert.equal(prepared.accepted, false);
  assert.equal(prepared.auto_channel.available, false);

  const forced = sdi.registerSdiReceipt({
    receipt_code: "RC",
    force_accepted: true
  });
  assert.equal(forced.ok, false);
  assert.equal(forced.error, "force_accepted_forbidden");
});

test("HAS-73 RF19 exact missing precondition named", () => {
  const rf = sdi.buildExactRf19Preconditions();
  assert.ok(
    rf.missing_preconditions.some(
      (p) => p.id === "ade_forfettario_accession_protocol_or_ricevuta"
    )
  );
  const draft = einvoice.buildFatturaPaXmlDraft(
    {
      document_number: "FT-2026-000002",
      amount_cents: 499,
      customer_name: "Test",
      customer_country: "IT"
    },
    {
      tax_invoicing_enabled: true,
      accountant_approved_at: "2026-12-02",
      partita_iva_published: "04086440791",
      regime_fiscale_confirmed: false
    },
    {}
  );
  assert.equal(draft.blocked, true);
  assert.equal(draft.error, "regime_fiscale_unconfirmed");
  assert.equal(
    draft.missing_precondition.id,
    "ade_forfettario_accession_protocol_or_ricevuta"
  );
});

test("HAS-73 duplicate tax invoice detection", () => {
  const dup = einvoice.detectDuplicateTaxInvoice(
    [
      {
        id: 9,
        document_kind: "tax_invoice",
        document_number: "FT-2026-000009",
        source_object_id: "cs_dup",
        status: "draft_xml_archived"
      }
    ],
    "cs_dup"
  );
  assert.equal(dup.duplicate, true);
});

test("HAS-73 commercial launch + 6 packages preserved", () => {
  const report = launch.adsCommercialLaunchReadiness(PRICE_ENV);
  assert.ok(report.eu_b2c.countries_armed.includes("DE"));
  assert.ok(report.non_eu.countries_armed.some((c) => c.country === "US"));
  assert.equal(report.packages.length, 6);
  const catalog = billing.adsPackageCatalog(PRICE_ENV);
  assert.equal(catalog.packages.filter((p) => p.checkout_available).length, 6);
  assert.equal(report.checkout_arm_decision, "PARTIAL_IT_EU_B2B_EU_B2C_THRESHOLD_US_ARMED");
});

test("HAS-73 activation report LIVE/NOT LIVE marks", () => {
  const report = has73.buildHas73ActivationReport({
    env: PRICE_ENV,
    gates: {
      tax_invoicing_enabled: false,
      regime_fiscale_confirmed: false,
      natura_policy_confirmed: false
    }
  });
  assert.equal(report.electronic_invoice.mark, "NOT_LIVE");
  assert.equal(report.sdi_send.mark, "NOT_LIVE");
  assert.equal(report.eu_b2c.mark, "LIVE");
  assert.equal(report.non_eu.mark, "LIVE");
  assert.ok(report.eu_b2c.countries_armed.length >= 26);
});
