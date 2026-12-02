import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
const terms = fs.readFileSync("terms.html", "utf8");
const {
  eventsPaidPathDecision,
  summarizeOrganizerConnectRow,
  eventsMarketEligible
} = require("../lib/events-organizer-connect.cjs");
const {
  eventsLegalReviewState
} = require("../lib/events-legal-review.cjs");
const {
  eventsOwnerMoneyOk,
  HAS76_OWNER_MONEY_OK
} = require("../lib/events-owner-authorization.cjs");
const {
  eventsHas76LiveActivation
} = require("../lib/havkar-events-live-activation.cjs");
const {
  eventsHas75Readiness
} = require("../lib/havkar-events-has75-readiness.cjs");
const {
  eventsFinalCompletion,
  eventsPaymentMethods
} = require("../lib/havkar-events-final-completion.cjs");
const {
  calculateEventsCommission
} = require("../lib/events-commission-calc.cjs");

test("HAS-76 Owner money OK is given and must not be re-requested", () => {
  assert.equal(HAS76_OWNER_MONEY_OK.given, true);
  assert.equal(eventsOwnerMoneyOk({}), true);
  assert.equal(HAS76_OWNER_MONEY_OK.xlm_mainnet_ok, false);
  assert.equal(HAS76_OWNER_MONEY_OK.owner_paid_test_charge_forbidden, true);
});

test("HAS-76 counsel never faked; missing artifact named", () => {
  const legal = eventsLegalReviewState({});
  assert.equal(legal.counsel_confirmed, false);
  assert.equal(legal.legal_review_open, true);
  assert.equal(legal.preliminary_tech_legal_checks_complete, true);
  assert.match(String(legal.missing_artifact), /terms\.html#events-ticketing/);
  assert.ok(legal.counsel_blanks_open.length >= 5);
});

test("HAS-76 destination_ready requires charges_enabled AND payouts_enabled", () => {
  const chargesOnly = summarizeOrganizerConnectRow({
    stripe_account_id: "acct_x",
    charges_enabled: true,
    payouts_enabled: false,
    details_submitted: true
  });
  assert.equal(chargesOnly.destination_ready, false);

  const both = summarizeOrganizerConnectRow({
    stripe_account_id: "acct_y",
    charges_enabled: true,
    payouts_enabled: true,
    details_submitted: true
  });
  assert.equal(both.destination_ready, true);
});

test("HAS-76 limited Live arms for eligible organizer + Owner OK while counsel open", () => {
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
  assert.equal(limited.full_live, false);
  assert.equal(limited.live_mode, "limited_counsel_pending");
  assert.ok(
    limited.blockers.includes(
      "limited_live_counsel_artifact_still_required_for_full_closure"
    )
  );

  const blocked = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: false },
    provenPayableCurrencyCount: 133,
    legalReviewOpen: true,
    ownerMoneyOk: true,
    marketEligible: true
  });
  assert.equal(blocked.arm_live_charge, false);
  assert.ok(blocked.blockers.includes("ORGANIZER_CONNECT_NOT_CHARGES_ENABLED"));
});

test("HAS-76 markets: EUR/IT armed; non-EUR not market-eligible", () => {
  const eur = eventsMarketEligible({ currency: "eur", organizerConnectCountry: "IT" });
  assert.equal(eur.ok, true);
  const usd = eventsMarketEligible({ currency: "usd", organizerConnectCountry: "IT" });
  assert.equal(usd.ok, false);
});

test("HAS-76 activation snapshot + readiness with eligible organizer", () => {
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
  const act = eventsHas76LiveActivation(env, { eligible_organizers: eligible });
  assert.equal(act.ok, true);
  assert.equal(act.live_ticket_sales_armed, true);
  assert.equal(act.live_mode, "limited_counsel_pending");
  assert.equal(act.eligible_organizer_count, 1);
  assert.deepEqual(act.armed_markets.currencies, ["eur"]);
  assert.equal(act.legal_review.counsel_confirmed, false);
  assert.equal(act.payment_qr_settlement_refund.refunds.auto_stripe_refund, false);
  assert.equal(act.preserve.no_fake_counsel, true);
  assert.equal(act.preserve.xlm_not_armed, true);

  const ready = eventsHas75Readiness(env, {
    organizer_destination_ready: true
  });
  assert.equal(ready.live_ticket_sales_armed, true);
  assert.equal(ready.owner_money_ok, true);
  assert.equal(ready.charge_allowed_now, true);
});

test("HAS-76 commission 5/0 preserved; API wiring present", () => {
  const quote = calculateEventsCommission({ ticketPriceEur: 100, quantity: 1 });
  assert.equal(quote.breakdown.organizer_commission_eur, 5);
  assert.equal(quote.breakdown.buyer_separate_fee_eur, 0);
  assert.match(api, /events_has76_live_activation/);
  assert.match(api, /events_live_mode/);
  assert.match(api, /payouts_enabled/);
  assert.match(terms, /HAS-76/);
  assert.match(terms, /id="events-ticketing"/);

  const methods = eventsPaymentMethods({});
  assert.equal(methods.has76_owner_money_ok, true);
  assert.equal(methods.charge_allowed_now, false);
  const completion = eventsFinalCompletion({});
  assert.equal(completion.has76_owner_money_ok, true);
  assert.equal(completion.legal_review.counsel_confirmed, false);
});
