#!/usr/bin/env node
/**
 * Ensure HAVKAR AI Stripe monthly Prices exist (Plus €7.99 / Pro €14.99 / Business €29.99).
 * Reuses STRIPE_SECRET_KEY from the environment. Does not print the secret.
 *
 * Usage:
 *   STRIPE_SECRET_KEY=sk_... node scripts/havkar-ai-ensure-stripe-prices.mjs
 *
 * Then set Edge secrets for havkar-ai-billing:
 *   STRIPE_AI_PLUS_PRICE_ID / STRIPE_AI_PRO_PRICE_ID / STRIPE_AI_BUSINESS_PRICE_ID
 */

const EXPECTED = Object.freeze([
  { plan: "plus", unit: 799, name: "HAVKAR AI PLUS" },
  { plan: "pro", unit: 1499, name: "HAVKAR AI PRO" },
  { plan: "business", unit: 2999, name: "HAVKAR AI BUSINESS" }
]);

const key = String(process.env.STRIPE_SECRET_KEY || "");
const mode = key.startsWith("sk_live_") ? "live" : key.startsWith("sk_test_") ? "test" : "";
if (!mode) {
  console.error(JSON.stringify({ ok: false, error: "STRIPE_SECRET_KEY must be sk_test_ or sk_live_" }));
  process.exit(1);
}

async function stripe(path, method = "GET", fields) {
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + key,
      ...(fields ? { "Content-Type": "application/x-www-form-urlencoded" } : {})
    },
    body: fields ? new URLSearchParams(fields) : undefined
  });
  const payload = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, payload };
}

function matchPrice(price, expected) {
  const product = price && price.product && typeof price.product === "object" ? price.product : {};
  const recurring = price && price.recurring ? price.recurring : {};
  return price
    && price.active === true
    && price.livemode === (mode === "live")
    && price.currency === "eur"
    && price.unit_amount === expected.unit
    && price.type === "recurring"
    && recurring.interval === "month"
    && recurring.interval_count === 1
    && product.active === true
    && product.name === expected.name
    && typeof price.id === "string"
    && price.id.startsWith("price_");
}

async function ensureProduct(name) {
  const listed = await stripe("products?limit=100&active=true");
  if (!listed.ok) throw new Error("products_list_failed_" + listed.status);
  const hits = (listed.payload.data || []).filter((product) => product.active && product.name === name);
  if (hits.length === 1) return hits[0].id;
  if (hits.length > 1) throw new Error("ambiguous_product_" + name);
  const created = await stripe("products", "POST", { name, "metadata[havkar_product]": "ai_subscription" });
  if (!created.ok || !created.payload || !created.payload.id) throw new Error("product_create_failed_" + name);
  return created.payload.id;
}

async function ensurePrice(expected) {
  const listed = await stripe("prices?limit=100&expand[]=data.product&active=true");
  if (!listed.ok) throw new Error("prices_list_failed_" + listed.status);
  const hits = (listed.payload.data || []).filter((price) => matchPrice(price, expected));
  if (hits.length === 1) {
    return { plan: expected.plan, price_id: hits[0].id, created: false };
  }
  if (hits.length > 1) throw new Error("ambiguous_price_" + expected.plan);
  const productId = await ensureProduct(expected.name);
  const created = await stripe("prices", "POST", {
    currency: "eur",
    unit_amount: String(expected.unit),
    "recurring[interval]": "month",
    "recurring[interval_count]": "1",
    product: productId,
    "metadata[havkar_product]": "ai_subscription",
    "metadata[plan]": expected.plan
  });
  if (!created.ok || !created.payload || !created.payload.id) {
    throw new Error("price_create_failed_" + expected.plan);
  }
  return { plan: expected.plan, price_id: created.payload.id, created: true };
}

const rows = [];
for (const expected of EXPECTED) {
  rows.push(await ensurePrice(expected));
}

console.log(JSON.stringify({
  ok: true,
  mode,
  prices: rows,
  edge_secrets: {
    STRIPE_AI_PLUS_PRICE_ID: rows.find((row) => row.plan === "plus").price_id,
    STRIPE_AI_PRO_PRICE_ID: rows.find((row) => row.plan === "pro").price_id,
    STRIPE_AI_BUSINESS_PRICE_ID: rows.find((row) => row.plan === "business").price_id
  },
  note: "Set these three IDs on Supabase Edge secrets for havkar-ai-billing (Production + Staging). Do not commit secrets."
}, null, 2));
