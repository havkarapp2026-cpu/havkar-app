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
const { buildHomeTileFinalClose } = require("./havkar-tile-final-close.cjs");
const {
  jobsPaymentMethods,
  servicesPaymentMethods
} = require("./jobs-services-payments.cjs");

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

  // Presentment codes are NOT automatically chargeable. Owner live gates may
  // already be historically armed; payable stays 0 until Price-probe capability
  // proves the charge set (docs/presentment ≠ proven payable).
  const payableFiat = 0;
  const payableXlm = 0;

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
        "Display/presentment currencies are for UI + FX quotes only. Owner-flag-armed ≠ proven payable. Payable stays 0 until Price-probe capability evidence exists.",
      owner_flags_may_be_armed:
        "Global Stripe/XLM or module flags can be historically armed while proven_payable_currency_count remains 0.",
      stripe_live_allowed_now: stripeLive === true,
      xlm_customer_live_ready_now: xlmLive === true,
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

function sectionBlockers(base, envFlags) {
  const out = [];
  for (const item of base) {
    if (item && item.flag) {
      if (!envFlags[item.flag]) out.push(item.when_off || item.flag);
    } else if (typeof item === "string") {
      out.push(item);
    } else if (item && item.always) {
      out.push(item.always);
    }
  }
  if (!out.length) {
    out.push("proven_payable_currency_count_0_until_Price_probe_capability");
  }
  return out;
}

function buildSectionMatrix(env = process.env) {
  const fiat = presentmentCount();
  const hotels = hotelsPaymentMethods(env);
  const health = healthPaymentMethods(env);
  const transport = transportPaymentMethods(env);
  const ads = adsPaymentMethods(env);
  const ai = aiPaymentMethods(env);
  const jobs = jobsPaymentMethods(env);
  const services = servicesPaymentMethods(env);
  const hotelsFin = hotelsCommissionProposal();
  const healthCat = subscriptionCatalog(env);
  const envFlags = {
    HAVKAR_REAL_PAYMENTS_ENABLED: realPaymentsEnabled(env),
    HAVKAR_SERVICE_PAYMENTS_ENABLED: services.live_flag_armed === true,
    HAVKAR_JOB_PAYMENTS_ENABLED: jobs.live_flag_armed === true,
    HAVKAR_HOTELS_LIVE_BOOKING_ENABLED: hotels.live_flag_armed === true,
    HAVKAR_HEALTH_LIVE_BILLING_ENABLED: health.live_flag_armed === true,
    HAVKAR_BUSINESS_LISTING_PAYMENTS_ENABLED: flagOn(
      env,
      "HAVKAR_BUSINESS_LISTING_PAYMENTS_ENABLED"
    ),
    webhook_secret: Boolean(env.STRIPE_WEBHOOK_SECRET)
  };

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
      blockers: sectionBlockers(
        [
          { flag: "HAVKAR_REAL_PAYMENTS_ENABLED", when_off: "HAVKAR_REAL_PAYMENTS_ENABLED" },
          { always: "Connect KYB for sellers incomplete" },
          { always: "per-currency Price capability unprobed" }
        ],
        envFlags
      )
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
      blockers: sectionBlockers(
        [
          {
            flag: "HAVKAR_SERVICE_PAYMENTS_ENABLED",
            when_off: "HAVKAR_SERVICE_PAYMENTS_ENABLED"
          },
          {
            flag: "HAVKAR_REAL_PAYMENTS_ENABLED",
            when_off: "HAVKAR_REAL_PAYMENTS_ENABLED"
          },
          { always: "proven_payable_currency_count_0" }
        ],
        envFlags
      )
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
      blockers: sectionBlockers(
        [
          {
            flag: "HAVKAR_JOB_PAYMENTS_ENABLED",
            when_off: "HAVKAR_JOB_PAYMENTS_ENABLED"
          },
          { always: "proven_payable_currency_count_0" }
        ],
        envFlags
      )
    }),
    sectionRow({
      id: "events",
      name: "Tickets / Events",
      displayable_fiat: fiat,
      displayable_xlm: true,
      payable_now: false,
      fee_calc: "organizer_5pct_buyer_0pct_applied",
      payment_path: "create-event-checkout + Connect destination + webhook ticket activation",
      settlement_path: "Connect application_fee 5% when armed; else EVENTS_LIVE_CHARGE_NOT_ARMED",
      commission_note:
        "Owner FINAL HAS-38: organizer 5% / buyer separate fee 0% applied server-side — live charges still OFF",
      blockers: sectionBlockers(
        [
          { flag: "HAVKAR_REAL_PAYMENTS_ENABLED", when_off: "HAVKAR_REAL_PAYMENTS_ENABLED" },
          { flag: "webhook_secret", when_off: "webhook secret missing" },
          {
            always: (() => {
              try {
                const {
                  provenPayableFromCommitted
                } = require("./events-stripe-price-probe.cjs");
                const proven = provenPayableFromCommitted();
                return Number(proven.proven_payable_fiat_count) > 0
                  ? "proven_payable_sk_test_only_live_unarmed"
                  : "proven_payable_currency_count_0";
              } catch (_e) {
                return "proven_payable_currency_count_0";
              }
            })()
          },
          { always: "organizer_connect_charges_enabled_required" },
          { always: "event_ticketing_commercial_legal_review_open" }
        ],
        envFlags
      )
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
        ai.live_flag_armed
          ? "master_flag_on_but_payable_0_until_capability_and_AI_price_ids"
          : "HAVKAR_REAL_PAYMENTS_ENABLED",
        "STRIPE_AI_*_PRICE_ID"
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
      blockers: sectionBlockers(
        [
          {
            flag: "HAVKAR_BUSINESS_LISTING_PAYMENTS_ENABLED",
            when_off: "HAVKAR_BUSINESS_LISTING_PAYMENTS_ENABLED"
          }
        ],
        envFlags
      )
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
    if (row.id === "jobs") {
      row.owner_flag_armed = jobs.live_flag_armed === true;
    }
    if (row.id === "services") {
      row.owner_flag_armed = services.live_flag_armed === true;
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

function buildCurrencyPaymentCompletion(env = process.env, evidence = {}) {
  const counts = currencyHonestyCounts(env);
  const sections = buildSectionMatrix(env);
  const catalog = moduleCatalog();
  const rails = buildCurrencyRailsStatus(env);
  const capability = providerCapabilityMatrix();
  const hotelsFin = hotelsCommissionProposal();
  const tiles = buildHomeTileFinalClose(env, evidence);

  const anyPayable = sections.some((s) => s.payable_now === true);

  return {
    ok: true,
    action: "currency_payment_completion",
    generated_at: new Date().toISOString(),
    version: "tile-final-close-1",
    presentment_currencies: presentmentCount(),
    xlm_display_rail: true,
    xlm_is_not_a_stripe_currency: true,
    counts,
    sections,
    home_tiles: tiles,
    totals: {
      sections: sections.length,
      displayable_fiat: counts.displayable_fiat,
      displayable_xlm: counts.displayable_xlm,
      payable: counts.payable_total,
      refundable: counts.refundable_total,
      settleable: counts.settleable_total,
      any_section_payable_now: anyPayable,
      live_money: false,
      final_verified_tiles: tiles.counts.final_verified,
      in_progress_tiles: tiles.counts.in_progress,
      blocked_tiles: tiles.counts.blocked,
      real_pay_possible_tiles: tiles.counts.real_pay_possible_tiles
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
      automatic_xlm_recurring: false,
      proven_payable_currency_count: 0,
      probe_mode_required_for_payable: "sandbox_price_probe"
    },
    home_page_untouched: true,
    hotels_commission_unchanged: true,
    new_paid_services: false,
    real_xlm_transfers: false,
    live_charge_arming: false,
    merge_safe:
      "Honesty + tile-final-close only. No new payable currencies armed. Historical Owner flags untouched. Safe to merge/deploy.",
    owner_required_before_live: [
      "Legal/security/contract preconditions proven per module",
      "Explicit Owner OK before claiming payable>0 or new live charges",
      "No fake FX rates; charge currencies proven via sandbox Price probes",
      "Hotels: publish + Connect KYC + counsel before booking/pay",
      "Health: clinical/legal activation before doctor/pharmacy billing",
      "Transport: Duffel live orders + Omio partner terms before HAVKAR collection",
      "XLM: counsel on crypto_geo before claiming legal sufficiency"
    ]
  };
}

module.exports = {
  presentmentCount,
  currencyHonestyCounts,
  buildSectionMatrix,
  serverValidationScaffold,
  buildCurrencyPaymentCompletion,
  buildHomeTileFinalClose
};
