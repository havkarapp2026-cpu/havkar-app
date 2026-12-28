/**
 * Isolated Staging finance owner access requires the Staging Auth user id
 * and the confirmed owner email. Email alone must return 403 and write nothing.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const supabasePath = require.resolve("@supabase/supabase-js");
const financePath = require.resolve("../lib/havkar-finance-api.cjs");
const stagingOwner = require("../lib/havkar-staging-owner.cjs");
const OWNER_EMAIL = "havkarapp2026@gmail.com";

function mockRes() {
  return {
    statusCode: 0,
    body: "",
    setHeader() {},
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

function mockFinanceClient(user, writes) {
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
          from(table) {
            const chain = {
              select() { return chain; },
              eq() { return chain; },
              gte() { return chain; },
              lte() { return chain; },
              order() { return chain; },
              limit() { return chain; },
              range() {
                return Promise.resolve({ data: [], error: null });
              },
              update(payload) {
                writes.push({ table, op: "update", payload });
                return chain;
              },
              insert(payload) {
                writes.push({ table, op: "insert", payload });
                return chain;
              },
              maybeSingle() {
                return Promise.resolve({ data: null, error: null });
              },
              then(resolve) {
                return Promise.resolve({ data: [], error: null }).then(resolve);
              }
            };
            return chain;
          }
        };
      }
    }
  };
  delete require.cache[financePath];
  delete require.cache[require.resolve("../lib/havkar-preview-supabase.cjs")];
  delete require.cache[require.resolve("../lib/havkar-staging-owner.cjs")];
}

async function withStagingFinanceEnv(fn) {
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY = "staging-service-role-for-preview";
  try {
    await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function callSummary(headers) {
  const { handler } = require("../lib/havkar-finance-api.cjs");
  const res = mockRes();
  await handler(
    {
      method: "GET",
      query: { action: "summary" },
      headers
    },
    res
  );
  return res;
}

test("Staging finance summary allows a simulated confirmed Staging owner session", async () => {
  const writes = [];
  await withStagingFinanceEnv(async () => {
    mockFinanceClient(
      {
        id: stagingOwner.STAGING_OWNER_USER_ID,
        email: OWNER_EMAIL,
        email_confirmed_at: "2026-01-01T00:00:00Z"
      },
      writes
    );
    const res = await callSummary({
      host: "staging.havkar.online",
      authorization: "Bearer staging-owner-session"
    });
    assert.equal(res.statusCode, 200);
    assert.match(String(res.body), /"ok":true/);
    assert.equal(
      writes.some((item) => item.table === "havkar_finance_documents"),
      false
    );
  });
});

test("Staging finance summary refuses the confirmed owner email when the Auth id does not match", async () => {
  const writes = [];
  await withStagingFinanceEnv(async () => {
    mockFinanceClient(
      {
        id: "11111111-1111-4111-8111-111111111111",
        email: OWNER_EMAIL,
        email_confirmed_at: "2026-01-01T00:00:00Z"
      },
      writes
    );
    const res = await callSummary({
      host: "staging.havkar.online",
      authorization: "Bearer email-only-session"
    });
    assert.equal(res.statusCode, 403);
    assert.match(String(res.body), /owner_only/);
    assert.equal(writes.length, 0);
  });
});

test("Staging finance summary refuses the Staging owner id when the email does not match", async () => {
  const writes = [];
  await withStagingFinanceEnv(async () => {
    mockFinanceClient(
      {
        id: stagingOwner.STAGING_OWNER_USER_ID,
        email: "finance-non-owner@example.invalid",
        email_confirmed_at: "2026-01-01T00:00:00Z"
      },
      writes
    );
    const res = await callSummary({
      host: "staging.havkar.online",
      authorization: "Bearer id-only-session"
    });
    assert.equal(res.statusCode, 403);
    assert.match(String(res.body), /owner_only/);
    assert.equal(writes.length, 0);
  });
});

test("Staging finance summary refuses a confirmed non-owner", async () => {
  const writes = [];
  await withStagingFinanceEnv(async () => {
    mockFinanceClient(
      {
        id: "22222222-2222-4222-8222-222222222222",
        email: "finance-non-owner@example.invalid",
        email_confirmed_at: "2026-01-01T00:00:00Z"
      },
      writes
    );
    const res = await callSummary({
      host: "staging.havkar.online",
      authorization: "Bearer non-owner-session"
    });
    assert.equal(res.statusCode, 403);
    assert.match(String(res.body), /owner_only/);
    assert.equal(writes.length, 0);
  });
});

test("Staging finance summary refuses an unconfirmed owner session", async () => {
  const writes = [];
  await withStagingFinanceEnv(async () => {
    mockFinanceClient(
      {
        id: stagingOwner.STAGING_OWNER_USER_ID,
        email: OWNER_EMAIL,
        email_confirmed_at: null,
        confirmed_at: null
      },
      writes
    );
    const res = await callSummary({
      host: "staging.havkar.online",
      authorization: "Bearer unconfirmed-session"
    });
    assert.equal(res.statusCode, 403);
    assert.match(String(res.body), /owner_only/);
    assert.equal(writes.length, 0);
  });
});

test("Staging finance summary refuses a missing session", async () => {
  const writes = [];
  await withStagingFinanceEnv(async () => {
    mockFinanceClient(null, writes);
    const res = await callSummary({
      host: "staging.havkar.online"
    });
    assert.equal(res.statusCode, 401);
    assert.equal(writes.length, 0);
  });
});
