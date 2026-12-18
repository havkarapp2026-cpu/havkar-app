/*
 * Tickets sales readiness. Never exposes secrets.
 * Live customer sales stay off unless every legal/financial/ops gate is true.
 */
const { classifyDuffelAccessToken, duffelLiveOrdersReady } = require("./duffel-live-ready.cjs");
const { omioConfigured } = require("./omio-adapter.cjs");

function flagTrue(env, name) {
  return String(env[name] || "").trim() === "true";
}

function buildTicketsSalesReadiness(env = process.env) {
  const duffel = classifyDuffelAccessToken(env);
  const omio = omioConfigured(env);
  const settlementVerified = flagTrue(env, "HAVKAR_DUFFEL_SETTLEMENT_VERIFIED");
  const kycVerified = flagTrue(env, "HAVKAR_DUFFEL_KYC_VERIFIED");
  const salesArmed = flagTrue(env, "HAVKAR_TICKETS_LIVE_SALES_ENABLED");
  const emergencyStop = flagTrue(env, "HAVKAR_TICKETS_SALES_EMERGENCY_STOP");
  const liveOrders = duffelLiveOrdersReady(env);
  const customerSalesPossible =
    liveOrders === true &&
    duffel.mode === "live" &&
    settlementVerified === true &&
    kycVerified === true &&
    salesArmed === true &&
    emergencyStop !== true;

  const blockers = [];
  if (duffel.mode !== "live") {
    blockers.push("Production Duffel token is not a live token.");
  }
  if (!flagTrue(env, "HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED")) {
    blockers.push("HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED is not true.");
  }
  if (!settlementVerified) {
    blockers.push("HAVKAR_DUFFEL_SETTLEMENT_VERIFIED is not true.");
  }
  if (!kycVerified) {
    blockers.push("HAVKAR_DUFFEL_KYC_VERIFIED is not true.");
  }
  if (!salesArmed) {
    blockers.push("HAVKAR_TICKETS_LIVE_SALES_ENABLED is not true.");
  }
  if (emergencyStop) {
    blockers.push("HAVKAR_TICKETS_SALES_EMERGENCY_STOP is true.");
  }
  if (!omio.live_search) {
    blockers.push(omio.reason || "Omio in-app search is not live.");
  }

  return {
    ok: true,
    action: "tickets_sales_readiness",
    customer_sales_possible: customerSalesPossible,
    emergency_stop: emergencyStop,
    duffel: {
      token_mode: duffel.mode,
      live_orders_possible: duffel.live_orders_possible === true,
      live_token: duffel.mode === "live"
    },
    omio: {
      live_search: omio.live_search === true,
      live_booking: omio.live_booking === true,
      affiliate_tracked: omio.affiliate_tracked === true,
      credential_present: omio.credential_present === true
    },
    gates: {
      HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED: flagTrue(env, "HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED"),
      HAVKAR_DUFFEL_SETTLEMENT_VERIFIED: settlementVerified,
      HAVKAR_DUFFEL_KYC_VERIFIED: kycVerified,
      HAVKAR_TICKETS_LIVE_SALES_ENABLED: salesArmed,
      HAVKAR_TICKETS_SALES_EMERGENCY_STOP: emergencyStop
    },
    counts: {
      displayable_fiat: 133,
      displayable_xlm: 1,
      payable_tickets: 0,
      refundable_tickets: 0,
      settleable_tickets: 0
    },
    xlm: {
      independent_crypto_rail: true,
      tickets_payment_enabled: false,
      note: "XLM remains a separate Stellar rail. Tickets XLM payment stays off until security, settlement, order match, refund, and legal checks pass."
    },
    blockers: blockers,
    stack: {
      search: true,
      offer_revalidation: true,
      passenger_data: true,
      pay_first_checkout: true,
      issuance: true,
      order_ledger: true,
      webhooks: true,
      change_cancel_refund: true,
      fraud_device_headers: true,
      live_sales_armed: customerSalesPossible
    },
    honesty: {
      duns_alone_is_not_live_approval: true,
      never_claim_live_sales_while_test_token: true,
      never_invent_fares: true
    }
  };
}

module.exports = {
  buildTicketsSalesReadiness
};
