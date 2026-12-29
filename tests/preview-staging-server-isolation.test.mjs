/**
 * Combined Preview server paths must authenticate against Staging only.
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
            return Promise.resolve({ data: null, error: null });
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
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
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
  assert.equal(res.statusCode, 401);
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
    HAVKAR_REAL_PAYMENTS_ENABLED: process.env.HAVKAR_REAL_PAYMENTS_ENABLED,
    HAVKAR_TRADE_ENABLED: process.env.HAVKAR_TRADE_ENABLED
  };
  const originalFetch = globalThis.fetch;
  const calls = [];
  delete require.cache[supabasePath];
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
  process.env.HAVKAR_REAL_PAYMENTS_ENABLED = "true";
  process.env.HAVKAR_TRADE_ENABLED = "true";
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ message: "bad jwt" }), {
      status: 401,
      headers: { "content-type": "application/json" }
    });
  };

  function mockRes() {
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
    const presenceRes = mockRes();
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
    const flightsRes = mockRes();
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
    const offerRes = mockRes();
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
    const tradeRes = mockRes();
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
    const reviewRes = mockRes();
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
