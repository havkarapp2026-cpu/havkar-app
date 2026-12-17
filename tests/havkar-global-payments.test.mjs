import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  moduleCatalog,
  buildGlobalPaymentQuote,
  refuseLiveCheckout,
  AI_CREDIT_PACKS,
  JOB_LISTING_PLANS
} = require("../lib/havkar-global-payments.cjs");
const {
  evaluateStellarCheckout,
  ALLOWED_XLM_FLOWS
} = require("../lib/stellar-checkout.cjs");

const catalog = moduleCatalog();
assert.equal(catalog.ok, true);
assert.equal(typeof catalog.public_live_checkout, "boolean");
assert.ok(catalog.stripe.currency_count >= 130);
assert.equal(catalog.stripe.fixed_60_limit_removed, true);
assert.ok(Array.isArray(catalog.modules));
assert.ok(catalog.modules.length >= 9);

const byId = Object.fromEntries(catalog.modules.map((row) => [row.id, row]));
assert.ok(["implemented_gated", "live_armed"].includes(byId.marketplace.xlm));
assert.ok(["implemented_gated", "live_armed"].includes(byId.services.xlm));
assert.ok(["implemented_gated", "live_armed"].includes(byId.events.xlm));
assert.ok(["implemented_gated", "live_armed"].includes(byId.jobs.xlm));
assert.ok(["implemented_gated", "live_armed"].includes(byId.ai.xlm));
assert.ok(["implemented_gated", "live_armed"].includes(byId.ads.xlm));
assert.ok(["implemented_gated", "live_armed"].includes(byId.business.xlm));
assert.equal(byId.flights.xlm, "blocked_pending_duffel_live");
assert.equal(byId.flights.stripe, "blocked_pending_duffel_live");
assert.ok(byId.health);
assert.equal(byId.health.charge_allowed_now, false);
assert.equal(byId.health.payable_currency_count, 0);
assert.ok(byId.transport);
assert.equal(byId.transport.payable_currency_count, 0);
assert.equal(byId.omio_rail.checkout_controller, "external_partner");
assert.equal(byId.omio_rail.xlm, "not_applicable");
assert.equal(byId.trade.xlm, "refused");
assert.equal(catalog.honesty.displayable_fiat >= 130, true);
assert.equal(catalog.honesty.payable_total, 0);

assert.ok(ALLOWED_XLM_FLOWS.includes("jobs_listing"));
assert.ok(ALLOWED_XLM_FLOWS.includes("ai_credits"));
assert.ok(ALLOWED_XLM_FLOWS.includes("ads"));
assert.ok(ALLOWED_XLM_FLOWS.includes("business_listing"));
assert.ok(ALLOWED_XLM_FLOWS.includes("flights"));

const jobsQuote = evaluateStellarCheckout({
  flow: "jobs_listing",
  price: 19.99,
  subject_id: "123",
  idempotency_key: "jobs-list-12345678"
});
assert.equal(jobsQuote.ok, true);
assert.equal(jobsQuote.paid, false);

const aiQuote = evaluateStellarCheckout({
  flow: "ai_credits",
  price: AI_CREDIT_PACKS[0].list_price_eur,
  subject_id: AI_CREDIT_PACKS[0].id,
  idempotency_key: "ai-credits-12345678"
});
assert.equal(aiQuote.ok, true);

const legacyAi = evaluateStellarCheckout({
  flow: "ai",
  price: 10,
  idempotency_key: "legacy-ai-12345678"
});
assert.equal(legacyAi.code, "XLM_RECURRING_UNSUPPORTED");

const recurring = evaluateStellarCheckout({
  flow: "subscription",
  price: 10,
  idempotency_key: "sub-12345678"
});
assert.equal(recurring.code, "XLM_RECURRING_UNSUPPORTED");

const stripeQuote = await buildGlobalPaymentQuote({
  module: "ai",
  method: "stripe",
  currency: "usd",
  subject_id: "ai_credits_plus"
});
assert.equal(stripeQuote.ok, true);
assert.equal(stripeQuote.paid, undefined);
assert.ok(stripeQuote.quote.fx_source || stripeQuote.quote.fx_provider);
assert.ok(stripeQuote.quote.fx_expires_at || stripeQuote.quote.fx_date);
assert.equal(stripeQuote.live_checkout_allowed, false);

const refused = refuseLiveCheckout("stripe");
if (catalog.public_live_checkout) {
  assert.equal(refused.ok, true);
  assert.equal(refused.public_live_checkout, true);
} else {
  assert.equal(refused.ok, false);
  assert.match(String(refused.code), /NOT_ARMED/);
}

const api = fs.readFileSync("api/create-event-checkout.js", "utf8");
assert.match(api, /isGlobalPaymentsRequest/);
assert.match(api, /global_payments_catalog/);
assert.match(api, /refuseLiveCheckout/);

const paymentsLib = fs.readFileSync("lib/havkar-global-payments.cjs", "utf8");
assert.match(paymentsLib, /jobs_listing/);
assert.match(paymentsLib, /ai_credits/);
assert.match(paymentsLib, /business_listing/);

const vercel = fs.readFileSync("vercel.json", "utf8");
assert.match(vercel, /\/api\/global-payments/);

const aiHtml = fs.readFileSync("havkar-ai.html", "utf8");
assert.doesNotMatch(aiHtml, /ai_credits_plus/);
assert.doesNotMatch(aiHtml, /\/api\/global-payments/);
assert.match(aiHtml, /€7\.99/);
assert.match(aiHtml, /€14\.99/);
assert.match(aiHtml, /€29\.99/);

assert.equal(JOB_LISTING_PLANS.length >= 1, true);

console.log("HAVKAR_GLOBAL_PAYMENTS_TEST_OK");
