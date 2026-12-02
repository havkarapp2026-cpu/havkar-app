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
  eventsPaymentMethods
} = require("../lib/havkar-events-final-completion.cjs");
const feeExamples = require("../lib/havkar-fee-examples.cjs");

test("Home tile count/design untouched", () => {
  const tiles = indexHtml.match(/class="menu-item"/g) || [];
  assert.ok(tiles.length >= 12, "home keeps 12+ tiles");
  assert.match(indexHtml, /href="events\.html"/);
  assert.doesNotMatch(indexHtml, /eventsHonestyBanner/);
  assert.doesNotMatch(indexHtml, /create-stepper/);
});

test("Theme-aware Events explore + multi-step create + organizer dashboard", () => {
  // Light default uses brand green tokens; dark theme keeps charcoal/emerald night palette.
  assert.match(eventsHtml, /--hk-brand,\s*#1b5e20|#1b5e20/);
  assert.match(eventsHtml, /html\[data-theme="dark"\]/);
  assert.match(eventsHtml, /--emerald:\s*#0a2920/);
  assert.match(eventsHtml, /create-stepper/);
  assert.match(eventsHtml, /createEventStep/);
  assert.match(eventsHtml, /data-step="4"/);
  assert.match(eventsHtml, /organizerDashboardModal/);
  assert.match(eventsHtml, /openOrganizerDashboard/);
  assert.match(eventsHtml, /scanOrganizerTicketQr/);
  assert.match(eventsHtml, /eventsHonestyBanner/);
  assert.match(eventsHtml, /setEventsViewMode/);
  assert.match(eventsHtml, /openstreetmap\.org\/export\/embed/);
  assert.match(eventsHtml, /will not invent map pins/i);
  assert.match(eventsHtml, /never invents fake events/i);
  assert.match(eventsHtml, /Number\(null\)===0 would invent Null Island/);
  assert.match(eventsHtml, /venue_lat == null/);
  assert.match(eventsHtml, /organizer(?: platform)? fee 5%|organizer 5%/i);
  assert.match(eventsHtml, /filterCategory[\s\S]*concert[\s\S]*festival/);
  assert.match(eventsHtml, /emptyCreateEventBtn/);
});

test("Events final completion honesty scaffold after HAS-38 commission", () => {
  const env = {
    HAVKAR_REAL_PAYMENTS_ENABLED: "true",
    HAVKAR_STRIPE_LIVE_ENABLED: "true",
    HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: "true"
  };
  const done = eventsFinalCompletion(env);
  assert.equal(done.ok, true);
  assert.equal(done.action, "events_final_completion");
  assert.equal(done.payable.total, 133);
  assert.equal(done.refundable.total, 0);
  assert.equal(done.settleable.total, 0);
  assert.equal(done.live_charges, false);
  assert.equal(done.live_charge_arming_this_release, false);
  assert.equal(done.real_xlm_transfers_this_release, false);
  assert.equal(done.havkar_ticket_commission_percent, 5);
  assert.equal(done.buyer_separate_fee_percent, 0);
  assert.equal(done.commission.applied, true);
  assert.equal(done.home_tiles_untouched, true);
  assert.equal(done.platform_features.multi_step_create, true);
  assert.equal(done.platform_features.organizer_dashboard_qr, true);
  assert.equal(done.platform_features.organizer_connect_onboard, true);
  assert.ok(done.presentment.displayable_fiat >= 133);
  assert.equal(done.payable.proven_payable_currency_count, 133);
  assert.equal(done.arming_decision.charge_allowed_now, false);

  const methods = eventsPaymentMethods(env);
  assert.equal(methods.ok, true);
  assert.equal(methods.payable_currency_count, 133);
  assert.equal(methods.charge_allowed_now, false);
  assert.equal(methods.havkar_ticket_commission_percent, 5);

  const example = feeExamples.eventTicketExample(20);
  assert.equal(example.organizer_commission_percent, 5);
  assert.equal(example.buyer_separate_fee_percent, 0);
  assert.equal(example.connect, true);
  assert.equal(example.live_charges, false);
});

test("API wires events completion + payment activation actions", () => {
  assert.match(api, /events_final_completion/);
  assert.match(api, /events_payment_methods/);
  assert.match(api, /events_payment_activation/);
  assert.match(api, /havkar-events-final-completion\.cjs/);
  assert.match(api, /EVENTS_LIVE_CHARGE_NOT_ARMED/);
});

test("Security: no secrets in events.html", () => {
  assert.doesNotMatch(eventsHtml, /sk_live_|sk_test_|service_role/);
});

console.log("EVENTS_FINAL_COMPLETION_TEST_OK");
