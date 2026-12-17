import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import crypto from "node:crypto";

const require = createRequire(import.meta.url);
const {
  extractClientIp,
  buildDuffelDeviceHeaders
} = require("../lib/duffel-device-headers.cjs");
const {
  SAFE_USER_MESSAGE,
  isDuffelFraudRejection,
  shouldRetryDuffelFailure,
  buildDuffelOrderFailureResponse,
  computeFraudResponseDueAt,
  normalizeIdempotencyKey
} = require("../lib/duffel-fraud.cjs");
const {
  verifyDuffelWebhookSignature,
  computeDuffelSignature
} = require("../lib/duffel-webhook.cjs");
const { buildTicketInvoiceScaffold } = require("../lib/tickets-invoice-scaffold.cjs");
const { buildTicketsSalesReadiness } = require("../lib/tickets-sales-readiness.cjs");
const { searchOmioJourneys } = require("../lib/omio-adapter.cjs");
const { PRESENTMENT_COUNT } = require("../lib/stripe-supported-currencies-60.cjs");

const tickets = fs.readFileSync("tickets.html", "utf8");
const order = fs.readFileSync("api/flight-order.js", "utf8");
const checkout = fs.readFileSync("lib/tickets-flight-checkout-api.cjs", "utf8");
const webhook = fs.readFileSync("lib/duffel-webhook-api.cjs", "utf8");
const vercel = fs.readFileSync("vercel.json", "utf8");
const apiFiles = fs.readdirSync("api").filter((name) => name.endsWith(".js"));
const admin = fs.readFileSync("admin.html", "utf8");
const privacy = fs.readFileSync("privacy.html", "utf8");
const delivery = fs.readFileSync("delivery.html", "utf8");
const home = fs.readFileSync("havkar-tickets-home.js", "utf8");
const i18n = fs.readFileSync("havkar-tickets-public-i18n.js", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261217090000_ticket_sales_stack.sql", "utf8");

assert.equal(PRESENTMENT_COUNT, 133);
assert.match(tickets, /data-ticket-type="flight"/);
assert.match(tickets, /data-ticket-type="train"/);
assert.match(tickets, /data-ticket-type="bus"/);
assert.match(tickets, /data-ticket-type="ferry"/);
assert.doesNotMatch(tickets, /data-ticket-type="taxi"/);
assert.match(tickets, /\/api\/flight-order/);
assert.match(tickets, /test_mode: true/);
assert.match(tickets, /tickets-pax-picker/);
assert.match(tickets, /133 currencies \+ XLM/);
assert.match(order, /test_mode !== true/);
assert.match(order, /Live Duffel offers are blocked/);
assert.match(order, /buildDuffelDeviceHeaders/);
assert.match(order, /Idempotency-Key/);
assert.match(order, /failClaimedAttempt/);
assert.match(order, /reopenFailedOrderAttempt/);
assert.match(order, /SAFE_USER_MESSAGE|fraud_blocked/);
assert.doesNotMatch(order, /x-forwarded-for"\]/);
assert.match(checkout, /customer_sales_possible !== true/);
assert.match(checkout, /No charge was made/);
assert.match(webhook, /DUFFEL_WEBHOOK_SECRET/);
assert.match(webhook, /Invalid webhook signature/);
assert.equal(apiFiles.length, 12);
assert.match(vercel, /\/api\/flight-checkout/);
assert.match(vercel, /havkarAction=duffelWebhook/);
assert.match(order, /ticketsFlightOrders/);
assert.match(admin, /duffelFraudBadge/);
assert.match(admin, /info@havkar.online/);
assert.match(admin, /tickets_sales_readiness/);
assert.match(privacy, /device IP address and browser User-Agent/);
assert.match(privacy, /generic message/);
assert.match(home, /\/api\/tickets-flight-orders/);
assert.match(i18n, /In-app paid booking stays unavailable\. No payment is taken on this form\./);
assert.match(i18n, /fa: "رزرو پولی داخل برنامه همچنان غیرفعال است/);
assert.match(delivery, /panel-taxi-airport/);
assert.match(migration, /ticket_flight_orders_own_select/);
assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
assert.match(migration, /invoice_tax_review_status/);
assert.doesNotMatch(migration, /raw_ip/);

const spoofed = extractClientIp({
  headers: {
    "x-forwarded-for": "1.2.3.4, 8.8.8.8",
    "x-duffel-device-ip": "9.9.9.9"
  }
});
assert.equal(spoofed, "8.8.8.8");

const trusted = buildDuffelDeviceHeaders({
  headers: {
    "x-real-ip": "8.8.4.4",
    "user-agent": "HAVKAR-Test-Agent",
    "x-duffel-device-ip": "1.1.1.1",
    "x-duffel-device-user-agent": "spoof"
  }
});
assert.equal(trusted["x-duffel-device-ip"], "8.8.4.4");
assert.equal(trusted["x-duffel-device-user-agent"], "HAVKAR-Test-Agent");

assert.equal(
  isDuffelFraudRejection(422, {
    errors: [{ type: "fraud_error", code: "high_fraud_risk" }]
  }),
  true
);
assert.equal(shouldRetryDuffelFailure(422, {
  errors: [{ type: "fraud_error", code: "high_fraud_risk" }]
}), false);

const fraud = buildDuffelOrderFailureResponse(
  422,
  { errors: [{ type: "fraud_error", code: "high_fraud_risk", message: "secret reason" }] },
  { headers: { "x-request-id": "req_secret_123" } }
);
assert.equal(fraud.body.error, SAFE_USER_MESSAGE);
assert.equal(fraud.body.no_retry, true);
assert.equal(fraud.body.duffel, undefined);
assert.doesNotMatch(JSON.stringify(fraud.body), /req_secret_123/);
assert.doesNotMatch(JSON.stringify(fraud.body), /secret reason/);
assert.equal(fraud.requestId, "req_secret_123");

assert.equal(normalizeIdempotencyKey("short"), null);
assert.equal(normalizeIdempotencyKey("order-key-01"), "order-key-01");

const due = new Date(computeFraudResponseDueAt(new Date("2026-12-18T10:00:00.000Z")));
assert.equal(Number.isNaN(due.getTime()), false);

const secret = "whsec_test_ticket_sales";
const raw = Buffer.from('{"id":"wev_1","type":"ping.triggered"}', "utf8");
const ts = String(Math.floor(Date.now() / 1000));
const v1 = computeDuffelSignature(secret, ts, raw);
assert.equal(
  verifyDuffelWebhookSignature(secret, `t=${ts},v1=${v1}`, raw).ok,
  true
);
assert.equal(
  verifyDuffelWebhookSignature(secret, `t=${ts},v1=${"0".repeat(64)}`, raw).ok,
  false
);
assert.equal(verifyDuffelWebhookSignature("", `t=${ts},v1=${v1}`, raw).ok, false);

const invoice = buildTicketInvoiceScaffold({
  order_id: 1,
  booking_reference: "ABC123",
  total_amount: "120.00",
  total_currency: "EUR"
});
assert.equal(invoice.tax_confirmed, false);
assert.equal(invoice.legally_issued, false);
assert.equal(invoice.sdi_submitted, false);
assert.match(invoice.xml_draft, /unreviewed/);
assert.doesNotMatch(invoice.xml_draft, /TaxReviewStatus>confirmed/);

const blocked = buildTicketsSalesReadiness({
  DUFFEL_ACCESS_TOKEN: "duffel_test_example"
});
assert.equal(blocked.customer_sales_possible, false);
assert.equal(blocked.counts.payable_tickets, 0);
assert.equal(blocked.counts.displayable_fiat, 133);
assert.equal(blocked.xlm.tickets_payment_enabled, false);
assert.equal(blocked.stack.live_sales_armed, false);

const omio = await searchOmioJourneys(
  { from: "Milano", to: "Roma", date: "2026-12-20", mode: "train" },
  {}
);
assert.equal(omio.ok, false);
assert.deepEqual(omio.results, []);
assert.match(String(omio.honesty || ""), /fabricat|not live|No journeys/i);

console.log("TICKET_SALES_STACK_TEST_OK");
