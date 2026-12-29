/**
 * Preview server paths must authenticate against Staging only.
 * Production hosts keep Production Supabase.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const supabasePath = require.resolve("@supabase/supabase-js");

function mockSupabase(calls) {
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient(url) {
        calls.push(String(url));
        return {
          auth: {
            async getUser() {
              return { data: { user: null }, error: { message: "bad jwt" } };
            }
          },
          from() {
            return {
              select() { return this; },
              eq() { return this; },
              maybeSingle() { return Promise.resolve({ data: null, error: null }); }
            };
          },
          rpc() {
            return Promise.resolve({ data: { ok: false, error: "not_found" }, error: null });
          }
        };
      }
    }
  };
}

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = String(value);
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = JSON.stringify(payload);
      return this;
    },
    end(payload) {
      this.body = payload || "";
    }
  };
}

test("Preview finance Auth calls Staging and never Production", async () => {
  const calls = [];
  mockSupabase(calls);
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY = "staging-service-role-for-preview";
  const financePath = require.resolve("../lib/havkar-finance-api.cjs");
  delete require.cache[financePath];
  const { handler } = require("../lib/havkar-finance-api.cjs");
  const res = mockRes();
  await handler(
    {
      method: "GET",
      query: { action: "summary" },
      headers: { authorization: "Bearer not-a-real-session" }
    },
    res
  );
  assert.equal(res.statusCode, 401);
  assert.ok(calls.some((url) => url.includes("keglioewbkgdabsizvys")));
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);
  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});

test("Preview finance Auth fails closed when Staging settings are missing", async () => {
  const calls = [];
  mockSupabase(calls);
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
  delete process.env.HAVKAR_STAGING_SUPABASE_URL;
  delete process.env.HAVKAR_STAGING_PUBLISHABLE_KEY;
  delete process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY;
  const financePath = require.resolve("../lib/havkar-finance-api.cjs");
  delete require.cache[financePath];
  const { handler } = require("../lib/havkar-finance-api.cjs");
  const res = mockRes();
  await handler(
    {
      method: "GET",
      query: { action: "summary" },
      headers: { authorization: "Bearer not-a-real-session" }
    },
    res
  );
  assert.equal(res.statusCode, 500);
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);
  assert.equal(calls.length, 0);
  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});

test("Production finance Auth still uses Production", async () => {
  const calls = [];
  mockSupabase(calls);
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "production";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-test";
  const financePath = require.resolve("../lib/havkar-finance-api.cjs");
  delete require.cache[financePath];
  const { handler } = require("../lib/havkar-finance-api.cjs");
  const res = mockRes();
  await handler(
    {
      method: "GET",
      query: { action: "summary" },
      headers: { authorization: "Bearer not-a-real-session" }
    },
    res
  );
  assert.equal(res.statusCode, 401);
  assert.ok(calls.some((url) => url.includes("gispovnciifgikvgpzck")));
  assert.equal(calls.some((url) => url.includes("keglioewbkgdabsizvys")), false);
  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});

test("Preview remaining server clients use Staging and never Production", async () => {
  const calls = [];
  mockSupabase(calls);
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
  delete process.env.HAVKAR_STAGING_SUPABASE_URL;
  delete process.env.HAVKAR_STAGING_PUBLISHABLE_KEY;
  delete process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY;

  const helperPath = require.resolve("../lib/havkar-preview-supabase.cjs");
  delete require.cache[helperPath];
  const helper = require("../lib/havkar-preview-supabase.cjs");
  const missing = helper.previewAuthClient();
  const admin = helper.previewAdminClient();
  assert.equal(missing.ok, false);
  assert.equal(admin.ok, false);
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);

  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  process.env.SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "staging-service-role-for-preview";
  delete require.cache[helperPath];
  const helperStaging = require("../lib/havkar-preview-supabase.cjs");
  const auth = helperStaging.previewAuthClient();
  const stagingAdmin = helperStaging.previewAdminClient();
  assert.equal(auth.ok, true);
  assert.match(auth.url, /keglioewbkgdabsizvys/);
  assert.equal(stagingAdmin.ok, true);
  assert.match(stagingAdmin.url, /keglioewbkgdabsizvys/);

  const travelPath = require.resolve("../lib/travel-life-api.cjs");
  delete require.cache[travelPath];
  const travel = require("../lib/travel-life-api.cjs");
  await travel.resolveShare("preview-isolation-token");

  const ticketsPath = require.resolve("../lib/tickets-flight-auth.cjs");
  delete require.cache[ticketsPath];
  const tickets = require("../lib/tickets-flight-auth.cjs");
  await tickets.requireHavkarUser({
    headers: { authorization: "Bearer not-a-real-session" }
  });

  const stripePath = require.resolve("../lib/stripe-runtime.cjs");
  delete require.cache[stripePath];
  const stripeRuntime = require("../lib/stripe-runtime.cjs");
  const service = stripeRuntime.createServiceSupabase(process.env);
  assert.equal(service.ok, true);

  assert.ok(calls.some((url) => url.includes("keglioewbkgdabsizvys")));
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);

  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});

test("Preview helper refuses a Production staging URL override", () => {
  const helperPath = require.resolve("../lib/havkar-preview-supabase.cjs");
  delete require.cache[helperPath];
  const helper = require("../lib/havkar-preview-supabase.cjs");
  const cfg = helper.previewStagingConfig({
    VERCEL_ENV: "preview",
    HAVKAR_STAGING_SUPABASE_URL: "https://gispovnciifgikvgpzck.supabase.co",
    SUPABASE_URL: "https://gispovnciifgikvgpzck.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "production-service-role-must-not-be-used"
  });
  assert.equal(cfg.ok, false);
  assert.equal(cfg.error, "preview_must_not_use_production_supabase");
});

test("Page gate on staging and preview hosts refuses a Production staging URL", () => {
  const previous = {
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY
  };
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "production-publishable-must-not-be-used";
  const gatePath = require.resolve("../lib/havkar-page-gate.cjs");
  delete require.cache[gatePath];
  const gate = require("../lib/havkar-page-gate.cjs");
  const staging = gate.resolveSupabaseEnv({ headers: { host: "staging.havkar.online" } });
  const preview = gate.resolveSupabaseEnv({
    headers: { host: "havkar-app-git-cursor-example-havkarapp2026-4055s-projects.vercel.app" }
  });
  const production = gate.resolveSupabaseEnv({ headers: { host: "havkar.online" } });
  assert.equal(staging.url, "");
  assert.equal(preview.url, "");
  assert.equal(String(staging.url).includes("gispovnciifgikvgpzck"), false);
  assert.equal(String(preview.key).includes("production-publishable-must-not-be-used"), false);
  assert.match(String(production.url || ""), /gispovnciifgikvgpzck|supabase/);

  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  delete require.cache[gatePath];
  delete require.cache[require.resolve("../lib/havkar-preview-supabase.cjs")];
  const gateReady = require("../lib/havkar-page-gate.cjs");
  const stagingReady = gateReady.resolveSupabaseEnv({ headers: { host: "staging.havkar.online" } });
  assert.match(stagingReady.url, /keglioewbkgdabsizvys/);
  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});

test("Vercel CommonJS API files do not use import.meta", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const apiDir = new URL("../api/", import.meta.url);
  const files = readdirSync(apiDir).filter((name) => name.endsWith(".js"));
  assert.ok(files.includes("create-event-checkout.js"));
  for (const name of files) {
    const src = readFileSync(join(apiDir.pathname, name), "utf8");
    assert.equal(
      src.includes("import.meta"),
      false,
      name + " is loaded by Vercel as CommonJS and must not use import.meta"
    );
  }
  const checkout = readFileSync(new URL("../api/create-event-checkout.js", import.meta.url), "utf8");
  assert.match(checkout, /createRequire\(/);
  assert.match(checkout, /api\/create-event-checkout\.js/);
});

test("Browser Preview and staging hosts still resolve Staging", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../havkar-supabase-config.js", import.meta.url), "utf8");
  assert.match(src, /staging\.havkar\.online/);
  assert.match(src, /endsWith\("\.vercel\.app"\)/);
  assert.match(src, /keglioewbkgdabsizvys/);
});

test("Preview finance page gate uses Staging and refuses a Production staging URL", async () => {
  const calls = [];
  mockSupabase(calls);
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  delete process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY;
  const gatePath = require.resolve("../lib/havkar-page-gate.cjs");
  delete require.cache[gatePath];
  delete require.cache[require.resolve("../lib/havkar-preview-supabase.cjs")];
  const gate = require("../lib/havkar-page-gate.cjs");
  const auth = await gate.authorizePage(
    {
      headers: {
        host: "havkar-app-git-cursor-finan-fa2067-havkarapp2026-4055s-projects.vercel.app",
        authorization: "Bearer not-a-real-session"
      }
    },
    "owner-finance.html"
  );
  assert.equal(auth.ok, false);
  assert.equal(auth.status, 401);
  assert.ok(calls.some((url) => url.includes("keglioewbkgdabsizvys")));
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);

  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  delete require.cache[gatePath];
  delete require.cache[require.resolve("../lib/havkar-preview-supabase.cjs")];
  const refusedGate = require("../lib/havkar-page-gate.cjs");
  const cfg = refusedGate.resolveSupabaseEnv(
    {
      headers: {
        host: "havkar-app-git-cursor-finan-fa2067-havkarapp2026-4055s-projects.vercel.app"
      }
    },
    "owner-finance.html"
  );
  assert.equal(cfg.url, "");
  assert.equal(cfg.key, "");
  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});

test("Preview API modules load without import.meta and authenticate on Staging", async () => {
  const fs = require("node:fs");
  const files = [
    "../api/business-application-notify.js",
    "../api/flights.js",
    "../api/flight-offer.js",
    "../api/trade-crypto.js",
    "../api/accommodation-review.js"
  ];
  for (const file of files) {
    const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    assert.equal(source.includes("import.meta"), false, file);
    assert.match(source, /havkar-preview-supabase\.cjs/);
  }

  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY,
    HAVKAR_REAL_PAYMENTS_ENABLED: process.env.HAVKAR_REAL_PAYMENTS_ENABLED,
    HAVKAR_TRADE_ENABLED: process.env.HAVKAR_TRADE_ENABLED
  };
  const originalFetch = globalThis.fetch;
  const calls = [];
  delete require.cache[supabasePath];
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY = "staging-service-role-for-preview";
  process.env.HAVKAR_REAL_PAYMENTS_ENABLED = "true";
  process.env.HAVKAR_TRADE_ENABLED = "true";
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ message: "bad jwt" }), {
      status: 401,
      headers: { "content-type": "application/json" }
    });
  };

  function localRes() {
    return {
      statusCode: 0,
      body: null,
      setHeader() {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
      end(payload) {
        this.body = payload || "";
      }
    };
  }

  try {
    const { default: presenceRoute } = await import("../api/business-application-notify.js");
    const presenceRes = localRes();
    await presenceRoute(
      {
        method: "POST",
        query: { havkarAction: "presence" },
        url: "/api/messenger-presence",
        headers: { authorization: "Bearer not-a-real-session" },
        body: { deviceId: "preview-load-check", offline: false, seq: 1 }
      },
      presenceRes
    );
    assert.equal(presenceRes.statusCode, 401);

    const { default: flights } = await import("../api/flights.js");
    const flightsRes = localRes();
    await flights(
      {
        method: "POST",
        headers: { authorization: "Bearer not-a-real-session" },
        body: {}
      },
      flightsRes
    );
    assert.equal(flightsRes.statusCode, 401);

    const { default: flightOffer } = await import("../api/flight-offer.js");
    const offerRes = localRes();
    await flightOffer(
      {
        method: "GET",
        headers: { authorization: "Bearer not-a-real-session" },
        query: {}
      },
      offerRes
    );
    assert.equal(offerRes.statusCode, 401);

    const { default: trade } = await import("../api/trade-crypto.js");
    const tradeRes = localRes();
    await trade(
      {
        method: "POST",
        headers: { authorization: "Bearer not-a-real-session" },
        body: {}
      },
      tradeRes
    );
    assert.equal(tradeRes.statusCode, 401);

    const { default: review } = await import("../api/accommodation-review.js");
    const reviewRes = localRes();
    await review(
      {
        method: "POST",
        headers: { authorization: "Bearer not-a-real-session" },
        body: {
          decision: "approved",
          propertyId: "11111111-1111-4111-8111-111111111111"
        }
      },
      reviewRes
    );
    assert.equal(reviewRes.statusCode, 401);

    assert.equal(calls.some((url) => url.includes("keglioewbkgdabsizvys")), true);
    assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Test hosts isolate by hostname even when VERCEL_ENV is not preview", async () => {
  const calls = [];
  mockSupabase(calls);
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_RUNTIME_ISOLATION: process.env.HAVKAR_RUNTIME_ISOLATION,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY
  };
  delete process.env.VERCEL_ENV;
  delete process.env.HAVKAR_RUNTIME_ISOLATION;
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY = "staging-service-role-for-preview";

  const helperPath = require.resolve("../lib/havkar-preview-supabase.cjs");
  delete require.cache[helperPath];
  const helper = require("../lib/havkar-preview-supabase.cjs");
  assert.equal(
    helper.isPreviewRuntime(process.env, { headers: { host: "staging.havkar.online" } }),
    true
  );
  assert.equal(
    helper.isPreviewRuntime(process.env, {
      headers: { host: "havkar-app-git-cursor-example-havkarapp2026-4055s-projects.vercel.app" }
    }),
    true
  );
  assert.equal(
    helper.isPreviewRuntime(process.env, { headers: { host: "havkar.online" } }),
    false
  );
  assert.equal(
    helper.isPreviewRuntime(process.env, { headers: { host: "havkar-app.vercel.app" } }),
    false
  );

  const financePath = require.resolve("../lib/havkar-finance-api.cjs");
  delete require.cache[financePath];
  const { handler } = require("../lib/havkar-finance-api.cjs");
  const stagingRes = mockRes();
  await handler(
    {
      method: "GET",
      query: { action: "summary" },
      headers: {
        host: "staging.havkar.online",
        authorization: "Bearer not-a-real-session"
      }
    },
    stagingRes
  );
  assert.equal(stagingRes.statusCode, 401);
  assert.ok(calls.some((url) => url.includes("keglioewbkgdabsizvys")));
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);

  calls.length = 0;
  delete process.env.HAVKAR_STAGING_SUPABASE_URL;
  delete process.env.HAVKAR_STAGING_PUBLISHABLE_KEY;
  delete require.cache[financePath];
  delete require.cache[helperPath];
  const closed = require("../lib/havkar-finance-api.cjs");
  const closedRes = mockRes();
  await closed.handler(
    {
      method: "GET",
      query: { action: "summary" },
      headers: {
        host: "havkar-app-git-cursor-example-havkarapp2026-4055s-projects.vercel.app",
        authorization: "Bearer not-a-real-session"
      }
    },
    closedRes
  );
  assert.equal(closedRes.statusCode, 500);
  assert.equal(calls.length, 0);
  assert.equal(calls.some((url) => url.includes("gispovnciifgikvgpzck")), false);

  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});
