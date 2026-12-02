import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const eventsHtml = fs.readFileSync("events.html", "utf8");
const indexHtml = fs.readFileSync("index.html", "utf8");
const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
const {
  eventsFinalCompletion,
  eventsPaymentMethods,
  eventsPaymentActivation
} = require("../lib/havkar-events-final-completion.cjs");
const {
  eventsCommissionProposal,
  ORGANIZER_COMMISSION_BPS,
  BUYER_FEE_BPS
} = require("../lib/events-commission-proposal.cjs");
const {
  calculateEventsCommission
} = require("../lib/events-commission-calc.cjs");
const {
  eventsPaidPathDecision,
  buildEventsDestinationCheckoutParams
} = require("../lib/events-organizer-connect.cjs");
const feeExamples = require("../lib/havkar-fee-examples.cjs");

test("Home untouched — 12 tiles, no Events payment UI leaked into Home", () => {
  const tiles = indexHtml.match(/class="menu-item"/g) || [];
  assert.ok(tiles.length >= 12);
  assert.doesNotMatch(indexHtml, /organizerConnectBtn/);
  assert.doesNotMatch(indexHtml, /EVENTS_LIVE_CHARGE_NOT_ARMED/);
});

test("Owner FINAL commission organizer 5% / buyer 0% registered", () => {
  const proposal = eventsCommissionProposal();
  assert.equal(proposal.applied, true);
  assert.equal(ORGANIZER_COMMISSION_BPS, 500);
  assert.equal(BUYER_FEE_BPS, 0);
  assert.equal(proposal.organizer_commission_percent, 5);
  assert.equal(proposal.buyer_separate_fee_percent, 0);
  assert.equal(proposal.owner_confirmation.live_charges_still_off, true);

  const quote = calculateEventsCommission({ ticketPriceEur: 100, quantity: 1 });
  assert.equal(quote.ok, true);
  assert.equal(quote.breakdown.organizer_commission_eur, 5);
  assert.equal(quote.breakdown.buyer_separate_fee_eur, 0);
  assert.equal(quote.breakdown.buyer_pays_eur, 100);
  assert.equal(quote.breakdown.organizer_receives_eur, 95);
  assert.equal(quote.breakdown.application_fee_cents, 500);
  assert.equal(quote.live_charges, false);

  const blocked = calculateEventsCommission({
    ticketPriceEur: 100,
    alreadyCommissioned: true
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "DOUBLE_COMMISSION_BLOCKED");

  const example = feeExamples.eventTicketExample(20);
  assert.equal(example.organizer_commission_percent, 5);
  assert.equal(example.buyer_separate_fee_percent, 0);
  assert.equal(example.application_fee, 1);
  assert.equal(example.connect, true);
  assert.equal(example.live_charges, false);
});

test("Paid path armed only when all Owner conditions met", () => {
  const blocked = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: false },
    provenPayableCurrencyCount: 0,
    legalReviewOpen: true
  });
  assert.equal(blocked.arm_live_charge, false);
  assert.equal(blocked.charge_allowed_now, false);
  assert.ok(blocked.blockers.includes("ORGANIZER_CONNECT_NOT_CHARGES_ENABLED"));
  assert.ok(blocked.blockers.includes("proven_payable_currency_count_0"));
  assert.ok(blocked.blockers.includes("event_ticketing_commercial_legal_review_open"));

  const limited = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: true },
    provenPayableCurrencyCount: 1,
    legalReviewOpen: true
  });
  assert.equal(limited.arm_live_charge, true);
  assert.equal(limited.limited_live, true);

  const armed = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: true },
    provenPayableCurrencyCount: 1,
    legalReviewOpen: false
  });
  assert.equal(armed.arm_live_charge, true);
  assert.equal(armed.charge_allowed_now, true);
  assert.equal(armed.full_live, true);

  const built = buildEventsDestinationCheckoutParams({
    ticketPriceEur: 40,
    quantity: 2,
    currency: "eur",
    connectedAccountId: "acct_test_organizer",
    eventTitle: "Test",
    successUrl: "https://havkar.online/ok",
    cancelUrl: "https://havkar.online/cancel"
  });
  assert.equal(built.ok, true);
  assert.equal(
    built.sessionParams.payment_intent_data.application_fee_amount,
    400
  );
  assert.equal(
    built.sessionParams.payment_intent_data.transfer_data.destination,
    "acct_test_organizer"
  );
});

test("Honesty APIs: sk_test payable proven; live still unarmed; commission applied", () => {
  const env = {
    HAVKAR_REAL_PAYMENTS_ENABLED: "true",
    HAVKAR_STRIPE_LIVE_ENABLED: "true",
    HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: "true"
  };
  const done = eventsFinalCompletion(env);
  assert.equal(done.payable.total, 133);
  assert.equal(done.payable.proven_payable_currency_count, 133);
  assert.equal(done.refundable.total, 0);
  assert.equal(done.settleable.total, 0);
  assert.equal(done.live_charges, false);
  assert.equal(done.live_charge_arming_this_release, false);
  assert.equal(done.real_xlm_transfers_this_release, false);
  assert.equal(done.havkar_ticket_commission_percent, 5);
  assert.equal(done.buyer_separate_fee_percent, 0);
  assert.equal(done.commission.applied, true);
  assert.equal(done.xlm_independent_review.payable_xlm, 0);
  assert.equal(done.legal_review.counsel_confirmed, false);
  assert.equal(done.other_tiles_commissions_unchanged, true);
  assert.equal(done.home_tiles_untouched, true);
  assert.equal(done.arming_decision.charge_allowed_now, false);
  assert.match(done.verdict, /PRICE_PROBE_PROVEN_HAS76_CONDITIONAL/);
  assert.equal(done.has76_owner_money_ok, true);
  assert.equal(done.legal_review.counsel_confirmed, false);

  const methods = eventsPaymentMethods(env);
  assert.equal(methods.payable_currency_count, 133);
  assert.equal(methods.charge_allowed_now, false);
  assert.equal(methods.havkar_ticket_commission_percent, 5);

  const activation = eventsPaymentActivation(env);
  assert.equal(activation.action, "events_payment_activation");
  assert.equal(activation.payable.total, 133);
  assert.equal(activation.commission.applied, true);
  assert.equal(activation.new_paid_contracts, false);
});

test("API + UI wire Connect, commission, currency selector, live-charge gate", () => {
  assert.match(api, /events_payment_activation/);
  assert.match(api, /events_commission_quote/);
  assert.match(api, /events_connect_onboard/);
  assert.match(api, /events_connect_status/);
  assert.match(api, /EVENTS_LIVE_CHARGE_NOT_ARMED/);
  assert.match(api, /ORGANIZER_CONNECT_REQUIRED/);
  assert.match(api, /buildEventsDestinationCheckoutParams/);
  assert.match(api, /organizer_commission_bps:\s*"500"/);

  assert.match(eventsHtml, /organizerConnectBtn/);
  assert.match(eventsHtml, /startOrganizerStripeConnect/);
  assert.match(eventsHtml, /eventCurrencyMount/);
  assert.match(eventsHtml, /HAVKAR_CURRENCY_SELECT/);
  assert.match(eventsHtml, /organizer 5%/i);
  assert.match(eventsHtml, /buyer separate fee 0%/i);
  assert.match(eventsHtml, /eventsPayableCount/);
  assert.doesNotMatch(eventsHtml, /sk_live_|sk_test_|service_role/);
});

console.log("EVENTS_PAYMENT_ACTIVATION_TEST_OK");
