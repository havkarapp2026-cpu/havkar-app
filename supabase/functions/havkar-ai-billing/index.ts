import { createClient } from "npm:@supabase/supabase-js@2";
import {
  PLAN_PRICES_EUR,
  PRESENTMENT_CODES,
  aiPaidSalesEnabled,
  catalogMatch,
  classifyFiat,
  customerIdFrom,
  entitlementStatus,
  expectedPrice,
  isStripeLiveSecret,
  isStripeTestSecret,
  normalizeStripeSecret,
  paidPlan,
  priceIdFrom,
  storedCancelFlag,
  storedPeriodEnd,
  stripeSecretModeFromKey,
  subscriptionIdFrom
} from "./state.mjs";

const ALLOWED_ORIGINS = new Set([
  "https://havkar-app.vercel.app",
  "https://havkar.online",
  "https://www.havkar.online",
  "https://testnet.havkar.online",
  "https://staging.havkar.online"
]);

function json(status, body, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
  if (origin && (ALLOWED_ORIGINS.has(origin) || origin.endsWith(".vercel.app"))) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function bearerToken(request) {
  const header = request.headers.get("Authorization") || "";
  if (!header.startsWith("Bearer ")) return "";
  const token = header.slice(7).trim();
  if (!token || token.startsWith("sb_") || token.split(".").length !== 3) return "";
  return token;
}

function envMap() {
  return {
    HAVKAR_AI_PAID_SALES_ENABLED: Deno.env.get("HAVKAR_AI_PAID_SALES_ENABLED") || "",
    HAVKAR_REAL_PAYMENTS_ENABLED: Deno.env.get("HAVKAR_REAL_PAYMENTS_ENABLED") || "",
    HAVKAR_STRIPE_LIVE_ENABLED: Deno.env.get("HAVKAR_STRIPE_LIVE_ENABLED") || "",
    HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED: Deno.env.get("HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED") || "",
    HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: Deno.env.get("HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION") || ""
  };
}

function salesPaused() {
  const env = envMap();
  return !(
    aiPaidSalesEnabled(env) &&
    env.HAVKAR_REAL_PAYMENTS_ENABLED === "true"
  );
}

function salesArmed() {
  return !salesPaused();
}

function stripeSecretKey() {
  // Webhooks must keep working after cancel/renew even if new AI sales stay paused.
  // Checkout/portal still require salesArmed() separately.
  // Accept standard (sk_) and restricted (rk_) keys — same as other HAVKAR Stripe paths.
  const key = normalizeStripeSecret(Deno.env.get("STRIPE_SECRET_KEY") || "");
  const env = envMap();
  if (env.HAVKAR_STRIPE_LIVE_ENABLED === "true" && isStripeLiveSecret(key)) {
    return key;
  }
  return isStripeTestSecret(key) ? key : "";
}

function stripeLiveMode() {
  return isStripeLiveSecret(stripeSecretKey());
}

function priceEnv() {
  return {
    plus: String(Deno.env.get("STRIPE_AI_PLUS_PRICE_ID") || ""),
    pro: String(Deno.env.get("STRIPE_AI_PRO_PRICE_ID") || ""),
    business: String(Deno.env.get("STRIPE_AI_BUSINESS_PRICE_ID") || "")
  };
}

function pricesConfigured(prices) {
  return prices.plus.startsWith("price_") && prices.pro.startsWith("price_") && prices.business.startsWith("price_");
}

function priceId(plan, prices) {
  const value = plan === "plus" ? prices.plus : plan === "pro" ? prices.pro : plan === "business" ? prices.business : "";
  return value.startsWith("price_") ? value : "";
}

function planForPrice(priceIdValue, prices) {
  const id = String(priceIdValue || "");
  if (!id.startsWith("price_")) return "";
  if (id === prices.plus) return "plus";
  if (id === prices.pro) return "pro";
  if (id === prices.business) return "business";
  return "";
}

async function stripeForm(path, key, fields, idempotencyKey) {
  const headers: Record<string, string> = {
    Authorization: "Bearer " + key,
    "Content-Type": "application/x-www-form-urlencoded"
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const body = new URLSearchParams();
  for (const [name, value] of Object.entries(fields || {})) {
    if (Array.isArray(value)) {
      for (const item of value) body.append(name, String(item));
    } else if (value != null) {
      body.append(name, String(value));
    }
  }
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    method: "POST",
    headers,
    body
  });
  const payload = await response.json().catch(() => null);
  return { ok: response.ok, payload };
}

async function stripeGet(path, key) {
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    headers: { Authorization: "Bearer " + key }
  });
  const payload = await response.json().catch(() => null);
  return { ok: response.ok, payload };
}

async function resolvePrice(key, plan, configured) {
  const expected = expectedPrice(plan);
  if (!expected) return "";
  const liveMode = isStripeLiveSecret(key);
  if (configured.startsWith("price_")) {
    const direct = await stripeGet("prices/" + encodeURIComponent(configured) + "?expand[]=product", key);
    if (direct.ok && catalogMatch([direct.payload], expected, liveMode) === configured) return configured;
  }
  const listed = await stripeGet("prices?limit=100&expand[]=data.product", key);
  const data = listed.ok && listed.payload && Array.isArray(listed.payload.data) ? listed.payload.data : [];
  return catalogMatch(data, expected, liveMode);
}

function allowedReturnUrl(value) {
  return typeof value === "string" && (
    value.startsWith("https://checkout.stripe.com/") ||
    value.startsWith("https://billing.stripe.com/")
  );
}

async function signedInUser(admin, request) {
  const accessToken = bearerToken(request);
  if (!accessToken) return null;
  const userResult = await admin.auth.getUser(accessToken);
  return userResult.error || !userResult.data?.user?.id ? null : userResult.data.user;
}

async function verifiedOwnerIdentity(admin, userId) {
  if (!userId) return false;
  try {
    const result = await admin.rpc("havkar_ai_user_is_owner", { p_user_id: userId });
    return result.error ? false : result.data === true;
  } catch {
    return false;
  }
}

const probeHits = new Map();

function allowProbeRate(userId) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxHits = 8;
  const recent = (probeHits.get(userId) || []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= maxHits) {
    probeHits.set(userId, recent);
    return false;
  }
  recent.push(now);
  probeHits.set(userId, recent);
  return true;
}

async function requireOwnerProbe(request, admin, headers) {
  const user = await signedInUser(admin, request);
  if (!user) {
    return { ok: false, response: json(401, { ok: false, error: "Sign in before using the assistant." }, headers) };
  }
  const owner = await verifiedOwnerIdentity(admin, user.id);
  if (!owner) {
    return { ok: false, response: json(403, { ok: false, error: "Owner authorization is required." }, headers) };
  }
  if (!allowProbeRate(user.id)) {
    return { ok: false, response: json(429, { ok: false, error: "Probe rate limit reached." }, headers) };
  }
  return { ok: true, user };
}

function toStroops(value) {
  const raw = Number(value).toFixed(7);
  if (!/^\d+(\.\d+)?$/.test(raw)) return null;
  const parts = raw.split(".");
  return BigInt(parts[0]) * 10000000n + BigInt((parts[1] || "0000000").slice(0, 7));
}

function xlmFromEur(eurAmount, eurPerXlm) {
  const eur = toStroops(eurAmount);
  const rate = toStroops(eurPerXlm);
  if (eur == null || rate == null || rate <= 0n) return "";
  const stroops = (eur * 10000000n + rate / 2n) / rate;
  const whole = stroops / 10000000n;
  const fraction = (stroops % 10000000n).toString().padStart(7, "0");
  return whole.toString() + "." + fraction;
}

async function fetchEurPerXlm() {
  const response = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=eur&include_last_updated_at=true",
    { headers: { Accept: "application/json" } }
  );
  if (!response.ok) return null;
  const body = await response.json().catch(() => null);
  const price = Number(body && body.stellar && body.stellar.eur);
  const updated = Number(body && body.stellar && body.stellar.last_updated_at);
  if (!Number.isFinite(price) || price <= 0) return null;
  if (Number.isFinite(updated) && (Date.now() / 1000) - updated > 300) return null;
  return { price, source: "coingecko:stellar:eur" };
}

async function fetchEurRates() {
  const primaryResponse = await fetch("https://api.frankfurter.app/latest?from=EUR", {
    headers: { Accept: "application/json" }
  });
  if (!primaryResponse.ok) return null;
  const primary = await primaryResponse.json().catch(() => null);
  if (!primary || typeof primary.rates !== "object") return null;
  const rates = Object.assign({ EUR: 1 }, primary.rates);
  try {
    const secondaryResponse = await fetch("https://open.er-api.com/v6/latest/EUR", {
      headers: { Accept: "application/json" }
    });
    const secondary = await secondaryResponse.json().catch(() => null);
    if (secondary && secondary.result === "success" && secondary.rates) {
      for (const [code, value] of Object.entries(secondary.rates)) {
        const key = String(code || "").toUpperCase();
        if (rates[key] == null && Number(value) > 0) rates[key] = Number(value);
      }
    }
  } catch {
    /* Secondary fill is optional. Missing rates stay missing. */
  }
  return { date: primary.date || null, rates, source: "frankfurter.app" };
}

function stripeSecretMode() {
  return stripeSecretModeFromKey(Deno.env.get("STRIPE_SECRET_KEY") || "");
}

async function verifyConfiguredPrices(key, prices) {
  const out = { plus: false, pro: false, business: false };
  if (!key || !pricesConfigured(prices)) {
    return { prices_reachable: false, plans: out };
  }
  for (const plan of ["plus", "pro", "business"]) {
    const configured = priceId(plan, prices);
    if (!configured) continue;
    const direct = await stripeGet("prices/" + encodeURIComponent(configured) + "?expand[]=product", key);
    if (!direct.ok) continue;
    const liveMode = isStripeLiveSecret(key);
    out[plan] = catalogMatch([direct.payload], expectedPrice(plan), liveMode) === configured;
  }
  return {
    prices_reachable: out.plus === true && out.pro === true && out.business === true,
    plans: out
  };
}

async function billingReadiness() {
  const prices = priceEnv();
  const key = stripeSecretKey();
  const mode = stripeSecretMode();
  const env = envMap();
  const webhook = String(Deno.env.get("STRIPE_WEBHOOK_SECRET") || "");
  const priceCheck = await verifyConfiguredPrices(key, prices);
  return {
    stripe_secret_present: mode === "live" || mode === "test",
    stripe_secret_mode: mode,
    // Live secrets (sk_live_/rk_live_) usable only when HAVKAR_STRIPE_LIVE_ENABLED=true. Reuse existing key; no new key.
    stripe_secret_usable: Boolean(key),
    stripe_live_flag: env.HAVKAR_STRIPE_LIVE_ENABLED === "true",
    stripe_key_family: mode === "live" || mode === "test"
      ? (normalizeStripeSecret(Deno.env.get("STRIPE_SECRET_KEY") || "").startsWith("rk_") ? "restricted" : "standard")
      : "none",
    stripe_ai_prices_configured: pricesConfigured(prices),
    stripe_ai_prices_reachable: priceCheck.prices_reachable,
    stripe_ai_price_plans: priceCheck.plans,
    stripe_webhook_secret_present: webhook.startsWith("whsec_"),
    // Never arm from catalog; checkout still requires HAVKAR_AI_PAID_SALES_ENABLED.
    sales_enabled: salesArmed()
  };
}

async function catalog(headers) {
  const fx = await fetchEurRates();
  const rates = fx && fx.rates ? fx.rates : { EUR: 1 };
  const salesOn = salesArmed();
  const fiat = PRESENTMENT_CODES.map((code) => {
    const row = classifyFiat(code, rates);
    return {
      ...row,
      // FX-backed codes may be chargeable later; never present them as payable_now while sales are paused.
      payable_now: salesOn && row.payable === true
    };
  });
  const env = envMap();
  const xlmLive =
    salesOn &&
    env.HAVKAR_STELLAR_MAINNET_PAYMENTS_ENABLED === "true" &&
    env.HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION === "true";
  const payableNow = fiat.filter((row) => row.payable_now).length + (xlmLive ? 1 : 0);
  const readiness = await billingReadiness();
  return json(200, {
    ok: true,
    sales_enabled: salesOn,
    checkout_paused: !salesOn,
    billing_readiness: readiness,
    presentment_count: PRESENTMENT_CODES.length,
    displayable_count: fiat.filter((row) => row.displayable).length + 1,
    payable_supported_count: fiat.filter((row) => row.payable).length,
    payable_now_count: payableNow,
    settleable_currencies: ["eur", "xlm"],
    display_vs_pay_vs_settle: {
      displayable: "133 Stripe presentment codes plus XLM",
      payable: salesOn
        ? "Presentment codes with a live FX rate may be charged when AI sales are armed. Display-only codes stay non-payable."
        : "Presentment codes with a live FX rate are display/quote only until HAVKAR AI sales are armed.",
      settleable: "Stripe settles EUR. Stellar settles native XLM."
    },
    plans: [
      { plan: "free", list_price_eur: 0 },
      { plan: "plus", list_price_eur: 7.99 },
      { plan: "pro", list_price_eur: 14.99 },
      { plan: "business", list_price_eur: 29.99 }
    ],
    fiat,
    xlm: {
      code: "xlm",
      displayable: true,
      payable: false,
      payable_now: false,
      settleable: true,
      settlement_currency: "xlm",
      automatic_renewal: false,
      live_collection: xlmLive
    },
    fx_date: fx && fx.date ? fx.date : null
  }, headers);
}

async function quote(body, headers) {
  const plan = paidPlan(body && body.plan);
  if (!plan) return json(400, { ok: false, error: "Choose a supported assistant plan." }, headers);
  const method = String((body && body.method) || "stripe").trim().toLowerCase();
  const list = PLAN_PRICES_EUR[plan];
  if (method === "xlm" || method === "xlm_mainnet") {
    const rateInfo = await fetchEurPerXlm();
    if (!rateInfo) {
      return json(503, {
        ok: false,
        error: "A current EUR per XLM rate was not available.",
        displayable: true,
        payable: false,
        settleable: true
      }, headers);
    }
    const amountXlm = xlmFromEur(list, rateInfo.price);
    if (!amountXlm) {
      return json(400, { ok: false, error: "The XLM amount could not be calculated." }, headers);
    }
    return json(200, {
      ok: true,
      plan,
      method: "xlm",
      list_price_eur: list,
      display_amount: amountXlm,
      display_currency: "XLM",
      charge_currency: "XLM",
      settlement_currency: "XLM",
      eur_per_xlm: rateInfo.price,
      fx_source: rateInfo.source,
      payable_now: false,
      automatic_renewal: false,
      sales_enabled: salesArmed(),
      note: "XLM is a one-time 30-day prepaid pack. Automatic XLM renewal is not supported. XLM AI collection stays off until separately verified."
    }, headers);
  }
  const currency = String((body && body.currency) || "eur").trim().toLowerCase();
  const fx = await fetchEurRates();
  if (!fx) return json(503, { ok: false, error: "A current exchange rate was not available." }, headers);
  const classified = classifyFiat(currency, fx.rates);
  if (!classified.displayable) {
    return json(400, { ok: false, error: "Unsupported display currency." }, headers);
  }
  if (!classified.payable) {
    return json(409, {
      ok: false,
      error: "fx_rate_missing",
      displayable: true,
      payable: false,
      settleable: classified.settleable
    }, headers);
  }
  const rate = Number(fx.rates[currency.toUpperCase()] || fx.rates[currency]);
  const amount = Math.round(list * rate * 100) / 100;
  const salesOn = salesArmed();
  return json(200, {
    ok: true,
    plan,
    method: "stripe",
    list_price_eur: list,
    display_amount: amount,
    display_currency: currency.toUpperCase(),
    charge_currency: currency.toUpperCase(),
    settlement_currency: "EUR",
    payable: classified.payable,
    payable_now: salesOn && classified.payable === true,
    sales_enabled: salesOn,
    fx_rate: rate,
    note: salesOn
      ? "Quote ready. Checkout activates only after server-side payment confirmation."
      : "Quote only. Paid AI sales stay paused until Owner arms HAVKAR_AI_PAID_SALES_ENABLED after legal/payment gates."
  }, headers);
}

async function checkout(request, headers, admin, body) {
  if (salesPaused()) {
    return json(403, { ok: false, error: "Paid AI subscriptions are paused.", sales_enabled: false }, headers);
  }
  const key = stripeSecretKey();
  const prices = priceEnv();
  const plan = body && paidPlan(body.plan);
  if (!key || !pricesConfigured(prices)) {
    return json(503, {
      ok: false,
      error: stripeLiveMode()
        ? "Stripe live mode is not configured for HAVKAR AI subscriptions."
        : "Stripe test mode is not configured for HAVKAR AI subscriptions."
    }, headers);
  }
  if (!plan) return json(400, { ok: false, error: "Choose a supported assistant plan." }, headers);
  const user = await signedInUser(admin, request);
  if (!user) return json(401, { ok: false, error: "Sign in before using the assistant." }, headers);
  await admin.rpc("expire_ai_subscriptions");
  const current = await admin
    .from("ai_subscriptions")
    .select("status, current_period_end")
    .eq("user_id", user.id)
    .maybeSingle();
  const period = current.data && current.data.current_period_end ? Date.parse(current.data.current_period_end) : NaN;
  const periodOpen = !Number.isFinite(period) || period > Date.now();
  if (!current.error && current.data && current.data.status === "active" && periodOpen) {
    return json(409, { ok: false, error: "Use Manage billing to change an active plan." }, headers);
  }
  const price = await resolvePrice(key, plan, priceId(plan, prices));
  if (!price) return json(502, { ok: false, error: "The assistant is temporarily unavailable." }, headers);
  const origin = request.headers.get("Origin") || "https://staging.havkar.online";
  const day = new Date().toISOString().slice(0, 10);
  const session = await stripeForm("checkout/sessions", key, {
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    success_url: origin + "/havkar-ai.html",
    cancel_url: origin + "/havkar-ai.html",
    client_reference_id: user.id,
    "metadata[havkar_product]": "ai_subscription",
    "metadata[user_id]": user.id,
    "metadata[plan]": plan,
    "subscription_data[metadata][havkar_product]": "ai_subscription",
    "subscription_data[metadata][user_id]": user.id,
    "subscription_data[metadata][plan]": plan
  }, "havkar-ai-" + user.id + "-" + plan + "-" + day);
  const url = session.payload && session.payload.url;
  if (!session.ok || !allowedReturnUrl(url) || !url.startsWith("https://checkout.stripe.com/")) {
    return json(502, { ok: false, error: "The assistant is temporarily unavailable." }, headers);
  }
  return json(200, { ok: true, url }, headers);
}

/**
 * Safe unpaid permission probe: create a Checkout Session then immediately expire it.
 * Does not arm public sales. Never completes payment. Does not return a live pay URL.
 */
async function probeUnpaidCheckout(request, headers, admin, body) {
  const gate = await requireOwnerProbe(request, admin, headers);
  if (!gate.ok) return gate.response;
  const key = stripeSecretKey();
  const prices = priceEnv();
  if (!key || !pricesConfigured(prices)) {
    return json(503, {
      ok: false,
      error: stripeLiveMode()
        ? "Stripe live mode is not configured for HAVKAR AI subscriptions."
        : "Stripe test mode is not configured for HAVKAR AI subscriptions.",
      sales_enabled: salesArmed()
    }, headers);
  }
  const plan = paidPlan(body && body.plan) || "plus";
  const price = await resolvePrice(key, plan, priceId(plan, prices));
  if (!price) {
    return json(502, { ok: false, error: "The assistant is temporarily unavailable.", plan }, headers);
  }
  // Deterministic synthetic user id for probe metadata only — not a real auth user.
  const probeUser = "00000000-0000-4000-8000-00000000a1b2";
  const created = await stripeForm("checkout/sessions", key, {
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    success_url: "https://havkar.online/havkar-ai.html?probe=1",
    cancel_url: "https://havkar.online/havkar-ai.html?probe=1",
    client_reference_id: probeUser,
    "metadata[havkar_product]": "ai_subscription",
    "metadata[havkar_probe]": "unpaid_expire",
    "metadata[user_id]": probeUser,
    "metadata[plan]": plan,
    "subscription_data[metadata][havkar_product]": "ai_subscription",
    "subscription_data[metadata][havkar_probe]": "unpaid_expire",
    "subscription_data[metadata][user_id]": probeUser,
    "subscription_data[metadata][plan]": plan
  }, "havkar-ai-probe-" + plan + "-" + Date.now());
  const sessionId = created.payload && created.payload.id;
  if (!created.ok || !sessionId || !String(sessionId).startsWith("cs_")) {
    const stripeError = created.payload && created.payload.error && created.payload.error.message
      ? String(created.payload.error.message)
      : "checkout_create_failed";
    return json(502, {
      ok: false,
      probe: "unpaid_checkout",
      create_ok: false,
      stripe_error: stripeError.slice(0, 180),
      sales_enabled: salesArmed()
    }, headers);
  }
  const expired = await stripeForm("checkout/sessions/" + encodeURIComponent(sessionId) + "/expire", key, {});
  const sessionStatus = expired.payload && expired.payload.status
    ? expired.payload.status
    : (created.payload && created.payload.status ? created.payload.status : null);
  const expireOk = expired.ok === true || sessionStatus === "expired";
  return json(200, {
    ok: true,
    probe: "unpaid_checkout",
    plan,
    create_ok: true,
    expire_ok: expireOk,
    session_status: sessionStatus,
    // Prove Write perms without handing out a payable URL.
    pay_url_returned: false,
    sales_enabled: salesArmed(),
    note: "Unpaid Checkout Session created and expired immediately. No charge."
  }, headers);
}

function probeStripeError(payload) {
  const message = payload && payload.error && payload.error.message
    ? String(payload.error.message)
    : "";
  return message.slice(0, 180);
}

function subscriptionPeriodEnd(payload) {
  if (!payload || typeof payload !== "object") return NaN;
  const top = Number(payload.current_period_end);
  if (Number.isFinite(top) && top > 0) return top;
  const items = payload.items && Array.isArray(payload.items.data) ? payload.items.data : [];
  for (const item of items) {
    const end = Number(item && item.current_period_end);
    if (Number.isFinite(end) && end > 0) return end;
  }
  return NaN;
}

async function waitTestClockReady(key, clockId, attempts = 12) {
  for (let i = 0; i < attempts; i += 1) {
    const clock = await stripeGet("test_helpers/test_clocks/" + encodeURIComponent(clockId), key);
    const status = clock.payload && clock.payload.status ? String(clock.payload.status) : "";
    if (clock.ok && status === "ready") return { ok: true, payload: clock.payload };
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return { ok: false, payload: null };
}

/**
 * Staging/TEST-only lifecycle probe using Stripe test clocks + tok_visa.
 * Does not arm sales. Never returns Checkout/Portal URLs. No live mode.
 */
async function probeTestLifecycle(request, headers, admin, body) {
  const gate = await requireOwnerProbe(request, admin, headers);
  if (!gate.ok) return gate.response;
  const key = stripeSecretKey();
  const prices = priceEnv();
  if (!key || !isStripeTestSecret(key) || stripeLiveMode()) {
    return json(403, {
      ok: false,
      probe: "test_lifecycle",
      error: "probe_test_lifecycle runs only with Stripe TEST secrets.",
      sales_enabled: salesArmed()
    }, headers);
  }
  if (!pricesConfigured(prices)) {
    return json(503, {
      ok: false,
      probe: "test_lifecycle",
      error: "Stripe test mode is not configured for HAVKAR AI subscriptions.",
      sales_enabled: salesArmed()
    }, headers);
  }

  const requested = String((body && body.plan) || "all").trim().toLowerCase();
  const plans = requested === "all"
    ? ["plus", "pro", "business"]
    : (paidPlan(requested) ? [requested] : []);
  if (!plans.length) {
    return json(400, { ok: false, probe: "test_lifecycle", error: "Choose plus, pro, business, or all." }, headers);
  }

  const results = {};
  for (const plan of plans) {
    results[plan] = await runTestLifecycleForPlan(key, prices, admin, plan);
  }
  const allOk = plans.every((plan) => results[plan] && results[plan].ok === true);
  return json(200, {
    ok: allOk,
    probe: "test_lifecycle",
    sales_enabled: salesArmed(),
    livemode: false,
    pay_url_returned: false,
    portal_url_returned: false,
    note: "Stripe TEST clock lifecycle. No real money. Sales not armed.",
    plans: results
  }, headers);
}

async function runTestLifecycleForPlan(key, prices, admin, plan) {
  const out = {
    ok: false,
    plan,
    price_ok: false,
    clock_ok: false,
    customer_ok: false,
    payment_method_ok: false,
    purchase_ok: false,
    entitlement_ok: false,
    portal_ok: false,
    renew_ok: false,
    cancel_ok: false,
    expire_ok: false,
    cleanup_ok: false,
    errors: []
  };
  const price = await resolvePrice(key, plan, priceId(plan, prices));
  if (!price) {
    out.errors.push("price_unresolved");
    return out;
  }
  out.price_ok = true;
  out.price_id_prefix = String(price).slice(0, 12);

  const frozenStart = Math.floor(Date.now() / 1000);
  let clockId = "";
  let customerId = "";
  let subscriptionId = "";
  let periodEnd = 0;
  let probeUser = "";

  try {
    const createdUser = await admin.auth.admin.createUser({
      email: "havkar-ai-probe-" + plan + "-" + frozenStart + "@example.invalid",
      email_confirm: true,
      user_metadata: { havkar_probe: "test_lifecycle", plan }
    });
    probeUser = createdUser.data && createdUser.data.user && createdUser.data.user.id
      ? String(createdUser.data.user.id)
      : "";
    if (createdUser.error || !/^[0-9a-f-]{36}$/i.test(probeUser)) {
      out.errors.push("probe_auth_user_create_failed");
      return out;
    }

    const clock = await stripeForm("test_helpers/test_clocks", key, {
      frozen_time: String(frozenStart),
      name: "havkar-ai-" + plan + "-" + frozenStart
    }, "havkar-ai-clock-" + plan + "-" + frozenStart);
    clockId = clock.payload && clock.payload.id ? String(clock.payload.id) : "";
    if (!clock.ok || !clockId.startsWith("clock_")) {
      out.errors.push(probeStripeError(clock.payload) || "clock_create_failed");
      return out;
    }
    out.clock_ok = true;

    const customer = await stripeForm("customers", key, {
      "test_clock": clockId,
      email: "havkar-ai-probe-" + plan + "@example.invalid",
      "metadata[havkar_probe]": "test_lifecycle",
      "metadata[havkar_product]": "ai_subscription",
      "metadata[user_id]": probeUser,
      "metadata[plan]": plan
    }, "havkar-ai-cus-" + plan + "-" + frozenStart);
    customerId = customer.payload && customer.payload.id ? String(customer.payload.id) : "";
    if (!customer.ok || !customerId.startsWith("cus_")) {
      out.errors.push(probeStripeError(customer.payload) || "customer_create_failed");
      return out;
    }
    out.customer_ok = true;

    const pm = await stripeForm("payment_methods", key, {
      type: "card",
      "card[token]": "tok_visa"
    }, "havkar-ai-pm-" + plan + "-" + frozenStart);
    const pmId = pm.payload && pm.payload.id ? String(pm.payload.id) : "";
    if (!pm.ok || !pmId.startsWith("pm_")) {
      out.errors.push(probeStripeError(pm.payload) || "payment_method_failed");
      return out;
    }
    const attached = await stripeForm(
      "payment_methods/" + encodeURIComponent(pmId) + "/attach",
      key,
      { customer: customerId },
      "havkar-ai-pm-attach-" + plan + "-" + frozenStart
    );
    if (!attached.ok) {
      out.errors.push(probeStripeError(attached.payload) || "payment_method_attach_failed");
      return out;
    }
    out.payment_method_ok = true;

    const sub = await stripeForm("subscriptions", key, {
      customer: customerId,
      "items[0][price]": price,
      default_payment_method: pmId,
      "metadata[havkar_product]": "ai_subscription",
      "metadata[havkar_probe]": "test_lifecycle",
      "metadata[user_id]": probeUser,
      "metadata[plan]": plan,
      payment_behavior: "error_if_incomplete",
      "expand[]": ["latest_invoice.payment_intent", "items.data"]
    }, "havkar-ai-sub-" + plan + "-" + frozenStart);
    subscriptionId = sub.payload && sub.payload.id ? String(sub.payload.id) : "";
    const subStatus = sub.payload && sub.payload.status ? String(sub.payload.status) : "";
    periodEnd = subscriptionPeriodEnd(sub.payload);
    if (!sub.ok || !subscriptionId.startsWith("sub_") || subStatus !== "active" || !Number.isFinite(periodEnd) || periodEnd <= frozenStart) {
      out.errors.push(
        probeStripeError(sub.payload) ||
          ("subscription_not_active:" + subStatus + ":period_end=" + String(periodEnd))
      );
      return out;
    }
    out.purchase_ok = true;
    out.subscription_status = subStatus;

    const settlementId = "probe_test_" + plan + "_" + frozenStart;
    const periodEndIso = new Date(periodEnd * 1000).toISOString();
    const confirmed = await admin.rpc("confirm_ai_payment_settlement", {
      p_settlement_id: settlementId,
      p_user_id: probeUser,
      p_plan_code: plan,
      p_method: "stripe",
      p_currency: "eur",
      p_period_end: periodEndIso
    });
    const saved = await admin.from("ai_subscriptions").upsert({
      user_id: probeUser,
      plan_code: plan,
      status: "active",
      stripe_customer_id: customerId,
      stripe_subscription_id: subscriptionId,
      current_period_end: periodEndIso,
      cancel_at_period_end: false,
      updated_at: new Date().toISOString()
    });
    out.entitlement_ok = confirmed.error == null && confirmed.data === true && saved.error == null;
    if (!out.entitlement_ok) {
      out.errors.push("entitlement_rpc_or_upsert_failed");
    }

    const portal = await stripeForm("billing_portal/sessions", key, {
      customer: customerId,
      return_url: "https://staging.havkar.online/havkar-ai.html"
    }, "");
    const portalUrl = portal.payload && portal.payload.url ? String(portal.payload.url) : "";
    out.portal_ok = portal.ok === true && portalUrl.startsWith("https://billing.stripe.com/");

    // Renew: advance clock past first period so Stripe renews on TEST.
    const renewAt = periodEnd + 3600;
    const advanceRenew = await stripeForm(
      "test_helpers/test_clocks/" + encodeURIComponent(clockId) + "/advance",
      key,
      { frozen_time: String(renewAt) },
      "havkar-ai-adv-renew-" + plan + "-" + frozenStart
    );
    if (!advanceRenew.ok) {
      out.errors.push(probeStripeError(advanceRenew.payload) || "clock_advance_renew_failed");
    } else {
      const ready = await waitTestClockReady(key, clockId);
      const renewed = await stripeGet(
        "subscriptions/" + encodeURIComponent(subscriptionId) + "?expand[]=items.data",
        key
      );
      const renewedStatus = renewed.payload && renewed.payload.status ? String(renewed.payload.status) : "";
      const renewedEnd = subscriptionPeriodEnd(renewed.payload);
      out.renew_ok = ready.ok === true && renewed.ok === true && renewedStatus === "active" &&
        Number.isFinite(renewedEnd) && renewedEnd > periodEnd;
      if (out.renew_ok) {
        periodEnd = renewedEnd;
        await admin.from("ai_subscriptions").upsert({
          user_id: probeUser,
          plan_code: plan,
          status: "active",
          stripe_customer_id: customerId,
          stripe_subscription_id: subscriptionId,
          current_period_end: new Date(periodEnd * 1000).toISOString(),
          cancel_at_period_end: false,
          updated_at: new Date().toISOString()
        });
      } else {
        out.errors.push("renew_not_confirmed:" + renewedStatus);
      }
    }

    const cancel = await stripeForm(
      "subscriptions/" + encodeURIComponent(subscriptionId),
      key,
      { cancel_at_period_end: "true" },
      "havkar-ai-cancel-" + plan + "-" + frozenStart
    );
    out.cancel_ok = cancel.ok === true && cancel.payload && cancel.payload.cancel_at_period_end === true;
    if (out.cancel_ok) {
      await admin.from("ai_subscriptions").upsert({
        user_id: probeUser,
        plan_code: plan,
        status: "active",
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        current_period_end: new Date(periodEnd * 1000).toISOString(),
        cancel_at_period_end: true,
        updated_at: new Date().toISOString()
      });
    } else {
      out.errors.push(probeStripeError(cancel.payload) || "cancel_at_period_end_failed");
    }

    const expireAt = periodEnd + 86400;
    const advanceExpire = await stripeForm(
      "test_helpers/test_clocks/" + encodeURIComponent(clockId) + "/advance",
      key,
      { frozen_time: String(expireAt) },
      "havkar-ai-adv-expire-" + plan + "-" + frozenStart
    );
    if (!advanceExpire.ok) {
      out.errors.push(probeStripeError(advanceExpire.payload) || "clock_advance_expire_failed");
    } else {
      await waitTestClockReady(key, clockId);
      const expiredSub = await stripeGet("subscriptions/" + encodeURIComponent(subscriptionId), key);
      const expiredStatus = expiredSub.payload && expiredSub.payload.status
        ? String(expiredSub.payload.status)
        : "";
      // Wall-clock DB expiry (Postgres now()), independent of Stripe test clock.
      await admin.from("ai_subscriptions").upsert({
        user_id: probeUser,
        plan_code: plan,
        status: "active",
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        current_period_end: new Date(Date.now() - 60_000).toISOString(),
        cancel_at_period_end: true,
        updated_at: new Date().toISOString()
      });
      // Re-assert a past period so expire_ai_subscriptions can run even if a
      // Stripe webhook already flipped the row to canceled in the meantime.
      await admin.from("ai_subscriptions").upsert({
        user_id: probeUser,
        plan_code: plan,
        status: "active",
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        current_period_end: new Date(Date.now() - 60_000).toISOString(),
        cancel_at_period_end: true,
        updated_at: new Date().toISOString()
      });
      const expiredCount = await admin.rpc("expire_ai_subscriptions");
      const after = await admin
        .from("ai_subscriptions")
        .select("status, plan_code")
        .eq("user_id", probeUser)
        .maybeSingle();
      const dbStatus = after.data && after.data.status ? String(after.data.status) : "";
      const dbPlan = after.data && after.data.plan_code ? String(after.data.plan_code) : "";
      // Accept DB expire RPC (expired/free) or webhook-driven cancel (canceled/free).
      const dbExpired = !after.error && dbPlan === "free" &&
        (dbStatus === "expired" || dbStatus === "canceled");
      out.expire_ok = (expiredStatus === "canceled" || expiredStatus === "incomplete_expired") &&
        expiredCount.error == null &&
        dbExpired === true;
      out.stripe_expire_status = expiredStatus;
      out.db_expire_status = dbStatus;
      if (!out.expire_ok) {
        out.errors.push("expire_not_confirmed:stripe=" + expiredStatus + ":db=" + JSON.stringify(after.data || null));
      }
    }
  } finally {
    try {
      if (subscriptionId) {
        await fetch("https://api.stripe.com/v1/subscriptions/" + encodeURIComponent(subscriptionId), {
          method: "DELETE",
          headers: { Authorization: "Bearer " + key }
        }).catch(() => null);
      }
      if (clockId) {
        await fetch("https://api.stripe.com/v1/test_helpers/test_clocks/" + encodeURIComponent(clockId), {
          method: "DELETE",
          headers: { Authorization: "Bearer " + key }
        }).catch(() => null);
      }
      if (probeUser) {
        await admin.from("ai_subscriptions").delete().eq("user_id", probeUser);
        await admin.auth.admin.deleteUser(probeUser);
      }
      out.cleanup_ok = true;
    } catch {
      out.cleanup_ok = false;
      out.errors.push("cleanup_failed");
    }
  }

  out.ok = out.price_ok && out.clock_ok && out.customer_ok && out.payment_method_ok &&
    out.purchase_ok && out.entitlement_ok && out.portal_ok && out.renew_ok &&
    out.cancel_ok && out.expire_ok;
  return out;
}

async function portal(request, headers, admin) {
  if (salesPaused()) {
    return json(403, { ok: false, error: "Paid AI subscriptions are paused.", sales_enabled: false }, headers);
  }
  const key = stripeSecretKey();
  if (!key || !pricesConfigured(priceEnv())) {
    return json(503, {
      ok: false,
      error: stripeLiveMode()
        ? "Stripe live mode is not configured for HAVKAR AI subscriptions."
        : "Stripe test mode is not configured for HAVKAR AI subscriptions."
    }, headers);
  }
  const user = await signedInUser(admin, request);
  if (!user) return json(401, { ok: false, error: "Sign in before using the assistant." }, headers);
  const subscription = await admin
    .from("ai_subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();
  const customerId = subscription.data && subscription.data.stripe_customer_id;
  if (subscription.error || !customerId || !String(customerId).startsWith("cus_")) {
    return json(409, { ok: false, error: "No billing account exists for this assistant plan." }, headers);
  }
  const origin = request.headers.get("Origin") || "https://staging.havkar.online";
  const session = await stripeForm("billing_portal/sessions", key, {
    customer: customerId,
    return_url: origin + "/havkar-ai.html"
  }, "");
  const url = session.payload && session.payload.url;
  if (!session.ok || !allowedReturnUrl(url) || !url.startsWith("https://billing.stripe.com/")) {
    return json(502, { ok: false, error: "The assistant is temporarily unavailable." }, headers);
  }
  return json(200, { ok: true, url }, headers);
}

function hex(bytes) {
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function sameHex(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

async function stripeSignatureValid(payload, header, secret) {
  const parts = String(header || "").split(",");
  let timestamp = "";
  const signatures = [];
  for (const part of parts) {
    const item = part.trim();
    if (item.startsWith("t=")) timestamp = item.slice(2);
    if (item.startsWith("v1=")) signatures.push(item.slice(3));
  }
  const age = Math.abs((Date.now() / 1000) - Number(timestamp));
  if (!timestamp || !signatures.length || !Number.isFinite(age) || age > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(timestamp + "." + payload)
  );
  const expected = hex(new Uint8Array(mac));
  return signatures.some((signature) => sameHex(signature, expected));
}

function metadataFrom(object) {
  let metadata = object && object.metadata ? object.metadata : {};
  const nested = object && (object.subscription_details || (object.parent && object.parent.subscription_details)) || null;
  if (nested && nested.metadata && nested.metadata.havkar_product) metadata = nested.metadata;
  return metadata;
}

async function loadSubscription(key, object) {
  const subId = subscriptionIdFrom(object);
  if (!subId) return null;
  const retrieved = await stripeGet("subscriptions/" + encodeURIComponent(subId), key);
  return retrieved.ok ? retrieved.payload : null;
}

async function planFromStripe(key, source, prices, metadataPlan) {
  const id = priceIdFrom(source);
  const byId = planForPrice(id, prices);
  if (byId) return byId;
  if (id.startsWith("price_")) {
    const direct = await stripeGet("prices/" + encodeURIComponent(id) + "?expand[]=product", key);
    if (direct.ok) {
      const liveMode = isStripeLiveSecret(key);
      for (const plan of ["plus", "pro", "business"]) {
        if (catalogMatch([direct.payload], expectedPrice(plan), liveMode) === id) return plan;
      }
    }
  }
  return paidPlan(metadataPlan);
}

async function webhook(request, headers, admin) {
  const key = stripeSecretKey();
  const secret = String(Deno.env.get("STRIPE_WEBHOOK_SECRET") || "");
  if (!key || !secret.startsWith("whsec_")) {
    return json(503, {
      ok: false,
      error: stripeLiveMode()
        ? "Stripe live mode is not configured for HAVKAR AI subscriptions."
        : "Stripe test mode is not configured for HAVKAR AI subscriptions."
    }, headers);
  }
  const payload = await request.text();
  const valid = await stripeSignatureValid(payload, request.headers.get("stripe-signature") || "", secret);
  if (!valid) return json(400, { ok: false, error: "Invalid webhook signature." }, headers);
  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return json(400, { ok: false, error: "Invalid webhook signature." }, headers);
  }
  const object = event && event.data && event.data.object ? event.data.object : {};
  let metadata = metadataFrom(object);
  const subId = subscriptionIdFrom(object);
  if (metadata.havkar_product !== "ai_subscription" && subId) {
    const linked = await admin.from("ai_subscriptions").select("user_id").eq("stripe_subscription_id", subId).maybeSingle();
    if (!linked.error && linked.data && linked.data.user_id) {
      metadata = { havkar_product: "ai_subscription", user_id: linked.data.user_id };
    } else {
      const retrieved = await stripeGet("subscriptions/" + encodeURIComponent(subId), key);
      const remote = retrieved.ok && retrieved.payload && retrieved.payload.metadata ? retrieved.payload.metadata : {};
      if (remote.havkar_product === "ai_subscription") metadata = remote;
    }
  }
  if (!event || metadata.havkar_product !== "ai_subscription") {
    return json(200, { ok: true, ignored: true }, headers);
  }
  const seen = await admin.rpc("record_ai_billing_event", { p_event_id: event.id });
  if (seen.error) return json(503, { ok: false, error: "The assistant is temporarily unavailable." }, headers);
  if (seen.data !== true) return json(200, { ok: true, duplicate: true }, headers);
  await admin.rpc("expire_ai_subscriptions");
  const subscription = await loadSubscription(key, object);
  const source = subscription || object;
  const userId = metadata.user_id || object.client_reference_id || "";
  const prices = priceEnv();
  const plan = await planFromStripe(key, source, prices, metadata.plan) || await planFromStripe(key, object, prices, metadata.plan);
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !plan) {
    return json(200, { ok: true, ignored: true }, headers);
  }
  const stripeStatus = subscription && subscription.status ? subscription.status : object.status;
  const status = entitlementStatus(event.type, stripeStatus, object.status === "complete");
  const existing = await admin.from("ai_subscriptions").select("current_period_end, stripe_customer_id, stripe_subscription_id, cancel_at_period_end").eq("user_id", userId).maybeSingle();
  const periodEnd = storedPeriodEnd(subscription, object, existing.data && existing.data.current_period_end);
  const customerId = customerIdFrom(subscription) || customerIdFrom(object) || (existing.data && existing.data.stripe_customer_id) || null;
  const subscriptionId = subscriptionIdFrom(subscription) || subId || (existing.data && existing.data.stripe_subscription_id) || null;
  if (status === "active" && event.id) {
    const confirmed = await admin.rpc("confirm_ai_payment_settlement", {
      p_settlement_id: String(event.id),
      p_user_id: userId,
      p_plan_code: plan,
      p_method: "stripe",
      p_currency: "eur",
      p_period_end: periodEnd || new Date(Date.now() + 30 * 86400000).toISOString()
    });
    if (confirmed.error) return json(503, { ok: false, error: "The assistant is temporarily unavailable." }, headers);
  }
  const saved = await admin.from("ai_subscriptions").upsert({
    user_id: userId,
    plan_code: status === "active" ? plan : "free",
    status,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscriptionId,
    current_period_end: periodEnd,
    cancel_at_period_end: storedCancelFlag(subscription, object, existing.data && existing.data.cancel_at_period_end),
    updated_at: new Date().toISOString()
  });
  if (saved.error) return json(503, { ok: false, error: "The assistant is temporarily unavailable." }, headers);
  return json(200, { ok: true }, headers);
}

Deno.serve(async (request) => {
  const headers = corsHeaders(request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json(405, { ok: false, error: "Method not allowed." }, headers);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceRoleKey) {
    return json(503, { ok: false, error: "HAVKAR configuration was not found on this page." }, headers);
  }
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const actionQuery = new URL(request.url).searchParams.get("action");
  if (actionQuery === "webhook" || request.headers.get("stripe-signature")) {
    return webhook(request, headers, admin);
  }
  const bodyText = await request.text();
  let body = null;
  try { body = JSON.parse(bodyText); } catch { body = null; }
  const action = body && typeof body.action === "string" ? body.action : "";
  if (action === "catalog") return catalog(headers);
  if (action === "quote") return quote(body, headers);
  if (action === "portal") return portal(request, headers, admin);
  if (action === "checkout") return checkout(request, headers, admin, body);
  if (action === "probe_unpaid_checkout") return probeUnpaidCheckout(request, headers, admin, body);
  if (action === "probe_test_lifecycle") return probeTestLifecycle(request, headers, admin, body);
  return json(400, { ok: false, error: "Choose a supported assistant plan." }, headers);
});
