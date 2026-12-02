import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const terms = fs.readFileSync("terms.html", "utf8");
const eventsHtml = fs.readFileSync("events.html", "utf8");
const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
const operatorCfg = fs.readFileSync("havkar-operator-config.js", "utf8");

const {
  eventsLegalReviewState
} = require("../lib/events-legal-review.cjs");
const {
  eventsTaxInvoiceHonesty,
  OPERATOR_DEFAULTS
} = require("../lib/events-tax-invoice-honesty.cjs");
const {
  eventsHas77Finalization
} = require("../lib/havkar-events-has77-finalization.cjs");
const {
  calculateEventsCommission
} = require("../lib/events-commission-calc.cjs");
const {
  buildEventsConnectSplitEntry
} = require("../lib/havkar-finance-ledger.cjs");
const {
  parseTicketQrPayload,
  verifyTicketQrPayload,
  signTicketCode
} = require("../lib/events-ticket-qr.cjs");
const {
  eventsPaidPathDecision,
  summarizeOrganizerConnectRow
} = require("../lib/events-organizer-connect.cjs");

test("HAS-77 terms: Limited Live honesty, no live-off contradictions, FA+EN", () => {
  const eventsSec = terms.slice(terms.indexOf('id="events-ticketing"'));
  assert.match(terms, /id="events-ticketing"/);
  assert.match(eventsSec, /Limited Live/);
  assert.match(eventsSec, /HAS-76/);
  assert.match(eventsSec, /lang="fa"/);
  assert.match(eventsSec, /04086440791/);
  assert.match(eventsSec, /KR-234170/);
  assert.match(eventsSec, /Directive 2011\/83\/EU/);
  assert.match(eventsSec, /Regulation \(EU\) 2022\/2065/);
  assert.match(eventsSec, /Regulation \(EU\) 2016\/679/);
  assert.match(eventsSec, /Rome I|593\/2008/);
  assert.match(eventsSec, /event_refund_requests/);
  assert.match(eventsSec, /Still blank for counsel/);
  assert.match(eventsSec, /Merchant-of-record/);
  assert.match(eventsSec, /امضای وکیل|counsel artifact|counsel-signed/i);
  assert.doesNotMatch(eventsSec, /settlement not armed/i);
  assert.doesNotMatch(eventsSec, /when later armed/i);
  assert.doesNotMatch(eventsSec, /امروز شارژ زنده نمی‌شود/);
  assert.doesNotMatch(terms, /sk_live_|service_role/);
});

test("HAS-77 public Events UI: no HAS-75 migration / live-OFF contradictions", () => {
  assert.doesNotMatch(
    eventsHtml,
    /Live card sales stay OFF until Owner conditions are proven/
  );
  assert.doesNotMatch(eventsHtml, /after HAS-75 migration/);
  assert.doesNotMatch(eventsHtml, /needs HAS-75 migration/);
  assert.doesNotMatch(eventsHtml, /events_global_ops migration/);
  assert.match(eventsHtml, /Limited Live card sales are available only for Connect-eligible/);
});

test("HAS-77 counsel never faked; layers separated; tax honesty", () => {
  const legal = eventsLegalReviewState({});
  assert.equal(legal.counsel_confirmed, false);
  assert.equal(legal.has77_operational_contract_published, true);
  assert.ok(legal.layers.definitive_law_cited.length >= 5);
  assert.ok(legal.layers.contractual_owner_decisions.length >= 4);
  assert.ok(legal.layers.counsel_needed.length >= 5);
  assert.match(String(legal.missing_artifact), /terms\.html#events-ticketing/);

  const tax = eventsTaxInvoiceHonesty({});
  assert.equal(tax.operator.partita_iva, OPERATOR_DEFAULTS.partitaIva);
  assert.equal(tax.who_invoices.ticket_gmv_is_havkar_revenue, false);
  assert.equal(tax.who_invoices.ticket_buyer_invoice_issuer, "organizer");
  assert.equal(tax.gates.sdi_live_submit, false);
  assert.equal(tax.vat_oss_status, "NOT_ASSERTED");
  assert.equal(tax.gates.fake_sdi_submit_forbidden, true);
  assert.match(operatorCfg, /04086440791/);
});

test("HAS-77 commission 5/0 + ledger GMV split + QR + Connect gate", () => {
  const quote = calculateEventsCommission({ ticketPriceEur: 100, quantity: 1 });
  assert.equal(quote.breakdown.organizer_commission_eur, 5);
  assert.equal(quote.breakdown.buyer_separate_fee_eur, 0);
  assert.equal(quote.breakdown.buyer_pays_eur, 100);

  const split = buildEventsConnectSplitEntry({
    list_cents: 10000,
    application_fee_cents: 500,
    currency: "EUR",
    entry_ref: "has77-test"
  });
  assert.equal(split.ok, true);
  assert.equal(split.quote.buyer_fee_cents, 0);
  assert.equal(split.quote.platform_commission_cents, 500);
  assert.equal(split.entry.metadata.organizer_gmv_not_havkar_revenue, true);

  const payload = signTicketCode("ABCDEF123456", "");
  assert.match(payload, /^HAVKAR:ABCDEF123456$/);
  assert.equal(parseTicketQrPayload(payload).ok, true);
  assert.equal(verifyTicketQrPayload(payload, "").ok, true);

  const notReady = summarizeOrganizerConnectRow({
    stripe_account_id: "acct_x",
    charges_enabled: true,
    payouts_enabled: false
  });
  assert.equal(notReady.destination_ready, false);

  const limited = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: true },
    provenPayableCurrencyCount: 133,
    legalReviewOpen: true,
    ownerMoneyOk: true,
    marketEligible: true
  });
  assert.equal(limited.arm_live_charge, true);
  assert.equal(limited.limited_live, true);
});

test("HAS-77 finalization snapshot + API wiring", () => {
  const env = {
    HAVKAR_REAL_PAYMENTS_ENABLED: "true",
    HAVKAR_STRIPE_LIVE_ENABLED: "true"
  };
  const eligible = [
    {
      user_id: "9b34b0bb-271a-49ee-aeb7-a9d28be06a06",
      stripe_account_id: "acct_1UeCtbEASAxGUTvG",
      charges_enabled: true,
      payouts_enabled: true,
      details_submitted: true,
      connect_country: "IT"
    }
  ];
  const snap = eventsHas77Finalization(env, { eligible_organizers: eligible });
  assert.equal(snap.ok, true);
  assert.equal(snap.legal_review.counsel_confirmed, false);
  assert.equal(snap.tax_invoice.gates.sdi_live_submit, false);
  assert.equal(snap.commission.organizer_percent, 5);
  assert.equal(snap.commission.buyer_separate_fee_percent, 0);
  assert.equal(snap.commission.ticket_gmv_not_havkar_revenue, true);
  assert.equal(snap.preserve.no_fake_counsel, true);
  assert.equal(snap.preserve.no_fake_sdi_submit, true);
  assert.equal(snap.preserve.finance_reports_preserved, true);
  assert.equal(snap.has76.live_mode, "limited_counsel_pending");
  assert.ok(
    snap.remaining_blockers.some(function (b) {
      return b.id === "COUNSEL_SIGNED_ARTIFACT";
    })
  );
  assert.match(api, /events_has77_finalization/);
  assert.match(api, /events_tax_invoice_honesty/);
});
