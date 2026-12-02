"use strict";

/**
 * HAVKAR Events payment-activation + four-blockers honesty (after #313).
 * Owner FINAL commission: organizer 5% / buyer separate fee 0% (applied server-side).
 * Price-probe (sk_test) may prove payable fiat currencies; live arming still requires
 * Connect charges_enabled + counsel closed + Owner money OK.
 * STRIPE_LIVE alone ≠ proven charge. Does NOT invent other tiles' commissions.
 */

const { eventTicketExample } = require("./havkar-fee-examples.cjs");
const { PRESENTMENT_COUNT } = require("./stripe-fiat-currency.cjs");
const {
  eventsCommissionProposal,
  eventsCommissionAppliedNow
} = require("./events-commission-proposal.cjs");
const { eventsPaidPathDecision } = require("./events-organizer-connect.cjs");
const {
  provenPayableFromCommitted
} = require("./events-stripe-price-probe.cjs");
const { eventsLegalReviewState } = require("./events-legal-review.cjs");
const {
  eventsOwnerMoneyOk,
  HAS76_OWNER_MONEY_OK
} = require("./events-owner-authorization.cjs");

function envFlagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

function eventsFinalCompletion(env) {
  const e = env || process.env || {};
  const real = envFlagTrue(e, "HAVKAR_REAL_PAYMENTS_ENABLED");
  const stripeLive = envFlagTrue(e, "HAVKAR_STRIPE_LIVE_ENABLED");
  const xlmLive = envFlagTrue(e, "HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION");
  const feeExample = eventTicketExample(20);
  const commission = eventsCommissionProposal();
  const displayableFiat = Number(PRESENTMENT_COUNT) || 133;
  const legal = eventsLegalReviewState(e);
  const legalReviewOpen = legal.legal_review_open;
  const moneyOk = eventsOwnerMoneyOk(e);
  const proven = provenPayableFromCommitted();
  const provenPayable = Number(proven.proven_payable_fiat_count) || 0;
  // Snapshot without a specific organizer stays destination_ready=false.
  const pathDecision = eventsPaidPathDecision({
    cardGateAllowed: real && stripeLive,
    organizerConnect: { destination_ready: false },
    provenPayableCurrencyCount: provenPayable,
    legalReviewOpen,
    ownerMoneyOk: moneyOk,
    marketEligible: true
  });

  const verdict =
    provenPayable > 0
      ? "EVENTS_PRICE_PROBE_PROVEN_HAS76_CONDITIONAL"
      : "EVENTS_PAYMENT_ACTIVATION_COMMISSION_APPLIED_PAYABLE_UNPROVEN";

  return {
    ok: true,
    action: "events_final_completion",
    version: "events-has76-76",
    generated_at: new Date().toISOString(),
    verdict,
    status_mark: "🟡",
    home_tiles_untouched: true,
    fake_public_events_forbidden: true,
    fake_organizers_forbidden: true,
    invented_fees_forbidden: true,
    other_tiles_commissions_unchanged: true,
    commission_percent_unchanged: false,
    kyc_bypass_forbidden: true,
    has75_live_ticket_sales_armed: false,
    has76_owner_money_ok: moneyOk === true,
    has76_owner_money_ok_detail: HAS76_OWNER_MONEY_OK,
    commission: {
      applied: eventsCommissionAppliedNow(),
      organizer_percent: commission.organizer_commission_percent,
      buyer_separate_fee_percent: commission.buyer_separate_fee_percent,
      organizer_bps: commission.organizer_commission_bps,
      buyer_bps: commission.buyer_fee_bps,
      owner_confirmation: commission.owner_confirmation,
      note: commission.note
    },
    havkar_ticket_commission_percent: commission.organizer_commission_percent,
    buyer_separate_fee_percent: commission.buyer_separate_fee_percent,
    application_fee: feeExample.application_fee,
    connect_destination_for_organizer: true,
    fee_note:
      "Owner FINAL: organizer 5% via Connect application_fee; buyer separate fee 0%. Not marketplace 2+3, not Hotels 10/0.",
    presentment: {
      displayable_fiat: displayableFiat,
      displayable_xlm: 1,
      displayable_total: displayableFiat + 1,
      role: "UI + FX quotes only — displayable ≠ payable"
    },
    payable: {
      fiat: provenPayable,
      xlm: 0,
      total: provenPayable,
      proven_payable_currency_count: provenPayable,
      proven_payable_currency_codes: proven.proven_payable_currency_codes,
      probe_committed: proven.probe_committed === true,
      probe_generated_at: proven.probe_generated_at,
      note:
        provenPayable > 0
          ? "Proven via committed sk_test Price-probe. Live arming still gated."
          : "STRIPE_LIVE alone ≠ proven charge. Activate only currencies with Price-probe evidence."
    },
    refundable: { fiat: 0, xlm: 0, total: 0 },
    settleable: { fiat: 0, xlm: 0, total: 0 },
    live_charges: false,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    real_money_test_transfer_this_release: false,
    new_paid_contracts: false,
    owner_flags_observed: {
      HAVKAR_REAL_PAYMENTS_ENABLED: real,
      HAVKAR_STRIPE_LIVE_ENABLED: stripeLive,
      HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: xlmLive
    },
    stripe_live_capability_note:
      "Platform Live account capabilities must be proven via Stripe Account API (charges/payouts/card_payments). Per-currency set requires sk_test Price-probe snapshot.",
    xlm_independent_review: {
      xlm_is_not_stripe_currency: true,
      payable_xlm: 0,
      fake_payable_forbidden: true,
      real_transfers_this_release: false,
      note: "XLM is a separate Stellar rail. No Mainnet test transfer without separate Owner OK."
    },
    legal_review: legal,
    platform_features: {
      explore_ui: true,
      filters_sort_map_calendar: true,
      event_detail: true,
      multi_step_create: true,
      event_edit_and_soft_cancel: true,
      organizer_dashboard_qr: true,
      organizer_connect_onboard: true,
      organizer_connect_live_refresh: true,
      organizer_finance_export: true,
      event_staff_acl: true,
      ticket_types_independent_capacity: true,
      ticket_issuance_path: true,
      webhook_ticket_activation: true,
      seat_hold_rpc: true,
      refund_request_only: true,
      osm_map_real_coords_only: true,
      ui_currency_selector: true,
      stripe_price_probe_sk_test: true,
      secure_qr_payload: true
    },
    payment_paths: {
      free_ticket_issue: "armed_when_authenticated",
      stripe_checkout: pathDecision.paid_stripe_path,
      xlm: "separate_rail_no_test_transfer_without_Owner_OK",
      refund_execution: "request_table_only_no_auto_stripe_refund",
      settlement:
        "Connect destination + application_fee 5% when conditions met; else blocked"
    },
    arming_decision: pathDecision,
    blockers: pathDecision.blockers.concat(
      moneyOk
        ? ["xlm_mainnet_still_requires_separate_ok"]
        : ["no_real_money_or_xlm_test_transfer_without_separate_Owner_OK"]
    ),
    owner_next: [
      provenPayable > 0
        ? "Price-probe sk_test snapshot present — Live sell still per-organizer + market gated"
        : "Run events_stripe_price_probe with sk_test_ + confirm phrase; commit accepted snapshot",
      "Organizers complete Stripe Connect Express until charges_enabled+payouts_enabled (no KYC bypass)",
      legal.missing_artifact ||
        "Counsel sign terms.html#events-ticketing blanks (consumer/refund/tax/ticketing)",
      "HAS-76 Owner money OK already given for conditional Live — do not re-request",
      "XLM Mainnet still requires separate Owner OK (not granted in HAS-76)"
    ],
    security: {
      rls_expected_on: [
        "events",
        "event_tickets",
        "event_seats",
        "event_refund_requests"
      ],
      secrets_in_client_forbidden: true,
      fake_map_pins_forbidden: true,
      fake_organizers_forbidden: true,
      kyc_bypass_forbidden: true
    }
  };
}

function eventsPaymentMethods(env) {
  const completion = eventsFinalCompletion(env);
  const commission = eventsCommissionProposal();
  const proven = Number(completion.payable.proven_payable_currency_count) || 0;
  const moneyOk = eventsOwnerMoneyOk(env);
  return {
    ok: true,
    action: "events_payment_methods",
    live_charges: false,
    // Catalog honesty: charge_allowed_now is per-organizer at checkout, not global.
    charge_allowed_now: false,
    has76_owner_money_ok: moneyOk === true,
    live_mode_policy: "limited_per_eligible_organizer_eur",
    displayable_fiat: completion.presentment.displayable_fiat,
    displayable_xlm: 1,
    payable_currency_count: proven,
    refundable_currency_count: 0,
    settleable_currency_count: 0,
    proven_payable_currency_codes: completion.payable.proven_payable_currency_codes,
    armed_live_currencies: ["eur"],
    methods: [
      {
        id: "stripe_card",
        display_only: proven === 0,
        payable_now: false,
        proven_capability_count: proven,
        note:
          proven > 0
            ? "sk_test Price-probe proven for " +
              proven +
              " fiat codes; HAS-76 limited Live only for Connect-eligible organizers in EUR (counsel full closure still pending)"
            : "Connect destination + 5% application_fee scaffolded; proven payable currencies = 0; legal open"
      },
      {
        id: "xlm",
        display_only: true,
        payable_now: false,
        note: "Separate Stellar rail; payable_xlm=0; HAS-76 does not grant XLM Mainnet OK"
      },
      {
        id: "free_ticket",
        display_only: false,
        payable_now: false,
        issue_without_psp: true,
        note: "Free tickets issue via server without card charge (armed when authenticated)"
      }
    ],
    havkar_ticket_commission_percent: commission.organizer_commission_percent,
    buyer_separate_fee_percent: commission.buyer_separate_fee_percent,
    application_fee_percent: commission.organizer_commission_percent,
    application_fee: null,
    commission_applied: true,
    blockers: completion.blockers,
    honesty:
      "HAS-76: Owner money OK given. Limited Live sell = Connect charges_enabled+payouts_enabled organizers + EUR only. Counsel artifact still required for FULL closure. XLM=0. Refunds request-only."
  };
}

function eventsPaymentActivation(env) {
  const completion = eventsFinalCompletion(env);
  const commission = eventsCommissionProposal();
  return {
    ok: true,
    action: "events_payment_activation",
    version: completion.version,
    generated_at: completion.generated_at,
    verdict: completion.verdict,
    status_mark: completion.status_mark,
    commission,
    presentment: completion.presentment,
    payable: completion.payable,
    refundable: completion.refundable,
    settleable: completion.settleable,
    xlm_independent_review: completion.xlm_independent_review,
    legal_review: completion.legal_review,
    arming_decision: completion.arming_decision,
    payment_paths: completion.payment_paths,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    real_money_test_transfer_this_release: false,
    new_paid_contracts: false,
    home_tiles_untouched: true,
    other_tiles_commissions_unchanged: true,
    kyc_bypass_forbidden: true,
    blockers: completion.blockers,
    owner_next: completion.owner_next
  };
}

module.exports = {
  eventsFinalCompletion,
  eventsPaymentMethods,
  eventsPaymentActivation
};
