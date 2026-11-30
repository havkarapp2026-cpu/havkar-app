"use strict";

/*
  HAVKAR Global Ads platform helpers.
  - Tariff checkout stays OFF until Owner-approved + checkout_enabled.
  - Displayable currencies ≠ payable.
  - No live charge arming here.
*/

const {
  PRESENTMENT_COUNT,
  listStripePresentmentCurrencies
} = require("./stripe-supported-currencies-60.cjs");
const { adsPaymentMethods } = require("./havkar-module-payments.cjs");
const { mainnetCustomerLiveReady } = require("./stellar-mainnet.cjs");

const FINANCIAL_PHASES = Object.freeze([
  "draft",
  "review",
  "tariff",
  "pay",
  "publish",
  "rejected",
  "archived"
]);

function stripePresentmentCount() {
  return PRESENTMENT_COUNT || listStripePresentmentCurrencies().length;
}

function readTariffCheckoutArmed(env = process.env) {
  // Explicit Owner flag for Ads live checkout — separate from other tiles.
  // Even if set, server still requires approved tariff version with checkout_enabled.
  return String(env.HAVKAR_ADS_CHECKOUT_ENABLED || "") === "true";
}

function buildPaymentCapabilityMatrix(env = process.env) {
  const methods = adsPaymentMethods(env);
  const billing = require("./havkar-ads-billing.cjs");
  const gates = billing.readGates(env);
  const displayableFiat = stripePresentmentCount();
  const xlmDisplayable = true;
  // Arm only proven path: EUR Stripe one-time when Owner flags + Price IDs + billing are all on.
  const stripePayable = Boolean(gates.armed);
  const provenCount = stripePayable ? 1 : 0;
  const envCheckoutFlag = readTariffCheckoutArmed(env);
  return {
    ok: true,
    module: "ads",
    displayable_fiat_count: displayableFiat,
    displayable_xlm: xlmDisplayable,
    payable_fiat_count: stripePayable ? 1 : 0,
    payable_xlm: false,
    proven_payable_currency_count: provenCount,
    proven_payable_currency_codes: stripePayable ? ["eur"] : [],
    displayable_equals_payable: false,
    price_ids_configured_count: gates.price_ids_configured_count,
    price_ids_required_count: gates.price_ids_required_count,
    all_price_ids_present: gates.all_price_ids_present,
    stripe_mode_honesty: {
      live_boost: false,
      live_package_checkout_armed: Boolean(gates.armed),
      test_boost_flag: "HAVKAR_ADS_BOOST_TEST_ENABLED",
      test_boost_armed: Boolean(methods.live_flag_armed),
      note:
        "Stripe Live Ads package charges arm only when sales+checkout+billing flags and Price IDs are set. Test boost remains sk_test_-only."
    },
    xlm_path: {
      one_time_supported_in_catalog: true,
      live_collection: Boolean(mainnetCustomerLiveReady(env)),
      charge_allowed_now: false,
      note: "XLM path is catalogued; Ads XLM charge requires separate Owner OK and is not armed here."
    },
    tax_honesty: {
      italy_ads_tax_uncertain: false,
      italy_forfettario_recorded_internal: true,
      forfettario_equals_stripe_tax_on: false,
      forfettario_equals_global_tax_exemption: false,
      automatic_tax_enabled: Boolean(gates.automatic_tax_enabled),
      b2b_vat_id_collection: true,
      b2b_vat_validation: "format_only_not_vies",
      customer_country_collected: true,
      customer_type_collected: true,
      b2c_cross_border_status: "DOCUMENTED_OFF_UNTIL_OSS",
      sellable_when_armed_paths: ["IT/b2c", "IT/b2b", "EU_non_IT/b2b_with_vat"],
      note:
        "IT forfettario (codice 2) is an internal seller note only. It does NOT enable Stripe Tax and is NOT a global tax exemption. HAVKAR_ADS_AUTOMATIC_TAX stays false. EU B2C and unclear non-EU stay OFF; IT domestic + EU B2B (valid VAT) are documented sellable-when-armed only."
    },
    auto_renew: {
      enabled: Boolean(gates.auto_renew_enabled),
      allowed: false,
      note: "Exact duration one-time packages; no auto-renew without separate explicit consent product."
    },
    tariff_checkout: {
      env_flag: "HAVKAR_ADS_CHECKOUT_ENABLED",
      env_flag_armed: envCheckoutFlag,
      sales_flag: "HAVKAR_ADS_SALES_ENABLED",
      sales_armed: Boolean(gates.sales_enabled),
      billing_flag: "HAVKAR_ADS_BILLING_ENABLED",
      billing_armed: Boolean(gates.billing_enabled),
      requires_owner_approved_tariff: true,
      tariff_version_code: billing.TARIFF_VERSION_CODE,
      checkout_allowed_now: Boolean(gates.armed),
      note: "Checkout OFF until Owner FINAL Prices bound AND sales+checkout+billing armed; auto-renew must stay false."
    },
    methods: methods.methods,
    honesty:
      "displayable ≠ payable. proven_payable_currency_count is 1 (EUR) only when Ads Stripe Live package path is fully armed; otherwise 0."
  };
}

function evaluateTariffCheckoutGate(tariffVersion, env = process.env) {
  const billing = require("./havkar-ads-billing.cjs");
  const gates = billing.readGates(env);
  const envArmed = readTariffCheckoutArmed(env);
  const approved =
    tariffVersion &&
    String(tariffVersion.status || "").toLowerCase() === "approved";
  const versionCheckout = Boolean(tariffVersion && tariffVersion.checkout_enabled);
  // Prefer explicit Owner FINAL gates; DB checkout_enabled alone is not enough.
  const allowed = Boolean(
    gates.armed &&
      (approved || gates.all_price_ids_present) &&
      (versionCheckout || (gates.sales_enabled && gates.checkout_enabled))
  );
  return {
    ok: true,
    checkout_allowed: allowed,
    env_flag_armed: envArmed,
    sales_armed: Boolean(gates.sales_enabled),
    billing_armed: Boolean(gates.billing_enabled),
    tariff_approved: Boolean(approved),
    tariff_checkout_enabled: versionCheckout,
    price_ids_configured_count: gates.price_ids_configured_count,
    auto_renew_blocked: !gates.auto_renew_enabled,
    italy_tax_off: !gates.automatic_tax_enabled,
    xlm_off: true,
    code: allowed ? "ADS_CHECKOUT_ARMED" : "ADS_CHECKOUT_OFF",
    message: allowed
      ? "Ads tariff checkout is Owner-armed for this approved version."
      : "Ads Checkout is OFF until Owner FINAL Prices + sales/checkout/billing flags (auto-renew stays false)."
  };
}

function normalizeFinancialPhase(phase) {
  const value = String(phase || "draft").toLowerCase();
  return FINANCIAL_PHASES.includes(value) ? value : "draft";
}

function nextFinancialPhase(current, event) {
  const cur = normalizeFinancialPhase(current);
  const ev = String(event || "").toLowerCase();
  const map = {
    draft: { submit: "review", archive: "archived" },
    review: {
      tariff_ready: "tariff",
      reject: "rejected",
      archive: "archived"
    },
    tariff: { select_pay: "pay", reject: "rejected", archive: "archived" },
    pay: { paid: "publish", fail: "tariff", archive: "archived" },
    publish: { archive: "archived", reject: "rejected" },
    rejected: { resubmit: "review", archive: "archived" },
    archived: {}
  };
  const table = map[cur] || {};
  return table[ev] || cur;
}

function adsIsolationRules() {
  return {
    listing_surface: "advertising",
    independent_of_buy_sell: true,
    show_outside_ads_tile: false,
    home_tile_count_must_remain: 12,
    commission_other_tiles_untouched: true
  };
}

module.exports = {
  FINANCIAL_PHASES,
  buildPaymentCapabilityMatrix,
  evaluateTariffCheckoutGate,
  normalizeFinancialPhase,
  nextFinancialPhase,
  adsIsolationRules,
  readTariffCheckoutArmed,
  stripePresentmentCount
};
