import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { handleAdsBillingAction } = require("../lib/ads-billing-api.cjs");
const { INTERNAL_TAX_NOTE } = require("../lib/havkar-ads-global-completion.cjs");
const pageGate = require("../lib/havkar-page-gate.cjs");

/*
 * The name is read from server source and failure messages never include the
 * matched text, so neither this file nor a failing CI log repeats it.
 */
const fullName = String(INTERNAL_TAX_NOTE.accountant || "").trim();
const nameParts = fullName.split(/\s+/);
assert.equal(nameParts.length >= 2, true, "accountant name must be readable for this test");
const namePattern = new RegExp("\\b(" + nameParts.join("|") + ")\\b", "i");
const taxPattern =
  /forfettario|fatturapa|\bsdi\b|_sdi|sdi_|accountant|natura\b|\bbollo\b|rf19|\bspid\b|auth\/noop|tax_uncertain|regime_fiscale|tax_invoicing|oss_enroll|@pec\./i;

const OWNER_ID = "owner-user";
const LIVE_ENV = {
  HAVKAR_ADS_SALES_ENABLED: "true",
  HAVKAR_ADS_CHECKOUT_ENABLED: "true",
  HAVKAR_ADS_BILLING_ENABLED: "true",
  STRIPE_SECRET_KEY: "sk_test_privacy_fixture",
  STRIPE_ADS_PRICE_BASIC: "price_a",
  STRIPE_ADS_PRICE_STANDARD: "price_b",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_c",
  STRIPE_ADS_PRICE_PREMIUM: "price_d",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_e",
  STRIPE_ADS_PRICE_GLOBAL: "price_f"
};

const NAMED_ACTIONS = [
  "ads_billing_status",
  "ads_global_completion",
  "ads_commercial_launch_readiness",
  "ads_invoicing_tax_compliance",
  "ads_payment_blockers_resolution",
  "ads_package_owner_prerequisites"
];
const TAX_ACTIONS = [
  ...NAMED_ACTIONS,
  "ads_has73_international_sales",
  "ads_sellability_matrix",
  "ads_payment_capability"
];
const PUBLIC_ACTIONS = [
  ...TAX_ACTIONS,
  "ads_package_catalog",
  "ads_tariff_checkout_status",
  "ads_live_payment_verify_status"
];

/* Vercel compiles the endpoint to CommonJS; plain Node loads it as ESM and has no require. */
async function loadCheckoutHandler() {
  globalThis.require = createRequire(path.join(root, "api/create-event-checkout.js"));
  return (await import("../api/create-event-checkout.js")).default;
}

function assertPrivate(text, label) {
  assert.equal(namePattern.test(text), false, label + " returned the accountant name");
  assert.equal(taxPattern.test(text), false, label + " returned internal tax status");
}

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    text: "",
    setHeader(key, value) {
      this.headers[String(key).toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.text = JSON.stringify(body);
      return this;
    },
    end(body) {
      this.text = String(body || "");
      return this;
    }
  };
}

async function callAds(action, caller, body = {}) {
  const res = mockRes();
  await handleAdsBillingAction({
    action,
    req: { method: "GET", headers: {}, query: { action } },
    res,
    body,
    env: LIVE_ENV,
    authenticateUser: async () => {
      if (caller === "broken") throw new Error("auth unavailable");
      return caller === "anonymous"
        ? { user: null, error: "Authentication required" }
        : { user: { id: caller }, error: null };
    },
    isPrimaryHavkarOwner: async (id) => id === OWNER_ID,
    getStripe: () => {
      throw new Error("must not reach Stripe");
    },
    getSupabaseAdmin: () => {
      throw new Error("must not reach the database");
    },
    publicOrigin: "https://havkar.online"
  });
  return res;
}

test("ads status actions hide name and tax status from every non-owner caller", async () => {
  for (const caller of ["anonymous", "ordinary-user", "broken"]) {
    for (const action of PUBLIC_ACTIONS) {
      const res = await callAds(action, caller);
      assert.equal(res.statusCode, 200, action);
      assertPrivate(res.text, action + " (" + caller + ")");
      assert.equal("owner_prerequisites" in JSON.parse(res.text), false, action);
    }
    const sell = await callAds("ads_evaluate_sellability", caller, {
      customer_country: "DE",
      customer_type: "b2c"
    });
    assert.equal(sell.statusCode, 200);
    assert.equal(JSON.parse(sell.text).sellable_when_armed, true);
    assertPrivate(sell.text, "ads_evaluate_sellability (" + caller + ")");
  }
});

test("signed-in owner still receives the full reports", async () => {
  for (const action of NAMED_ACTIONS) {
    const { text } = await callAds(action, OWNER_ID);
    assert.equal(namePattern.test(text), true, action + " lost owner detail");
  }
  for (const action of TAX_ACTIONS) {
    const { text } = await callAds(action, OWNER_ID);
    assert.equal(taxPattern.test(text), true, action + " lost owner tax status");
    assert.equal(JSON.parse(text).owner_session_required_for_details, undefined);
  }
});

test("public ads page still learns whether ads are on and what can be bought", async () => {
  const status = JSON.parse((await callAds("ads_billing_status", "anonymous")).text);
  assert.equal(status.public_live_charging, true);
  assert.equal(status.gates.armed, true);
  assert.equal(status.gates.checkout_enabled, true);

  const catalog = JSON.parse((await callAds("ads_package_catalog", "anonymous")).text);
  assert.equal(catalog.packages.length, 7);
  assert.equal(catalog.packages.filter((p) => p.checkout_available).length, 6);

  const capability = JSON.parse(
    (await callAds("ads_payment_capability", "anonymous")).text
  );
  assert.equal(typeof capability.proven_payable_currency_count, "number");
  assert.equal(typeof capability.tariff_checkout.checkout_allowed_now, "boolean");

  const launch = JSON.parse((await callAds("ads_global_completion", "anonymous")).text);
  assert.deepEqual(launch.public_payment, {
    sales_enabled: true,
    checkout_enabled: true,
    billing_enabled: true,
    armed: true
  });
});

test("refused ads checkout does not return owner prerequisites to the buyer", async () => {
  const table = {
    select: () => table,
    eq: () => table,
    in: () => table,
    order: () => table,
    insert: () => table,
    update: () => table,
    limit: async () => ({ data: [] }),
    maybeSingle: async () => ({
      data: { id: 7, user_id: "buyer", financial_phase: "tariff" }
    }),
    single: async () => ({ data: { id: 9 } })
  };
  const refuse = async (userId, ownerId) => {
    const res = mockRes();
    await handleAdsBillingAction({
      action: "ads_package_checkout",
      req: { method: "POST", headers: {} },
      res,
      body: { package_id: "basic", ad_id: 7, customer_country: "IT", customer_type: "b2c" },
      env: { ...LIVE_ENV, HAVKAR_ADS_CHECKOUT_ENABLED: "false" },
      authenticateUser: async () => ({ user: { id: userId }, error: null }),
      isPrimaryHavkarOwner: async (id) => id === ownerId,
      getStripe: () => {
        throw new Error("must not reach Stripe");
      },
      getSupabaseAdmin: () => ({ from: () => table }),
      publicOrigin: "https://havkar.online"
    });
    return res;
  };
  const buyer = await refuse("buyer", OWNER_ID);
  assert.equal(buyer.statusCode, 403);
  assert.equal(JSON.parse(buyer.text).error, "ADS_CHECKOUT_OFF");
  assert.equal(JSON.parse(buyer.text).charge_created, false);
  assertPrivate(buyer.text, "ads_package_checkout refusal");

  const owner = await refuse("buyer", "buyer");
  assert.equal(owner.statusCode, 403);
  assert.equal(Boolean(JSON.parse(owner.text).owner_prerequisites), true);
});

test("real API routes answer without sign-in and without private fields", async () => {
  const handler = await loadCheckoutHandler();
  const routes = [];
  for (const action of PUBLIC_ACTIONS) {
    routes.push(["globalPayments", "/api/global-payments", action]);
    routes.push(["adsBilling", "/api/create-event-checkout", action]);
  }
  for (const action of ["events_has77_finalization", "events_tax_invoice_honesty"]) {
    routes.push(["globalPayments", "/api/global-payments", action]);
    routes.push(["currencyMatrix", "/api/currency-matrix", action]);
  }
  for (const authorization of [undefined, "Bearer not-a-real-session"]) {
    for (const [havkarAction, url, action] of routes) {
      const res = mockRes();
      await handler(
        {
          method: "GET",
          url: url + "?action=" + action,
          headers: authorization ? { authorization } : {},
          query: { havkarAction, action }
        },
        res
      );
      assert.equal(res.statusCode, 200, url + " " + action);
      assertPrivate(res.text, url + " " + action);
    }
  }
});

function matcherCovers(matcher, pathname) {
  if (matcher === "/((?!api/).*)") {
    return pathname.startsWith("/") && !pathname.startsWith("/api/");
  }
  const source = matcher
    .replace(/\./g, (dot, at) => (matcher[at + 1] === "*" ? dot : "\\."))
    .replace("/:path*", "(?:/.*)?");
  return new RegExp("^" + source + "/?$").test(pathname);
}

function backslashBypassVariants(file) {
  const slash = "/" + file;
  const encodedLeading = "/%5C" + file;
  const encodedSegment = file.includes("/")
    ? "/" + file.replace("/", "%5C")
    : null;
  const literalLeading = "/\\" + file;
  const literalSegment = file.includes("/")
    ? "/" + file.replace("/", "\\")
    : null;
  const doubledEncoded = "/%5C%5C" + file;
  const trailingEncoded = encodedLeading + "%5C";
  return [
    encodedLeading,
    literalLeading,
    doubledEncoded,
    trailingEncoded,
    encodedSegment,
    literalSegment
  ].filter(Boolean);
}

function assertGatedOrBlocked(target, variant, file) {
  assert.equal(Boolean(target), true, variant + " bypassed middleware");
  if (file && pageGate.PAGE_ROLES[file]) {
    assert.equal(target.get("havkarAction"), "gatedPage", variant);
    assert.equal(target.get("page"), file, variant);
  } else {
    assert.equal(target.get("havkarAction"), "notFound", variant);
  }
}

async function middlewareResponse(pathname, host = "havkar.online") {
  const { default: middleware, config } = await import("../middleware.js");
  if (!config.matcher.some((matcher) => matcherCovers(matcher, pathname))) return null;
  return middleware({ url: "https://" + host + pathname, headers: new Headers() });
}

async function middlewareTarget(pathname, host) {
  const res = await middlewareResponse(pathname, host);
  const rewrite = res && res.headers.get("x-middleware-rewrite");
  return rewrite ? new URL(rewrite).searchParams : null;
}

const encodeLast = (pathname, char) => {
  const at = pathname.lastIndexOf(char);
  return (
    pathname.slice(0, at) +
    "%" +
    char.charCodeAt(0).toString(16).toUpperCase() +
    pathname.slice(at + 1)
  );
};

test("no static file with the name is served without the gate, however the path is written", async () => {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((file) => file && !/^(api|android|ios|\.github)\//.test(file));
  const needle = fullName.toLowerCase();
  const exposed = files.filter((file) =>
    fs.readFileSync(path.join(root, file)).toString("utf8").toLowerCase().includes(needle)
  );
  assert.equal(exposed.includes("havkar-owner-finance-status.js"), true);
  assert.equal(exposed.includes("havkar-owner-finance-page-i18n.js"), true);
  for (const file of exposed) {
    const plain = "/" + file;
    for (const variant of [
      plain,
      plain + "/",
      encodeLast(plain, "."),
      encodeLast(plain, file[0]),
      "/assets%2F..%2F" + file
    ]) {
      const target = await middlewareTarget(variant);
      assert.equal(Boolean(target), true, variant + " is served without a gate");
      if (target.get("havkarAction") === "gatedPage") {
        assert.equal(target.get("page"), file);
        assert.deepEqual(pageGate.PAGE_ROLES[file], ["owner"]);
      } else {
        assert.equal(target.get("havkarAction"), "notFound");
      }
    }
  }
});

const STAGING_ONLY_PAGE = "owner-staging-receipt-test.html";
const pathVariants = (page) => ["/" + page, "/" + page + "/", encodeLast("/" + page, ".")];

test("backslash spellings cannot skip the page gate or internal-folder block", async () => {
  const { servedPath } = await import("../middleware.js");
  assert.equal(servedPath("/%5Cowner-finance.html"), "owner-finance.html");
  assert.equal(servedPath("/\\owner-finance.html"), "owner-finance.html");
  assert.equal(
    servedPath("/lib%5Chavkar-ads-global-completion.cjs"),
    "lib/havkar-ads-global-completion.cjs"
  );

  const gatedTargets = [
    "owner-finance.html",
    "admin.html",
    "havkar-owner-finance-status.js",
    "havkar-owner-finance-page-i18n.js"
  ];
  for (const file of gatedTargets) {
    for (const variant of backslashBypassVariants(file)) {
      assertGatedOrBlocked(await middlewareTarget(variant), variant, file);
    }
  }
  for (const variant of backslashBypassVariants(STAGING_ONLY_PAGE)) {
    assertGatedOrBlocked(
      await middlewareTarget(variant, "staging.havkar.online"),
      variant,
      STAGING_ONLY_PAGE
    );
  }

  const libFile = "lib/havkar-ads-global-completion.cjs";
  for (const variant of backslashBypassVariants(libFile)) {
    assertGatedOrBlocked(await middlewareTarget(variant), variant, null);
  }
});

test("every gated page is also gated for encoded and trailing-slash paths", async () => {
  for (const page of pageGate.gatedPages()) {
    const host = page === STAGING_ONLY_PAGE ? "staging.havkar.online" : "havkar.online";
    for (const variant of pathVariants(page)) {
      const target = await middlewareTarget(variant, host);
      assert.equal(target && target.get("page"), page, variant);
    }
  }
  for (const open of ["/index.html", "/ads.html", "/havkar-i18n.js", "/assets/a%20b.png"]) {
    assert.equal(await middlewareTarget(open), null, open);
  }
});

test("the Staging receipt page is absent on Production hosts, however the path is written", async () => {
  for (const host of [
    "havkar.online",
    "www.havkar.online",
    "testnet.havkar.online",
    "havkar-app.vercel.app"
  ]) {
    for (const variant of [
      ...pathVariants(STAGING_ONLY_PAGE),
      ...backslashBypassVariants(STAGING_ONLY_PAGE)
    ]) {
      const res = await middlewareResponse(variant, host);
      assert.equal(res && res.status, 404, host + variant);
      assert.equal(res.headers.get("x-middleware-rewrite"), null, host + variant);
    }
  }
});

test("gated scripts return nothing without an owner session", async () => {
  const handler = await loadCheckoutHandler();
  for (const page of [
    "havkar-owner-finance-status.js",
    "havkar-owner-finance-page-i18n.js"
  ]) {
    const res = mockRes();
    await handler(
      {
        method: "GET",
        url: "/api/create-event-checkout?havkarAction=gatedPage&page=" + page,
        headers: {},
        query: { havkarAction: "gatedPage", page }
      },
      res
    );
    assert.equal(res.statusCode, 401);
    assert.equal(res.text, "");
    assert.match(res.headers["content-type"], /^text\/javascript/);
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(
      pageGate.readPageHtml(page),
      fs.readFileSync(path.join(root, page), "utf8"),
      page + " must reach the owner unchanged"
    );
  }
});
