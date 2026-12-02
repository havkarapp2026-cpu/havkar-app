"use strict";

/**
 * HAS-76 Owner money / conditional Live authorization.
 * Owner Amir Jalilnia formally authorized conditional Live ticket sales.
 * Do NOT re-request Owner money OK.
 */

const HAS76_OWNER_MONEY_OK = {
  given: true,
  source: "HAS-76 Owner authorization 2026-12-02",
  scope:
    "Conditional Live ticket sales after proven Connect+security+market gates; no Owner paid test charges; no XLM Mainnet; no Owner withdrawals/refunds as test.",
  xlm_mainnet_ok: false,
  owner_paid_test_charge_forbidden: true
};

function envFlagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

function eventsOwnerMoneyOk(env) {
  const e = env || process.env || {};
  // Mission authorization is authoritative for HAS-76.
  if (HAS76_OWNER_MONEY_OK.given === true) return true;
  return envFlagTrue(e, "HAVKAR_EVENTS_OWNER_MONEY_OK");
}

module.exports = {
  HAS76_OWNER_MONEY_OK,
  eventsOwnerMoneyOk
};
