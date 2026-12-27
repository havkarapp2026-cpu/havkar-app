/**
 * Preview Staging JWT fallback for /api/translate.
 * Production VERCEL_ENV must NOT accept Staging-only tokens.
 * Preview Staging JWT fallback. This harness has no Google credentials, so Preview stays mock.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);

process.env.VERCEL = "1";
process.env.VERCEL_ENV = "preview";
process.env.SUPABASE_URL = "https://primary.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "primary-service-role";
process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY = "staging-service-role";
process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon";
delete process.env.HAVKAR_TRANSLATE_ALLOW_GOOGLE;
delete process.env.HAVKAR_TRANSLATE_SOFT_KILL;
delete process.env.HAVKAR_TRANSLATE_FORCE_MOCK;

const calls = { getUserByUrl: [] };

const supabasePath = require.resolve("@supabase/supabase-js");
require.cache[supabasePath] = {
  id: supabasePath,
  filename: supabasePath,
  loaded: true,
  exports: {
    createClient(url) {
      return {
        auth: {
          getUser(token) {
            calls.getUserByUrl.push({ url, token });
            if (String(url).includes("primary")) {
              return Promise.resolve({
                data: { user: null },
                error: { message: "invalid for primary" }
              });
            }
            if (String(url).includes("keglioewbkgdabsizvys") && token === "staging-jwt") {
              return Promise.resolve({
                data: { user: { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" } },
                error: null
              });
            }
            return Promise.resolve({
              data: { user: null },
              error: { message: "no" }
            });
          }
        },
        rpc(name) {
          if (name === "havkar_translation_get_soft_kill") {
            return Promise.resolve({ data: false, error: null });
          }
          if (name === "consume_translation_flood") {
            return Promise.resolve({
              data: [{ allowed: true, retry_after: 0 }],
              error: null
            });
          }
          if (name === "translation_cache_lookup") {
            return Promise.resolve({ data: [], error: null });
          }
          if (name === "log_translation_usage") {
            return Promise.resolve({ data: null, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        }
      };
    }
  }
};

global.fetch = async () => {
  throw new Error("Google fetch must not run on Preview");
};

const handlerPath = require.resolve("../api/translate.js");
delete require.cache[handlerPath];
const handler = require("../api/translate.js");

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(n, v) {
      this.headers[String(n).toLowerCase()] = String(v);
    },
    end(payload) {
      this.body = payload || "";
    }
  };
}

async function invoke(env, token) {
  process.env.VERCEL_ENV = env;
  calls.getUserByUrl.length = 0;
  const req = {
    method: "POST",
    headers: {
      origin:
        "https://havkar-app-git-cursor-messe-c512e2-havkarapp2026-4055s-projects.vercel.app",
      authorization: "Bearer " + token,
      "content-type": "application/json",
      "x-vercel-forwarded-for": "203.0.113.50"
    },
    body: { text: "سلام", targetLanguage: "it" }
  };
  const res = mockRes();
  await handler(req, res);
  return res;
}

test("Preview accepts Staging JWT without calling primary Auth", async () => {
  const res = await invoke("preview", "staging-jwt");
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.ok, true);
  assert.equal(body.mocked, true);
  assert.match(body.translatedText, /^\[mock:it\]/);
  assert.ok(
    calls.getUserByUrl.some((c) => String(c.url).includes("keglioewbkgdabsizvys")),
    "staging getUser must run on Preview"
  );
  assert.equal(
    calls.getUserByUrl.some((c) => String(c.url).includes("primary")),
    false,
    "Preview must not call primary/Production Auth"
  );
});

test("Preview rejects unknown tokens without calling primary Auth", async () => {
  const res = await invoke("preview", "not-a-real-token");
  assert.equal(res.statusCode, 401);
  assert.equal(
    calls.getUserByUrl.some((c) => String(c.url).includes("primary")),
    false,
    "Preview must not call primary/Production Auth"
  );
  assert.ok(
    calls.getUserByUrl.some((c) => String(c.url).includes("keglioewbkgdabsizvys")),
    "Preview Auth must use Staging"
  );
});

test("Production accepts Staging JWT after primary miss, mock Google only", async () => {
  const res = await invoke("production", "staging-jwt");
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.ok, true);
  assert.equal(body.mocked, true);
  assert.match(body.translatedText, /^\[mock:it\]/);
  assert.ok(
    calls.getUserByUrl.some((c) => String(c.url).includes("keglioewbkgdabsizvys")),
    "Production may validate Staging JWT for havkar_db=staging sessions"
  );
});

test("Production still rejects unknown tokens", async () => {
  const res = await invoke("production", "not-a-real-token");
  assert.equal(res.statusCode, 401);
  const body = JSON.parse(res.body);
  assert.equal(body.ok, false);
  assert.match(String(body.error || ""), /Invalid or expired/i);
});
