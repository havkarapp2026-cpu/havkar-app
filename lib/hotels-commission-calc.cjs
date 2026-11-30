"use strict";

/**
 * Transparent Hotels commission calculator (display / future settlement prep).
 * Uses Owner-confirmed 10% host / 0% guest rates.
 * Does NOT create charges. Live booking/pay remain OFF.
 */

const {
  HOST_COMMISSION_BPS,
  GUEST_COMMISSION_BPS,
  hotelsCommissionAppliedNow
} = require("./hotels-commission-proposal.cjs");
const { stripeFeeEstimateEur } = require("./havkar-fee-examples.cjs");

function roundCents(euros) {
  return Math.round(Number(euros) * 100) / 100;
}

function eurosToCents(euros) {
  return Math.round(roundCents(euros) * 100);
}

/**
 * @param {object} input
 * @param {number} input.listPriceEur - stay list price (pre-commission)
 * @param {number} [input.taxEur] - disclosed lodging tax (pass-through; not commission)
 * @param {boolean} [input.alreadyCommissioned] - if true, refuse second commission
 * @param {string} [input.bookingId] - optional future booking id for audit
 */
function calculateHotelsCommission(input = {}) {
  const list = roundCents(Number(input.listPriceEur));
  const tax = roundCents(Number(input.taxEur) || 0);
  const alreadyCommissioned = input.alreadyCommissioned === true;

  if (!Number.isFinite(list) || list <= 0) {
    return {
      ok: false,
      code: "INVALID_LIST_PRICE",
      error: "listPriceEur must be a positive number",
      charge_created: false,
      live_charges: false
    };
  }

  if (alreadyCommissioned) {
    return {
      ok: false,
      code: "DOUBLE_COMMISSION_BLOCKED",
      error:
        "This stay already has Hotels commission recorded. Double commission is blocked.",
      charge_created: false,
      live_charges: false,
      hotels_commission_applied: hotelsCommissionAppliedNow()
    };
  }

  const hostCommission = roundCents(list * (HOST_COMMISSION_BPS / 10000));
  const guestCommission = roundCents(list * (GUEST_COMMISSION_BPS / 10000));
  const guestPays = roundCents(list + guestCommission + tax);
  const hostReceives = roundCents(list - hostCommission);
  const platformCommission = roundCents(hostCommission + guestCommission);
  const stripeFeeEstimate = stripeFeeEstimateEur(guestPays);
  const platformNetAfterStripeEstimate = roundCents(
    platformCommission - stripeFeeEstimate
  );

  return {
    ok: true,
    flow: "hotels_direct",
    charge_created: false,
    live_charges: false,
    hotels_commission_applied: hotelsCommissionAppliedNow(),
    applies_to: "eligible_future_bookings_only",
    booking_id: input.bookingId || null,
    rates: {
      host_commission_bps: HOST_COMMISSION_BPS,
      guest_commission_bps: GUEST_COMMISSION_BPS,
      host_commission_percent: HOST_COMMISSION_BPS / 100,
      guest_commission_percent: GUEST_COMMISSION_BPS / 100
    },
    breakdown: {
      list_price_eur: list,
      tax_eur: tax,
      tax_note: "Pass-through lodging/tourist tax when disclosed — not platform commission.",
      guest_commission_eur: guestCommission,
      host_commission_eur: hostCommission,
      guest_pays_eur: guestPays,
      host_receives_eur: hostReceives,
      platform_commission_eur: platformCommission,
      stripe_psp_fee_estimate_eur: stripeFeeEstimate,
      stripe_psp_fee_note:
        "EU card estimate 1.5% + €0.25 via havkar-fee-examples — not a live Stripe quote; not charged now.",
      platform_net_after_stripe_estimate_eur: platformNetAfterStripeEstimate,
      guest_pays_cents: eurosToCents(guestPays),
      application_fee_cents: eurosToCents(platformCommission)
    },
    double_commission_guard: {
      blocked_if_already_commissioned: true,
      never_stack_marketplace_2_3: true,
      guest_commission_is_zero: GUEST_COMMISSION_BPS === 0
    },
    settlement_note:
      "Calculator only. Settlement/refund columns exist; live Connect destination charge not armed for Hotels."
  };
}

module.exports = {
  calculateHotelsCommission,
  roundCents,
  eurosToCents
};
