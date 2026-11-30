"use strict";

/**
 * Events Stripe capability Price-probe — TEST MODE ONLY (sk_test_).
 * Creates inactive Prices per presentment currency to classify accepted/rejected.
 * Never uses sk_live_, never creates PaymentIntent/Checkout, never moves money.
 */

const Stripe = require("stripe");
const {
  listStripePresentmentCurrencies,
  PRESENTMENT_COUNT,
  toMinorUnits
} = require("./stripe-supported-currencies-60.cjs");
const { buildCurrencyAudit, minorAmountForProbe } = require("./stripe-currency-capability-audit.cjs");
const { stripeSecretMode } = require("./real-payments.cjs");

const CONFIRM_PHRASE = "events_stripe_price_probe_sk_test_only";
const PROBE_PRODUCT_NAME = "HAVKAR Events capability Price-probe (test only)";

function assertTestSecret(env = process.env) {
  const mode = stripeSecretMode(env);
  if (mode !== "test") {
    return {
      ok: false,
      code: "SECRET_NOT_TEST",
      error:
        "Events Price-probe refuses non-test secrets. STRIPE_SECRET_KEY must be sk_test_ only — no live money."
    };
  }
  return { ok: true, mode };
}

function createTestOnlyStripeClient(env = process.env) {
  const gate = assertTestSecret(env);
  if (!gate.ok) return { ok: false, client: null, ...gate };
  const key = String(env.STRIPE_SECRET_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  try {
    // Direct client — Price-probe must not depend on staging Supabase isolation.
    return { ok: true, client: new Stripe(key), mode: "test" };
  } catch (_err) {
    return {
      ok: false,
      client: null,
      code: "STRIPE_CLIENT",
      error: "Stripe client initialization failed"
    };
  }
}

function parseConfirm(body) {
  return (
    body &&
    typeof body === "object" &&
    String(body.confirm || "") === CONFIRM_PHRASE
  );
}

function loadCommittedProbeResults() {
  try {
    // Optional committed snapshot from a prior sk_test probe run.
    // eslint-disable-next-line import/no-dynamic-require, global-require
    const snap = require("../store/events-stripe-price-probe-results.json");
    if (!snap || typeof snap !== "object") {
      return { ok: false, accepted: [], rejected: [], unprobed: PRESENTMENT_COUNT };
    }
    const accepted = Array.isArray(snap.accepted_codes)
      ? snap.accepted_codes.map((c) => String(c).toLowerCase())
      : [];
    const rejected = Array.isArray(snap.rejected_codes)
      ? snap.rejected_codes.map((c) => String(c).toLowerCase())
      : [];
    return {
      ok: snap.ok === true && snap.mode === "sandbox_price_probe",
      accepted,
      rejected,
      unprobed: Math.max(
        0,
        (PRESENTMENT_COUNT || 133) - accepted.length - rejected.length
      ),
      generated_at: snap.generated_at || null,
      stripe_account_id: snap.stripe_account_id || null,
      product_id: snap.product_id || null,
      livemode: false,
      note: snap.note || null
    };
  } catch (_e) {
    return {
      ok: false,
      accepted: [],
      rejected: [],
      unprobed: PRESENTMENT_COUNT || 133
    };
  }
}

function provenPayableFromCommitted() {
  const snap = loadCommittedProbeResults();
  const codes = snap.ok ? snap.accepted : [];
  return {
    proven_payable_fiat_count: codes.length,
    proven_payable_currency_codes: codes.slice(),
    proven_payable_xlm_count: 0,
    probe_committed: snap.ok === true,
    probe_generated_at: snap.generated_at || null,
    note:
      codes.length > 0
        ? "Proven via sk_test Price-probe snapshot only. Live charge arming still requires Connect + legal + Owner money OK."
        : "No committed sk_test Price-probe accepted set yet — payable stays 0."
  };
}

/**
 * Probe one currency by creating a one-time Price (no PaymentIntent/Checkout).
 * Prefer shared product id; fall back to inline product_data if needed.
 */
async function probeOneCurrency(stripe, productId, meta) {
  const code = String(meta.code || "").toLowerCase();
  const amountRaw = minorAmountForProbe(meta);
  // minorAmountForProbe may return a number or { ok, amount_minor }.
  const amount =
    typeof amountRaw === "number"
      ? amountRaw
      : amountRaw && amountRaw.ok === true
        ? Number(amountRaw.amount_minor)
        : NaN;
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      code,
      ok: false,
      price_id: null,
      unit_amount: amountRaw,
      error: "invalid_probe_unit_amount"
    };
  }
  const metaTags = {
    havkar_probe: "events_stripe_price_probe",
    havkar_mode: "sk_test_only",
    havkar_charge: "false"
  };
  const attempts = [];
  if (productId) {
    attempts.push({
      product: productId,
      currency: code,
      unit_amount: amount,
      active: false,
      nickname: "events-capability-probe-" + code,
      metadata: metaTags
    });
  }
  attempts.push({
    currency: code,
    unit_amount: amount,
    active: false,
    nickname: "events-capability-probe-" + code,
    product_data: {
      name: PROBE_PRODUCT_NAME + " · " + code.toUpperCase(),
      metadata: metaTags
    },
    metadata: metaTags
  });

  let lastError = "price_create_failed";
  for (const body of attempts) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const price = await stripe.prices.create(body);
      return {
        code,
        ok: true,
        price_id: price && price.id ? String(price.id) : null,
        unit_amount: amount,
        error: null
      };
    } catch (err) {
      const msg = String((err && err.message) || "price_create_failed");
      const type = err && err.type ? String(err.type) : null;
      const stripeCode = err && err.code ? String(err.code) : null;
      lastError = [type, stripeCode, msg].filter(Boolean).join(": ").slice(0, 280);
    }
  }
  return {
    code,
    ok: false,
    price_id: null,
    unit_amount: amount,
    error: lastError
  };
}

/**
 * Run full registry Price-probe against sk_test Stripe.
 * @param {object} opts
 * @param {object} [opts.env]
 * @param {string[]} [opts.onlyCodes] optional subset (lowercase)
 * @param {number} [opts.concurrency]
 */
async function runEventsStripePriceProbe(opts = {}) {
  const env = opts.env || process.env;
  const gate = assertTestSecret(env);
  if (!gate.ok) {
    return { ok: false, httpStatus: 403, ...gate, charged: false, livemode: false };
  }

  const stripeRuntime = createTestOnlyStripeClient(env);
  if (!stripeRuntime.ok || !stripeRuntime.client) {
    return {
      ok: false,
      httpStatus: 503,
      code: stripeRuntime.code || "STRIPE_CLIENT",
      error: stripeRuntime.error || "stripe_unavailable",
      charged: false,
      livemode: false
    };
  }
  const stripe = stripeRuntime.client;

  let account = null;
  try {
    account = await stripe.accounts.retrieve();
  } catch (err) {
    return {
      ok: false,
      httpStatus: 503,
      code: "STRIPE_ACCOUNT_UNREADABLE",
      error: String((err && err.message) || "account_retrieve_failed"),
      charged: false,
      livemode: false
    };
  }

  if (account && account.livemode === true) {
    return {
      ok: false,
      httpStatus: 403,
      code: "LIVE_ACCOUNT_REFUSED",
      error: "Price-probe refused a live-mode Stripe account. Use sk_test_ only.",
      charged: false,
      livemode: true
    };
  }

  let product = null;
  try {
    product = await stripe.products.create({
      name: PROBE_PRODUCT_NAME,
      active: true,
      metadata: {
        havkar_probe: "events_stripe_price_probe",
        havkar_mode: "sk_test_only",
        havkar_charge: "false"
      }
    });
  } catch (err) {
    // Continue with inline product_data per currency if shared product fails.
    product = null;
    if (!opts.allowMissingProduct) {
      /* keep going — probeOneCurrency has product_data fallback */
    }
  }

  const registry = listStripePresentmentCurrencies();
  const only = Array.isArray(opts.onlyCodes)
    ? new Set(opts.onlyCodes.map((c) => String(c).toLowerCase()))
    : null;
  const targets = only
    ? registry.filter((row) => only.has(row.code))
    : registry;

  const concurrency = Math.max(1, Math.min(8, Number(opts.concurrency) || 4));
  const probes = [];
  for (let i = 0; i < targets.length; i += concurrency) {
    const chunk = targets.slice(i, i + concurrency);
    // Sequential chunks keep rate limits polite; within chunk parallel.
    // eslint-disable-next-line no-await-in-loop
    const part = await Promise.all(
      chunk.map((meta) =>
        probeOneCurrency(stripe, product && product.id, meta)
      )
    );
    probes.push(...part);
  }

  const audit = buildCurrencyAudit(account, probes);
  const accepted = probes.filter((p) => p.ok).map((p) => p.code).sort();
  const rejected = probes.filter((p) => !p.ok).map((p) => p.code).sort();
  const rejectedSamples = probes
    .filter((p) => !p.ok)
    .slice(0, 8)
    .map((p) => ({ code: p.code, error: p.error, unit_amount: p.unit_amount }));

  return {
    ok: true,
    httpStatus: 200,
    action: "events_stripe_price_probe",
    mode: "sandbox_price_probe",
    charged: false,
    livemode: false,
    real_money: false,
    payment_intent_created: false,
    checkout_created: false,
    confirm_phrase: CONFIRM_PHRASE,
    stripe_account_id: account && account.id ? String(account.id) : null,
    product_id: product && product.id ? product.id : null,
    registry_count: PRESENTMENT_COUNT || registry.length,
    probed_count: probes.length,
    accepted_count: accepted.length,
    rejected_count: rejected.length,
    accepted_codes: accepted,
    rejected_codes: rejected,
    rejected_samples: rejectedSamples,
    probe_summary: audit.probe_summary,
    account: audit.account,
    notes: [
      "sk_test Price-probe only — no PaymentIntent/Checkout/charge.",
      "Accepted codes prove capability, not Production live arming.",
      "XLM is not a Stripe currency and stays separately payable=0.",
      "Live Events charges stay OFF until Connect charges_enabled + legal closed + Owner money OK."
    ],
    generated_at: new Date().toISOString()
  };
}

function buildCommittedSnapshot(probeResult) {
  if (!probeResult || probeResult.ok !== true) return null;
  return {
    ok: true,
    mode: "sandbox_price_probe",
    generated_at: probeResult.generated_at,
    stripe_account_id: probeResult.stripe_account_id,
    product_id: probeResult.product_id,
    registry_count: probeResult.registry_count,
    accepted_count: probeResult.accepted_count,
    rejected_count: probeResult.rejected_count,
    accepted_codes: probeResult.accepted_codes,
    rejected_codes: probeResult.rejected_codes,
    livemode: false,
    charged: false,
    note:
      "Committed sk_test capability snapshot for Events honesty. Does not arm live charges."
  };
}

module.exports = {
  CONFIRM_PHRASE,
  assertTestSecret,
  parseConfirm,
  loadCommittedProbeResults,
  provenPayableFromCommitted,
  runEventsStripePriceProbe,
  buildCommittedSnapshot,
  toMinorUnits
};
