import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  publicTelehealthStatus,
  iceServersFromEnv
} = require("../lib/telehealth-adapter.cjs");
const { buildExternalIntegrationsStatus } = require("../lib/external-integrations-status.cjs");
const { quoteWithFees } = require("../lib/havkar-fx-rates.cjs");
const { describeCurrencyMatrix } = require("../lib/stripe-fiat-currency.cjs");
const jobs = require("../havkar-jobs.js");
const pageGate = require("../lib/havkar-page-gate.cjs");
const middlewareSource = fs.readFileSync("middleware.js", "utf8");

const leakEnv = {
  HAVKAR_TURN_URL: "turn:example.invalid:3478",
  HAVKAR_TURN_USERNAME: "turn-user-should-not-leak",
  HAVKAR_TURN_CREDENTIAL: "turn-secret-should-not-leak"
};

const ice = iceServersFromEnv(leakEnv);
const iceJson = JSON.stringify(ice);
assert.equal(ice.credentials_returned, false);
assert.equal(iceJson.includes("turn-user-should-not-leak"), false);
assert.equal(iceJson.includes("turn-secret-should-not-leak"), false);
assert.equal(Object.prototype.hasOwnProperty.call(ice.iceServers[0] || {}, "username"), false);
assert.equal(Object.prototype.hasOwnProperty.call(ice.iceServers[0] || {}, "credential"), false);

const statusJson = JSON.stringify(publicTelehealthStatus(leakEnv));
assert.equal(statusJson.includes("turn-user-should-not-leak"), false);
assert.equal(statusJson.includes("turn-secret-should-not-leak"), false);

const externalJson = JSON.stringify(buildExternalIntegrationsStatus(leakEnv));
assert.equal(externalJson.includes("turn-user-should-not-leak"), false);
assert.equal(externalJson.includes("turn-secret-should-not-leak"), false);
assert.equal(/"username"\s*:/.test(externalJson), false);
assert.equal(/"credential"\s*:/.test(externalJson), false);

const isk = quoteWithFees(10, "ISK", { ISK: 136.4 });
const ugx = quoteWithFees(10, "UGX", { UGX: 4515.489 });
assert.equal(isk.ok, true);
assert.equal(ugx.ok, true);
assert.equal(Number.isInteger(isk.buyer_pays), true);
assert.equal(Number.isInteger(ugx.buyer_pays), true);
assert.equal(isk.decimals, 0);
assert.equal(ugx.decimals, 0);

const matrix = describeCurrencyMatrix();
assert.equal(matrix.count, 133);
assert.equal(matrix.currencies.length, 133);
assert.equal(matrix.currencies.every((row) => row.display_allowed === true), true);
assert.equal(matrix.currencies.every((row) => row.confirmed_payable === false), true);
assert.equal(matrix.currencies.every((row) => row.payable === false), true);
assert.equal(
  matrix.currencies.every((row) => row.checkout_allowed === row.listed_for_checkout_code),
  true
);

assert.equal(
  jobs.isPublicListing({
    title: "HAVKAR Owner XLM Micro EUR1 1",
    status: "active",
    expires_at: null
  }),
  false
);
assert.equal(
  jobs.isPublicListing({
    title: "Pizza Chef",
    status: "active",
    expires_at: null
  }),
  true
);

const buySell = fs.readFileSync("buy-sell.html", "utf8");
assert.equal(buySell.includes("havkarapp2026@gmail.com"), false);
assert.equal(buySell.includes("this Preview"), false);
assert.equal(buySell.includes("charges_enabled=true"), false);

const ads = fs.readFileSync("ads.html", "utf8");
assert.equal(ads.includes("JSON.stringify(\n                        {\n                            displayable_fiat"), false);

const index = fs.readFileSync("index.html", "utf8");
assert.equal(index.includes('data-i18n="Safe • Secure • Trusted"'), true);

const chat = fs.readFileSync("chat.html", "utf8");
assert.equal(chat.includes("inbox_kind,market_category"), true);
assert.equal(chat.includes('route.inbox === "market"'), true);

assert.equal(pageGate.isGatedPage("finance.html"), true);
assert.equal(pageGate.PAGE_ROLES["finance.html"].includes("owner"), true);
assert.equal(pageGate.isGatedPage("accommodation-review.html"), true);
assert.equal(pageGate.isGatedPage("accommodation-review-case.html"), true);
assert.equal(middlewareSource.includes('"/finance.html"'), true);
assert.equal(middlewareSource.includes('"/accommodation-review.html"'), true);
assert.equal(middlewareSource.includes('"/accommodation-review-case.html"'), true);
assert.equal(fs.readFileSync("robots.txt", "utf8").includes("Disallow: /finance.html"), true);

assert.equal(fs.existsSync("404.html"), true);
assert.equal(
  fs.readFileSync("vercel.json", "utf8").includes("havkarAction=notFound"),
  true
);
assert.equal(
  fs.readFileSync("api/create-event-checkout.js", "utf8").includes('gateAction === "notFound"'),
  true
);
assert.equal(
  fs.readFileSync("havkar-ui-i18n21-loader.js", "utf8").includes('"Clear all"'),
  true
);
assert.equal(fs.existsSync("havkar-delivery-public-i18n.js"), true);
assert.equal(fs.existsSync("havkar-public-leftover-i18n.js"), true);
assert.equal(
  fs.readFileSync("jobs.html", "utf8").includes("havkar-public-leftover-i18n.js"),
  true
);
assert.equal(
  fs.readFileSync("ads.html", "utf8").includes("pack[text]"),
  true
);
assert.equal(
  fs.readFileSync("havkar-public-leftover-i18n.js", "utf8").includes("Stripe presentment catalog: 133"),
  true
);
assert.equal(
  fs.readFileSync("havkar-public-leftover-i18n.js", "utf8").includes("کلید عمومی دریافت Stellar"),
  true
);
assert.equal(
  fs.readFileSync("havkar-delivery-public-i18n.js", "utf8").includes("Service type"),
  true
);
assert.equal(
  fs.readFileSync("havkar-countries.js", "utf8").includes("displayCountryName"),
  true
);
assert.equal(
  fs.readFileSync("buy-sell.html", "utf8").includes('buysellPublicText("listings")'),
  true
);
assert.equal(fs.existsSync("cookies.html"), true);
assert.equal(fs.existsSync("i18n/ui21-de.json"), true);
assert.equal(fs.readFileSync("index.html", "utf8").includes("havkar-ui-i18n21-generated.js"), false);

const notifySrc = fs.readFileSync("lib/havkar-chat-notify-api.cjs", "utf8");
assert.equal(notifySrc.includes("Unauthenticated probes are denied."), true);
assert.equal(notifySrc.includes("rate-limited anonymous dry-run"), false);
assert.equal(
  fs.readFileSync("privacy.html", "utf8").includes("real payments are paused"),
  false
);
assert.equal(
  fs.readFileSync("privacy.html", "utf8").includes("Customer payment collection is armed"),
  true
);
assert.equal(
  fs.readFileSync("terms.html", "utf8").includes("Real payments stay off"),
  false
);
assert.equal(
  fs.readFileSync("ads.html", "utf8").includes('<pre class="hk-ads-pay-matrix"'),
  false
);
assert.equal(
  fs
    .readFileSync("supabase/migrations/20261221140000_prelaunch_messenger_security_privacy.sql", "utf8")
    .includes("provider := coalesce(provider, p_provider_id)"),
  false
);
const dePack = JSON.parse(fs.readFileSync("i18n/ui21-de.json", "utf8"));
assert.equal(typeof dePack["Market inbox"], "string");
assert.equal(typeof dePack["Owner Finance"], "string");
assert.equal(
  fs.readFileSync("havkar-messenger-screens.js", "utf8").includes("Markt-Posteingang"),
  true
);

const pageGateLib = require("../lib/havkar-page-gate.cjs");
const denied = await pageGateLib.authorizePage({ headers: {} }, "admin.html");
assert.equal(denied.ok, false);
assert.equal(denied.status, 401);

console.log("PRELAUNCH_FIXES_TEST_OK");
