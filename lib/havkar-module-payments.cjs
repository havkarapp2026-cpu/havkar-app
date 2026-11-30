/*
 * Gated payment-method catalogs for Ads, Business listing, Hotels, AI.
 * Quotes/display only until Owner arms module live flags.
 * Flights and Trade remain blocked/refused elsewhere.
 */

const {
  PRESENTMENT_COUNT,
  listStripePresentmentCurrencies
} = require("./stripe-supported-currencies-60.cjs");
const { cardPaymentsAllowed } = require("./real-payments.cjs");
const { mainnetCustomerLiveReady } = require("./stellar-mainnet.cjs");
const {
  AI_CREDIT_PACKS,
  BUSINESS_LISTING_PLANS
} = require("./havkar-global-payments.cjs");

const ADS_LIVE_FLAG = "HAVKAR_ADS_BOOST_TEST_ENABLED";
const BUSINESS_LIVE_FLAG = "HAVKAR_BUSINESS_LISTING_PAYMENTS_ENABLED";
const HOTELS_LIVE_FLAG = "HAVKAR_HOTELS_LIVE_BOOKING_ENABLED";
const AI_LIVE_FLAG = "HAVKAR_REAL_PAYMENTS_ENABLED";

function flagOn(env, name) {
  return String((env || process.env)[name] || "") === "true";
}

function stripeCount() {
  return PRESENTMENT_COUNT || listStripePresentmentCurrencies().length;
}

function availability(chargeAllowed) {
  if (chargeAllowed) {
    return {
      status: "available",
      status_label: "Available",
      status_label_it: "Disponibile"
    };
  }
  return {
    status: "not_yet_available",
    status_label: "Not yet available",
    status_label_it: "Non ancora disponibile"
  };
}

function adsPaymentMethods(env = process.env) {
  const testArmed = flagOn(env, ADS_LIVE_FLAG) && String(env.STRIPE_SECRET_KEY || "").startsWith("sk_test_");
  const xlmLive = mainnetCustomerLiveReady(env);
  const adsCheckoutEnv = flagOn(env, "HAVKAR_ADS_CHECKOUT_ENABLED");
  let gates = null;
  try {
    gates = require("./havkar-ads-billing.cjs").readGates(env);
  } catch (_e) {
    gates = null;
  }
  // Proven payable only when Owner FINAL Stripe Live package path is fully armed.
  const stripeChargeNow = Boolean(gates && gates.armed);
  const xlmChargeNow = false;
  const stripeAvail = availability(stripeChargeNow);
  const xlmAvail = availability(xlmChargeNow);
  const provenCount = stripeChargeNow ? 1 : 0;
  return {
    ok: true,
    module: "ads",
    public_live_charging: stripeChargeNow,
    live_flag: ADS_LIVE_FLAG,
    live_flag_armed: testArmed,
    ads_checkout_flag: "HAVKAR_ADS_CHECKOUT_ENABLED",
    ads_checkout_flag_armed: adsCheckoutEnv,
    ads_sales_flag_armed: Boolean(gates && gates.sales_enabled),
    ads_billing_flag_armed: Boolean(gates && gates.billing_enabled),
    price_ids_configured_count: gates ? gates.price_ids_configured_count : 0,
    stripe_presentment_count: stripeCount(),
    displayable_fiat_count: stripeCount(),
    proven_payable_currency_count: provenCount,
    proven_payable_currency_codes: stripeChargeNow ? ["eur"] : [],
    displayable_equals_payable: false,
    xlm_is_not_a_stripe_currency: true,
    italy_tax_uncertain_off: !(gates && gates.automatic_tax_enabled),
    auto_renew_off: !(gates && gates.auto_renew_enabled),
    owner_final_packages: true,
    boost_list_price_eur: 5,
    boost_list_price_is_proposal_only: true,
    methods: [
      {
        id: "stripe",
        label: "Card (Stripe)",
        charge_allowed_now: stripeChargeNow,
        test_mode_prepared: testArmed,
        ...stripeAvail,
        note: stripeChargeNow
          ? "Stripe Live Ads package Checkout armed for EUR Owner FINAL prices."
          : "Stripe Live Ads charges OFF until Price IDs bound and sales+checkout+billing armed. Test boost remains sk_test_-only."
      },
      {
        id: "xlm_mainnet",
        label: "Stellar XLM — Pay with XLM wallet",
        charge_allowed_now: xlmChargeNow,
        catalogued: true,
        mainnet_collection_ready: xlmLive,
        ...xlmAvail,
        note:
          "XLM path is catalogued for Ads; live Ads XLM charge requires separate Owner OK and is not armed by this catalog."
      }
    ],
    gate: {
      message: stripeChargeNow
        ? "Ads Stripe Live EUR package path armed. XLM OFF. Italy Tax OFF while uncertain."
        : "Ads live charging is not armed. displayable ≠ payable. Checkout OFF until Owner FINAL Prices + Ads checkout flags."
    }
  };
}

function businessPaymentMethods(env = process.env) {
  const stripeLive = cardPaymentsAllowed(env) && flagOn(env, BUSINESS_LIVE_FLAG);
  const xlmLive = mainnetCustomerLiveReady(env) && flagOn(env, BUSINESS_LIVE_FLAG);
  return {
    ok: true,
    module: "business",
    public_live_charging: false,
    live_flag: BUSINESS_LIVE_FLAG,
    live_flag_armed: flagOn(env, BUSINESS_LIVE_FLAG),
    stripe_presentment_count: stripeCount(),
    xlm_is_not_a_stripe_currency: true,
    plans: BUSINESS_LISTING_PLANS,
    methods: [
      {
        id: "stripe",
        label: "Card (Stripe)",
        charge_allowed_now: stripeLive,
        ...availability(stripeLive)
      },
      {
        id: "xlm_mainnet",
        label: "Stellar XLM — Pay with XLM wallet",
        charge_allowed_now: xlmLive,
        ...availability(xlmLive),
        note: "One-time prepaid business listing only. No automatic XLM renewals."
      }
    ],
    gate: {
      message: flagOn(env, BUSINESS_LIVE_FLAG)
        ? "Business listing live flag is set; still requires card/XLM arming gates."
        : "Visible quotes allowed; public live business listing charges remain disabled until Owner sets HAVKAR_BUSINESS_LISTING_PAYMENTS_ENABLED=true."
    }
  };
}

function hotelsPaymentMethods(env = process.env) {
  const live = flagOn(env, HOTELS_LIVE_FLAG);
  // Hotel guest charges stay OFF until legal/finance/security + Owner arming
  // of booking RPC + HAVKAR_HOTELS_LIVE_BOOKING_ENABLED. Platform Stripe/XLM
  // arming alone must never make hotels charge_allowed_now true.
  return {
    ok: true,
    module: "hotels",
    public_live_booking: false,
    payable_currency_count: 0,
    live_flag: HOTELS_LIVE_FLAG,
    live_flag_armed: live,
    stripe_presentment_count: stripeCount(),
    xlm_is_not_a_stripe_currency: true,
    xlm_flow: "services",
    HOTELS_LIVE_BOOKING_OFF: true,
    hotel_guest_charges: false,
    methods: [
      {
        id: "stripe",
        label: "Card (Stripe)",
        charge_allowed_now: false,
        display_only: true,
        currency_count: stripeCount(),
        ...availability(false)
      },
      {
        id: "xlm_mainnet",
        label: "Stellar XLM — Pay with XLM wallet",
        charge_allowed_now: false,
        display_only: true,
        currency_count: 1,
        xlm_display: true,
        ...availability(false)
      }
    ],
    gate: {
      code: "HOTELS_LIVE_BOOKING_OFF",
      message: live
        ? "Hotels live flag is set in env, but guest charges remain OFF until accommodation_booking_enabled + legal/finance/security + Owner license are proven."
        : "Hotels payment methods are display-only until Owner sets HAVKAR_HOTELS_LIVE_BOOKING_ENABLED=true after legal/finance/security verification."
    }
  };
}

function aiPaymentMethods(env = process.env) {
  const live = flagOn(env, AI_LIVE_FLAG);
  const stripeLive = cardPaymentsAllowed(env);
  const xlmLive = mainnetCustomerLiveReady(env);
  return {
    ok: true,
    module: "ai",
    public_live_charging: false,
    live_flag: AI_LIVE_FLAG,
    live_flag_armed: live,
    stripe_presentment_count: stripeCount(),
    xlm_is_not_a_stripe_currency: true,
    prepaid_packs: AI_CREDIT_PACKS,
    methods: [
      {
        id: "stripe",
        label: "Card (Stripe prepaid / subscription when configured)",
        charge_allowed_now: stripeLive,
        ...availability(stripeLive),
        note: "Requires STRIPE_AI_*_PRICE_ID and Owner payment flags. Paid image output needs verified entitlement."
      },
      {
        id: "xlm_mainnet",
        label: "Stellar XLM — prepaid ai_credits packs",
        charge_allowed_now: xlmLive,
        ...availability(xlmLive),
        note: "Flow ai_credits only. Automatic XLM renewals are refused."
      }
    ],
    gate: {
      message: live
        ? "Master real-payments flag is on; AI still needs price IDs and entitlement verification."
        : "AI paid plans remain paused for public collection until Owner arms HAVKAR_REAL_PAYMENTS_ENABLED."
    }
  };
}

const HEALTH_LIVE_FLAG = "HAVKAR_HEALTH_LIVE_BILLING_ENABLED";

function healthPaymentMethods(env = process.env) {
  const live = flagOn(env, HEALTH_LIVE_FLAG);
  return {
    ok: true,
    module: "health",
    name: "Doctors / Pharmacies",
    public_live_charging: false,
    payable_currency_count: 0,
    live_flag: HEALTH_LIVE_FLAG,
    live_flag_armed: live,
    stripe_presentment_count: stripeCount(),
    xlm_is_not_a_stripe_currency: true,
    patients_platform_fee: "free",
    charge_allowed_now: false,
    methods: [
      {
        id: "stripe_subscription_proposed",
        label: "Card (proposed doctor/pharmacy subscriptions)",
        charge_allowed_now: false,
        display_only: true,
        currency_count: stripeCount(),
        ...availability(false),
        note: "Catalog pricing only. charge_allowed_now stays false even if the live billing flag is toggled."
      }
    ],
    gate: {
      code: "HEALTH_LIVE_BILLING_OFF",
      message: live
        ? "Health live billing flag is ON, but charge_allowed_now remains false until final Owner clinical/legal activation."
        : "Doctor/pharmacy subscription pricing is display/catalog only until Owner final approval."
    }
  };
}

function transportPaymentMethods(env = process.env) {
  const duffelLive = flagOn(env, "HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED");
  const omio = flagOn(env, "HAVKAR_OMIO_API_ENABLED");
  return {
    ok: true,
    module: "transport",
    name: "Transport (flights / rail / bus / ferry)",
    public_live_charging: false,
    payable_currency_count: 0,
    stripe_presentment_count: stripeCount(),
    xlm_display: true,
    xlm_is_not_a_stripe_currency: true,
    payment_path:
      "Flights: Duffel quote/order gated. Surface modes: Omio affiliate/external checkout — HAVKAR does not collect partner ticket money.",
    settlement_path:
      "Duffel partner settlement when live orders armed; Omio remains external_partner.",
    blockers: [
      "HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED",
      "Duffel live token",
      "HAVKAR_OMIO_API_ENABLED",
      "partner commercial terms"
    ],
    methods: [
      {
        id: "duffel_flights",
        label: "Flights (Duffel)",
        charge_allowed_now: false,
        display_only: true,
        currency_count: stripeCount(),
        ...availability(false),
        note: duffelLive
          ? "Duffel live flag set; HAVKAR still refuses customer money until issuance/recovery verified."
          : "Flights stay blocked_pending_duffel_live for Stripe/XLM collection."
      },
      {
        id: "omio_surface",
        label: "Trains / buses / ferries (Omio)",
        charge_allowed_now: false,
        display_only: true,
        currency_count: 0,
        ...availability(false),
        note: omio
          ? "Omio API flag on; checkout remains external partner (HAVKAR does not charge)."
          : "Omio affiliate links/search only until partner API + Owner terms."
      },
      {
        id: "xlm_mainnet",
        label: "Stellar XLM (flights flow only when Duffel live)",
        charge_allowed_now: false,
        display_only: true,
        currency_count: 1,
        ...availability(false)
      }
    ],
    gate: {
      code: "TRANSPORT_COLLECTION_OFF",
      message:
        "Transport payment methods are display/partner-routed. HAVKAR live collection stays OFF."
    }
  };
}

module.exports = {
  ADS_LIVE_FLAG,
  BUSINESS_LIVE_FLAG,
  HOTELS_LIVE_FLAG,
  HEALTH_LIVE_FLAG,
  adsPaymentMethods,
  businessPaymentMethods,
  hotelsPaymentMethods,
  aiPaymentMethods,
  healthPaymentMethods,
  transportPaymentMethods
};
