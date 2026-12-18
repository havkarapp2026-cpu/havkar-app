import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildTicketsSalesReadiness } = require("../lib/tickets-sales-readiness.cjs");
const { PRESENTMENT_COUNT } = require("../lib/stripe-supported-currencies-60.cjs");

const tickets = fs.readFileSync("tickets.html", "utf8");
const home = fs.readFileSync("havkar-tickets-home.js", "utf8");
const i18n = fs.readFileSync("havkar-tickets-public-i18n.js", "utf8");
const admin = fs.readFileSync("admin.html", "utf8");
const selectSrc = fs.readFileSync("havkar-currency-select.js", "utf8");
const order = fs.readFileSync("api/flight-order.js", "utf8");
const delivery = fs.readFileSync("delivery.html", "utf8");

assert.equal(PRESENTMENT_COUNT, 133);
assert.match(tickets, /data-ticket-type="flight"/);
assert.match(tickets, /data-ticket-type="train"/);
assert.match(tickets, /data-ticket-type="bus"/);
assert.match(tickets, /data-ticket-type="ferry"/);
assert.doesNotMatch(tickets, /data-ticket-type="taxi"/);
assert.doesNotMatch(tickets, /API key=/);
assert.doesNotMatch(tickets, /OMIO_API_KEY/);
assert.doesNotMatch(tickets, /Ticket commissions follow/);
assert.match(tickets, /133 currencies \+ XLM/);
assert.match(tickets, /id="ticketsSearchCurrency"/);
assert.match(tickets, /havkar-tickets-public-i18n\.js/);
assert.match(i18n, /جستجوی پرواز پس از ورود در دسترس است/);
assert.match(i18n, /Sign in so HAVKAR can look up a real airport/);
assert.match(home, /setStatusLines\("ticketsModeHonesty"/);
assert.match(tickets, /havkar-tickets-public-i18n\.js"><\/script>[\s\S]*HAVKAR_CURRENCY_SELECT\.mount[\s\S]*<script src="\/havkar-tickets-home\.js"/);
assert.match(home, /ticketsFilterCarrier/);
assert.match(selectSrc, /Tickets card collection: off/);
assert.match(selectSrc, /Confirmed on the partner checkout/);
assert.match(admin, /travelTicketsOps/);
assert.match(admin, /tickets_sales_readiness/);
assert.match(admin, /\/api\/currency-matrix/);
assert.doesNotMatch(tickets, /TEST MODE/);
assert.doesNotMatch(tickets, /Marketplace 5%/);
assert.doesNotMatch(tickets, /Stripe settlement/);
assert.doesNotMatch(tickets, /Omio Impact/);
assert.doesNotMatch(tickets, /Owner payment gates/);
assert.match(tickets, /havkar-map-pro-badge\[data-kind="plus"\]/);
assert.match(tickets, /html\[data-theme="dark"\] body/);
assert.match(tickets, /Street, satellite, traffic, rain and camera layers stay available from licensed sources/);
assert.match(tickets, /havkar-trip-plus/);
assert.match(i18n, /مدت کوتاه‌تر/);
assert.doesNotMatch(tickets, />Any</);
assert.match(i18n, /لایه‌های خیابان، ماهواره، ترافیک، باران و دوربین از منابع دارای مجوز در دسترس می‌مانند/);
assert.doesNotMatch(tickets, /Checking partner API/);
const checkout = fs.readFileSync("api/create-event-checkout.js", "utf8");
assert.match(checkout, /action === "tickets_sales_readiness"/);
assert.match(order, /test_mode !== true/);
assert.match(order, /Live Duffel offers are blocked/);
assert.match(delivery, /panel-taxi-airport/);

const blocked = buildTicketsSalesReadiness({
  DUFFEL_ACCESS_TOKEN: "duffel_test_example",
  HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED: "true",
  HAVKAR_DUFFEL_SETTLEMENT_VERIFIED: "true",
  HAVKAR_DUFFEL_KYC_VERIFIED: "true",
  HAVKAR_TICKETS_LIVE_SALES_ENABLED: "true"
});
assert.equal(blocked.customer_sales_possible, false);
assert.equal(blocked.duffel.token_mode, "test");
assert.equal(blocked.counts.displayable_fiat, 133);
assert.equal(blocked.counts.payable_tickets, 0);
assert.equal(blocked.xlm.tickets_payment_enabled, false);

const liveReady = buildTicketsSalesReadiness({
  DUFFEL_ACCESS_TOKEN: "duffel_live_example",
  HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED: "true",
  HAVKAR_DUFFEL_SETTLEMENT_VERIFIED: "true",
  HAVKAR_DUFFEL_KYC_VERIFIED: "true",
  HAVKAR_TICKETS_LIVE_SALES_ENABLED: "true",
  OMIO_AFFILIATE_ID: "7763968"
});
assert.equal(liveReady.duffel.token_mode, "live");
assert.equal(liveReady.customer_sales_possible, true);

const stopped = buildTicketsSalesReadiness({
  DUFFEL_ACCESS_TOKEN: "duffel_live_example",
  HAVKAR_DUFFEL_LIVE_ORDERS_ENABLED: "true",
  HAVKAR_DUFFEL_SETTLEMENT_VERIFIED: "true",
  HAVKAR_DUFFEL_KYC_VERIFIED: "true",
  HAVKAR_TICKETS_LIVE_SALES_ENABLED: "true",
  HAVKAR_TICKETS_SALES_EMERGENCY_STOP: "true"
});
assert.equal(stopped.customer_sales_possible, false);

console.log("TICKETS_LIVE_ACTIVATION_TEST_OK");
