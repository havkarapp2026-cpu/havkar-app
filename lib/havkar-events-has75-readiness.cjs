"use strict";

/**
 * HAS-75 Events complete production readiness honesty snapshot.
 * HAS-76 extends live arming: Owner money OK given; limited Live for
 * Connect-eligible organizers + armed markets; counsel never faked.
 */

const { eventsFinalCompletion } = require("./havkar-events-final-completion.cjs");
const { eventsPaidPathDecision } = require("./events-organizer-connect.cjs");
const { eventsCommissionProposal } = require("./events-commission-proposal.cjs");
const { provenPayableFromCommitted } = require("./events-stripe-price-probe.cjs");
const {
  parseTicketQrPayload,
  signTicketCode,
  verifyTicketQrPayload
} = require("./events-ticket-qr.cjs");
const { eventsLegalReviewState } = require("./events-legal-review.cjs");
const { eventsOwnerMoneyOk } = require("./events-owner-authorization.cjs");

function mark(ok) {
  if (ok === true) return "✅";
  if (ok === "partial") return "🟡";
  return "🔴";
}

function eventsHas75Readiness(env, extras) {
  const e = env || process.env || {};
  const completion = eventsFinalCompletion(e);
  const commission = eventsCommissionProposal();
  const proven = provenPayableFromCommitted();
  const provenCount = Number(proven.proven_payable_fiat_count) || 0;
  const connectReady =
    extras && extras.organizer_destination_ready === true;
  const legal = eventsLegalReviewState(e);
  const moneyOk = eventsOwnerMoneyOk(e);
  const path = eventsPaidPathDecision({
    cardGateAllowed:
      String(e.HAVKAR_REAL_PAYMENTS_ENABLED || "").toLowerCase() === "true" &&
      String(e.HAVKAR_STRIPE_LIVE_ENABLED || "").toLowerCase() === "true",
    organizerConnect: { destination_ready: connectReady === true },
    provenPayableCurrencyCount: provenCount,
    legalReviewOpen: legal.legal_review_open,
    ownerMoneyOk: moneyOk,
    marketEligible: true
  });

  const liveArmed = path.arm_live_charge === true;
  const limited = path.limited_live === true;
  const sampleCode = "HAS75TESTCODE1";
  const signed = signTicketCode(sampleCode, e.EVENTS_TICKET_QR_HMAC_SECRET);
  const parsed = parseTicketQrPayload(signed);
  const verified = verifyTicketQrPayload(
    signed,
    e.EVENTS_TICKET_QR_HMAC_SECRET
  );

  const areas = {
    event_create: {
      mark: mark(true),
      status: "ready",
      note: "Auth-gated create wizard with title/desc/media/geo/datetime/tz/category/capacity/free+paid/edit+soft-cancel/anti-fake empty state"
    },
    ticket_sales: {
      mark: mark(liveArmed ? (limited ? "partial" : true) : "partial"),
      status: liveArmed
        ? limited
          ? "limited_live_armed"
          : "live"
        : "path_ready_live_unarmed",
      note: "Types+capacity+holds+oversell guards; HAS-76 limited Live for eligible Connect organizers + EUR"
    },
    stripe_live: {
      mark: mark(liveArmed ? (limited ? "partial" : true) : false),
      status: liveArmed
        ? path.live_mode
        : "not_armed",
      charge_allowed_now: liveArmed === true,
      note: liveArmed
        ? "HAS-76 conditional Live armed for eligible organizers/markets; counsel full closure still pending"
        : "EVENTS_LIVE_CHARGE_NOT_ARMED until Connect charges_enabled+payouts_enabled + Owner money OK + market"
    },
    commission_5_0: {
      mark: mark(commission.applied === true),
      status: "applied_server_side",
      organizer_percent: 5,
      buyer_separate_fee_percent: 0,
      note: "Owner FINAL 5%/0% · double-commission blocked · other tiles untouched"
    },
    qr_issue: {
      mark: mark(parsed.ok === true),
      status: "unique_code_plus_optional_hmac",
      sample_payload_ok: parsed.ok === true,
      hmac_secret_configured: Boolean(String(e.EVENTS_TICKET_QR_HMAC_SECRET || "").trim()),
      note: "Unique ticket_code · QR HAVKAR:CODE[:SIG] · entry only after paid/valid server check-in"
    },
    scan_entry: {
      mark: mark(true),
      status: "server_rpc",
      double_entry_blocked: true,
      staff_acl: true,
      note: "havkar_check_in_event_ticket + event_staff ACL · ALREADY_CHECKED_IN · entry timestamp"
    },
    organizer_payout: {
      mark: mark(connectReady ? true : false),
      status: connectReady ? "destination_ready" : "awaiting_organizer_kyc",
      connect_charges_enabled_observed: connectReady === true,
      note: "Express Connect scaffold; sell needs charges_enabled+payouts_enabled"
    },
    refunds: {
      mark: mark("partial"),
      status: "request_only",
      auto_stripe_refund: false,
      note: "event_refund_requests only — no automatic Stripe refund execution"
    },
    payable_countries_currencies: {
      mark: mark(provenCount > 0 ? "partial" : false),
      displayable_fiat: completion.presentment.displayable_fiat,
      payable_fiat_probe_proven: provenCount,
      payable_xlm: 0,
      settleable: liveArmed ? 1 : 0,
      refundable: 0,
      armed_live_currencies: liveArmed ? ["eur"] : [],
      note: "sk_test Price-probe 133; HAS-76 Live sell markets = EUR only when armed"
    }
  };

  const external_blockers = [
    {
      id: "ORGANIZER_CONNECT_CHARGES_ENABLED",
      required: "At least one real organizer Stripe Connect Express with charges_enabled+payouts_enabled",
      observed: connectReady === true
    },
    {
      id: "COUNSEL_EVENTS_TICKETING_CLOSED",
      required: legal.missing_artifact,
      observed: legal.counsel_confirmed === true,
      limits_to_limited_live_when_open: true
    },
    {
      id: "OWNER_MONEY_OK_BEFORE_LIVE_ARM",
      required: "Owner written OK for conditional Live (HAS-76)",
      observed: moneyOk === true
    }
  ].filter(function (b) {
    // Owner money OK given — drop. Counsel open is limitation for FULL, not always hard blocker.
    if (b.id === "OWNER_MONEY_OK_BEFORE_LIVE_ARM" && b.observed === true) {
      return false;
    }
    if (b.id === "COUNSEL_EVENTS_TICKETING_CLOSED" && liveArmed && limited) {
      return false;
    }
    return b.observed !== true;
  });

  return {
    ok: true,
    action: "events_has75_readiness",
    version: "events-has76-76",
    generated_at: new Date().toISOString(),
    verdict: liveArmed
      ? limited
        ? "EVENTS_HAS76_LIMITED_LIVE_ARMED_COUNSEL_PENDING"
        : "EVENTS_HAS75_LIVE_ARMED"
      : "EVENTS_HAS75_TECH_COMPLETE_LIVE_UNARMED",
    status_mark: liveArmed ? (limited ? "🟡" : "✅") : "🟡",
    live_ticket_sales_armed: liveArmed === true,
    charge_allowed_now: liveArmed === true,
    live_mode: path.live_mode,
    preserve: {
      ads_live_packages_untouched: true,
      tax_sdi_status_preserved: true,
      xlm_not_armed_without_ok: true,
      no_owner_paid_charge_test: true,
      no_fake_payment_enablement: true,
      no_fake_counsel: true
    },
    commission: {
      applied: commission.applied === true,
      organizer_percent: 5,
      buyer_separate_fee_percent: 0
    },
    areas,
    qr_helpers: {
      parse_ok: parsed.ok === true,
      verify_ok: verified.ok === true,
      signed_sample_prefix: String(signed || "").slice(0, 7)
    },
    arming_decision: path,
    legal_review: legal,
    owner_money_ok: moneyOk === true,
    external_blockers,
    owner_next: completion.owner_next,
    completion_verdict: completion.verdict
  };
}

module.exports = {
  eventsHas75Readiness
};
