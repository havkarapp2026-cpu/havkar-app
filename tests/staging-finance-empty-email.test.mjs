/**
 * An empty or missing Staging email must not grant finance owner access.
 * A non-empty allowlisted tester email still matches only that account.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const supabasePath = require.resolve("@supabase/supabase-js");
const gatePath = require.resolve("../lib/havkar-page-gate.cjs");
const previewPath = require.resolve("../lib/havkar-preview-supabase.cjs");
const testerPath = require.resolve("../lib/havkar-staging-finance-tester.cjs");
const STAGING_URL = "https://keglioewbkgdabsizvys.supabase.co";
const PREVIEW_HOST =
  "havkar-app-git-cursor-combine-prs-522-527-4425-havkarapp2026-4055s-projects.vercel.app";
const ALLOWLISTED_TESTER = "finance.preview.check.20261225@havkar.test";

function previewReq() {
  return { headers: { host: PREVIEW_HOST } };
}

function stagingOptions() {
  return {
    env: { VERCEL_ENV: "preview" },
    supabaseUrl: STAGING_URL
  };
}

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
              select() {
                return this;
              },
              eq() {
                return this;
              },
              maybeSingle() {
                return Promise.resolve({ data: null, error: null });
              }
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
  delete require.cache[testerPath];
  return require("../lib/havkar-page-gate.cjs");
}

async function withStagingEnv(fn) {
  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY,
    HAVKAR_STAGING_SERVICE_ROLE_KEY: process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.HAVKAR_STAGING_SUPABASE_URL = STAGING_URL;
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";
  delete process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY;
  try {
    await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("empty or missing email does not match the Staging finance tester check", () => {
  const tester = require("../lib/havkar-staging-finance-tester.cjs");
  const req = previewReq();
  const options = stagingOptions();
  assert.equal(tester.STAGING_FINANCE_TESTER_EMAIL, "");
  for (const user of [
    { id: "no-email-user", email: "" },
    { id: "missing-email-user" },
    { id: "blank-email-user", email: "   " },
    { id: "null-email-user", email: null }
  ]) {
    assert.equal(
      tester.isStagingFinanceTester(user, req, options),
      false,
      "empty or missing email must not grant tester access"
    );
  }
  assert.equal(
    tester.isStagingFinanceTester(
      { id: "former-tester", email: ALLOWLISTED_TESTER },
      req,
      options
    ),
    false
  );
  assert.equal(
    tester.matchesStagingFinanceTesterEmail(ALLOWLISTED_TESTER, ALLOWLISTED_TESTER),
    true
  );
  assert.equal(
    tester.matchesStagingFinanceTesterEmail("Finance.Preview.Check.20261225@havkar.test", ALLOWLISTED_TESTER),
    true
  );
  assert.equal(tester.matchesStagingFinanceTesterEmail("", ALLOWLISTED_TESTER), false);
  assert.equal(tester.matchesStagingFinanceTesterEmail(undefined, ALLOWLISTED_TESTER), false);
  assert.equal(
    tester.matchesStagingFinanceTesterEmail("visitor@example.com", ALLOWLISTED_TESTER),
    false
  );
  assert.equal(tester.matchesStagingFinanceTesterEmail(ALLOWLISTED_TESTER, ""), false);
});

for (const page of ["owner-finance.html", "finance.html"]) {
  test(page + " refuses a Preview Staging session with an empty or missing email", async () => {
    await withStagingEnv(async () => {
      for (const user of [
        {
          id: "33333333-3333-4333-8333-333333333333",
          email: "",
          email_confirmed_at: "2026-01-01T00:00:00Z"
        },
        {
          id: "44444444-4444-4444-8444-444444444444",
          email_confirmed_at: "2026-01-01T00:00:00Z"
        }
      ]) {
        mockSupabase(user);
        const gate = loadGate();
        const auth = await gate.authorizePage(
          {
            headers: {
              host: PREVIEW_HOST,
              authorization: "Bearer empty-email-session"
            }
          },
          page
        );
        assert.equal(auth.ok, false, page);
        assert.equal(auth.status, 403, page);
      }
    });
  });
}
