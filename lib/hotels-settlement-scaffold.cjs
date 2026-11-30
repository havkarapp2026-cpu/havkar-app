"use strict";

/**
 * Hotels refund/settlement honesty scaffold.
 * Schema columns exist; live settlement is NOT armed.
 * Commission rates may be applied while charges stay OFF.
 */

const { hotelsCommissionProposal } = require("./hotels-commission-proposal.cjs");

function hotelsSettlementScaffold() {
  const commission = hotelsCommissionProposal();
  return {
    ok: true,
    action: "hotels_settlement_scaffold",
    live_charges: false,
    public_live_booking: false,
    payable_currency_count: 0,
    refund_workflow_armed: false,
    settlement_armed: false,
    refund_status_default: "blocked_until_owner_terms",
    settlement_status_default: "blocked_until_owner_terms",
    hotels_commission_applied: commission.applied === true,
    host_commission_percent: commission.host_commission_percent,
    guest_commission_percent: commission.guest_commission_percent,
    note:
      "Owner-confirmed commission rates are registered for eligible future bookings. Refund/settlement runbook stays blocked until counsel + Owner + PSP clearance. Confirmed booking cancel returns CANCEL_REQUIRES_REFUND_WORKFLOW.",
    owner_next: [
      "Counsel signs liability/refund/VAT blanks in terms.html#accommodation",
      "Owner authorizes refund/settlement runbook",
      "Prove payable PSP currencies (today 0) before any live stay charge"
    ]
  };
}

module.exports = {
  hotelsSettlementScaffold
};
