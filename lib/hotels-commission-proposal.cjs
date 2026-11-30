"use strict";

/**
 * Hotels finance PROPOSAL only — NOT applied to live charges.
 * Owner asked: 10% host commission / 0% guest commission.
 * Must remain applied:false until explicit Owner OK after counsel.
 */

const HOST_COMMISSION_BPS_PROPOSAL = 1000; // 10%
const GUEST_COMMISSION_BPS_PROPOSAL = 0;

function hotelsCommissionProposal() {
  return {
    proposal_only: true,
    applied: false,
    owner_confirmation_required: true,
    host_commission_bps: HOST_COMMISSION_BPS_PROPOSAL,
    guest_commission_bps: GUEST_COMMISSION_BPS_PROPOSAL,
    host_commission_percent: HOST_COMMISSION_BPS_PROPOSAL / 100,
    guest_commission_percent: GUEST_COMMISSION_BPS_PROPOSAL / 100,
    note:
      "Finance proposal for Owner review. Not encoded into live checkout/settlement until explicit Owner OK + counsel on VAT/liability/refund.",
    not_marketplace_2_3:
      "Do not confuse with Buy&Sell buyer 2% + seller 3%. Hotels proposal is separate."
  };
}

function hotelsCommissionAppliedNow() {
  return false;
}

module.exports = {
  HOST_COMMISSION_BPS_PROPOSAL,
  GUEST_COMMISSION_BPS_PROPOSAL,
  hotelsCommissionProposal,
  hotelsCommissionAppliedNow
};
