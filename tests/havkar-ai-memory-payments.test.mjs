import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import {
  extractRememberedFact,
  memoryInstruction,
  subscriptionChange,
  paidAiServicesEnabled
} from "../supabase/functions/havkar-ai-assistant/policy.mjs";
import {
  PRESENTMENT_CODES,
  classifyFiat,
  entitlementStatus,
  aiPaidSalesEnabled
} from "../supabase/functions/havkar-ai-billing/state.mjs";

const require = createRequire(import.meta.url);
const payments = require("../lib/havkar-ai-payments.cjs");

const page = fs.readFileSync("havkar-ai.html", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const billing = fs.readFileSync("supabase/functions/havkar-ai-billing/index.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261217153000_ai_memory_and_subscription_lifecycle.sql", "utf8");

assert.equal(PRESENTMENT_CODES.length, 133);
assert.equal(payments.PLAN_PRICES_EUR.plus, 7.99);
assert.equal(payments.PLAN_PRICES_EUR.pro, 14.99);
assert.equal(payments.PLAN_PRICES_EUR.business, 29.99);
assert.equal(payments.aiPaidSalesEnabled({}), false);
assert.equal(payments.checkoutGate({}).status, 403);
assert.equal(aiPaidSalesEnabled({}), false);
assert.equal(paidAiServicesEnabled({ HAVKAR_REAL_PAYMENTS_ENABLED: "true" }), true);

const eur = classifyFiat("eur", { EUR: 1 });
assert.equal(eur.displayable, true);
assert.equal(eur.payable, true);
assert.equal(eur.settleable, true);

const usd = classifyFiat("usd", { USD: 1.1 });
assert.equal(usd.displayable, true);
assert.equal(usd.payable, true);
assert.equal(usd.settleable, false);

const missing = classifyFiat("usd", { EUR: 1 });
assert.equal(missing.displayable, true);
assert.equal(missing.payable, false);

assert.equal(extractRememberedFact("Please remember that I prefer Persian replies."), "I prefer Persian replies");
assert.equal(extractRememberedFact("hello"), "");
assert.equal(extractRememberedFact("Save to my memory: restaurant budget is €25,000."), "restaurant budget is €25,000");
assert.match(memoryInstruction(["Prefers Persian"]), /Prefers Persian/);
assert.equal(memoryInstruction([]), "");
assert.match(edge, /Updated your HAVKAR AI memory|action: "replaced"/);

const renewed = subscriptionChange({
  eventType: "invoice.paid",
  stripeStatus: "active",
  priceId: "price_plus",
  prices: { plus: "price_plus", pro: "price_pro", business: "price_biz" }
});
assert.equal(renewed.status, "active");
assert.equal(renewed.plan_code, "plus");

const canceled = subscriptionChange({
  eventType: "customer.subscription.deleted",
  stripeStatus: "canceled",
  metadataPlan: "plus"
});
assert.equal(canceled.status, "canceled");
assert.equal(canceled.plan_code, "free");

assert.equal(entitlementStatus("invoice.paid", "active", false), "active");
assert.equal(entitlementStatus("customer.subscription.deleted", "canceled", false), "canceled");
assert.equal(entitlementStatus("invoice.payment_failed", "past_due", false), "past_due");

assert.match(page, /id="memoryPanel"/);
assert.match(page, /id="memoryStatus"/);
assert.match(page, /ai_memories/);
assert.match(page, /ai_memory_settings/);
assert.match(page, /Paid plans cannot be purchased yet\./);
assert.match(page, /havkar-ai-billing/);
assert.match(page, /refreshAiSalesGate/);
assert.match(page, /checkout\.stripe\.com/);
assert.match(page, /€7\.99 a month/);
assert.match(page, /header-ai-footer\.png\?v=ai-footer-clear-2/);
assert.match(page, /header-ai-footer\.png\?v=ai-reply-logo-1/);

assert.match(edge, /loadUserMemory/);
assert.match(edge, /applyChatMemory/);
assert.match(edge, /memoryInstruction/);
assert.match(edge, /\.eq\("user_id", userId\)/);
assert.match(migration, /ai_memories_select_own/);
assert.match(migration, /expire_ai_subscriptions/);
assert.match(migration, /confirm_ai_payment_settlement/);
assert.match(billing, /Paid AI subscriptions are paused/);
assert.match(billing, /record_ai_billing_event/);
assert.match(billing, /PRESENTMENT_CODES/);
assert.match(billing, /settlement_currency: "EUR"/);
assert.match(billing, /automatic_renewal: false/);

const quote = await payments.quoteAiPlan({ plan: "plus", currency: "eur", method: "stripe" }, {});
assert.equal(quote.ok, true);
assert.equal(quote.list_price_eur, 7.99);
assert.equal(quote.settlement_currency, "EUR");
assert.equal(quote.payable_now, false);

const xlm = await payments.quoteAiPlan({ plan: "pro", method: "xlm" }, {});
assert.equal(xlm.ok, true);
assert.equal(xlm.settlement_currency, "XLM");
assert.equal(xlm.automatic_renewal, false);
assert.equal(xlm.list_price_eur, 14.99);
assert.match(String(xlm.display_amount || ""), /^\d+\.\d{7}$/);
assert.equal(xlm.payable_now, false);

console.log("HAVKAR_AI_MEMORY_PAYMENTS_TEST_OK");
