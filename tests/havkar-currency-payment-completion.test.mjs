import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  buildCurrencyPaymentCompletion,
  currencyHonestyCounts,
  presentmentCount
} = require("../lib/havkar-currency-payment-completion.cjs");
const {
  healthPaymentMethods,
  transportPaymentMethods
} = require("../lib/havkar-module-payments.cjs");
const {
  moduleCatalog,
  buildGlobalPaymentQuote
} = require("../lib/havkar-global-payments.cjs");
const {
  hotelsCommissionProposal
} = require("../lib/hotels-commission-proposal.cjs");

assert.equal(presentmentCount(), 133);

const counts = currencyHonestyCounts({});
assert.equal(counts.displayable_fiat, 133);
assert.equal(counts.displayable_xlm, 1);
assert.equal(counts.displayable_total, 134);
assert.equal(counts.payable_total, 0);
assert.equal(counts.refundable_total, 0);
assert.equal(counts.settleable_total, 0);
assert.equal(counts.honesty.fake_rates_forbidden, true);

const completion = buildCurrencyPaymentCompletion({});
assert.equal(completion.ok, true);
assert.equal(completion.action, "currency_payment_completion");
assert.equal(completion.presentment_currencies, 133);
assert.equal(completion.xlm_is_not_a_stripe_currency, true);
assert.equal(completion.live_charge_arming, false);
assert.equal(completion.real_xlm_transfers, false);
assert.equal(completion.new_paid_services, false);
assert.equal(completion.home_page_untouched, true);
assert.equal(completion.totals.payable, 0);
assert.equal(completion.totals.refundable, 0);
assert.equal(completion.totals.settleable, 0);
assert.equal(completion.totals.any_section_payable_now, false);
assert.equal(completion.hotels.applied, true);
assert.equal(completion.hotels.host_commission_percent, 10);
assert.equal(completion.hotels.guest_commission_percent, 0);
assert.equal(completion.hotels.live_booking_pay, false);
assert.ok(completion.server.idempotency.sample_ok);
assert.ok(completion.server.stripe_webhook.required_events_count >= 10);
assert.equal(completion.server.fx.invent_rates, false);

const ids = completion.sections.map((s) => s.id);
for (const id of [
  "marketplace",
  "services",
  "jobs",
  "events",
  "ads",
  "health",
  "hotels",
  "transport",
  "ai"
]) {
  assert.ok(ids.includes(id), "missing section " + id);
}
assert.ok(completion.sections.every((s) => s.payable_now === false));
assert.ok(completion.sections.every((s) => s.live_charges === false));

const health = healthPaymentMethods({});
assert.equal(health.charge_allowed_now, false);
assert.equal(health.payable_currency_count, 0);

const transport = transportPaymentMethods({});
assert.equal(transport.payable_currency_count, 0);
assert.ok(transport.methods.every((m) => m.charge_allowed_now === false));

const catalog = moduleCatalog();
const byId = Object.fromEntries(catalog.modules.map((m) => [m.id, m]));
assert.ok(byId.health);
assert.ok(byId.transport);
assert.equal(byId.health.payable_currency_count, 0);
assert.equal(byId.transport.payable_currency_count, 0);
assert.equal(catalog.honesty.payable_total, 0);

const healthQuote = await buildGlobalPaymentQuote({
  module: "health",
  method: "stripe",
  currency: "eur",
  list_price_eur: 19.99
});
assert.equal(healthQuote.ok, false);
assert.equal(healthQuote.code, "HEALTH_LIVE_BILLING_OFF");

const transportQuote = await buildGlobalPaymentQuote({
  module: "transport",
  method: "stripe",
  currency: "eur",
  list_price_eur: 50
});
assert.equal(transportQuote.ok, false);
assert.equal(transportQuote.code, "TRANSPORT_COLLECTION_OFF");

const hotelsFin = hotelsCommissionProposal();
assert.equal(hotelsFin.applied, true);
assert.equal(hotelsFin.host_commission_percent, 10);
assert.equal(hotelsFin.guest_commission_percent, 0);

const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
assert.match(api, /currency_payment_completion/);
assert.match(api, /health_payment_methods/);
assert.match(api, /transport_payment_methods/);
assert.match(
  api,
  /if \(action === "health_payment_methods"\) \{\s*return false;/
);

const index = fs.readFileSync("index.html", "utf8");
assert.ok(index.length > 100);

console.log("HAVKAR_CURRENCY_PAYMENT_COMPLETION_TEST_OK");
