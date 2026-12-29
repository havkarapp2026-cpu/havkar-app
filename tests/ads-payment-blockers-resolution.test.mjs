import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
const billing = require("../lib/havkar-ads-billing.cjs");
const tax = require("../lib/havkar-ads-tax-sellability.cjs");
const proof = require("../lib/havkar-ads-checkout-test-proof.cjs");
const blockers = require("../lib/havkar-ads-payment-blockers.cjs");
const platform = require("../lib/havkar-ads-platform.cjs");

const PRICE_ENV = {
  STRIPE_ADS_PRICE_BASIC: "price_1UhYTLECWiUpELSPlu5DeT0t",
  STRIPE_ADS_PRICE_STANDARD: "price_1UhYTLECWiUpELSPsOxRVzoJ",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_1UhYTMECWiUpELSPxrRtWExC",
  STRIPE_ADS_PRICE_PREMIUM: "price_1UhYTMECWiUpELSPuc3NaxCZ",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_1UhYTMECWiUpELSPt1gMF1xi",
  STRIPE_ADS_PRICE_GLOBAL: "price_1UhYTNECWiUpELSPCqKZhx9T",
  STRIPE_SECRET_KEY: "sk_live_dummy_for_gates"
};

test("HAS-58 preserves 6 Owner Price IDs and forfettario ≠ Stripe Tax", () => {
  const payable = billing.OWNER_FINAL_PACKAGES.filter((p) => !p.contractual_only);
  assert.equal(payable.length, 6);
  assert.equal(billing.TARIFF_VERSION_CODE, "ads-v2-owner-final");
  const policy = tax.forfettarioPolicy({ HAVKAR_ADS_AUTOMATIC_TAX: "false" });
  assert.equal(policy.forfettario_preserved, true);
  assert.equal(policy.forfettario_equals_stripe_tax_on, false);
  assert.equal(policy.forfettario_equals_global_tax_exemption, false);
});

test("VAT format validation + sellability matrix paths", () => {
  assert.equal(tax.validateEuVatId("DE123456789", "DE").ok, true);
  assert.equal(tax.validateEuVatId("IT12345678901", "IT").ok, true);
  assert.equal(tax.validateEuVatId("DE12", "DE").ok, false);

  const itB2c = tax.evaluateSellability({
    country: "IT",
    customer_type: "b2c",
    env: PRICE_ENV
  });
  assert.equal(itB2c.sellable_when_armed, true);
  assert.equal(itB2c.sellable_now, false);

  const deB2b = tax.evaluateSellability({
    country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789",
    env: PRICE_ENV
  });
  assert.equal(deB2b.sellable_when_armed, true);

  const deB2bNoVat = tax.evaluateSellability({
    country: "DE",
    customer_type: "b2b",
    env: PRICE_ENV
  });
  assert.equal(deB2bNoVat.ok, false);

  const deB2c = tax.evaluateSellability({
    country: "DE",
    customer_type: "b2c",
    env: PRICE_ENV
  });
  assert.equal(deB2c.sellable_when_armed, true);
  assert.equal(deB2c.checkout_path, "READY_WHEN_OWNER_ARMS");

  const us = tax.evaluateSellability({
    country: "US",
    customer_type: "b2c",
    env: PRICE_ENV
  });
  assert.equal(us.sellable_when_armed, true);

  const matrix = tax.buildSellabilityMatrix(PRICE_ENV);
  assert.equal(matrix.currency_honesty.displayable_fiat_count, 133);
  assert.equal(matrix.b2b_vat_id_collection.implemented, true);
  assert.ok(matrix.summary.armable_when_owner_arms >= 3);
  assert.ok(
    matrix.official_sources.some((s) => s.id === "ade_circolare_22e_2016")
  );
});

test("Checkout builder refuses missing country; allows IT + EU B2B + EU B2C threshold + blocks GB", () => {
  const armed = {
    ...PRICE_ENV,
    HAVKAR_ADS_SALES_ENABLED: "true",
    HAVKAR_ADS_CHECKOUT_ENABLED: "true",
    HAVKAR_ADS_BILLING_ENABLED: "true",
    HAVKAR_ADS_AUTOMATIC_TAX: "false"
  };
  const missing = billing.buildCheckoutSessionParams({
    env: armed,
    origin: "https://havkar.online",
    userId: "u",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 1
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, "customer_country_required");

  const euB2c = billing.buildCheckoutSessionParams({
    env: armed,
    origin: "https://havkar.online",
    userId: "u",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 1,
    customerCountry: "FR",
    customerType: "b2c"
  });
  assert.equal(euB2c.ok, true);
  assert.equal(euB2c.security.automatic_tax, false);

  const gbB2c = billing.buildCheckoutSessionParams({
    env: armed,
    origin: "https://havkar.online",
    userId: "u",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 1,
    customerCountry: "GB",
    customerType: "b2c"
  });
  assert.equal(gbB2c.ok, false);
  assert.equal(gbB2c.error, "ADS_PATH_NOT_SELLABLE");

  const euB2bMissingCompany = billing.buildCheckoutSessionParams({
    env: armed,
    origin: "https://havkar.online",
    userId: "u",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 1,
    customerCountry: "DE",
    customerType: "b2b",
    vatId: "DE123456789"
  });
  assert.equal(euB2bMissingCompany.ok, false);
  assert.equal(euB2bMissingCompany.error, "company_name_required_for_b2b");

  const euB2b = billing.buildCheckoutSessionParams({
    env: armed,
    origin: "https://havkar.online",
    userId: "u",
    packageId: "basic",
    adId: 1,
    paymentIntentId: 1,
    customerCountry: "DE",
    customerType: "b2b",
    vatId: "DE123456789",
    companyName: "Example GmbH"
  });
  assert.equal(euB2b.ok, true);
  assert.equal(euB2b.params.tax_id_collection.enabled, true);
  assert.equal(euB2b.params.customer_creation, "always");
  assert.equal(euB2b.params.invoice_creation.enabled, true);
  assert.equal(euB2b.security.automatic_tax, false);
  assert.equal(euB2b.security.italian_sdi_claimed, false);
});

test("sk_test checkout proofs pass without live arming", async () => {
  const refused = await proof.runAdsCheckoutTestProofs({
    env: { STRIPE_SECRET_KEY: "sk_live_nope" },
    confirm: proof.CONFIRM_PHRASE
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.error, "live_secret_refused");

  const outcome = await proof.runAdsCheckoutTestProofs({
    env: {
      STRIPE_SECRET_KEY: "sk_test_ads_has58_dummy",
      STRIPE_ADS_PRICE_BASIC: "price_test_basic"
    },
    confirm: proof.CONFIRM_PHRASE
  });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.charge_created, false);
  assert.equal(outcome.live_arming, false);
  assert.equal(outcome.production_checkout_remains_off, true);
  assert.ok(outcome.proven_ids.includes("paid_publish"));
  assert.ok(outcome.proven_ids.includes("paid_idempotent"));
  assert.ok(outcome.proven_ids.includes("refund_unpublish"));
  assert.ok(outcome.proven_ids.includes("payment_failed"));
  assert.ok(outcome.proven_ids.includes("webhook_signature_hmac"));
  assert.ok(outcome.proven_ids.includes("eu_b2c_threshold_origin_allowed"));
  assert.ok(outcome.proven_ids.includes("gb_b2c_stays_off"));
  assert.ok(outcome.proven_ids.includes("webhook_country_mismatch_refused"));
  assert.ok(outcome.proven_ids.includes("webhook_eu_b2c_threshold_allowed"));
  assert.ok(outcome.proven_ids.includes("webhook_gb_b2c_refused"));
});

test("ads_checkout_test_proof API requires Owner outside Preview", () => {
  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  assert.match(api, /owner_required/);
  assert.match(api, /test_secret_override_forbidden_on_production/);
  assert.match(api, /isPreviewRuntime/);
  assert.match(
    fs.readFileSync(path.join(root, "lib/havkar-ads-billing.cjs"), "utf8"),
    /ADS_PATH_NOT_SELLABLE_AT_WEBHOOK|customer_country_mismatch/
  );
});

test("payment blockers resolution keeps Checkout OFF and Home 12", () => {
  const env = {
    ...PRICE_ENV,
    HAVKAR_ADS_SALES_ENABLED: "false",
    HAVKAR_ADS_CHECKOUT_ENABLED: "false",
    HAVKAR_ADS_BILLING_ENABLED: "false",
    HAVKAR_ADS_AUTOMATIC_TAX: "false"
  };
  const report = blockers.adsPaymentBlockersResolution(env);
  assert.equal(report.checkout_arm_decision, "READY_TO_ARM_IT_EU_B2B_EU_B2C_THRESHOLD_US");
  assert.equal(report.safe_commercial_launch, false);
  assert.equal(report.live_charge_arming_this_release, false);
  assert.equal(report.has56_catalog_preserved, true);
  assert.equal(report.currency_honesty.expected_displayable_fiat, 133);
  assert.ok(report.cleared_blocker_ids.includes("b2b_vat_id_collection_not_implemented"));
  assert.ok(
    report.cleared_blocker_ids.includes("ads_package_webhook_live_paid_e2e_unproven")
  );
  assert.ok(
    report.cleared_blocker_ids.includes("ads_package_refund_live_e2e_unproven")
  );
  assert.ok(report.has59_live_evidence_preserved);
  assert.ok(
    report.hard_blocker_ids.includes("owner_go_live_flags_off") ||
      report.hard_blocker_ids.includes("italian_sdi_einvoice_unconfirmed")
  );
  assert.ok(Array.isArray(report.owner_checklist));
  assert.ok(report.owner_checklist.length >= 8);

  const cap = platform.buildPaymentCapabilityMatrix(env);
  assert.equal(cap.displayable_fiat_count, 133);
  assert.equal(cap.proven_payable_currency_count, 0);
  assert.equal(cap.displayable_equals_payable, false);
  assert.equal(cap.payable_xlm, false);

  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const tiles = index.match(/class="menu-item"/g) || [];
  assert.equal(tiles.length, 12);

  const api = fs.readFileSync(path.join(root, "lib/ads-billing-api.cjs"), "utf8");
  assert.match(api, /ads_payment_blockers_resolution/);
  assert.match(api, /ads_checkout_test_proof/);
  assert.match(api, /ads_sellability_matrix/);

  const checkout = fs.readFileSync(
    path.join(root, "api/create-event-checkout.js"),
    "utf8"
  );
  assert.match(checkout, /ads_payment_blockers_resolution/);

  const migration = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261130210000_ads_payment_blockers_customer_tax.sql"
    ),
    "utf8"
  );
  assert.match(migration, /customer_country/);
  assert.match(migration, /customer_type/);
  assert.match(migration, /vat_id/);
  assert.match(migration, /checkout_enabled = false/);

  const adsHtml = fs.readFileSync(path.join(root, "ads.html"), "utf8");
  assert.match(adsHtml, /ads_payment_blockers_resolution|ads_sellability_matrix/);
  if (process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME) {
    const escaped = process.env.HAVKAR_TEST_FORBIDDEN_ACCOUNTANT_NAME.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    assert.doesNotMatch(adsHtml, new RegExp(escaped, "i"));
  }
});
