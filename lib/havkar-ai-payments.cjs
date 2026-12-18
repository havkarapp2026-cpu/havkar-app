/*
 * HAVKAR AI subscription payment catalog.
 * Display, payable, and settleable currencies stay separate.
 * Live sales stay OFF unless the Owner arms HAVKAR_AI_PAID_SALES_ENABLED=true
 * together with the existing payment gates. This module never collects money.
 */

const {
  listStripePresentmentCurrencies,
  PRESENTMENT_COUNT,
  getCurrencyMeta,
  isSupportedCheckoutCurrency
} = require("./stripe-supported-currencies-60.cjs");
const { fetchEurRates, convertMajor } = require("./havkar-fx-rates.cjs");
const { realPaymentsEnabled, cardPaymentsAllowed } = require("./real-payments.cjs");
const {
  stellarMainnetPaymentsEnabled,
  stellarMainnetLiveCollectionEnabled
} = require("./stellar-mainnet.cjs");
const { quoteFeesForFlow, xlmFromEur } = require("./stellar-checkout.cjs");

const PLAN_PRICES_EUR = Object.freeze({
  plus: 7.99,
  pro: 14.99,
  business: 29.99
});

const STRIPE_PERCENT_ESTIMATE = 0.015;
const STRIPE_FIXED_EUR_ESTIMATE = 0.25;

async function fetchEurPerXlm(fetchImpl = fetch, nowMs = Date.now()) {
  const response = await fetchImpl(
    "https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=eur&include_last_updated_at=true",
    { method: "GET", headers: { Accept: "application/json" } }
  );
  if (!response.ok) return null;
  const body = await response.json().catch(() => null);
  const price = Number(body && body.stellar && body.stellar.eur);
  const updated = Number(body && body.stellar && body.stellar.last_updated_at);
  if (!Number.isFinite(price) || price <= 0) return null;
  if (Number.isFinite(updated) && nowMs / 1000 - updated > 300) return null;
  return {
    price,
    last_updated_at: Number.isFinite(updated) ? new Date(updated * 1000).toISOString() : null,
    source: "coingecko:stellar:eur"
  };
}

function aiPaidSalesEnabled(env = process.env) {
  return env?.HAVKAR_AI_PAID_SALES_ENABLED === "true";
}

function paidPlan(value) {
  const plan = String(value || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PLAN_PRICES_EUR, plan) ? plan : "";
}

function stripeFeeEstimateEur(grossEur) {
  return Math.round((Number(grossEur) * STRIPE_PERCENT_ESTIMATE + STRIPE_FIXED_EUR_ESTIMATE) * 100) / 100;
}

function checkoutGate(env = process.env) {
  if (!aiPaidSalesEnabled(env)) {
    return {
      ok: false,
      status: 403,
      sales_enabled: false,
      error: "Paid AI subscriptions are paused."
    };
  }
  if (!realPaymentsEnabled(env) || !cardPaymentsAllowed(env)) {
    return {
      ok: false,
      status: 403,
      sales_enabled: false,
      error: "Paid AI subscriptions are paused."
    };
  }
  return { ok: true, status: 200, sales_enabled: true, error: "" };
}

function classifyFiatCurrency(code, rates) {
  const meta = getCurrencyMeta(code);
  const upper = String(code || "").toUpperCase();
  const rate = rates && (rates[upper] || rates[String(code || "").toLowerCase()]);
  const hasRate = Number.isFinite(Number(rate)) && Number(rate) > 0;
  return {
    code: meta ? meta.code : String(code || "").toLowerCase(),
    displayable: Boolean(meta),
    payable: Boolean(meta) && hasRate,
    settleable: Boolean(meta) && meta.code === "eur",
    fx_rate_available: hasRate,
    settlement_currency: "eur",
    reason: !meta
      ? "unsupported"
      : !hasRate
        ? "fx_rate_missing"
        : meta.code === "eur"
          ? "stripe_charge_and_eur_settlement"
          : "stripe_charge_converts_to_eur_settlement"
  };
}

function classifyXlm(env = process.env) {
  const live =
    stellarMainnetPaymentsEnabled(env) && stellarMainnetLiveCollectionEnabled(env);
  return {
    code: "xlm",
    displayable: true,
    payable: live && aiPaidSalesEnabled(env),
    settleable: true,
    settlement_currency: "xlm",
    billing: "one_time_prepaid_30_days",
    automatic_renewal: false,
    reason: live
      ? "xlm_one_time_prepaid_separate_from_stripe"
      : "xlm_displayable_collection_paused"
  };
}

async function buildAiCurrencyCatalog(env = process.env, fetchImpl = fetch) {
  const ratesPayload = await fetchEurRates(fetchImpl);
  const fiat = listStripePresentmentCurrencies().map((row) =>
    classifyFiatCurrency(row.code, ratesPayload.rates)
  );
  const xlm = classifyXlm(env);
  const sales = checkoutGate(env);
  const salesOn = sales.sales_enabled === true;
  const fiatRows = fiat.map((row) => ({
    ...row,
    payable_now: salesOn && row.payable === true
  }));
  const displayable = fiatRows.filter((row) => row.displayable).length + (xlm.displayable ? 1 : 0);
  const payableSupported = fiatRows.filter((row) => row.payable).length;
  const settleable = ["eur", "xlm"];
  return {
    ok: true,
    sales_enabled: salesOn,
    checkout: sales,
    presentment_count: PRESENTMENT_COUNT,
    displayable_count: displayable,
    payable_supported_count: payableSupported,
    payable_now_count: fiatRows.filter((row) => row.payable_now).length + (xlm.payable ? 1 : 0),
    settleable_currencies: settleable,
    display_vs_pay_vs_settle: {
      displayable: "133 Stripe presentment codes plus XLM for quotes and UI",
      payable: "A presentment code is payable only when a live FX rate exists. Collection stays paused until Owner sales approval.",
      settleable: "Stripe settles EUR. Stellar settles native XLM. Display currencies are not settlement currencies."
    },
    plans: Object.keys(PLAN_PRICES_EUR).map((plan) => ({
      plan,
      list_price_eur: PLAN_PRICES_EUR[plan],
      billing_stripe: "monthly_subscription_when_sales_armed",
      billing_xlm: "one_time_prepaid_30_days_no_auto_renew"
    })),
    fiat: fiatRows,
    xlm: {
      ...xlm,
      payable_now: false
    },
    fx_date: ratesPayload.date || null,
    fx_source: ratesPayload.source || null
  };
}

async function quoteAiPlan(input, env = process.env, fetchImpl = fetch) {
  const plan = paidPlan(input && input.plan);
  if (!plan) return { ok: false, status: 400, error: "Choose a supported assistant plan." };
  const method = String((input && input.method) || "stripe").trim().toLowerCase();
  const list = PLAN_PRICES_EUR[plan];
  const sales = checkoutGate(env);

  if (method === "xlm" || method === "xlm_mainnet") {
    const fees = quoteFeesForFlow("ai_credits", list);
    const rateInfo = await fetchEurPerXlm(fetchImpl);
    if (!rateInfo) {
      return {
        ok: false,
        status: 503,
        error: "A current EUR per XLM rate was not available.",
        displayable: true,
        payable: false,
        settleable: true
      };
    }
    const amountXlm = xlmFromEur(fees.buyerPays, rateInfo.price);
    if (!amountXlm) {
      return { ok: false, status: 400, error: "The XLM amount could not be calculated." };
    }
    return {
      ok: true,
      status: 200,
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
      sales_enabled: sales.sales_enabled,
      fees,
      automatic_renewal: false,
      note: "XLM is a one-time 30-day prepaid pack. Automatic XLM renewal is not supported."
    };
  }

  const currency = String((input && input.currency) || "eur").trim().toLowerCase();
  if (!isSupportedCheckoutCurrency(currency)) {
    return { ok: false, status: 400, error: "Unsupported display currency." };
  }
  const ratesPayload = await fetchEurRates(fetchImpl);
  const classified = classifyFiatCurrency(currency, ratesPayload.rates);
  if (!classified.fx_rate_available) {
    return {
      ok: false,
      status: 409,
      error: "fx_rate_missing",
      displayable: true,
      payable: false,
      settleable: classified.settleable
    };
  }
  const converted = convertMajor(list, currency.toUpperCase(), ratesPayload.rates, ratesPayload.rate_sources);
  if (!converted.ok) {
    return { ok: false, status: 409, error: converted.error || "fx_rate_missing" };
  }
  return {
    ok: true,
    status: 200,
    plan,
    method: "stripe",
    list_price_eur: list,
    display_amount: converted.amount,
    display_currency: currency.toUpperCase(),
    charge_currency: currency.toUpperCase(),
    settlement_currency: "EUR",
    payable: classified.payable,
    payable_now: false,
    sales_enabled: sales.sales_enabled,
    stripe_fee_estimate_eur: stripeFeeEstimateEur(list),
    fx_rate: converted.rate,
    fx_source: converted.rate_source,
    note: "Quote only. Paid AI sales stay paused until Owner approval."
  };
}

module.exports = {
  PLAN_PRICES_EUR,
  STRIPE_PERCENT_ESTIMATE,
  STRIPE_FIXED_EUR_ESTIMATE,
  aiPaidSalesEnabled,
  paidPlan,
  stripeFeeEstimateEur,
  checkoutGate,
  classifyFiatCurrency,
  classifyXlm,
  buildAiCurrencyCatalog,
  quoteAiPlan
};
