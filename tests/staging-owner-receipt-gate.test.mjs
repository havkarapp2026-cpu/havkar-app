/**
 * Staging receipt gate must recognize only the confirmed Staging owner.
 * Non-owners stay refused. Production hosts do not use the Staging email check.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const supabasePath = require.resolve("@supabase/supabase-js");
const gatePath = require.resolve("../lib/havkar-page-gate.cjs");
const previewPath = require.resolve("../lib/havkar-preview-supabase.cjs");
const OWNER_EMAIL = "havkarapp2026@gmail.com";
const STAGING_URL = "https://keglioewbkgdabsizvys.supabase.co";
const stagingOwner = require("../lib/havkar-staging-owner.cjs");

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

function withStagingEnv(fn) {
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
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of Object.entries(previous)) {
        if (value == null) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

test("Staging receipt page allows the confirmed Staging owner when the owner RPC is false", async () => {
  await withStagingEnv(async () => {
    mockSupabase({
      id: stagingOwner.STAGING_OWNER_USER_ID,
      email: OWNER_EMAIL,
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    const gate = loadGate();
    const auth = await gate.authorizePage(
      {
        headers: {
          host: "staging.havkar.online",
          authorization: "Bearer staging-owner-session"
        }
      },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, true);
    assert.equal(auth.role, "owner");
    assert.deepEqual(gate.PAGE_ROLES["owner-staging-receipt-test.html"], ["owner"]);
  });
});

test("Staging receipt page refuses the owner email when the Auth id does not match", async () => {
  await withStagingEnv(async () => {
    mockSupabase({
      id: "11111111-1111-4111-8111-111111111111",
      email: OWNER_EMAIL,
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    const gate = loadGate();
    const auth = await gate.authorizePage(
      {
        headers: {
          host: "staging.havkar.online",
          authorization: "Bearer email-only-session"
        }
      },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, false);
    assert.equal(auth.status, 403);
    assert.equal(auth.error, "owner_required");
  });
});

test("Staging receipt page refuses the Staging owner id when the email does not match", async () => {
  await withStagingEnv(async () => {
    mockSupabase({
      id: stagingOwner.STAGING_OWNER_USER_ID,
      email: "receipt-non-owner@example.invalid",
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    const gate = loadGate();
    const auth = await gate.authorizePage(
      {
        headers: {
          host: "staging.havkar.online",
          authorization: "Bearer id-only-session"
        }
      },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, false);
    assert.equal(auth.status, 403);
    assert.equal(auth.error, "owner_required");
  });
});

test("Staging receipt page still refuses a confirmed non-owner", async () => {
  await withStagingEnv(async () => {
    mockSupabase({
      id: "22222222-2222-4222-8222-222222222222",
      email: "receipt-non-owner@example.invalid",
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    const gate = loadGate();
    const auth = await gate.authorizePage(
      {
        headers: {
          host: "staging.havkar.online",
          authorization: "Bearer staging-user-session"
        }
      },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, false);
    assert.equal(auth.status, 403);
    assert.equal(auth.error, "owner_required");
  });
});

test("Staging receipt page refuses an unconfirmed owner email", async () => {
  await withStagingEnv(async () => {
    mockSupabase({
      id: stagingOwner.STAGING_OWNER_USER_ID,
      email: OWNER_EMAIL,
      email_confirmed_at: null,
      confirmed_at: null
    });
    const gate = loadGate();
    const auth = await gate.authorizePage(
      {
        headers: {
          host: "staging.havkar.online",
          authorization: "Bearer unconfirmed-session"
        }
      },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, false);
    assert.equal(auth.status, 403);
    assert.equal(auth.error, "session_unconfirmed");
  });
});

test("Production host does not open the receipt page from the Staging owner email", async () => {
  mockSupabase({
    id: "44444444-4444-4444-8444-444444444444",
    email: OWNER_EMAIL,
    email_confirmed_at: "2026-01-01T00:00:00Z"
  });
  const gate = loadGate();
  const auth = await gate.authorizePage(
    {
      headers: {
        host: "havkar.online",
        authorization: "Bearer production-session"
      }
    },
    "owner-staging-receipt-test.html"
  );
  assert.equal(auth.ok, false);
  assert.equal(auth.status, 404);
  assert.equal(auth.error, "not_found");
});

test("Production hosts return 404 for the receipt page even with an owner session", async () => {
  const hosts = [
    "havkar.online",
    "www.havkar.online",
    "havkar-app.vercel.app",
    "testnet.havkar.online"
  ];
  for (const host of hosts) {
    mockSupabase({
      id: "9b34b0bb-271a-49ee-aeb7-a9d28be06a06",
      email: OWNER_EMAIL,
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    const gate = loadGate();
    const auth = await gate.authorizePage(
      {
        headers: {
          host,
          authorization: "Bearer production-owner-session"
        }
      },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, false, host);
    assert.equal(auth.status, 404, host);
    assert.equal(auth.error, "not_found", host);
  }
});

test("Staging receipt page stays closed without a session", async () => {
  await withStagingEnv(async () => {
    mockSupabase(null);
    const gate = loadGate();
    const auth = await gate.authorizePage(
      { headers: { host: "staging.havkar.online" } },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, false);
    assert.equal(auth.status, 401);
    assert.equal(auth.error, "sign_in_required");
  });
});

test("Staging receipt loader shows a specific refusal reason instead of only Sign in required", () => {
  const gate = loadGate();
  const html = gate.loaderHtml("owner-staging-receipt-test.html");
  assert.match(html, /No session was found\. Sign in to continue\./);
  assert.match(html, /Access refused/);
  assert.match(html, /This session is not confirmed\./);
  assert.match(html, /This signed-in account is not authorized for this page\./);
  assert.match(html, /\/api\/page-access/);
});

test("confirmed Staging owner session is accepted from the page-gate cookie", async () => {
  await withStagingEnv(async () => {
    mockSupabase({
      id: stagingOwner.STAGING_OWNER_USER_ID,
      email: OWNER_EMAIL,
      email_confirmed_at: "2026-01-01T00:00:00Z"
    });
    const gate = loadGate();
    const cookie = gate.cookieHeader("staging-owner-session");
    assert.match(cookie, /^havkar_page_gate=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    const auth = await gate.authorizePage(
      {
        headers: {
          host: "staging.havkar.online",
          cookie: "havkar_page_gate=staging-owner-session"
        }
      },
      "owner-staging-receipt-test.html"
    );
    assert.equal(auth.ok, true);
    assert.equal(auth.role, "owner");
  });
});
