"use strict";

/**
 * HAVKAR Events final-completion honesty scaffold.
 * Platform surface can be technically ready while payable currencies stay 0
 * until Price-probe evidence exists. Does NOT invent fees or arm live charges.
 */

const { eventTicketExample } = require("./havkar-fee-examples.cjs");
const { PRESENTMENT_COUNT } = require("./stripe-fiat-currency.cjs");

function envFlagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

function eventsFinalCompletion(env) {
  const e = env || process.env || {};
  const real = envFlagTrue(e, "HAVKAR_REAL_PAYMENTS_ENABLED");
  const stripeLive = envFlagTrue(e, "HAVKAR_STRIPE_LIVE_ENABLED");
  const xlmLive = envFlagTrue(e, "HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION");
  const feeExample = eventTicketExample(20);
  const displayableFiat = Number(PRESENTMENT_COUNT) || 133;

  return {
    ok: true,
    action: "events_final_completion",
    version: "events-final-completion-1",
    generated_at: new Date().toISOString(),
    verdict: "EVENTS_TECHNICALLY_READY_PAYABLE_UNPROVEN",
    status_mark: "🟡",
    home_tiles_untouched: true,
    fake_public_events_forbidden: true,
    invented_fees_forbidden: true,
    commission_percent_unchanged: true,
    havkar_ticket_commission_percent: null,
    application_fee: feeExample.application_fee,
    connect_destination_for_organizer: feeExample.connect === true,
    fee_note:
      "No new HAVKAR ticket commission % invented. Paid tickets settle to HAVKAR Stripe when Owner-enabled; Owner must confirm any platform fee policy before inventing one.",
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
      note: "Owner-flag-armed ≠ proven payable. Activate only currencies with Price-probe evidence."
    },
    refundable: { fiat: 0, xlm: 0, total: 0 },
    settleable: { fiat: 0, xlm: 0, total: 0 },
    live_charges: false,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    owner_flags_observed: {
      HAVKAR_REAL_PAYMENTS_ENABLED: real,
      HAVKAR_STRIPE_LIVE_ENABLED: stripeLive,
      HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: xlmLive
    },
    platform_features: {
      explore_ui: true,
      filters_sort_map: true,
      event_detail: true,
      multi_step_create: true,
      organizer_dashboard_qr: true,
      ticket_issuance_path: true,
      webhook_ticket_activation: true,
      seat_hold_rpc: true,
      refund_request_only: true,
      osm_map_real_coords_only: true
    },
    payment_paths: {
      free_ticket_issue: "armed_when_authenticated",
      stripe_checkout: "gated_by_real_payments_helpers_payable_currencies_unproven",
      xlm: "separate_rail_no_test_transfer_without_Owner_OK",
      refund_execution: "request_table_only_no_auto_stripe_refund",
      settlement: "stripe-ticket-settlement idempotent scaffold"
    },
    blockers: [
      "proven_payable_currency_count_0",
      "event_ticketing_commercial_legal_review_open",
      "no_real_money_or_xlm_test_transfer_without_separate_Owner_OK"
    ],
    owner_next: [
      "Confirm HAVKAR ticket platform fee policy (or keep null) — do not invent %",
      "Price-probe Stripe charge currencies before claiming payable > 0",
      "Separate Owner OK before any real money or Mainnet XLM test transfer",
      "Counsel review for commercial ticketing / consumer rules as needed"
    ],
    security: {
      rls_expected_on: [
        "events",
        "event_tickets",
        "event_seats",
        "event_refund_requests"
      ],
      secrets_in_client_forbidden: true,
      fake_map_pins_forbidden: true
    }
  };
}

function eventsPaymentMethods(env) {
  const completion = eventsFinalCompletion(env);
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
        note: "Checkout path exists; proven payable currencies = 0"
      },
      {
        id: "xlm",
        display_only: true,
        payable_now: false,
        note: "Separate Stellar rail; no transfer without Owner OK"
      },
      {
        id: "free_ticket",
        display_only: false,
        payable_now: false,
        issue_without_psp: true,
        note: "Free tickets issue via server without card charge"
      }
    ],
    havkar_ticket_commission_percent: null,
    application_fee: null,
    blockers: completion.blockers,
    honesty:
      "133 presentment + XLM are displayable. Payable/refundable/settleable stay 0 until proven."
  };
}

module.exports = {
  eventsFinalCompletion,
  eventsPaymentMethods
};
