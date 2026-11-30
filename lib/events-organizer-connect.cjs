"use strict";

/**
 * Events organizer Stripe Connect helpers.
 * Reuses marketplace_seller_connect_accounts (same Express account as Buy&Sell/Hotels).
 * Does NOT create fake organizers. Does NOT arm live ticket charges.
 */

const {
  calculateEventsCommission
} = require("./events-commission-calc.cjs");

function summarizeOrganizerConnectRow(row) {
  if (!row || !row.stripe_account_id) {
    return {
      has_account: false,
      stripe_account_id: null,
      charges_enabled: false,
      payouts_enabled: false,
      details_submitted: false,
      onboarding_status: null,
      destination_ready: false,
      badges_alone_not_legal_kyc: true
    };
  }
  const charges = row.charges_enabled === true;
  const payouts = row.payouts_enabled === true;
  return {
    has_account: true,
    stripe_account_id: row.stripe_account_id,
    charges_enabled: charges,
    payouts_enabled: payouts,
    details_submitted: row.details_submitted === true,
    onboarding_status: row.onboarding_status || null,
    destination_ready: charges === true,
    badges_alone_not_legal_kyc: true
  };
}

/**
 * Build Checkout Session params for Events destination charge when Connect ready.
 * Caller must still enforce live-payment gates; this is scaffolding only.
 */
function buildEventsDestinationCheckoutParams({
  ticketPriceEur,
  quantity,
  currency,
  connectedAccountId,
  eventTitle,
  eventLocation,
  customerEmail,
  successUrl,
  cancelUrl,
  metadata,
  paymentIntentMetadata
}) {
  const quote = calculateEventsCommission({
    ticketPriceEur,
    quantity
  });
  if (!quote.ok) {
    return { ok: false, error: quote.error, code: quote.code };
  }
  if (!connectedAccountId) {
    return {
      ok: false,
      code: "ORGANIZER_CONNECT_REQUIRED",
      error: "Organizer Stripe Connect with charges_enabled is required for paid Events settlement."
    };
  }

  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const unitCents = Math.round(Number(ticketPriceEur) * 100);
  const feeCents = quote.breakdown.application_fee_cents;

  return {
    ok: true,
    quote,
    sessionParams: {
      mode: "payment",
      customer_email: customerEmail || undefined,
      line_items: [
        {
          quantity: qty,
          price_data: {
            currency: String(currency || "eur").toLowerCase(),
            unit_amount: unitCents,
            product_data: {
              name: eventTitle || "HAVKAR Event Ticket",
              description: eventLocation
                ? `HAVKAR event ticket — ${eventLocation}`
                : "HAVKAR event ticket (organizer 5% platform fee; buyer separate fee 0%)"
            }
          }
        }
      ],
      payment_intent_data: {
        application_fee_amount: feeCents,
        transfer_data: {
          destination: connectedAccountId
        },
        metadata: Object.assign({}, paymentIntentMetadata || {}, {
          havkar_flow: "events",
          organizer_commission_bps: "500",
          buyer_fee_bps: "0",
          connected_account_id: String(connectedAccountId)
        })
      },
      metadata: Object.assign({}, metadata || {}, {
        havkar_flow: "events",
        organizer_commission_bps: "500",
        buyer_fee_bps: "0",
        connected_account_id: String(connectedAccountId)
      }),
      success_url: successUrl,
      cancel_url: cancelUrl
    }
  };
}

function eventsPaidPathDecision({
  cardGateAllowed,
  organizerConnect,
  provenPayableCurrencyCount,
  legalReviewOpen
}) {
  const connectReady =
    organizerConnect && organizerConnect.destination_ready === true;
  const proven = Number(provenPayableCurrencyCount) > 0;
  const blockers = [];
  if (!cardGateAllowed) blockers.push("REAL_PAYMENTS_PAUSED_OR_TEST_ONLY");
  if (!connectReady) blockers.push("ORGANIZER_CONNECT_NOT_CHARGES_ENABLED");
  if (!proven) blockers.push("proven_payable_currency_count_0");
  if (legalReviewOpen !== false) {
    blockers.push("event_ticketing_commercial_legal_review_open");
  }

  const allMet =
    cardGateAllowed === true &&
    connectReady === true &&
    proven === true &&
    legalReviewOpen === false;

  return {
    arm_live_charge: allMet,
    charge_allowed_now: allMet,
    free_ticket_path: "armed_when_authenticated",
    paid_stripe_path: allMet
      ? "armed_destination_connect_5pct"
      : "blocked_until_owner_conditions",
    blockers,
    note:
      "STRIPE_LIVE / REAL_PAYMENTS alone ≠ proven Events charge. Require Connect charges_enabled + proven payable currency + closed legal review + Owner money OK."
  };
}

module.exports = {
  summarizeOrganizerConnectRow,
  buildEventsDestinationCheckoutParams,
  eventsPaidPathDecision
};
