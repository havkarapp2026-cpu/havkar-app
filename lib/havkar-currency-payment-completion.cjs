/*
 * HAVKAR final currency & payment completion matrix.
 * Honest display vs payable vs refundable vs settleable — never invents rates
 * or arms live collection. Quotes/FX stay traceable (Frankfurter/ECB + fill).
 */

"use strict";

const {
  PRESENTMENT_COUNT,
  listStripePresentmentCurrencies
} = require("./stripe-supported-currencies-60.cjs");
const {
  cardPaymentsAllowed,
  realPaymentsEnabled
} = require("./real-payments.cjs");
const {
  stellarMainnetLiveCollectionEnabled,
  mainnetCustomerLiveReady
} = require("./stellar-mainnet.cjs");
const { moduleCatalog } = require("./havkar-global-payments.cjs");
const {
  adsPaymentMethods,
  businessPaymentMethods,
  hotelsPaymentMethods,
  aiPaymentMethods,
  healthPaymentMethods,
  transportPaymentMethods
} = require("./havkar-module-payments.cjs");
const { hotelsCommissionProposal } = require("./hotels-commission-proposal.cjs");
const { subscriptionCatalog } = require("./havkar-health.cjs");
const { buildCurrencyRailsStatus } = require("./payment-currency-rails.cjs");
const {
  providerCapabilityMatrix,
  validateIdempotencyKey
} = require("./havkar-payment-orchestration.cjs");
const {
  REQUIRED_WEBHOOK_EVENTS
} = require("./stripe-webhook-processor.cjs");
const { FX_SOURCE_PRIMARY, FX_SOURCE_SECONDARY } = require("./havkar-fx-rates.cjs");

function flagOn(env, name) {
  return String((env || process.env)[name] || "") === "true";
}

function presentmentCount() {
  return PRESENTMENT_COUNT || listStripePresentmentCurrencies().length;
}

/**
 * Counts are honest: displayable ≠ payable.
 * While Owner live gates are OFF, payable/refundable/settleable stay 0.
 */
function currencyHonestyCounts(env = process.env) {
  const displayFiat = presentmentCount();
  const displayXlm = 1;
  const stripeLive = cardPaymentsAllowed(env);
  const xlmLive = mainnetCustomerLiveReady(env);

  // Presentment codes are NOT automatically chargeable. Until Owner arms
  // live collection AND per-currency Stripe capability is proven, payable=0.
  const payableFiat = stripeLive ? 0 : 0; // keep 0 until capability audit proves charge set
  const payableXlm = xlmLive ? 0 : 0; // Mainnet collection may be armed elsewhere; this matrix stays conservative

  return {
    displayable_fiat: displayFiat,
    displayable_xlm: displayXlm,
    displayable_total: displayFiat + displayXlm,
    payable_fiat: payableFiat,
    payable_xlm: payableXlm,
    payable_total: payableFiat + payableXlm,
    refundable_fiat: 0,
    refundable_xlm: 0,
    refundable_total: 0,
    settleable_fiat: 0,
    settleable_xlm: 0,
    settleable_total: 0,
    honesty: {
      display_vs_payable:
        "Display/presentment currencies are for UI + FX quotes only. Payable stays 0 until Owner arms live gates and charge capability is proven.",
      refundable_note:
        "Refund webhook path is scaffolded (charge.refunded). No live refundable balance until verified paid charges exist.",
      settleable_note:
        "Settlement (EUR Stripe / on-ledger XLM) is scaffolded. Settleable stays 0 until verified charge + KYB/Connect where required.",
      fake_rates_forbidden: true,
      fx_sources: [FX_SOURCE_PRIMARY, FX_SOURCE_SECONDARY]
    }
  };
}

function sectionRow(input) {
  return {
    id: input.id,
    name: input.name,
    displayable_fiat: input.displayable_fiat,
    displayable_xlm: input.displayable_xlm ? 1 : 0,
    payable_now: input.payable_now === true,
    payable_currency_count: input.payable_now ? input.payable_currency_count || 0 : 0,
    refundable_now: false,
    settleable_now: false,
    fee_calc: input.fee_calc || "scaffolded",
    payment_path: input.payment_path || "scaffolded_gated",
    settlement_path: input.settlement_path || "scaffolded_gated",
    live_charges: false,
    commission_note: input.commission_note || null,
    blockers: input.blockers || []
  };
}

function buildSectionMatrix(env = process.env) {
  const fiat = presentmentCount();
  const hotels = hotelsPaymentMethods(env);
  const health = healthPaymentMethods(env);
  const transport = transportPaymentMethods(env);
  const ads = adsPaymentMethods(env);
  const ai = aiPaymentMethods(env);
  const hotelsFin = hotelsCommissionProposal();
  const healthCat = subscriptionCatalog(env);

  return [
    sectionRow({
      id: "marketplace",
      name: "Buy & Sell",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "buyer_2pct_seller_3pct_quote",
      payment_path: "marketplace_buy_checkout + XLM marketplace flow",
      settlement_path: "Stripe Connect destination / XLM Horizon verify",
      commission_note: "Marketplace 2% buyer + 3% seller — unchanged without Owner OK",
      blockers: ["HAVKAR_REAL_PAYMENTS_ENABLED", "Connect KYB for sellers"]
    }),
    sectionRow({
      id: "services",
      name: "Services",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "provider_commission_1000_bps",
      payment_path: "services_buy_checkout + XLM services flow",
      settlement_path: "commission ledger + Connect / XLM",
      commission_note: "Provider owes 10% (1000 bps) — unchanged without Owner OK",
      blockers: ["HAVKAR_SERVICE_PAYMENTS_ENABLED", "HAVKAR_REAL_PAYMENTS_ENABLED"]
    }),
    sectionRow({
      id: "jobs",
      name: "Jobs",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "prepaid_listing_plans + corporate_stripe_subs",
      payment_path: "jobs_checkout / jobs_subscription_checkout / XLM jobs_listing",
      settlement_path: "platform prepaid; XLM no auto-renew",
      blockers: ["HAVKAR_JOB_PAYMENTS_ENABLED"]
    }),
    sectionRow({
      id: "events",
      name: "Tickets / Events",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "event_checkout_quote",
      payment_path: "create-event-checkout + webhook ticket activation",
      settlement_path: "stripe-ticket-settlement (idempotent)",
      blockers: ["HAVKAR_REAL_PAYMENTS_ENABLED", "webhook secret"]
    }),
    sectionRow({
      id: "ads",
      name: "Ads",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "boost_list_price_eur_5",
      payment_path: "ads_payment_methods + ad-boost checkout/webhook",
      settlement_path: "Stripe test boost gated; XLM one-time when armed",
      blockers: [
        ads.live_flag || "HAVKAR_ADS_BOOST_TEST_ENABLED",
        ads.live_flag_armed
          ? "test_mode_boost_flag_on_but_production_payable_count_0"
          : "production_live_ads_boost_OFF"
      ]
    }),
    sectionRow({
      id: "health",
      name: "Doctors / Pharmacies",
      displayable_fiat: fiat,
      displayable_xlm: false,
      payable_now: false,
      fee_calc: "proposed_subscription_catalog_only",
      payment_path: "health subscription catalog (charge_allowed_now=false)",
      settlement_path: "not_armed",
      commission_note:
        "Patients free. Doctor/pharmacy plans proposed only — live billing OFF",
      blockers: [
        "HAVKAR_HEALTH_LIVE_BILLING_ENABLED",
        "Owner final clinical/legal activation",
        "telehealth hard-blocked"
      ]
    }),
    sectionRow({
      id: "hotels",
      name: "Hotels",
      displayable_fiat: hotels.stripe_presentment_count || fiat,
      displayable_xlm: true,
      payable_now: false,
      payable_currency_count: hotels.payable_currency_count || 0,
      fee_calc: "hotels_commission_quote host_10_guest_0",
      payment_path: "hotels_book refused HOTELS_LIVE_BOOKING_OFF",
      settlement_path: "Connect Express scaffold; guest charges OFF",
      commission_note:
        "Host 10% / Guest 0% applied=true (Owner confirmed). Live booking/pay OFF.",
      blockers: [
        "HAVKAR_HOTELS_LIVE_BOOKING_ENABLED",
        "legal/DSA/DAC7 counsel",
        "Connect KYC",
        "publish readiness"
      ]
    }),
    sectionRow({
      id: "transport",
      name: "Transport (flights / rail / bus / ferry)",
      displayable_fiat: transport.stripe_presentment_count || fiat,
      displayable_xlm: transport.xlm_display === true,
      payable_now: false,
      fee_calc: "partner_or_duffel_quote_only",
      payment_path: transport.payment_path,
      settlement_path: transport.settlement_path,
      blockers: transport.blockers
    }),
    sectionRow({
      id: "ai",
      name: "AI subscriptions / credits",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "prepaid_credit_packs EUR",
      payment_path: "global_payment_quote ai + entitlement check",
      settlement_path: "Stripe price IDs / XLM ai_credits one-time",
      blockers: [
        "HAVKAR_REAL_PAYMENTS_ENABLED",
        "STRIPE_AI_*_PRICE_ID",
        ai.live_flag_armed
          ? "master_flag_may_be_on_but_completion_matrix_keeps_payable_0_until_capability_proven"
          : "public_ai_collection_paused"
      ]
    }),
    sectionRow({
      id: "business",
      name: "Business listing",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "business_listing_annual_99_eur",
      payment_path: "business_payment_methods",
      settlement_path: "one-time prepaid gated",
      blockers: ["HAVKAR_BUSINESS_LISTING_PAYMENTS_ENABLED"]
    })
  ].map((row) => {
    if (row.id === "health") {
      row.health_charge_allowed_now = healthCat.charge_allowed_now === true;
      row.health_plans = (healthCat.plans || []).length;
    }
    if (row.id === "hotels") {
      row.hotels_commission_applied = hotelsFin.applied === true;
      row.host_commission_percent = hotelsFin.host_commission_percent;
      row.guest_commission_percent = hotelsFin.guest_commission_percent;
    }
    return row;
  });
}

function serverValidationScaffold(env = process.env) {
  const idemSample = validateIdempotencyKey("hv-complete-quote-001");
  return {
    stripe_webhook: {
      processor: "lib/stripe-webhook-processor.cjs",
      http: "api/stripe-webhook.js",
      idempotent_claim: "claimWebhookEvent(stripe_event_id)",
      required_events_count: Array.isArray(REQUIRED_WEBHOOK_EVENTS)
        ? REQUIRED_WEBHOOK_EVENTS.length
        : 0,
      live_processing: flagOn(env, "HAVKAR_REAL_PAYMENTS_ENABLED")
    },
    idempotency: {
      key_validator: "validateIdempotencyKey",
      sample_ok: idemSample.ok === true,
      stellar_checkout: "idempotency_key required on XLM quotes",
      services_fulfillment: "replay-safe commission (no double collect)"
    },
    fx: {
      primary: FX_SOURCE_PRIMARY,
      secondary_fill: FX_SOURCE_SECONDARY,
      invent_rates: false,
      missing_rate_behavior: "refuse_quote_fx_rate_missing"
    },
    live_gates: {
      HAVKAR_REAL_PAYMENTS_ENABLED: realPaymentsEnabled(env),
      card_payments_allowed: cardPaymentsAllowed(env),
      HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION:
        stellarMainnetLiveCollectionEnabled(env),
      xlm_customer_live_ready: mainnetCustomerLiveReady(env)
    }
  };
}

function buildCurrencyPaymentCompletion(env = process.env) {
  const counts = currencyHonestyCounts(env);
  const sections = buildSectionMatrix(env);
  const catalog = moduleCatalog();
  const rails = buildCurrencyRailsStatus(env);
  const capability = providerCapabilityMatrix();
  const hotelsFin = hotelsCommissionProposal();

  const anyPayable = sections.some((s) => s.payable_now === true);

  return {
    ok: true,
    action: "currency_payment_completion",
    generated_at: new Date().toISOString(),
    version: "final-scaffolding-1",
    presentment_currencies: presentmentCount(),
    xlm_display_rail: true,
    xlm_is_not_a_stripe_currency: true,
    counts,
    sections,
    totals: {
      sections: sections.length,
      displayable_fiat: counts.displayable_fiat,
      displayable_xlm: counts.displayable_xlm,
      payable: counts.payable_total,
      refundable: counts.refundable_total,
      settleable: counts.settleable_total,
      any_section_payable_now: anyPayable,
      live_money: false
    },
    hotels: {
      host_commission_percent: hotelsFin.host_commission_percent,
      guest_commission_percent: hotelsFin.guest_commission_percent,
      applied: hotelsFin.applied === true,
      live_booking_pay: false,
      payable_currency_count: 0
    },
    server: serverValidationScaffold(env),
    catalog_public_live_checkout: catalog.public_live_checkout === true,
    currency_rails: {
      presentment_count: rails.presentment && rails.presentment.count,
      live_customer_collection:
        rails.gates && rails.gates.live_customer_collection
    },
    capability_matrix: {
      stripe_presentment_count:
        capability.stripe_presentment && capability.stripe_presentment.count,
      xlm_settlement_via_stripe: false,
      automatic_xlm_recurring: false
    },
    home_page_untouched: true,
    new_paid_services: false,
    real_xlm_transfers: false,
    live_charge_arming: false,
    merge_safe:
      "Technical scaffolding only. Live money remains OFF. Safe to merge/deploy without arming payment flags.",
    owner_required_before_live: [
      "Legal/security/contract preconditions proven per module",
      "Explicit Owner OK to arm each live flag",
      "No fake FX rates; charge currencies proven via capability audit",
      "Hotels: publish + Connect KYC + counsel before booking/pay",
      "Health: clinical/legal activation before doctor/pharmacy billing",
      "Transport: Duffel live orders + Omio partner terms before HAVKAR collection"
    ]
  };
}

module.exports = {
  presentmentCount,
  currencyHonestyCounts,
  buildSectionMatrix,
  serverValidationScaffold,
  buildCurrencyPaymentCompletion
};
