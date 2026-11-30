"use strict";

/**
 * Hotels finance rates — Owner OFFICIALLY confirmed after #305 (2026-11-30):
 * host 10% / guest 0%.
 *
 * applied:true registers server-side finance settings for eligible FUTURE
 * bookings only. It does NOT arm live guest charges, booking RPC, or payable
 * currencies. Live pay stays OFF until legal/security/PSP preconditions proven.
 */

const HOST_COMMISSION_BPS = 1000; // 10%
const GUEST_COMMISSION_BPS = 0;
const OWNER_CONFIRMATION = {
  confirmed: true,
  confirmed_at: "2026-11-30",
  source: "Owner official confirmation after PR #305",
  host_commission_percent: 10,
  guest_commission_percent: 0,
  applies_to: "eligible_future_bookings_only",
  retroactive: false,
  live_charges_still_off: true
};

function hotelsCommissionProposal() {
  return {
    proposal_only: false,
    applied: true,
    owner_confirmation_required: false,
    owner_confirmation: OWNER_CONFIRMATION,
    host_commission_bps: HOST_COMMISSION_BPS,
    guest_commission_bps: GUEST_COMMISSION_BPS,
    host_commission_percent: HOST_COMMISSION_BPS / 100,
    guest_commission_percent: GUEST_COMMISSION_BPS / 100,
    note:
      "Owner-confirmed Hotels rates registered server-side (10% host / 0% guest). Applies only to eligible future bookings when live charges are later armed. Does not enable booking/pay today. VAT/invoicing counsel blanks remain.",
    not_marketplace_2_3:
      "Do not confuse with Buy&Sell buyer 2% + seller 3%. Hotels rates are separate.",
    double_commission_guard:
      "Host commission is taken once from host settlement; guest commission is 0 — never stack marketplace 2%+3% on Hotels stays."
  };
}

function hotelsCommissionAppliedNow() {
  return true;
}

module.exports = {
  HOST_COMMISSION_BPS_PROPOSAL: HOST_COMMISSION_BPS,
  GUEST_COMMISSION_BPS_PROPOSAL: GUEST_COMMISSION_BPS,
  HOST_COMMISSION_BPS,
  GUEST_COMMISSION_BPS,
  OWNER_CONFIRMATION,
  hotelsCommissionProposal,
  hotelsCommissionAppliedNow
};
