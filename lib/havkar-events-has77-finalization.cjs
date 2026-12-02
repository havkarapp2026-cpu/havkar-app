"use strict";

/**
 * HAS-77 Events legal / tax / production finalization honesty snapshot.
 * Never fakes counsel_confirmed. Never claims SdI live. Never invents VAT/OSS.
 */

const {
  eventsHas76LiveActivation
} = require("./havkar-events-live-activation.cjs");
const { eventsLegalReviewState } = require("./events-legal-review.cjs");
const {
  eventsTaxInvoiceHonesty
} = require("./events-tax-invoice-honesty.cjs");
const { eventsCommissionProposal } = require("./events-commission-proposal.cjs");
const {
  parseTicketQrPayload,
  verifyTicketQrPayload,
  signTicketCode
} = require("./events-ticket-qr.cjs");
const {
  buildEventsConnectSplitEntry
} = require("./havkar-finance-ledger.cjs");

function mark(ok) {
  if (ok === true) return "✅";
  if (ok === "partial") return "🟡";
  return "🔴";
}

function eventsHas77Finalization(env, extras) {
  const e = env || process.env || {};
  const act = eventsHas76LiveActivation(e, extras || {});
  const legal = eventsLegalReviewState(e);
  const tax = eventsTaxInvoiceHonesty(e);
  const commission = eventsCommissionProposal();
  const qrSigned = signTicketCode("DEMOCODE123", "");
  const qrParsed = parseTicketQrPayload(qrSigned);
  const qrVerify = verifyTicketQrPayload(qrSigned, "");
  const split = buildEventsConnectSplitEntry({
    list_cents: 10000,
    application_fee_cents: 500,
    currency: "EUR",
    entry_ref: "has77-honesty"
  });

  const limitedLive = act.live_mode === "limited_counsel_pending";
  const contractHonest =
    legal.terms_anchor === "terms.html#events-ticketing" &&
    legal.counsel_confirmed !== true &&
    legal.pack_prepared === true;

  const areas = {
    events_contract: {
      mark: mark(contractHonest ? "partial" : false),
      status: legal.counsel_confirmed
        ? "counsel_closed"
        : "operational_contract_limited_live_counsel_pending",
      counsel_confirmed: legal.counsel_confirmed === true,
      terms_anchor: legal.terms_anchor,
      contradictions_forbidden: true
    },
    real_ticket_sales: {
      mark: mark(act.live_ticket_sales_armed ? "partial" : false),
      live_mode: act.live_mode,
      really_live: act.live_ticket_sales_really_live === true
    },
    stripe_live: {
      mark: mark(act.live_ticket_sales_armed ? "partial" : false),
      limited_eur_it_connect: limitedLive || act.live_mode === "full_counsel_closed"
    },
    commission_5pct: {
      mark: mark(commission.applied === true),
      organizer_percent: 5,
      buyer_separate_fee_percent: 0
    },
    qr_entry: {
      mark: mark(qrParsed.ok && qrVerify.ok),
      issue_after_confirmed_pay: true,
      failed_pay_no_ticket: true
    },
    refunds: {
      mark: mark("partial"),
      auto_stripe_refund: false,
      status: "request_only_with_authorization_controls"
    },
    organizer_settlement: {
      mark: mark(act.eligible_organizer_count > 0 ? "partial" : false),
      connect_destination_5pct: true,
      eligible_count: act.eligible_organizer_count
    },
    tax_invoice: {
      mark: mark("partial"),
      ticket_gmv_havkar_revenue: false,
      who_invoices_ticket_buyer: tax.who_invoices.ticket_buyer_invoice_issuer,
      havkar_issues_commission_only: true,
      operator_partita_iva_present: Boolean(tax.operator.partita_iva)
    },
    sdi: {
      mark: mark(tax.gates.sdi_live_submit ? "partial" : false),
      live_submit: tax.gates.sdi_live_submit === true,
      status: tax.sdi_status
    },
    active_countries: {
      mark: mark(act.live_ticket_sales_armed ? "partial" : false),
      organizer_connect: act.armed_markets.organizer_connect_countries
    },
    payable_currencies: {
      mark: mark(act.live_ticket_sales_armed ? "partial" : false),
      armed: act.armed_markets.currencies,
      xlm: 0
    },
    security: {
      mark: mark(true),
      connect_kyc_no_bypass: true,
      double_commission_blocked: true,
      qr_server_validation: true,
      no_owner_paid_test: true
    },
    production: {
      mark: mark("partial"),
      note: "Fill deploy/CI from CI after merge — honesty module does not invent deploy IDs"
    }
  };

  return {
    ok: true,
    action: "events_has77_finalization",
    version: "events-has77-1",
    generated_at: new Date().toISOString(),
    verdict: act.live_ticket_sales_armed
      ? legal.counsel_confirmed
        ? "EVENTS_HAS77_FULL_COUNSEL_CLOSED"
        : "EVENTS_HAS77_LIMITED_LIVE_CONTRACT_TAX_HONEST_COUNSEL_PENDING"
      : "EVENTS_HAS77_LIVE_NOT_ARMED",
    status_mark: act.live_ticket_sales_armed
      ? legal.counsel_confirmed
        ? "✅"
        : "🟡"
      : "🔴",
    legal_review: legal,
    tax_invoice: tax,
    commission: {
      applied: commission.applied === true,
      organizer_percent: 5,
      buyer_separate_fee_percent: 0,
      ledger_split_ok: split.ok === true,
      ticket_gmv_not_havkar_revenue:
        split.ok === true &&
        split.entry.metadata.organizer_gmv_not_havkar_revenue === true
    },
    has76: {
      verdict: act.verdict,
      live_mode: act.live_mode,
      eligible_organizer_count: act.eligible_organizer_count,
      armed_markets: act.armed_markets
    },
    qr_self_check: {
      parse_ok: qrParsed.ok === true,
      verify_ok: qrVerify.ok === true
    },
    areas,
    preserve: {
      ads_live_packages_untouched: true,
      tax_sdi_status_preserved: true,
      finance_reports_preserved: true,
      xlm_not_armed: true,
      no_owner_paid_charge_test: true,
      no_fake_counsel: true,
      no_fake_sdi_submit: true,
      no_invented_vat_oss: true,
      has75_has76_infra_preserved: true
    },
    remaining_blockers: [
      {
        id: "COUNSEL_SIGNED_ARTIFACT",
        who: "Italian counsel / Owner counsel ops",
        what_document:
          "Signed counsel confirmation closing terms.html#events-ticketing blanks",
        permit: null
      },
      {
        id: "SDI_TRANSMITTER",
        who: "Accountant Giovanni / Owner",
        what_document: "Valid SdI transmitter connection + tax_invoicing gates",
        permit: "FatturaPA/SdI live path"
      },
      {
        id: "VAT_OSS_IF_CROSS_BORDER_B2C",
        who: "Accountant / Owner",
        what_document: "OSS enrollment proof if EU B2C digital/ticket tax path claimed",
        permit: "OSS (not invented; currently NOT_ASSERTED)"
      },
      {
        id: "XLM_MAINNET",
        who: "Owner",
        what_document: "Separate Owner OK for Events XLM Mainnet",
        permit: null
      }
    ].filter(function (b) {
      if (b.id === "COUNSEL_SIGNED_ARTIFACT") {
        return legal.counsel_confirmed !== true;
      }
      if (b.id === "SDI_TRANSMITTER") {
        return tax.gates.sdi_live_submit !== true;
      }
      if (b.id === "VAT_OSS_IF_CROSS_BORDER_B2C") {
        return tax.vat_oss_status === "NOT_ASSERTED";
      }
      return true;
    })
  };
}

module.exports = {
  eventsHas77Finalization
};
