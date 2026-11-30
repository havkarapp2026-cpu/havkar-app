"use strict";

/**
 * Transparent Events ticket commission calculator (display / future settlement prep).
 * Uses Owner-confirmed organizer 5% / buyer separate fee 0%.
 * Does NOT create charges. Live Events pay remains gated.
 */

const {
  ORGANIZER_COMMISSION_BPS,
  BUYER_FEE_BPS,
  eventsCommissionAppliedNow
} = require("./events-commission-proposal.cjs");
const { stripeFeeEstimateEur } = require("./havkar-fee-examples.cjs");

function roundCents(euros) {
  return Math.round(Number(euros) * 100) / 100;
}

function eurosToCents(euros) {
  return Math.round(roundCents(euros) * 100);
}

/**
 * @param {object} input
 * @param {number} input.ticketPriceEur - ticket list price (pre-commission)
 * @param {number} [input.quantity]
 * @param {boolean} [input.alreadyCommissioned]
 * @param {string} [input.ticketId]
 */
function calculateEventsCommission(input = {}) {
  const unit = roundCents(Number(input.ticketPriceEur));
  const quantity = Math.max(1, Math.floor(Number(input.quantity) || 1));
  const alreadyCommissioned = input.alreadyCommissioned === true;
  const list = roundCents(unit * quantity);

  if (!Number.isFinite(unit) || unit <= 0) {
    return {
      ok: false,
      code: "INVALID_TICKET_PRICE",
      error: "ticketPriceEur must be a positive number",
      charge_created: false,
      live_charges: false
    };
  }

  if (alreadyCommissioned) {
    return {
      ok: false,
      code: "DOUBLE_COMMISSION_BLOCKED",
      error:
        "This ticket already has Events commission recorded. Double commission is blocked.",
      charge_created: false,
      live_charges: false,
      events_commission_applied: eventsCommissionAppliedNow()
    };
  }

  const organizerCommission = roundCents(list * (ORGANIZER_COMMISSION_BPS / 10000));
  const buyerFee = roundCents(list * (BUYER_FEE_BPS / 10000));
  const buyerPays = roundCents(list + buyerFee);
  const organizerReceives = roundCents(list - organizerCommission);
  const platformCommission = roundCents(organizerCommission + buyerFee);
  const stripeFeeEstimate = stripeFeeEstimateEur(buyerPays);
  const platformNetAfterStripeEstimate = roundCents(
    platformCommission - stripeFeeEstimate
  );

  return {
    ok: true,
    flow: "events_ticket",
    charge_created: false,
    live_charges: false,
    events_commission_applied: eventsCommissionAppliedNow(),
    applies_to: "eligible_future_paid_event_tickets_only",
    ticket_id: input.ticketId || null,
    rates: {
      organizer_commission_bps: ORGANIZER_COMMISSION_BPS,
      buyer_fee_bps: BUYER_FEE_BPS,
      organizer_commission_percent: ORGANIZER_COMMISSION_BPS / 100,
      buyer_separate_fee_percent: BUYER_FEE_BPS / 100
    },
    breakdown: {
      unit_price_eur: unit,
      quantity,
      list_price_eur: list,
      buyer_separate_fee_eur: buyerFee,
      organizer_commission_eur: organizerCommission,
      buyer_pays_eur: buyerPays,
      organizer_receives_eur: organizerReceives,
      platform_commission_eur: platformCommission,
      stripe_psp_fee_estimate_eur: stripeFeeEstimate,
      stripe_psp_fee_note:
        "EU card estimate 1.5% + €0.25 via havkar-fee-examples — not a live Stripe quote; not charged now.",
      platform_net_after_stripe_estimate_eur: platformNetAfterStripeEstimate,
      buyer_pays_cents: eurosToCents(buyerPays),
      application_fee_cents: eurosToCents(platformCommission)
    },
    double_commission_guard: {
      blocked_if_already_commissioned: true,
      never_stack_marketplace_2_3: true,
      buyer_separate_fee_is_zero: BUYER_FEE_BPS === 0
    },
    settlement_note:
      "Calculator only. Live Connect destination charge requires organizer charges_enabled + Owner conditions; payable currencies stay 0 until Price-probe."
  };
}

module.exports = {
  calculateEventsCommission,
  roundCents,
  eurosToCents
};
