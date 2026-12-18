import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { fetchEurRates } = require("../lib/havkar-fx-rates.cjs");
const { stripeFeeEstimateEur, PLAN_PRICES_EUR } = require("../lib/havkar-ai-payments.cjs");

const TEXT_IN = 0.30 / 1e6;
const TEXT_OUT = 2.50 / 1e6;
const IMAGE_LIST = 0.0336;
const OBSERVED_IN = 337;
const OBSERVED_OUT = 112;

const plans = {
  free: { price: 0, requests: 40, images: 0 },
  plus: { price: PLAN_PRICES_EUR.plus, requests: 240, images: 20 },
  pro: { price: PLAN_PRICES_EUR.pro, requests: 480, images: 40 },
  business: { price: PLAN_PRICES_EUR.business, requests: 900, images: 80 }
};

function textCost(requests, inputTokens, outputTokens) {
  return requests * (inputTokens * TEXT_IN + outputTokens * TEXT_OUT);
}

const rates = await fetchEurRates();
const eurUsd = Number(rates.rates.USD);
if (!Number.isFinite(eurUsd) || eurUsd <= 0) {
  throw new Error("EURUSD rate missing");
}

const observedText = OBSERVED_IN * TEXT_IN + OBSERVED_OUT * TEXT_OUT;
const worstText = 6000 / 4 * TEXT_IN + 2048 * TEXT_OUT;

const rows = Object.entries(plans).map(([name, plan]) => {
  const revenueUsd = plan.price * eurUsd;
  const feeEur = plan.price > 0 ? stripeFeeEstimateEur(plan.price) : 0;
  const feeUsd = feeEur * eurUsd;
  const observedUsage = textCost(plan.requests, OBSERVED_IN, OBSERVED_OUT) + plan.images * IMAGE_LIST;
  const worstUsage = plan.requests * worstText + plan.images * IMAGE_LIST;
  const observedProfit = revenueUsd - feeUsd - observedUsage;
  const worstProfit = revenueUsd - feeUsd - worstUsage;
  return {
    plan: name,
    price_eur: plan.price,
    revenue_usd: Number(revenueUsd.toFixed(4)),
    stripe_fee_eur_estimate: feeEur,
    observed_usage_usd: Number(observedUsage.toFixed(4)),
    worst_usage_usd: Number(worstUsage.toFixed(4)),
    observed_profit_usd: Number(observedProfit.toFixed(4)),
    worst_profit_usd: Number(worstProfit.toFixed(4)),
    observed_margin: revenueUsd ? Number((observedProfit / revenueUsd).toFixed(4)) : null,
    worst_margin: revenueUsd ? Number((worstProfit / revenueUsd).toFixed(4)) : null
  };
});

console.log(JSON.stringify({
  fx_date: rates.date,
  eur_usd: eurUsd,
  observed_text_usd_per_call: Number(observedText.toFixed(6)),
  published_image_usd: IMAGE_LIST,
  model_prices_verified_on: "2026-10-18",
  stripe_fee_formula: "1.5% + €0.25 EU consumer card estimate",
  plans: rows
}, null, 2));
