"use strict";

/**
 * HAVKAR Events payment-activation + final-completion honesty scaffold (HAS-38).
 * Owner FINAL commission: organizer 5% / buyer separate fee 0% (applied server-side).
 * Platform surface can be technically ready while payable currencies stay 0
 * until Price-probe evidence + Connect + legal closure + Owner money OK.
 * STRIPE_LIVE alone ≠ proven charge. Does NOT invent other tiles' commissions.
 */

const { eventTicketExample } = require("./havkar-fee-examples.cjs");
const { PRESENTMENT_COUNT } = require("./stripe-fiat-currency.cjs");
const {
  eventsCommissionProposal,
  eventsCommissionAppliedNow
} = require("./events-commission-proposal.cjs");
const { eventsPaidPathDecision } = require("./events-organizer-connect.cjs");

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
  const legalReviewOpen = true;
  const provenPayable = 0;
  const pathDecision = eventsPaidPathDecision({
    cardGateAllowed: real && stripeLive,
    organizerConnect: { destination_ready: false },
    provenPayableCurrencyCount: provenPayable,
    legalReviewOpen
  });

  return {
    ok: true,
    action: "events_final_completion",
    version: "events-payment-activation-38",
    generated_at: new Date().toISOString(),
    verdict: "EVENTS_PAYMENT_ACTIVATION_COMMISSION_APPLIED_PAYABLE_UNPROVEN",
    status_mark: "🟡",
    home_tiles_untouched: true,
    fake_public_events_forbidden: true,
    fake_organizers_forbidden: true,
    invented_fees_forbidden: true,
    other_tiles_commissions_unchanged: true,
    commission_percent_unchanged: false,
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
      role: "UI + FX quotes only"
    },
    payable: {
      fiat: 0,
      xlm: 0,
      total: 0,
      proven_payable_currency_count: 0,
      note: "STRIPE_LIVE alone ≠ proven charge. Activate only currencies with Price-probe evidence."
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
      "Platform Live account capabilities must be proven via Stripe Account API (charges/payouts/card_payments). Account snapshot ≠ per-currency Price-probe set.",
    xlm_independent_review: {
      xlm_is_not_stripe_currency: true,
      payable_xlm: 0,
      fake_payable_forbidden: true,
      real_transfers_this_release: false,
      note: "XLM is a separate Stellar rail. No Mainnet test transfer without separate Owner OK."
    },
    legal_review: {
      status: "open",
      counsel_confirmed: false,
      honesty:
        "Commercial/consumer ticketing legal review remains open — not claimed closed."
    },
    platform_features: {
      explore_ui: true,
      filters_sort_map: true,
      event_detail: true,
      multi_step_create: true,
      organizer_dashboard_qr: true,
      organizer_connect_onboard: true,
      ticket_issuance_path: true,
      webhook_ticket_activation: true,
      seat_hold_rpc: true,
      refund_request_only: true,
      osm_map_real_coords_only: true,
      ui_currency_selector: true
    },
    payment_paths: {
      free_ticket_issue: "armed_when_authenticated",
      stripe_checkout: pathDecision.paid_stripe_path,
      xlm: "separate_rail_no_test_transfer_without_Owner_OK",
      refund_execution: "request_table_only_no_auto_stripe_refund",
      settlement: "Connect destination + application_fee 5% when conditions met; else blocked"
    },
    arming_decision: pathDecision,
    blockers: pathDecision.blockers.concat([
      "no_real_money_or_xlm_test_transfer_without_separate_Owner_OK"
    ]),
    owner_next: [
      "Price-probe Stripe charge currencies (sk_test with Owner OK) before claiming payable > 0",
      "Real organizers complete Stripe Connect Express until charges_enabled=true",
      "Counsel close commercial ticketing / consumer rules for target markets",
      "Separate Owner OK before any real money or Mainnet XLM test transfer",
      "Do not treat STRIPE_LIVE flag alone as proven Events charge"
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
      fake_organizers_forbidden: true
    }
  };
}

function eventsPaymentMethods(env) {
  const completion = eventsFinalCompletion(env);
  const commission = eventsCommissionProposal();
  return {
    ok: true,
    action: "events_payment_methods",
    live_charges: false,
    charge_allowed_now: false,
    displayable_fiat: completion.presentment.displayable_fiat,
    displayable_xlm: 1,
    payable_currency_count: 0,
    refundable_currency_count: 0,
    settleable_currency_count: 0,
    methods: [
      {
        id: "stripe_card",
        display_only: true,
        payable_now: false,
        note: "Connect destination + 5% application_fee scaffolded; proven payable currencies = 0; legal open"
      },
      {
        id: "xlm",
        display_only: true,
        payable_now: false,
        note: "Separate Stellar rail; payable_xlm=0; no transfer without Owner OK"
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
      "133 presentment + XLM are displayable. Payable/refundable/settleable stay 0 until proven. Organizer 5% / buyer 0% registered — not live-armed."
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
    blockers: completion.blockers,
    owner_next: completion.owner_next
  };
}

module.exports = {
  eventsFinalCompletion,
  eventsPaymentMethods,
  eventsPaymentActivation
};
