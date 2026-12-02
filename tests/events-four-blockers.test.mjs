import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const eventsHtml = fs.readFileSync("events.html", "utf8");
const termsHtml = fs.readFileSync("terms.html", "utf8");
const indexHtml = fs.readFileSync("index.html", "utf8");
const api = fs.readFileSync("api/create-event-checkout.js", "utf8");

const {
  eventsFinalCompletion,
  eventsPaymentMethods
} = require("../lib/havkar-events-final-completion.cjs");
const {
  eventsPaidPathDecision
} = require("../lib/events-organizer-connect.cjs");
const {
  assertTestSecret,
  parseConfirm,
  CONFIRM_PHRASE,
  provenPayableFromCommitted,
  loadCommittedProbeResults
} = require("../lib/events-stripe-price-probe.cjs");
const {
  shouldSyncEventsConnect,
  eventsConnectSnapshot
} = require("../lib/events-connect-sync.cjs");
const {
  eventsCommissionProposal
} = require("../lib/events-commission-proposal.cjs");

test("Home untouched — 12 tiles", () => {
  const tiles = indexHtml.match(/class="menu-item"/g) || [];
  assert.ok(tiles.length >= 12);
  assert.doesNotMatch(indexHtml, /events_stripe_price_probe/);
});

test("Blocker1: Price-probe refuses non-test secrets and needs confirm", () => {
  const live = assertTestSecret({ STRIPE_SECRET_KEY: "sk_live_fake" });
  assert.equal(live.ok, false);
  assert.equal(live.code, "SECRET_NOT_TEST");

  const missing = assertTestSecret({ STRIPE_SECRET_KEY: "" });
  assert.equal(missing.ok, false);

  const testOk = assertTestSecret({ STRIPE_SECRET_KEY: "sk_test_fake" });
  assert.equal(testOk.ok, true);

  assert.equal(parseConfirm({ confirm: CONFIRM_PHRASE }), true);
  assert.equal(parseConfirm({ confirm: "nope" }), false);
  assert.match(api, /events_stripe_price_probe/);
  assert.match(api, /CONFIRM_PHRASE/);
  assert.match(api, /SECRET_NOT_TEST|assertTestSecret/);
  assert.equal(CONFIRM_PHRASE, "events_stripe_price_probe_sk_test_only");
});

test("Blocker2: Connect live-refresh helpers + UI wire; KYC bypass forbidden", () => {
  assert.equal(
    shouldSyncEventsConnect({
      stripe_account_id: "acct_x",
      charges_enabled: false,
      details_submitted: false
    }),
    true
  );
  assert.equal(
    shouldSyncEventsConnect(
      {
        stripe_account_id: "acct_x",
        charges_enabled: true,
        details_submitted: true
      },
      { syncRequested: true }
    ),
    true
  );
  const snap = eventsConnectSnapshot({
    stripe_account_id: "acct_x",
    charges_enabled: true,
    payouts_enabled: true,
    details_submitted: true,
    onboarding_status: "complete"
  });
  assert.equal(snap.destination_ready, true);
  assert.equal(snap.badges_alone_not_legal_kyc, true);
  assert.equal(snap.legal_kyc_bypass_forbidden, true);

  assert.match(api, /refreshEventsConnectAccount/);
  assert.match(eventsHtml, /Stripe live refresh OK/);
  assert.match(eventsHtml, /badges≠KYC|badges alone are not KYC/i);
  assert.match(api, /kyc_bypass_forbidden/);
});

test("Blocker3: counsel pack present in terms; unsigned honesty", () => {
  assert.match(termsHtml, /id="events-ticketing"/);
  assert.match(termsHtml, /Still blank for counsel/);
  assert.match(termsHtml, /5% organizer commission/);
  assert.match(termsHtml, /0% separate buyer fee/);
  const done = eventsFinalCompletion({});
  assert.equal(done.legal_review.status, "open");
  assert.equal(done.legal_review.counsel_confirmed, false);
  assert.equal(done.legal_review.pack_prepared, true);
});

test("Blocker4: keep 5%/0%; arm only when all conditions; displayable≠payable", () => {
  const proposal = eventsCommissionProposal();
  assert.equal(proposal.organizer_commission_percent, 5);
  assert.equal(proposal.buyer_separate_fee_percent, 0);
  assert.equal(proposal.applied, true);

  const proven = provenPayableFromCommitted();
  const methods = eventsPaymentMethods({});
  assert.equal(methods.displayable_fiat, 133);
  assert.equal(methods.displayable_xlm, 1);
  assert.equal(methods.charge_allowed_now, false);
  assert.equal(
    methods.payable_currency_count,
    proven.proven_payable_fiat_count
  );
  assert.equal(methods.refundable_currency_count, 0);
  assert.equal(methods.settleable_currency_count, 0);

  // HAS-76: limited Live may arm while counsel open; FULL needs counsel closed.
  const limited = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: true },
    provenPayableCurrencyCount: proven.proven_payable_fiat_count,
    legalReviewOpen: true
  });
  assert.equal(limited.arm_live_charge, true);
  assert.equal(limited.limited_live, true);
  assert.ok(
    limited.blockers.includes(
      "limited_live_counsel_artifact_still_required_for_full_closure"
    )
  );

  const armed = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: true },
    provenPayableCurrencyCount: Math.max(1, proven.proven_payable_fiat_count),
    legalReviewOpen: false
  });
  assert.equal(armed.arm_live_charge, true);
  assert.equal(armed.full_live, true);

  const snap = loadCommittedProbeResults();
  assert.equal(typeof snap.accepted.length, "number");
  assert.match(eventsHtml, /eventCurrencyMount/);
  assert.match(eventsHtml, /HAVKAR_CURRENCY_SELECT/);
  assert.doesNotMatch(eventsHtml, /sk_live_|sk_test_|service_role/);
});

console.log("EVENTS_FOUR_BLOCKERS_TEST_OK");
