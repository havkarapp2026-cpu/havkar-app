"use strict";

/**
 * HAS-59 — Owner-gated ONE-SHOT Italy Ads Live payment verification.
 * Public Ads Checkout (SALES/CHECKOUT) stays OFF.
 * Only BASIC ≤ €4.99, Italy B2C, AUTO_RENEW=false, automatic_tax=false.
 * Never logs card data or secrets. Interactive card entry is on Stripe Checkout only.
 */

const {
  OWNER_FINAL_PACKAGES,
  TARIFF_VERSION_CODE,
  readGates,
  packageById,
  priceIdForPackage
} = require("./havkar-ads-billing.cjs");
const tax = require("./havkar-ads-tax-sellability.cjs");
const { stripeSecretMode } = require("./real-payments.cjs");

const CONFIRM_PHRASE = "ADS_LIVE_VERIFY_ITALY_BASIC_ONCE";
const REFUND_CONFIRM_PHRASE = "ADS_LIVE_VERIFY_FULL_REFUND_ONCE";
const MAX_CENTS = 499;
const ALLOWED_PACKAGE_ID = "basic";
const ALLOWED_COUNTRY = "IT";
const ALLOWED_CUSTOMER_TYPE = "b2c";
const LIVE_VERIFY_META = "ads_live_verify";
const PURPOSE = "has59_italy_basic_live_verify";

function basicPackage() {
  return packageById(ALLOWED_PACKAGE_ID);
}

function liveSecretOk(env) {
  return stripeSecretMode(env) === "live";
}

function publicCheckoutStillOff(env) {
  const g = readGates(env);
  return !g.sales_enabled && !g.checkout_enabled && !g.armed;
}

function liveVerifyReadiness(env) {
  const e = env || process.env;
  const g = readGates(e);
  const pkg = basicPackage();
  const priceId = priceIdForPackage(e, pkg);
  const mode = stripeSecretMode(e);
  const blockers = [];
  if (!g.stripe_secret_configured) blockers.push("stripe_secret_missing");
  if (mode !== "live") blockers.push("stripe_secret_not_live_mode");
  if (!priceId) blockers.push("basic_price_id_missing");
  if (g.auto_renew_enabled) blockers.push("auto_renew_must_stay_false");
  if (g.automatic_tax_enabled) blockers.push("automatic_tax_must_stay_false");
  if (Number(pkg && pkg.cents) > MAX_CENTS) blockers.push("amount_exceeds_owner_cap");
  if (g.sales_enabled || g.checkout_enabled) {
    blockers.push("public_ads_checkout_must_stay_off_during_live_verify");
  }
  return {
    ok: blockers.length === 0,
    action: "ads_live_payment_verify_status",
    purpose: PURPOSE,
    package: {
      id: pkg.id,
      sku: pkg.sku,
      eur: pkg.eur,
      cents: pkg.cents,
      duration_days: pkg.duration_days,
      stripe_price_id_bound: Boolean(priceId)
    },
    constraints: {
      max_eur: MAX_CENTS / 100,
      country: ALLOWED_COUNTRY,
      customer_type: ALLOWED_CUSTOMER_TYPE,
      auto_renew: false,
      automatic_tax: false,
      public_checkout_off: publicCheckoutStillOff(e),
      eu_b2c_off: true,
      non_eu_off: true,
      xlm_off: true,
      one_shot_only: true,
      full_refund_required: true
    },
    gates: {
      sales_enabled: g.sales_enabled,
      checkout_enabled: g.checkout_enabled,
      billing_enabled: g.billing_enabled,
      auto_renew_enabled: g.auto_renew_enabled,
      automatic_tax_enabled: g.automatic_tax_enabled,
      stripe_secret_configured: g.stripe_secret_configured,
      stripe_mode: mode,
      stripe_live_key: mode === "live",
      armed: g.armed
    },
    blockers,
    confirm_phrase_required: CONFIRM_PHRASE,
    refund_confirm_phrase_required: REFUND_CONFIRM_PHRASE,
    charge_created: false,
    note:
      "Owner-gated one-shot Live verify. Public Ads Checkout stays OFF. Card entry only on Stripe-hosted Checkout."
  };
}

/**
 * Build Checkout Session params for Owner live verify — bypasses public
 * sales/checkout/billing arming, but keeps tax/path/amount hard limits.
 */
function buildLiveVerifyCheckoutSessionParams({
  env,
  origin,
  userId,
  customerEmail,
  adId,
  paymentIntentId
}) {
  const e = env || process.env;
  const readiness = liveVerifyReadiness(e);
  if (!readiness.ok) {
    return {
      ok: false,
      status: 403,
      error: "ads_live_verify_not_ready",
      blockers: readiness.blockers,
      charge_created: false
    };
  }
  const pkg = basicPackage();
  const priceId = priceIdForPackage(e, pkg);
  if (!adId || !paymentIntentId || !userId) {
    return {
      ok: false,
      status: 400,
      error: "ad_id_intent_user_required",
      charge_created: false
    };
  }
  if (Number(pkg.cents) > MAX_CENTS) {
    return {
      ok: false,
      status: 403,
      error: "amount_exceeds_owner_cap",
      charge_created: false
    };
  }

  const sell = tax.evaluateSellability({
    country: ALLOWED_COUNTRY,
    customer_type: ALLOWED_CUSTOMER_TYPE,
    env: e,
    liveGatesArmed: true
  });
  if (!sell.ok || !sell.sellable_when_armed) {
    return {
      ok: false,
      status: 403,
      error: "italy_b2c_not_sellable",
      sellability: sell,
      charge_created: false
    };
  }

  const base = String(origin || "https://havkar.online").replace(/\/$/, "");
  const params = {
    mode: "payment",
    success_url:
      base +
      "/owner-ads-live-verify.html?status=success&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: base + "/owner-ads-live-verify.html?status=cancelled",
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: String(userId),
    billing_address_collection: "required",
    metadata: {
      havkar_flow: "ads_package",
      [LIVE_VERIFY_META]: "true",
      purpose: PURPOSE,
      ad_id: String(adId),
      ads_payment_intent_id: String(paymentIntentId),
      package_id: pkg.id,
      sku: pkg.sku,
      duration_days: String(pkg.duration_days),
      auto_renew: "false",
      tariff_version: TARIFF_VERSION_CODE,
      customer_country: ALLOWED_COUNTRY,
      customer_type: ALLOWED_CUSTOMER_TYPE,
      tax_status: String(sell.tax_status || ""),
      vat_id_provided: "false",
      amount_cents_cap: String(MAX_CENTS)
    },
    payment_intent_data: {
      metadata: {
        havkar_flow: "ads_package",
        [LIVE_VERIFY_META]: "true",
        purpose: PURPOSE,
        ad_id: String(adId),
        ads_payment_intent_id: String(paymentIntentId),
        package_id: pkg.id,
        customer_country: ALLOWED_COUNTRY,
        customer_type: ALLOWED_CUSTOMER_TYPE
      }
    }
  };
  if (customerEmail) params.customer_email = customerEmail;

  return {
    ok: true,
    params,
    package: pkg,
    price_eur: pkg.eur,
    sellability: sell,
    idempotencyKey:
      "ads_live_verify_" +
      String(paymentIntentId) +
      "_" +
      pkg.id +
      "_" +
      String(adId),
    security: {
      mode: "payment",
      auto_renew: false,
      automatic_tax: false,
      public_checkout_off: true,
      one_shot: true,
      italy_b2c_only: true,
      receipts: "Stripe-hosted",
      forfettario_preserved: true
    },
    charge_created: false
  };
}

function isAdsLiveVerifyEvent(event) {
  if (!event || !event.data || !event.data.object) return false;
  const meta = event.data.object.metadata || {};
  return String(meta[LIVE_VERIFY_META] || "") === "true";
}

function adsBillingAllowedForEvent(env, event) {
  if (String((env && env.HAVKAR_ADS_BILLING_ENABLED) || "") === "true") {
    return { ok: true, reason: "billing_armed" };
  }
  if (isAdsLiveVerifyEvent(event) && event.livemode === true) {
    return { ok: true, reason: "owner_live_verify_oneshot" };
  }
  return { ok: false, reason: "ADS_BILLING_OFF" };
}

function isCheckoutSessionId(id) {
  return /^cs_(live|test)_[A-Za-z0-9]+$/.test(String(id || "").trim());
}

/**
 * Stripe-hosted Checkout URL only — never HAVKAR success_url/cancel_url.
 */
function isStripeHostedCheckoutUrl(url) {
  try {
    const u = new URL(String(url || ""));
    if (u.protocol !== "https:") return false;
    if (u.hostname !== "checkout.stripe.com") return false;
    if (!u.pathname || u.pathname === "/") return false;
    return true;
  } catch (_err) {
    return false;
  }
}

function isLiveVerifySessionMeta(session) {
  const meta = (session && session.metadata) || {};
  return (
    String(meta[LIVE_VERIFY_META] || "") === "true" &&
    String(meta.purpose || "") === PURPOSE &&
    String(meta.havkar_flow || "") === "ads_package"
  );
}

function sessionIsExpired(session, nowSec) {
  const now = Number.isFinite(nowSec) ? nowSec : Math.floor(Date.now() / 1000);
  if (!session) return true;
  if (String(session.status) === "expired") return true;
  const exp = Number(session.expires_at);
  if (Number.isFinite(exp) && exp > 0 && exp <= now) return true;
  return false;
}

async function markLiveVerifyPaymentCancelled(admin, paymentId, _reason) {
  if (!admin || !paymentId) return;
  /* status=cancelled drops the one-shot unique index so a safe replace may proceed.
     Never create a second paid charge; paid/refunded rows remain blocked. */
  await admin
    .from("ad_package_payments")
    .update({ status: "cancelled" })
    .eq("id", paymentId)
    .in("status", ["created", "checkout_open"]);
}

/**
 * Resolve an already-open Live verify Checkout without creating a parallel charge path.
 * - Valid open Session → return Stripe session.url (never success/cancel HAVKAR URLs)
 * - Expired / unusable → cancel DB row so a safe one-shot replacement may proceed
 * - Paid → refuse (duplicate-payment prevention)
 */
async function resolveExistingLiveVerifyCheckout({
  stripe,
  admin,
  paymentId,
  stripeSessionId,
  nowSec
}) {
  if (!paymentId) {
    return {
      action: "block",
      status: 409,
      error: "live_verify_checkout_already_open",
      charge_created: false
    };
  }

  if (!isCheckoutSessionId(stripeSessionId)) {
    await markLiveVerifyPaymentCancelled(
      admin,
      paymentId,
      "missing_or_invalid_stripe_session_id"
    );
    return {
      action: "replace",
      reason: "missing_or_invalid_stripe_session_id",
      payment_id: paymentId,
      charge_created: false
    };
  }

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(String(stripeSessionId).trim());
  } catch (err) {
    await markLiveVerifyPaymentCancelled(
      admin,
      paymentId,
      "stripe_session_retrieve_failed"
    );
    return {
      action: "replace",
      reason: "stripe_session_retrieve_failed",
      detail: String((err && err.message) || "unknown").slice(0, 160),
      payment_id: paymentId,
      charge_created: false
    };
  }

  if (!isLiveVerifySessionMeta(session)) {
    return {
      action: "block",
      status: 409,
      error: "live_verify_session_meta_mismatch",
      payment_id: paymentId,
      stripe_session_id: session && session.id ? session.id : stripeSessionId,
      charge_created: false,
      note: "Existing Session is not HAS-59 live verify — refuse reuse/replace."
    };
  }

  if (String(session.payment_status) === "paid" || String(session.status) === "complete") {
    return {
      action: "already_charged",
      status: 409,
      error: "live_verify_already_charged",
      payment_id: paymentId,
      stripe_session_id: session.id,
      stripe_payment_intent_id:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent && session.payment_intent.id
            ? session.payment_intent.id
            : null,
      note: "HAS-59 allows ONLY ONE Live charge — refuse second charge.",
      charge_created: false
    };
  }

  if (sessionIsExpired(session, nowSec) || String(session.status) !== "open") {
    try {
      if (String(session.status) === "open") {
        await stripe.checkout.sessions.expire(session.id);
      }
    } catch (_expireErr) {
      /* Session may already be unusable; DB cancel still enables safe replace. */
    }
    await markLiveVerifyPaymentCancelled(
      admin,
      paymentId,
      "stripe_session_expired_or_unusable"
    );
    return {
      action: "replace",
      reason: "stripe_session_expired_or_unusable",
      payment_id: paymentId,
      stripe_session_id: session.id,
      session_status: session.status || null,
      charge_created: false
    };
  }

  if (!isStripeHostedCheckoutUrl(session.url)) {
    try {
      await stripe.checkout.sessions.expire(session.id);
    } catch (_expireErr) {
      /* ignore */
    }
    await markLiveVerifyPaymentCancelled(
      admin,
      paymentId,
      "stripe_session_url_missing_or_not_hosted"
    );
    return {
      action: "replace",
      reason: "stripe_session_url_missing_or_not_hosted",
      payment_id: paymentId,
      stripe_session_id: session.id,
      charge_created: false,
      note:
        "Refused to treat success_url/cancel_url/HAVKAR return URLs as Checkout URL."
    };
  }

  return {
    action: "reuse",
    ok: true,
    payment_id: paymentId,
    checkout_url: session.url,
    session_id: session.id,
    session_status: session.status,
    payment_status: session.payment_status,
    livemode: Boolean(session.livemode),
    expires_at: session.expires_at || null,
    amount_total: session.amount_total,
    currency: session.currency,
    /* Explicitly NOT success_url / cancel_url — those are HAVKAR return paths. */
    success_url_is_return_only: true,
    cancel_url_is_return_only: true,
    charge_created: false
  };
}

async function assertOneShotNotAlreadyCharged(admin) {
  const prior = await admin
    .from("ad_package_payments")
    .select(
      "id,status,livemode,sku,amount_cents,stripe_session_id,stripe_payment_intent_id,purpose"
    )
    .eq("purpose", PURPOSE)
    .in("status", ["paid", "checkout_open", "created", "refunded"])
    .order("id", { ascending: false })
    .limit(10);
  const rows = (prior && prior.data) || [];
  const paidOrRefunded = rows.find((r) =>
    ["paid", "refunded"].includes(String(r.status))
  );
  if (paidOrRefunded) {
    return {
      ok: false,
      status: 409,
      error: "live_verify_already_charged",
      payment_id: paidOrRefunded.id,
      stripe_payment_intent_id: paidOrRefunded.stripe_payment_intent_id || null,
      note: "HAS-59 allows ONLY ONE Live charge — refuse second charge.",
      charge_created: false
    };
  }
  const open = rows.find((r) =>
    ["created", "checkout_open"].includes(String(r.status))
  );
  if (open) {
    return {
      ok: false,
      status: 409,
      error: "live_verify_checkout_already_open",
      payment_id: open.id,
      stripe_session_id: open.stripe_session_id || null,
      amount_cents: open.amount_cents,
      sku: open.sku || null,
      note:
        "An open Live verify Checkout already exists — rehydrate Stripe session.url or replace only if expired.",
      charge_created: false
    };
  }
  return { ok: true };
}

async function ensureLiveVerifyAd(admin, userId) {
  /* Seed via service_role after API already verified Primary Owner + Bearer.
     Use pending_review (valid advertising insert status). Do not route through
     caller_is_approved_advertiser — that gate is for authenticated advertisers. */
  const inserted = await admin
    .from("ads")
    .insert({
      title: "HAVKAR Ads HAS-59 Italy BASIC live verify",
      description:
        "Owner-authorized one-shot Italy B2C Live payment verification ad. Temporary. Will unpublish after full refund.",
      category: "other",
      price: 0,
      location: "Crotone, IT",
      country_code: "IT",
      city: "Crotone",
      currency: "EUR",
      status: "pending_review",
      listing_surface: "advertising",
      financial_phase: "tariff",
      user_id: userId,
      moderation_notes: "has59_live_verify_seed"
    })
    .select("id,user_id,status,financial_phase,listing_surface,country_code")
    .single();
  if (inserted.error || !inserted.data) {
    return {
      ok: false,
      error:
        (inserted.error && inserted.error.message) || "could_not_create_verify_ad"
    };
  }
  return { ok: true, ad: inserted.data };
}

module.exports = {
  CONFIRM_PHRASE,
  REFUND_CONFIRM_PHRASE,
  MAX_CENTS,
  ALLOWED_PACKAGE_ID,
  ALLOWED_COUNTRY,
  ALLOWED_CUSTOMER_TYPE,
  LIVE_VERIFY_META,
  PURPOSE,
  OWNER_FINAL_PACKAGES,
  liveVerifyReadiness,
  buildLiveVerifyCheckoutSessionParams,
  isAdsLiveVerifyEvent,
  adsBillingAllowedForEvent,
  assertOneShotNotAlreadyCharged,
  resolveExistingLiveVerifyCheckout,
  isStripeHostedCheckoutUrl,
  isCheckoutSessionId,
  isLiveVerifySessionMeta,
  sessionIsExpired,
  markLiveVerifyPaymentCancelled,
  ensureLiveVerifyAd,
  publicCheckoutStillOff,
  liveSecretOk,
  basicPackage
};
