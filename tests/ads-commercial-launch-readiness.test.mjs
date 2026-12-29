import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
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
  HAVKAR_ADS_SALES_ENABLED: "false",
  HAVKAR_ADS_CHECKOUT_ENABLED: "false",
  HAVKAR_ADS_BILLING_ENABLED: "false",
  HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
  HAVKAR_ADS_AUTOMATIC_TAX: "false"
};

test("HAS-60/72 commercial readiness preserves HAS-59 evidence; unarmed env is READY_TO_ARM", () => {
  const report = launch.adsCommercialLaunchReadiness(PRICE_ENV);
  assert.equal(report.ok, true);
  assert.equal(report.checkout_arm_decision, "READY_TO_ARM_IT_EU_B2B_EU_B2C_THRESHOLD_US");
  assert.equal(report.safe_commercial_launch, false);
  assert.equal(report.has59_live_evidence_preserved, true);
  assert.equal(
    report.has59_live_evidence.payment_intent,
    "pi_3UhmkFECWiUpELSP0WgC9OGf"
  );
  assert.equal(
    report.has59_live_evidence.refund,
    "re_3UhmkFECWiUpELSP01doMl7g"
  );
  assert.equal(report.italy.sellable_when_armed, true);
  assert.equal(report.eu_b2b.sellable_when_armed, true);
  assert.equal(report.tax_invoice.eu_b2c, "ARMED_ORIGIN_THRESHOLD");
  assert.equal(report.tax_invoice.non_eu, "US_ONLY");
  assert.equal(report.tax_invoice.xlm, "OFF");
  assert.equal(report.tax_invoice.italian_sdi_einvoice, false);
  assert.equal(report.tax_invoice.legal_invoice_provider_connected, false);
  assert.equal(report.tax_invoice.finance_sdi_live_transmission, false);
  assert.equal(report.public_payment.armed, false);
  assert.equal(report.packages.length, 6);
  assert.equal(billing.TARIFF_VERSION_CODE, "ads-v2-owner-final");
});

test("IT B2C Checkout params enable invoice_creation without automatic_tax", () => {
  const armed = {
    ...PRICE_ENV,
    HAVKAR_ADS_SALES_ENABLED: "true",
    HAVKAR_ADS_CHECKOUT_ENABLED: "true",
    HAVKAR_ADS_BILLING_ENABLED: "true"
  };
  const built = billing.buildCheckoutSessionParams({
    env: armed,
    origin: "https://havkar.online",
    userId: "u",
    packageId: "basic",
    adId: 9,
    paymentIntentId: 9,
    customerCountry: "IT",
    customerType: "b2c"
  });
  assert.equal(built.ok, true);
  assert.equal(built.params.invoice_creation.enabled, true);
  assert.equal(built.params.customer_creation, "always");
  assert.equal(built.security.automatic_tax, false);
  assert.ok(!("automatic_tax" in built.params));
});

test("API + UI + migration wire HAS-60 commercial fields", () => {
  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  assert.match(api, /ads_commercial_launch_readiness/);
  assert.match(api, /company_name/);

  const checkout = fs.readFileSync(
    path.join(root, "api/create-event-checkout.js"),
    "utf8"
  );
  assert.match(checkout, /ads_commercial_launch_readiness/);

  const adView = fs.readFileSync(path.join(root, "ad-view.html"), "utf8");
  assert.match(adView, /payCustomerCountry/);
  assert.match(adView, /customer_country/);
  assert.match(adView, /company_name/);

  const adsHtml = fs.readFileSync(path.join(root, "ads.html"), "utf8");
  assert.match(adsHtml, /ads_commercial_launch_readiness|ads_payment_blockers_resolution/);
  if (process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME) {
    const escaped = process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    assert.doesNotMatch(adsHtml, new RegExp(escaped, "i"));
  }

  const migration = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261201120000_ads_commercial_invoice_customer.sql"
    ),
    "utf8"
  );
  assert.match(migration, /company_name/);
  assert.match(migration, /stripe_invoice_id/);
  assert.match(migration, /checkout_enabled = false/);
});
