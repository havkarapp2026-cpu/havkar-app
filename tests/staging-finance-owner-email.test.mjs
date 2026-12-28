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

test("Staging finance summary refuses the confirmed owner email when the Auth id does not match", async () => {
  const writes = [];
  require.cache[supabasePath] = {
    id: supabasePath,
    filename: supabasePath,
    loaded: true,
    exports: {
      createClient() {
        return {
          auth: {
            async getUser() {
              return {
                data: {
                  user: {
                    id: "11111111-1111-4111-8111-111111111111",
                    email: "havkarapp2026@gmail.com",
                    email_confirmed_at: "2026-01-01T00:00:00Z"
                  }
                },
                error: null
              };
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

  const previous = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    HAVKAR_STAGING_SUPABASE_URL: process.env.HAVKAR_STAGING_SUPABASE_URL,
    HAVKAR_STAGING_PUBLISHABLE_KEY: process.env.HAVKAR_STAGING_PUBLISHABLE_KEY
  };
  process.env.VERCEL_ENV = "preview";
  process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable-for-preview";

  const { handler } = require("../lib/havkar-finance-api.cjs");
  const res = mockRes();
  await handler(
    {
      method: "GET",
      query: { action: "summary" },
      headers: {
        host: "staging.havkar.online",
        authorization: "Bearer email-only-session"
      }
    },
    res
  );
  assert.equal(res.statusCode, 403);
  assert.match(String(res.body), /owner_only/);
  assert.equal(writes.length, 0);

  for (const [key, value] of Object.entries(previous)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
});
