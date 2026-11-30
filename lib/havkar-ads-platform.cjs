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
  const displayableFiat = stripePresentmentCount();
  const xlmDisplayable = true;
  const stripePayable = Boolean(
    methods.methods &&
      methods.methods.some(function (m) {
        return m.id === "stripe" && m.charge_allowed_now === true;
      })
  );
  const xlmPayable = Boolean(
    methods.methods &&
      methods.methods.some(function (m) {
        return m.id === "xlm_mainnet" && m.charge_allowed_now === true;
      })
  );
  const envCheckoutFlag = readTariffCheckoutArmed(env);
  return {
    ok: true,
    module: "ads",
    displayable_fiat_count: displayableFiat,
    displayable_xlm: xlmDisplayable,
    payable_fiat_count: stripePayable ? null : 0,
    payable_xlm: false,
    proven_payable_currency_count: 0,
    displayable_equals_payable: false,
    stripe_mode_honesty: {
      live_boost: false,
      test_boost_flag: "HAVKAR_ADS_BOOST_TEST_ENABLED",
      test_boost_armed: Boolean(methods.live_flag_armed),
      note: "Stripe Live Ads charges are OFF. Test boost only with sk_test_ + Owner flag."
    },
    xlm_path: {
      one_time_supported_in_catalog: true,
      live_collection: Boolean(mainnetCustomerLiveReady(env)),
      charge_allowed_now: false,
      note: "XLM path is catalogued; Ads XLM charge requires separate Owner OK and is not armed here."
    },
    tariff_checkout: {
      env_flag: "HAVKAR_ADS_CHECKOUT_ENABLED",
      env_flag_armed: envCheckoutFlag,
      requires_owner_approved_tariff: true,
      checkout_allowed_now: false,
      note: "Checkout OFF until Owner approves tariff version AND sets checkout_enabled AND arms HAVKAR_ADS_CHECKOUT_ENABLED."
    },
    methods: methods.methods,
    honesty:
      "displayable ≠ payable. proven_payable_currency_count stays 0 until Price-probe evidence exists for Ads."
  };
}

function evaluateTariffCheckoutGate(tariffVersion, env = process.env) {
  const envArmed = readTariffCheckoutArmed(env);
  const approved =
    tariffVersion &&
    String(tariffVersion.status || "").toLowerCase() === "approved";
  const versionCheckout = Boolean(tariffVersion && tariffVersion.checkout_enabled);
  const allowed = Boolean(envArmed && approved && versionCheckout);
  return {
    ok: true,
    checkout_allowed: allowed,
    env_flag_armed: envArmed,
    tariff_approved: Boolean(approved),
    tariff_checkout_enabled: versionCheckout,
    code: allowed ? "ADS_CHECKOUT_ARMED" : "ADS_CHECKOUT_OFF",
    message: allowed
      ? "Ads tariff checkout is Owner-armed for this approved version."
      : "Ads Checkout is OFF until Owner-approved prices and explicit checkout flags."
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
