/**
 * Test-environment session handoff: browser session to page-access, cookie,
 * and Google login return to the receipt form. Simulated sessions only.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const supabasePath = require.resolve("@supabase/supabase-js");
const gatePath = require.resolve("../lib/havkar-page-gate.cjs");
const previewPath = require.resolve("../lib/havkar-preview-supabase.cjs");
const stagingOwner = require("../lib/havkar-staging-owner.cjs");
const OWNER_EMAIL = "havkarapp2026@gmail.com";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function mockSupabase(user) {
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient() {
        return {
          auth: {
            async getUser() {
              return { data: { user }, error: user ? null : { message: "bad jwt" } };
            }
          },
          rpc() {
            return Promise.resolve({ data: false, error: null });
          },
          from() {
            return {
              select() { return this; },
              eq() { return this; },
              maybeSingle() { return Promise.resolve({ data: null, error: null }); }
            };
          }
        };
      }
    }
  };
}

function loadGate() {
  delete require.cache[gatePath];
  delete require.cache[previewPath];
  return require("../lib/havkar-page-gate.cjs");
}

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = value;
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

function receiptReturnFromLogin(href) {
  const canonicalSrc = fs.readFileSync(path.join(root, "havkar-canonical-origin.js"), "utf8");
  const url = new URL(href);
  const redirects = [];
  const location = {
    href,
    origin: url.origin,
    hostname: url.hostname,
    pathname: url.pathname,
    search: url.search,
    hash: "",
    replace(next) {
      redirects.push(String(next));
    }
  };
  const store = { session: {}, local: {} };
  const sandbox = {
    window: {},
    URL,
    URLSearchParams,
    location,
    sessionStorage: {
      getItem: (key) => (key in store.session ? store.session[key] : null),
      setItem: (key, value) => {
        store.session[key] = String(value);
      },
      removeItem: (key) => {
        delete store.session[key];
      }
    },
    localStorage: {
      getItem: (key) => (key in store.local ? store.local[key] : null),
      setItem: (key, value) => {
        store.local[key] = String(value);
      },
      removeItem: (key) => {
        delete store.local[key];
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.location = location;
  vm.runInNewContext(canonicalSrc, sandbox);
  const next = sandbox.HAVKAR_CANONICAL.safeNextPath(
    new URLSearchParams(url.search).get("next")
  );
  const allowed = sandbox.HAVKAR_CANONICAL.isAllowedStagingReceiptTestNext(next);
  return { allowed, next, redirects, canonical: sandbox.HAVKAR_CANONICAL };
}

test("simulated owner session hands off from login return to page-access cookie and receipt page", async () => {
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";

  try {
    const login = fs.readFileSync(path.join(root, "login.html"), "utf8");
    assert.match(login, /goAllowedStagingReceiptTestNext/);
    const returned = receiptReturnFromLogin(
      "https://staging.havkar.online/login.html?next=%2Fowner-staging-receipt-test.html"
    );
    assert.equal(returned.allowed, true);
    assert.equal(returned.next, "/owner-staging-receipt-test.html");
    assert.equal(
      returned.canonical.sameOriginPathUrl("/owner-staging-receipt-test.html"),
      "https://staging.havkar.online/owner-staging-receipt-test.html"
    );

    mockSupabase(null);
    const gate = loadGate();
    const missing = await gate.authorizePage(
      { headers: { host: "staging.havkar.online" } },
      "owner-staging-receipt-test.html"
    );
    assert.equal(missing.ok, false);
    assert.equal(missing.status, 401);
    assert.equal(missing.error, "sign_in_required");

    mockSupabase({
      id: stagingOwner.STAGING_OWNER_USER_ID,
      email: OWNER_EMAIL,
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    const ownerGate = loadGate();
    const { default: handler } = await import("../api/create-event-checkout.js");

    const accessRes = mockRes();
    await handler(
      {
        method: "POST",
        query: { havkarAction: "pageAccess" },
        headers: {
          host: "staging.havkar.online",
          authorization: "Bearer staging-owner-session"
        },
        body: { page: "owner-staging-receipt-test.html" }
      },
      accessRes
    );
    assert.equal(accessRes.statusCode, 200);
    assert.match(String(accessRes.body), /"ok":true/);
    const setCookie = String(accessRes.headers["set-cookie"] || "");
    assert.match(setCookie, /^havkar_page_gate=/);
    assert.match(setCookie, /HttpOnly/);

    const pageRes = mockRes();
    await handler(
      {
        method: "GET",
        query: { havkarAction: "gatedPage", page: "owner-staging-receipt-test.html" },
        headers: {
          host: "staging.havkar.online",
          cookie: "havkar_page_gate=staging-owner-session"
        }
      },
      pageRes
    );
    assert.equal(pageRes.statusCode, 200);
    assert.match(String(pageRes.body), /آزمون موقت رسید/);
    assert.doesNotMatch(String(pageRes.body), /Sign in required/);
    assert.equal(ownerGate.PAGE_ROLES["owner-staging-receipt-test.html"][0], "owner");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("email-only simulated session is refused by page-access and does not set a gate cookie", async () => {
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";

  try {
    mockSupabase({
      id: "11111111-1111-4111-8111-111111111111",
      email: OWNER_EMAIL,
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    loadGate();
    const { default: handler } = await import("../api/create-event-checkout.js");
    const res = mockRes();
    await handler(
      {
        method: "POST",
        query: { havkarAction: "pageAccess" },
        headers: {
          host: "staging.havkar.online",
          authorization: "Bearer email-only-session"
        },
        body: { page: "owner-staging-receipt-test.html" }
      },
      res
    );
    assert.equal(res.statusCode, 403);
    assert.match(String(res.body), /owner_required/);
    assert.equal(res.headers["set-cookie"], undefined);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
