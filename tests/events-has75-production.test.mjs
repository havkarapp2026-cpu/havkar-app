import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const eventsHtml = fs.readFileSync("events.html", "utf8");
const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261202123000_events_has75_ops.sql",
  "utf8"
);
const {
  eventsFinalCompletion,
  eventsPaymentMethods
} = require("../lib/havkar-events-final-completion.cjs");
const {
  eventsHas75Readiness
} = require("../lib/havkar-events-has75-readiness.cjs");
const {
  parseTicketQrPayload,
  signTicketCode,
  verifyTicketQrPayload
} = require("../lib/events-ticket-qr.cjs");
const {
  eventsPaidPathDecision
} = require("../lib/events-organizer-connect.cjs");
const {
  calculateEventsCommission
} = require("../lib/events-commission-calc.cjs");
const {
  buildEventsConnectSplitEntry,
  classifyRevenueStream
} = require("../lib/havkar-finance-ledger.cjs");
const indexHtml = fs.readFileSync("index.html", "utf8");

test("HAS-75 UI: calendar + edit + soft cancel + staff + finance export", () => {
  assert.match(eventsHtml, /viewCalendarBtn/);
  assert.match(eventsHtml, /setEventsViewMode\('calendar'\)/);
  assert.match(eventsHtml, /renderEventsCalendar/);
  assert.match(eventsHtml, /editingEventId/);
  assert.match(eventsHtml, /openEditEvent/);
  assert.match(eventsHtml, /softCancelEvent/);
  assert.match(eventsHtml, /exportOrganizerEventFinance/);
  assert.match(eventsHtml, /manageEventStaff/);
  assert.match(eventsHtml, /eventExtraTicketTypes/);
  assert.match(eventsHtml, /parseEventsTicketQrInput/);
  assert.match(eventsHtml, /organizer 5%/);
  assert.doesNotMatch(eventsHtml, /EVENTS_LIVE_CHARGE_ARMED_NOW/);
});

test("HAS-75 migration includes staff, ticket types, QR parse, soft cancel", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.event_ticket_types/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.event_staff/);
  assert.match(migration, /havkar_soft_cancel_event/);
  assert.match(migration, /havkar_list_event_finance_for_organizer/);
  assert.match(migration, /havkar_event_occupied_by_type/);
  assert.match(migration, /HAVKAR:%/);
  assert.match(migration, /ALREADY_CHECKED_IN/);
});

test("HAS-75 API readiness + QR verify wired; checkout guards sales_paused + type capacity", () => {
  assert.match(api, /events_has75_readiness/);
  assert.match(api, /events_ticket_qr_verify/);
  assert.match(api, /sales_paused/);
  assert.match(api, /Ticket sales are paused for this event/);
  assert.match(api, /havkar_event_occupied_by_type/);
  assert.match(api, /EVENTS_LIVE_CHARGE_NOT_ARMED/);
});

test("QR helpers: parse HAVKAR payload and optional HMAC", () => {
  const plain = parseTicketQrPayload("HAVKAR:ABCDEF123456");
  assert.equal(plain.ok, true);
  assert.equal(plain.ticket_code, "ABCDEF123456");

  const signed = signTicketCode("ABCDEF123456", "test-secret");
  assert.match(signed, /^HAVKAR:ABCDEF123456:[a-f0-9]{8}$/);
  const verified = verifyTicketQrPayload(signed, "test-secret");
  assert.equal(verified.ok, true);
  const bad = verifyTicketQrPayload("HAVKAR:ABCDEF123456:deadbeef", "test-secret");
  assert.equal(bad.ok, false);
});

test("Commission 5/0 preserved and live path stays unarmed without counsel/connect", () => {
  const quote = calculateEventsCommission({ ticketPriceEur: 100, quantity: 1 });
  assert.equal(quote.ok, true);
  assert.equal(quote.breakdown.organizer_commission_eur, 5);
  assert.equal(quote.breakdown.buyer_separate_fee_eur, 0);
  assert.equal(quote.live_charges, false);

  const blocked = eventsPaidPathDecision({
    cardGateAllowed: true,
    organizerConnect: { destination_ready: false },
    provenPayableCurrencyCount: 133,
    legalReviewOpen: true
  });
  assert.equal(blocked.arm_live_charge, false);
  assert.ok(blocked.blockers.includes("ORGANIZER_CONNECT_NOT_CHARGES_ENABLED"));
  assert.ok(blocked.blockers.includes("event_ticketing_commercial_legal_review_open"));
});

test("HAS-75 readiness honesty: LIVE unarmed · Ads/tax/XLM preserve flags", () => {
  const ready = eventsHas75Readiness(
    {
      HAVKAR_REAL_PAYMENTS_ENABLED: "true",
      HAVKAR_STRIPE_LIVE_ENABLED: "true",
      HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: "true"
    },
    { organizer_destination_ready: false }
  );
  assert.equal(ready.ok, true);
  assert.equal(ready.live_ticket_sales_armed, false);
  assert.equal(ready.charge_allowed_now, false);
  assert.equal(ready.commission.organizer_percent, 5);
  assert.equal(ready.commission.buyer_separate_fee_percent, 0);
  assert.equal(ready.preserve.ads_live_packages_untouched, true);
  assert.equal(ready.preserve.tax_sdi_status_preserved, true);
  assert.equal(ready.preserve.xlm_not_armed_without_ok, true);
  assert.equal(ready.preserve.no_owner_paid_charge_test, true);
  assert.ok(ready.external_blockers.some((b) => b.id === "COUNSEL_EVENTS_TICKETING_CLOSED"));
  assert.ok(
    ready.external_blockers.some((b) => b.id === "ORGANIZER_CONNECT_CHARGES_ENABLED")
  );

  const completion = eventsFinalCompletion(process.env);
  assert.equal(completion.has75_live_ticket_sales_armed, false);
  assert.equal(completion.live_charges, false);
  assert.equal(completion.platform_features.event_edit_and_soft_cancel, true);
  assert.equal(completion.platform_features.organizer_finance_export, true);
  assert.equal(completion.platform_features.event_staff_acl, true);

  const methods = eventsPaymentMethods(process.env);
  assert.equal(methods.charge_allowed_now, false);
});

test("Owner Finance Events books commission-only (not full GMV)", () => {
  const classified = classifyRevenueStream({
    havkar_flow: "events",
    event_ticket_id: "1",
    organizer_commission_bps: "500"
  });
  assert.equal(classified.kind_hint, "events_connect_split");
  assert.equal(classified.is_flow_through, true);
  const split = buildEventsConnectSplitEntry({
    entry_ref: "JE-HAS75",
    list_cents: 10000,
    application_fee_cents: 500
  });
  assert.equal(split.ok, true);
  assert.equal(split.quote.organizer_commission_cents, 500);
  assert.equal(split.quote.organizer_receives_cents, 9500);
});

test("Home tiles untouched by HAS-75 Events work", () => {
  const tiles = indexHtml.match(/class="menu-item"/g) || [];
  assert.ok(tiles.length >= 12);
  assert.doesNotMatch(indexHtml, /events_has75_readiness/);
});
