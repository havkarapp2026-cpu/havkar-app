/*
 * HAVKAR home-tile FINAL close matrix (12 tiles).
 * Honesty: Owner-flag-armed ≠ proven payable currencies.
 * Does not arm live money. Does not change Home tile count/design.
 */

"use strict";

const { realPaymentsEnabled, cardPaymentsAllowed } = require("./real-payments.cjs");
const {
  stellarMainnetLiveCollectionEnabled,
  mainnetCustomerLiveReady
} = require("./stellar-mainnet.cjs");
const { hotelsCommissionProposal } = require("./hotels-commission-proposal.cjs");
const { hotelsPaymentMethods, healthPaymentMethods, adsPaymentMethods, aiPaymentMethods, transportPaymentMethods, businessPaymentMethods } = require("./havkar-module-payments.cjs");
const { jobsPaymentMethods, servicesPaymentMethods } = require("./jobs-services-payments.cjs");
const { PRESENTMENT_COUNT } = require("./stripe-supported-currencies-60.cjs");

const STATUS = Object.freeze({
  FINAL_VERIFIED: "FINAL_VERIFIED",
  IN_PROGRESS: "IN_PROGRESS",
  BLOCKED: "BLOCKED"
});

function flagOn(env, name) {
  return String((env || process.env)[name] || "") === "true";
}

function tileRow(input) {
  return {
    id: input.id,
    name: input.name,
    href: input.href,
    status: input.status,
    status_mark:
      input.status === STATUS.FINAL_VERIFIED
        ? "✅"
        : input.status === STATUS.IN_PROGRESS
          ? "🟡"
          : "🔴",
    completed_features: input.completed_features || [],
    successful_tests: input.successful_tests || [],
    production: input.production || "verified_http_or_api",
    legal: input.legal || "not_proven",
    stripe: input.stripe || "n/a",
    xlm: input.xlm || "n/a",
    real_pay_possible: input.real_pay_possible === true,
    proven_payable_currency_count: input.proven_payable_currency_count || 0,
    owner_flag_armed: input.owner_flag_armed === true,
    blockers: input.blockers || [],
    reopen_only_for: input.reopen_only_for || [
      "real new defect",
      "law change",
      "explicit Owner order"
    ],
    closed: input.status === STATUS.FINAL_VERIFIED
  };
}

/**
 * Build the 12-home-tile close audit from live env + code evidence.
 * proven_payable stays 0 until capability Price probes exist (docs ≠ charge set).
 */
function buildHomeTileFinalClose(env = process.env, evidence = {}) {
  const fiat = PRESENTMENT_COUNT || 133;
  const cards = cardPaymentsAllowed(env);
  const real = realPaymentsEnabled(env);
  const xlmLive = mainnetCustomerLiveReady(env);
  const xlmCollection = stellarMainnetLiveCollectionEnabled(env);
  const hotelsFin = hotelsCommissionProposal();
  const hotels = hotelsPaymentMethods(env);
  const health = healthPaymentMethods(env);
  const ads = adsPaymentMethods(env);
  const ai = aiPaymentMethods(env);
  const transport = transportPaymentMethods(env);
  const jobs = jobsPaymentMethods(env);
  const services = servicesPaymentMethods(env);
  const business = businessPaymentMethods(env);

  const stripeAccountOk = evidence.stripe_account_ok === true;
  const webhookMatch = evidence.webhook_required_events_match === true;
  const capabilityProbedAccepted = Number(evidence.capability_probed_accepted || 0);
  const provenPayable = capabilityProbedAccepted > 0 ? capabilityProbedAccepted : 0;
  let eventsProvenPayable = 0;
  try {
    const {
      provenPayableFromCommitted
    } = require("./events-stripe-price-probe.cjs");
    eventsProvenPayable =
      Number(provenPayableFromCommitted().proven_payable_fiat_count) || 0;
  } catch (_e) {
    eventsProvenPayable = 0;
  }
  // Do not leak Events sk_test probe counts into other tiles' proven fields.
  const otherTilesProven = 0;

  const tiles = [
    tileRow({
      id: "buy-sell",
      name: "Buy & Sell",
      href: "buy-sell.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "marketplace UI",
        "destination charge helpers 2%+3%",
        "Connect Express onboarding path"
      ],
      successful_tests: ["unit marketplace/commission", "prod page HTTP 200"],
      production: "page_live",
      legal: "seller_Connect_KYB_incomplete",
      stripe: cards
        ? "platform_live_flags_on_destination_ready_code"
        : "paused",
      xlm: xlmLive ? "supported_flow_marketplace_direct_split" : "off",
      real_pay_possible: false,
      proven_payable_currency_count: otherTilesProven,
      owner_flag_armed: real && cards,
      blockers: [
        "Connect seller KYB incomplete (charges_enabled false on incomplete accounts)",
        "per-currency Price capability unprobed (payable stays 0)",
        "no new live charge without separate Owner OK"
      ]
    }),
    tileRow({
      id: "jobs",
      name: "Jobs",
      href: "jobs.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "ordinary 30d prepaid plans catalog",
        "corporate Stripe subscription catalog",
        "payment methods gate"
      ],
      successful_tests: ["jobs payment gates unit", "prod jobs_payment_methods"],
      production: "page_live",
      legal: "platform_prepaid_listing_ok_pending_commercial_review",
      stripe: jobs.live_flag_armed
        ? "HAVKAR_JOB_PAYMENTS_ENABLED historically armed"
        : "flag_off",
      xlm: "ordinary_listing_one_time_only_no_auto_renew",
      real_pay_possible: false,
      proven_payable_currency_count: otherTilesProven,
      owner_flag_armed: jobs.live_flag_armed === true,
      blockers: [
        "proven payable currency count = 0 (account snapshot only; 133 unprobed)",
        "do not expand payable claim without Price-probe evidence + Owner OK"
      ]
    }),
    tileRow({
      id: "services",
      name: "Services",
      href: "services.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "provider commission 1000 bps ledger",
        "payment methods gate",
        "idempotent fulfillment scaffold"
      ],
      successful_tests: [
        "services fulfillment idempotent unit",
        "prod services_payment_methods"
      ],
      production: "page_live",
      legal: "provider_Connect_settlement_review_open",
      stripe: services.live_flag_armed
        ? "HAVKAR_SERVICE_PAYMENTS_ENABLED historically armed"
        : "flag_off",
      xlm: xlmLive ? "one_time_services_flow" : "off",
      real_pay_possible: false,
      proven_payable_currency_count: otherTilesProven,
      owner_flag_armed: services.live_flag_armed === true,
      blockers: [
        "proven payable currency count = 0",
        "Connect settlement for providers not fully proven for all sellers"
      ]
    }),
    tileRow({
      id: "wallet",
      name: "Wallet",
      href: "wallet.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "non-custodial Stellar wallet UI",
        "Mainnet ownership verified historically",
        "Horizon verify / anti-dupe intents schema"
      ],
      successful_tests: ["prod wallet HTTP 200", "payment-activation stellar.mainnet_ready"],
      production: "page_live",
      legal: "crypto_geo_enforcement_off_counsel_required",
      stripe: "xlm_is_not_a_stripe_currency",
      xlm: xlmCollection && xlmLive ? "mainnet_customer_live_historically_armed" : "paused",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: xlmLive === true,
      blockers: [
        "crypto_geo enforcement OFF — geoblocking alone ≠ legal sufficiency",
        "no experimental real XLM transfers in this run",
        "XLM refunds need Owner-signed return payment"
      ]
    }),
    tileRow({
      id: "tickets",
      name: "Tickets",
      href: "tickets.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "personal travel free features preserved",
        "Omio affiliate tracked",
        "Duffel adapter (test token)",
        "Travel Plus scaffold €4.99/30d trial (sales OFF)"
      ],
      successful_tests: [
        "prod map-travel-plus-status",
        "external_integrations_status"
      ],
      production: "page_live",
      legal: "partner_terms_incomplete_for_in_app_collection",
      stripe: "Travel Plus price configured; checkout OFF",
      xlm: "not_for_partner_ticket_collection",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: false,
      blockers: [
        "Duffel token_mode=test · live orders OFF",
        "Omio API key missing · contract unverified",
        "Travel Plus sales/checkout OFF until separate Owner OK"
      ]
    }),
    tileRow({
      id: "accommodation",
      name: "Accommodation",
      href: "accommodation.html",
      status: STATUS.FINAL_VERIFIED,
      completed_features: [
        "host registration / reviewer ACTIVE",
        "Host 10% / Guest 0% applied",
        "public live booking OFF by evidence guards",
        "133 presentment display + XLM display-only"
      ],
      successful_tests: [
        "hotels_book → 403 HOTELS_LIVE_BOOKING_OFF",
        "hotels_payment_methods payable=0",
        "hotels finance 10/0 applied"
      ],
      production: "page_live_booking_off",
      legal: "counsel_DSA_DAC7_IT_blanks_keep_publish_pay_off",
      stripe: "guest_charges_false",
      xlm: "charge_allowed_now=false",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: hotels.live_flag_armed === true,
      blockers: [
        "Italy public publish OFF until counsel+KYC",
        "Connect host KYC incomplete",
        "live booking/pay deliberately OFF"
      ]
    }),
    tileRow({
      id: "ads",
      name: "Ads",
      href: "ads.html",
      status: STATUS.FINAL_VERIFIED,
      completed_features: [
        "ads UI",
        "boost catalog €5",
        "production live boost OFF",
        "test boost gated"
      ],
      successful_tests: ["prod ads_payment_methods", "page HTTP 200"],
      production: "page_live_boost_off",
      legal: "boost_off_until_owner_test_or_live_order",
      stripe: "production_live_ads_boost_OFF",
      xlm: xlmLive
        ? "one_time_boost_flag_path_exists_not_claimed_payable"
        : "off",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: ads.live_flag_armed === true,
      blockers: [
        "HAVKAR_ADS_BOOST_TEST_ENABLED off or not sk_test_",
        "no production live ads boost arming without Owner OK"
      ]
    }),
    tileRow({
      id: "delivery",
      name: "Delivery",
      href: "delivery.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "request / active / recent deliveries preserved",
        "driver apply/approve + jobs lifecycle preserved",
        "HAS-44 hub UI + vehicle catalog honesty",
        "waypoints / company apply / gated subscriptions UI",
        "map honesty: truck routing disabled without licensed provider",
        "displayable 133+XLM · payable 0 · paid subs OFF"
      ],
      successful_tests: [
        "prod delivery.html HTTP 200",
        "delivery_global_completion honesty matrix"
      ],
      production: "page_live_global_expansion_in_progress",
      legal: "draft_terms_delivery_logistics_open",
      stripe: "no_delivery_stripe_checkout",
      xlm: "no_armed_delivery_psp_path",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: false,
      blockers: [
        "no Delivery PSP/legal contract for card collection — do not arm",
        "subscription EUR tiers await Owner price approval",
        "truck routing / live telemetry / passenger-hazmat licenses unproven"
      ]
    }),
    tileRow({
      id: "events",
      name: "Events",
      href: "events.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "luxury dark-green explore UI",
        "filters/sort/map real-coords-only",
        "event detail + multi-step create",
        "organizer dashboard + QR/check-in",
        "organizer Stripe Connect onboard + live refresh (shared Express)",
        "Owner FINAL commission organizer 5% / buyer 0% applied",
        "event checkout Connect destination scaffold",
        "webhook ticket activation idempotent scaffold",
        "133+XLM displayable vs payable honesty",
        "sk_test Price-probe path (events_stripe_price_probe)",
        "terms.html#events-ticketing counsel pack",
        "required webhook events present on Live endpoint (superset)",
        "UI presentment currency selector"
      ],
      successful_tests: [
        "webhook processor unit",
        "events-final-completion unit",
        "events-payment-activation unit",
        "events-four-blockers unit",
        "prod payment-activation required_events"
      ],
      production: "page_live",
      legal: "event_ticketing_counsel_pack_prepared_unsigned",
      stripe:
        stripeAccountOk && webhookMatch
          ? eventsProvenPayable > 0
            ? "account+webhook_ready_sk_test_probe_proven_live_unarmed"
            : "account+webhook_ready_payable_currencies_unproven"
          : "account_or_webhook_evidence_incomplete",
      xlm: xlmLive ? "supported_flow_events_payable_xlm_0" : "off",
      real_pay_possible: false,
      proven_payable_currency_count: eventsProvenPayable,
      owner_flag_armed: real && cards,
      blockers: [
        eventsProvenPayable > 0
          ? "sk_test Price-probe proven but live Events charges unarmed"
          : "proven payable currency count = 0 (133 unprobed; STRIPE_LIVE ≠ proven charge)",
        "organizer Connect charges_enabled required for paid settlement (no KYC bypass)",
        "event ticketing counsel blanks unsigned (terms.html#events-ticketing)",
        "no real money or XLM test transfer without separate Owner OK"
      ]
    }),
    tileRow({
      id: "messenger",
      name: "Messenger",
      href: "chat.html",
      status: STATUS.FINAL_VERIFIED,
      completed_features: [
        "messenger chat UI",
        "home tile present (12 tiles preserved)",
        "no payment collection"
      ],
      successful_tests: ["prod chat.html HTTP 200", "home tile count 12"],
      production: "page_live",
      legal: "messaging_no_psp",
      stripe: "n/a",
      xlm: "n/a",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: false,
      blockers: []
    }),
    tileRow({
      id: "havkar-ai",
      name: "HAVKAR AI",
      href: "havkar-ai.html",
      status: STATUS.IN_PROGRESS,
      completed_features: [
        "AI tile + page",
        "prepaid credit pack catalog",
        "entitlement check scaffold"
      ],
      successful_tests: ["prod ai_payment_methods", "page HTTP 200"],
      production: "page_live",
      legal: "paid_ai_requires_owner_price_and_terms",
      stripe: ai.live_flag_armed
        ? "master_flag_on_requires_STRIPE_AI_PRICE_IDs"
        : "paused",
      xlm: "ai_credits_one_time_only_no_recurring",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: ai.live_flag_armed === true,
      blockers: [
        "STRIPE_AI_*_PRICE_ID / entitlement verification before claiming payable",
        "XLM recurring unsupported for AI"
      ]
    }),
    tileRow({
      id: "health",
      name: "Doctors & Pharmacies",
      href: "health.html",
      status: STATUS.FINAL_VERIFIED,
      completed_features: [
        "subscription catalog proposed only",
        "charge_allowed_now hard-false",
        "telehealth voice/video hard-blocked"
      ],
      successful_tests: [
        "health quote → HEALTH_LIVE_BILLING_OFF",
        "prod health_payment_methods"
      ],
      production: "page_live_billing_off",
      legal: "clinical_contract_privacy_licensing_unproven",
      stripe: "billing_OFF",
      xlm: "not_used_for_health_billing",
      real_pay_possible: false,
      proven_payable_currency_count: 0,
      owner_flag_armed: health.live_flag_armed === true,
      blockers: [
        "HAVKAR_HEALTH_LIVE_BILLING_ENABLED off",
        "telehealth clinical/privacy/licensing flags missing",
        "do not arm without final Owner clinical/legal activation"
      ]
    })
  ];

  const closed = tiles.filter((t) => t.closed);
  const inProgress = tiles.filter((t) => t.status === STATUS.IN_PROGRESS);
  const blocked = tiles.filter((t) => t.status === STATUS.BLOCKED);

  return {
    ok: true,
    action: "tile_final_close",
    generated_at: new Date().toISOString(),
    version: "tile-final-close-1",
    home_tile_count: 12,
    home_page_untouched: true,
    hotels_commission: {
      host_percent: hotelsFin.host_commission_percent,
      guest_percent: hotelsFin.guest_commission_percent,
      applied: hotelsFin.applied === true
    },
    evidence: {
      displayable_fiat: fiat,
      displayable_xlm: 1,
      proven_payable_currency_count: otherTilesProven,
      stripe_account_ok: stripeAccountOk,
      webhook_required_events_match: webhookMatch,
      capability_probed_accepted: capabilityProbedAccepted,
      real_payments_enabled: real,
      card_payments_allowed: cards,
      xlm_mainnet_customer_live: xlmLive,
      live_charge_arming_this_change: false,
      new_paid_services: false,
      real_xlm_transfers_this_run: false,
      note:
        "Owner-flag-armed modules are not claimed as proven payable until Price-probe capability evidence exists. Incomplete legal/KYC/PSP modules stay unarmed."
    },
    counts: {
      final_verified: closed.length,
      in_progress: inProgress.length,
      blocked: blocked.length,
      real_pay_possible_tiles: tiles.filter((t) => t.real_pay_possible).length
    },
    tiles,
    transport_note: {
      not_a_home_tile: true,
      status: STATUS.BLOCKED,
      blockers: transport.blockers,
      payable_currency_count: transport.payable_currency_count
    },
    business_listing_note: {
      not_a_home_tile: true,
      live_flag_armed: business.live_flag_armed === true,
      charge_allowed_now: false
    }
  };
}

module.exports = {
  STATUS,
  buildHomeTileFinalClose
};
