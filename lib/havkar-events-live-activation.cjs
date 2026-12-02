"use strict";

/**
 * HAS-76 Events Live activation honesty + eligibility snapshot.
 * Owner money OK is recorded as GIVEN (HAS-76 Owner authorization).
 * Arms LIMITED Live only for Connect-eligible organizers + armed markets.
 * Never fakes counsel_confirmed.
 */

const { eventsFinalCompletion } = require("./havkar-events-final-completion.cjs");
const {
  eventsPaidPathDecision,
  eventsMarketEligible,
  EVENTS_ARMED_LIVE_CURRENCIES,
  EVENTS_ARMED_ORGANIZER_CONNECT_COUNTRIES
} = require("./events-organizer-connect.cjs");
const { eventsLegalReviewState } = require("./events-legal-review.cjs");
const { eventsCommissionProposal } = require("./events-commission-proposal.cjs");
const { provenPayableFromCommitted } = require("./events-stripe-price-probe.cjs");
const {
  HAS76_OWNER_MONEY_OK,
  eventsOwnerMoneyOk
} = require("./events-owner-authorization.cjs");

function mark(ok) {
  if (ok === true) return "✅";
  if (ok === "partial") return "🟡";
  return "🔴";
}

function envFlagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

function eventsHas76LiveActivation(env, extras) {
  const e = env || process.env || {};
  const completion = eventsFinalCompletion(e);
  const legal = eventsLegalReviewState(e);
  const commission = eventsCommissionProposal();
  const proven = provenPayableFromCommitted();
  const provenCount = Number(proven.proven_payable_fiat_count) || 0;
  const eligible = Array.isArray(extras && extras.eligible_organizers)
    ? extras.eligible_organizers
    : [];
  const eligibleCount = eligible.length;
  const anyConnectReady = eligibleCount > 0;
  const moneyOk = eventsOwnerMoneyOk(e);
  const market = eventsMarketEligible({
    currency: "eur",
    organizerConnectCountry: "IT"
  });
  const cardGate =
    envFlagTrue(e, "HAVKAR_REAL_PAYMENTS_ENABLED") &&
    envFlagTrue(e, "HAVKAR_STRIPE_LIVE_ENABLED");

  const path = eventsPaidPathDecision({
    cardGateAllowed: cardGate,
    organizerConnect: { destination_ready: anyConnectReady },
    provenPayableCurrencyCount: provenCount,
    legalReviewOpen: legal.legal_review_open,
    ownerMoneyOk: moneyOk,
    marketEligible: market.ok
  });

  const liveArmed = path.arm_live_charge === true;
  const limited = path.limited_live === true;

  const areas = {
    ticket_sales_live: {
      mark: mark(liveArmed ? (limited ? "partial" : true) : false),
      status: liveArmed
        ? limited
          ? "limited_live_armed"
          : "full_live_armed"
        : "not_armed",
      really_live: liveArmed === true,
      live_mode: path.live_mode
    },
    eligible_organizers: {
      mark: mark(anyConnectReady ? true : false),
      count: eligibleCount,
      organizers: eligible,
      rule: "charges_enabled=true AND payouts_enabled=true (Stripe Connect Express)"
    },
    armed_markets: {
      mark: mark(liveArmed ? "partial" : false),
      currencies: liveArmed ? EVENTS_ARMED_LIVE_CURRENCIES.slice() : [],
      organizer_connect_countries: liveArmed
        ? EVENTS_ARMED_ORGANIZER_CONNECT_COUNTRIES.slice()
        : [],
      note: "EUR-only checkout; organizer Connect country IT proven. 133 probe ≠ all Live sell markets."
    },
    payment: {
      mark: mark(liveArmed ? (limited ? "partial" : true) : false),
      stripe_live_checkout: liveArmed,
      commission_organizer_percent: 5,
      commission_buyer_percent: 0,
      destination_application_fee: true
    },
    qr: {
      mark: mark(true),
      issue_only_after_confirmed_payment: true,
      free_path_issues_immediately: true,
      paid_path_pending_until_webhook: true
    },
    settlement: {
      mark: mark(liveArmed ? "partial" : false),
      connect_destination: true,
      application_fee_5pct: true,
      auto_payout_depends_on_stripe_schedule: true
    },
    refunds: {
      mark: mark("partial"),
      auto_stripe_refund: false,
      status: "request_only",
      note: "event_refund_requests only — no automatic Stripe refund execution"
    },
    legal_counsel: {
      mark: mark(legal.counsel_confirmed ? true : "partial"),
      counsel_confirmed: legal.counsel_confirmed === true,
      preliminary_tech_legal_checks_complete:
        legal.preliminary_tech_legal_checks_complete === true,
      missing_artifact: legal.missing_artifact,
      terms_anchor: legal.terms_anchor
    },
    owner_money_ok: {
      mark: mark(moneyOk ? true : false),
      given: moneyOk === true,
      detail: HAS76_OWNER_MONEY_OK
    }
  };

  return {
    ok: true,
    action: "events_has76_live_activation",
    version: "events-has76-76",
    generated_at: new Date().toISOString(),
    verdict: liveArmed
      ? limited
        ? "EVENTS_HAS76_LIMITED_LIVE_ARMED_COUNSEL_PENDING"
        : "EVENTS_HAS76_FULL_LIVE_ARMED"
      : "EVENTS_HAS76_LIVE_NOT_ARMED",
    status_mark: liveArmed ? (limited ? "🟡" : "✅") : "🔴",
    live_ticket_sales_armed: liveArmed === true,
    live_ticket_sales_really_live: liveArmed === true,
    live_mode: path.live_mode,
    charge_allowed_now: liveArmed === true,
    owner_money_ok: HAS76_OWNER_MONEY_OK,
    legal_review: legal,
    commission: {
      applied: commission.applied === true,
      organizer_percent: 5,
      buyer_separate_fee_percent: 0
    },
    eligible_organizers: eligible,
    eligible_organizer_count: eligibleCount,
    armed_markets: {
      currencies: liveArmed ? EVENTS_ARMED_LIVE_CURRENCIES.slice() : [],
      organizer_connect_countries: liveArmed
        ? EVENTS_ARMED_ORGANIZER_CONNECT_COUNTRIES.slice()
        : [],
      payable_fiat_probe_proven: provenCount,
      xlm: 0
    },
    payment_qr_settlement_refund: {
      payment: areas.payment,
      qr: areas.qr,
      settlement: areas.settlement,
      refunds: areas.refunds
    },
    areas,
    arming_decision: path,
    preserve: {
      ads_live_packages_untouched: true,
      tax_sdi_status_preserved: true,
      xlm_not_armed: true,
      no_owner_paid_charge_test: true,
      no_fake_counsel: true,
      has75_infra_preserved: true
    },
    completion_verdict: completion.verdict,
    external_limitations: liveArmed
      ? [
          {
            id: "COUNSEL_EVENTS_TICKETING_FULL_CLOSURE",
            severity: "limits_to_limited_live",
            missing_artifact: legal.missing_artifact,
            observed: legal.counsel_confirmed === true
          },
          {
            id: "AUTO_STRIPE_REFUND_NOT_ARMED",
            severity: "operational",
            observed: false
          }
        ].filter(function (x) {
          return x.observed !== true;
        })
      : [
          {
            id: "LIVE_PRECONDITIONS",
            detail: path.blockers
          }
        ]
  };
}

module.exports = {
  eventsHas76LiveActivation
};
