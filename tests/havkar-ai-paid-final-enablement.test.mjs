import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import {
  PRESENTMENT_CODES,
  catalogMatch,
  aiPaidSalesEnabled,
  isStripeLiveSecret,
  isStripeTestSecret,
  stripeSecretModeFromKey
} from "../supabase/functions/havkar-ai-billing/state.mjs";

const require = createRequire(import.meta.url);
const payments = require("../lib/havkar-ai-payments.cjs");

const page = fs.readFileSync("havkar-ai.html", "utf8");
const billing = fs.readFileSync("supabase/functions/havkar-ai-billing/index.ts", "utf8");
const phrases = fs.readFileSync("havkar-ai-phrases.js", "utf8");

assert.equal(PRESENTMENT_CODES.length, 133);
assert.equal(payments.PLAN_PRICES_EUR.plus, 7.99);
assert.equal(payments.PLAN_PRICES_EUR.pro, 14.99);
assert.equal(payments.PLAN_PRICES_EUR.business, 29.99);
assert.equal(aiPaidSalesEnabled({}), false);
assert.equal(payments.checkoutGate({}).sales_enabled, false);
assert.equal(stripeSecretModeFromKey("sk_live_x"), "live");
assert.equal(stripeSecretModeFromKey("rk_live_x"), "live");
assert.equal(stripeSecretModeFromKey("sk_test_x"), "test");
assert.equal(stripeSecretModeFromKey("rk_test_x"), "test");
assert.equal(stripeSecretModeFromKey(' "rk_live_x" '), "live");
assert.equal(isStripeLiveSecret("rk_live_x"), true);
assert.equal(isStripeTestSecret("rk_test_x"), true);
assert.equal(isStripeLiveSecret("sk_test_x"), false);

const pausedCatalog = await payments.buildAiCurrencyCatalog({});
assert.equal(pausedCatalog.sales_enabled, false);
assert.equal(pausedCatalog.payable_now_count, 0);
assert.equal(pausedCatalog.fiat.every((row) => row.payable_now === false), true);
assert.equal(pausedCatalog.xlm.payable_now, false);

const quote = await payments.quoteAiPlan({ plan: "plus", currency: "eur", method: "stripe" }, {});
assert.equal(quote.ok, true);
assert.equal(quote.payable_now, false);
assert.equal(quote.list_price_eur, 7.99);

assert.match(billing, /payable_now: salesOn && row\.payable === true/);
assert.match(billing, /function stripeSecretKey/);
assert.match(billing, /sk_live_/);
assert.match(billing, /sales_enabled: salesOn/);
assert.match(billing, /Paid AI subscriptions are paused/);
assert.match(billing, /billing_readiness/);
assert.match(billing, /stripe_ai_prices_configured/);
assert.match(billing, /stripe_ai_prices_reachable/);
assert.match(billing, /stripe_webhook_secret_present/);
assert.match(billing, /stripe_secret_mode/);
assert.match(billing, /stripe_secret_usable/);
assert.match(billing, /stripe_live_flag/);
assert.match(billing, /stripe_key_family/);
assert.match(billing, /rk_live/);
assert.match(billing, /isStripeLiveSecret/);
assert.match(billing, /probe_unpaid_checkout/);
assert.match(billing, /probe_test_lifecycle/);
assert.match(billing, /async function requireOwnerProbe/);
assert.match(billing, /havkar_ai_user_is_owner/);
assert.match(billing, /if \(action === "probe_unpaid_checkout"\) return probeUnpaidCheckout\(request, headers, admin, body\)/);
assert.match(billing, /if \(action === "probe_test_lifecycle"\) return probeTestLifecycle\(request, headers, admin, body\)/);
assert.match(billing, /stripeSignatureValid/);
assert.match(billing, /Invalid webhook signature/);
assert.match(billing, /test_helpers\/test_clocks/);
assert.match(billing, /tok_visa/);
assert.match(billing, /checkout\/sessions\/.*\/expire/);
assert.match(billing, /pay_url_returned: false/);
assert.match(billing, /portal_url_returned: false/);
assert.doesNotMatch(billing, /HAVKAR_AI_PAID_SALES_ENABLED=true/);
assert.doesNotMatch(billing, /sales_enabled: false,\n\s*checkout_paused: true/);
assert.doesNotMatch(billing, /sk_live_[A-Za-z0-9]{8,}/);
assert.doesNotMatch(billing, /whsec_[A-Za-z0-9]/);

assert.match(page, /havkar-ai-billing/);
assert.match(page, /refreshAiSalesGate/);
assert.match(page, /startAiCheckout/);
assert.match(page, /openAiBillingPortal/);
assert.match(page, /id="plansSalesNote"/);
assert.match(page, /Paid plans cannot be purchased yet\./);
assert.match(page, /checkout\.stripe\.com/);
assert.match(page, /billing\.stripe\.com/);
assert.match(page, /imageTool \|\| imagePath[\s\S]*interfaceText\("The image is ready\."\)/);
assert.doesNotMatch(page, /const answer = partial \|\| "The image is ready\."/);

const policy = fs.readFileSync("supabase/functions/havkar-ai-assistant/policy.mjs", "utf8");
assert.match(policy, /function imageFactualRestraint/);
assert.match(policy, /Do not invent founding dates/);
assert.match(policy, /slogans, taglines/);
assert.match(policy, /imageFactualRestraint\(\)/);

assert.match(phrases, /Choose a paid plan\. Billing activates only after payment is confirmed\./);
assert.match(phrases, /Opening secure checkout…/);

const testMatch = catalogMatch([{
  id: "price_test_plus",
  active: true,
  livemode: false,
  currency: "eur",
  unit_amount: 799,
  type: "recurring",
  recurring: { interval: "month", interval_count: 1 },
  product: { active: true, name: "HAVKAR AI PLUS" }
}], { unitAmount: 799, productName: "HAVKAR AI PLUS" }, false);
assert.equal(testMatch, "price_test_plus");

const liveMismatch = catalogMatch([{
  id: "price_live_plus",
  active: true,
  livemode: true,
  currency: "eur",
  unit_amount: 799,
  type: "recurring",
  recurring: { interval: "month", interval_count: 1 },
  product: { active: true, name: "HAVKAR AI PLUS" }
}], { unitAmount: 799, productName: "HAVKAR AI PLUS" }, false);
assert.equal(liveMismatch, "");

console.log("HAVKAR_AI_PAID_FINAL_ENABLEMENT_TEST_OK");
