"use strict";

/**
 * HAS-75 Events complete production readiness honesty snapshot.
 * LIVE paid ticket sales stay UNARMED unless all Owner conditions are proven.
 * Does not change Ads / tax / SdI / XLM arming.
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
  const legalOpen = completion.legal_review.status !== "closed";
  const path = eventsPaidPathDecision({
    cardGateAllowed:
      String(e.HAVKAR_REAL_PAYMENTS_ENABLED || "").toLowerCase() === "true" &&
      String(e.HAVKAR_STRIPE_LIVE_ENABLED || "").toLowerCase() === "true",
    organizerConnect: { destination_ready: connectReady === true },
    provenPayableCurrencyCount: provenCount,
    legalReviewOpen: legalOpen
  });

  const liveArmed = path.arm_live_charge === true;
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
      mark: mark(liveArmed ? true : "partial"),
      status: liveArmed ? "live" : "path_ready_live_unarmed",
      note: "Types+capacity+holds+oversell guards in code; Stripe Live checkout gated by Owner conditions"
    },
    stripe_live: {
      mark: mark(false),
      status: "not_armed",
      charge_allowed_now: false,
      note: "EVENTS_LIVE_CHARGE_NOT_ARMED until Connect charges_enabled + counsel closed + Owner money OK"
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
      mark: mark(connectReady ? "partial" : false),
      status: connectReady ? "destination_ready_but_live_unarmed" : "awaiting_organizer_kyc",
      connect_charges_enabled_observed: connectReady === true,
      note: "Express Connect scaffold live-refresh; payouts only after organizer KYC charges_enabled + live arm"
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
      settleable: 0,
      refundable: 0,
      note: "sk_test Price-probe proves presentment capability; Live sell countries remain gated"
    }
  };

  const external_blockers = [
    {
      id: "ORGANIZER_CONNECT_CHARGES_ENABLED",
      required: "At least one real organizer Stripe Connect Express with charges_enabled=true",
      observed: connectReady === true
    },
    {
      id: "COUNSEL_EVENTS_TICKETING_CLOSED",
      required: "Counsel sign terms.html#events-ticketing blanks (consumer/refund/tax/ticketing)",
      observed: legalOpen === false
    },
    {
      id: "OWNER_MONEY_OK_BEFORE_LIVE_ARM",
      required: "Separate Owner written OK before any real-money Events charge or Mainnet XLM test",
      observed: false
    }
  ].filter(function (b) {
    return b.observed !== true;
  });

  return {
    ok: true,
    action: "events_has75_readiness",
    version: "events-has75-75",
    generated_at: new Date().toISOString(),
    verdict: liveArmed
      ? "EVENTS_HAS75_LIVE_ARMED"
      : "EVENTS_HAS75_TECH_COMPLETE_LIVE_UNARMED",
    status_mark: liveArmed ? "✅" : "🟡",
    live_ticket_sales_armed: liveArmed === true,
    charge_allowed_now: false,
    preserve: {
      ads_live_packages_untouched: true,
      tax_sdi_status_preserved: true,
      xlm_not_armed_without_ok: true,
      no_owner_paid_charge_test: true,
      no_fake_payment_enablement: true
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
    external_blockers,
    owner_next: completion.owner_next,
    completion_verdict: completion.verdict
  };
}

module.exports = {
  eventsHas75Readiness
};
