"use strict";

/**
 * Events ticket finance rates — Owner FINAL confirmation (HAS-38 / after #312):
 * organizer 5% / buyer separate fee 0%.
 *
 * applied:true registers server-side finance settings for eligible FUTURE
 * paid tickets only. It does NOT arm live charges, invent payable currencies,
 * or change other tiles' commissions. Live pay stays OFF until Connect +
 * proven payable + legal/security preconditions + separate Owner OK for money.
 */

const ORGANIZER_COMMISSION_BPS = 500; // 5%
const BUYER_FEE_BPS = 0; // 0% separate buyer fee
const OWNER_CONFIRMATION = {
  confirmed: true,
  confirmed_at: "2026-11-30",
  source: "Owner FINAL confirmation HAS-38 after PR #312",
  organizer_commission_percent: 5,
  buyer_separate_fee_percent: 0,
  applies_to: "eligible_future_paid_event_tickets_only",
  retroactive: false,
  live_charges_still_off: true
};

function eventsCommissionProposal() {
  return {
    proposal_only: false,
    applied: true,
    owner_confirmation_required: false,
    owner_confirmation: OWNER_CONFIRMATION,
    organizer_commission_bps: ORGANIZER_COMMISSION_BPS,
    buyer_fee_bps: BUYER_FEE_BPS,
    organizer_commission_percent: ORGANIZER_COMMISSION_BPS / 100,
    buyer_separate_fee_percent: BUYER_FEE_BPS / 100,
    note:
      "Owner-confirmed Events rates registered server-side (organizer 5% / buyer separate fee 0%). Applies only to eligible future paid tickets when live charges are later armed with organizer Connect. Does not enable live pay today. Does not change Hotels/Marketplace/Services commissions.",
    not_marketplace_2_3:
      "Do not confuse with Buy&Sell buyer 2% + seller 3%. Events rates are separate.",
    not_hotels_10_0:
      "Do not confuse with Hotels host 10% / guest 0%. Events rates are separate.",
    double_commission_guard:
      "Organizer commission is taken once via application_fee on Connect destination; buyer separate fee is 0 — never stack marketplace 2%+3% on Events tickets."
  };
}

function eventsCommissionAppliedNow() {
  return true;
}

module.exports = {
  ORGANIZER_COMMISSION_BPS,
  BUYER_FEE_BPS,
  OWNER_CONFIRMATION,
  eventsCommissionProposal,
  eventsCommissionAppliedNow
};
