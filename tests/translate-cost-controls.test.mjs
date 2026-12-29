/**
 * Translate cost controls — mocked Google only (no paid calls).
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { generateKeyPairSync } from "node:crypto";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });

process.env.VERCEL = "1";
process.env.VERCEL_ENV = "production";
process.env.HAVKAR_TRANSLATE_ALLOW_GOOGLE = "1";
process.env.GOOGLE_TRANSLATION_PROJECT_ID = "test-project";
process.env.GOOGLE_TRANSLATION_CLIENT_EMAIL = "translate-test@example.com";
process.env.GOOGLE_TRANSLATION_PRIVATE_KEY = pem;
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-value";
process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY = "staging-service-role";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon";
delete process.env.HAVKAR_TRANSLATE_SOFT_KILL;
delete process.env.HAVKAR_TRANSLATE_FORCE_MOCK;
delete process.env.TRUSTED_CLIENT_IP_HEADER;

const calls = { rpc: [], fetch: [], getUser: 0 };
const durable = new Map();
const claims = new Map();
let softKillDb = false;

let floodAllowed = true;
let paidAllowed = true;
let dailyAllowed = true;
let userOk = true;

const supabasePath = require.resolve("@supabase/supabase-js");
require.cache[supabasePath] = {
  id: supabasePath,
  filename: supabasePath,
  loaded: true,
  exports: {
    createClient(_url, key) {
      const isAnon = key === "test-anon";
      return {
        auth: {
          getUser() {
            calls.getUser += 1;
            if (!userOk) {
              return Promise.resolve({ data: { user: null }, error: { message: "no" } });
            }
            return Promise.resolve({
              data: { user: { id: "11111111-1111-1111-1111-111111111111" } },
              error: null
            });
          }
        },
        rpc(name, args) {
          calls.rpc.push({ name, args, key: isAnon ? "anon" : "service" });
          if (name === "consume_translation_flood") {
            return Promise.resolve({
              data: [{ allowed: floodAllowed, retry_after: floodAllowed ? 0 : 9 }],
              error: null
            });
          }
          if (name === "consume_translation_paid_budget") {
            return Promise.resolve({
              data: [{ allowed: paidAllowed, retry_after: paidAllowed ? 0 : 11 }],
              error: null
            });
          }
          if (name === "consume_translation_user_daily") {
            return Promise.resolve({
              data: [
                {
                  allowed: dailyAllowed,
                  retry_after: dailyAllowed ? 0 : 86400,
                  used_requests: 1,
                  used_characters: args.p_characters
                }
              ],
              error: null
            });
          }
          if (name === "translation_cache_lookup") {
            const hit = durable.get(args.p_cache_key);
            return Promise.resolve({
              data: hit ? [hit] : [],
              error: null
            });
          }
          if (name === "translation_cache_store") {
            durable.set(args.p_cache_key, {
              translated_text: args.p_translated_text,
              source_lang: args.p_source_lang,
              target_lang: args.p_target_lang,
              char_count: args.p_char_count,
              hit_count: 0
            });
            return Promise.resolve({ data: true, error: null });
          }
          if (name === "log_translation_usage") {
            return Promise.resolve({ data: null, error: null });
          }
          if (name === "havkar_session_is_owner") {
            return Promise.resolve({ data: true, error: null });
          }
          if (name === "havkar_translation_get_soft_kill") {
            return Promise.resolve({ data: softKillDb, error: null });
          }
          if (name === "translation_google_claim") {
            const key = args.p_cache_key;
            const existing = claims.get(key);
            if (existing && existing.token !== args.p_claim_token) {
              return Promise.resolve({ data: false, error: null });
            }
            claims.set(key, { token: args.p_claim_token, at: Date.now() });
            return Promise.resolve({ data: true, error: null });
          }
          if (name === "translation_google_release") {
            const existing = claims.get(args.p_cache_key);
            if (existing && existing.token === args.p_claim_token) {
              claims.delete(args.p_cache_key);
            }
            return Promise.resolve({ data: true, error: null });
          }
          if (name === "havkar_translation_set_soft_kill") {
            return Promise.resolve({
              data: { ok: true, soft_kill: !!args.p_enabled },
              error: null
            });
          }
          if (name === "havkar_translation_usage_summary") {
            return Promise.resolve({
              data: { ok: true, days: 14, totals: { billed_chars: 0 }, daily: [] },
              error: null
            });
          }
          return Promise.resolve({ data: null, error: { message: "unknown rpc " + name } });
        }
      };
    }
  }
};

global.fetch = async (url, options = {}) => {
  const href = String(url);
  calls.fetch.push(href);
  if (href.includes("oauth2.googleapis.com")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ access_token: "ya29.mock-token", expires_in: 3600 })
    };
  }
  if (href.includes(":translateText")) {
    const body = JSON.parse(options.body);
    await new Promise((resolve) => setTimeout(resolve, 250));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        translations: body.contents.map((text) => ({
          translatedText: `tr:${text}`,
          detectedLanguageCode: "en"
        }))
      })
    };
  }
  throw new Error("unexpected fetch " + href);
};

// Fresh load of handler after mocks
const handlerPath = require.resolve("../api/translate.js");
delete require.cache[handlerPath];
const handler = require("../api/translate.js");

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = String(value);
    },
    end(payload) {
      this.body = payload || "";
    }
  };
}

function mockReq(method, headers = {}, extras = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(headers)) {
    normalized[key.toLowerCase()] = value;
  }
  return {
    method,
    headers: normalized,
    query: extras.query || {},
    body: extras.body || {}
  };
}

async function invoke(method, headers, extras) {
  const res = mockRes();
  await handler(mockReq(method, headers, extras), res);
  return res;
}

function googleTranslateCalls() {
  return calls.fetch.filter((u) => u.includes(":translateText")).length;
}

const authHeaders = {
  origin: "https://havkar.online",
  authorization: "Bearer user-token",
  "x-vercel-forwarded-for": "203.0.113.10"
};

// --- skip rules ---
assert.equal(handler.shouldSkipTranslation("[havkar-call]{}").skip, true);
assert.equal(handler.shouldSkipTranslation("[havkar-media]x").skip, true);
assert.equal(handler.shouldSkipTranslation("[havkar-loc]x").skip, true);
assert.equal(handler.shouldSkipTranslation("https://example.com/a").skip, true);
assert.equal(handler.shouldSkipTranslation("😀🎉").skip, true);
[
  "hello",
  "yes",
  "no",
  "ok",
  "thanks",
  "سلام",
  "بله",
  "نه",
  "na",
  "erê"
].forEach((word) => {
  assert.equal(
    handler.shouldSkipTranslation(word).skip,
    false,
    `short meaningful text must translate: ${word}`
  );
});
assert.equal(handler.shouldSkipTranslation("ok").skip, false);
assert.equal(handler.mayCallGoogle("https://havkar.online"), true);
// ALLOW_GOOGLE is set for this harness; without it, non-prod hosts are mocked.
delete process.env.HAVKAR_TRANSLATE_ALLOW_GOOGLE;
assert.equal(handler.mayCallGoogle("https://evil.example"), false);
process.env.HAVKAR_TRANSLATE_ALLOW_GOOGLE = "1";

let res = await invoke("POST", {
  origin: "https://havkar.online",
  "x-vercel-forwarded-for": "203.0.113.10"
}, { body: { text: "hello", targetLanguage: "fa" } });
assert.equal(res.statusCode, 401, "POST without auth rejected");

res = await invoke(
  "POST",
  { authorization: "Bearer user-token", "x-vercel-forwarded-for": "203.0.113.10" },
  { body: { text: "hello", targetLanguage: "fa" } }
);
assert.equal(res.statusCode, 403, "POST without Origin rejected");

const beforeGoogle = googleTranslateCalls();
res = await invoke("POST", authHeaders, {
  body: { text: "[havkar-call]{\"v\":1}", targetLanguage: "fa" }
});
assert.equal(res.statusCode, 200);
assert.equal(JSON.parse(res.body).skipped, true);
assert.equal(googleTranslateCalls(), beforeGoogle, "structured payload never hits Google");

const g0 = googleTranslateCalls();
res = await invoke("POST", authHeaders, {
  body: { text: "Hello world", targetLanguage: "fa" }
});
assert.equal(res.statusCode, 200);
const body1 = JSON.parse(res.body);
assert.equal(body1.translatedText, "tr:Hello world");
assert.equal(googleTranslateCalls(), g0 + 1);

const g1 = googleTranslateCalls();
const paidBefore = calls.rpc.filter((r) => r.name === "consume_translation_paid_budget").length;
res = await invoke("POST", authHeaders, {
  body: { text: "Hello world", targetLanguage: "fa" }
});
assert.equal(res.statusCode, 200);
assert.equal(JSON.parse(res.body).cached, true);
assert.equal(googleTranslateCalls(), g1, "second identical request is cache hit");
assert.equal(
  calls.rpc.filter((r) => r.name === "consume_translation_paid_budget").length,
  paidBefore,
  "cache hit does not consume paid budget"
);

// Reopen harness: N identical requests → 1 Google call
durable.clear();
memoryCacheClear();
function memoryCacheClear() {
  // force new process keys by translating unique then same set
}

const phrase = "Reopen harness phrase " + Date.now();
const gBefore = googleTranslateCalls();
for (let i = 0; i < 5; i += 1) {
  res = await invoke("POST", authHeaders, {
    body: { text: phrase, targetLanguage: "it" }
  });
  assert.equal(res.statusCode, 200);
}
const gAfter = googleTranslateCalls();
assert.equal(gAfter - gBefore, 1, "5 reopen-equivalent calls → 1 Google-bound");

// Preview uses already configured credentials when present.
process.env.VERCEL_ENV = "preview";
process.env.HAVKAR_STAGING_SUPABASE_URL = "https://keglioewbkgdabsizvys.supabase.co";
process.env.HAVKAR_STAGING_PUBLISHABLE_KEY = "staging-publishable";
delete process.env.HAVKAR_TRANSLATE_ALLOW_GOOGLE;
assert.equal(handler.mayCallGoogle("https://havkar-app-git-x-havkarapp2026-4055s-projects.vercel.app"), true);
const gPrev = googleTranslateCalls();
const previewPhrase = "Preview only " + Date.now();
res = await invoke(
  "POST",
  {
    origin: "https://havkar-app-git-x-havkarapp2026-4055s-projects.vercel.app",
    authorization: "Bearer user-token",
    "x-vercel-forwarded-for": "203.0.113.10"
  },
  { body: { text: previewPhrase, targetLanguage: "fa" } }
);
assert.equal(res.statusCode, 200);
assert.equal(JSON.parse(res.body).mocked, false);
assert.equal(JSON.parse(res.body).translatedText, "tr:" + previewPhrase);
assert.equal(googleTranslateCalls(), gPrev + 1, "preview calls Google when credentials are present");

// Concurrent identical misses must share one mocked Google call.
durable.clear();
claims.clear();
const concurrentPhrase = "Concurrent claim phrase " + Date.now();
const gConcurrent = googleTranslateCalls();
const concurrent = await Promise.all([
  invoke("POST", authHeaders, { body: { text: concurrentPhrase, targetLanguage: "fa" } }),
  invoke("POST", authHeaders, { body: { text: concurrentPhrase, targetLanguage: "fa" } })
]);
assert.equal(concurrent[0].statusCode, 200);
assert.equal(concurrent[1].statusCode, 200);
assert.equal(JSON.parse(concurrent[0].body).translatedText, "tr:" + concurrentPhrase);
assert.equal(JSON.parse(concurrent[1].body).translatedText, "tr:" + concurrentPhrase);
assert.equal(googleTranslateCalls() - gConcurrent, 1, "concurrent misses call Google once");

// Usage cap rejects before Google.
dailyAllowed = false;
const gCap = googleTranslateCalls();
res = await invoke("POST", authHeaders, {
  body: { text: "Cap phrase " + Date.now(), targetLanguage: "fa" }
});
assert.equal(res.statusCode, 429);
assert.equal(googleTranslateCalls(), gCap, "daily cap does not call Google");
dailyAllowed = true;

// Emergency cut-off rejects Google and keeps the original text.
await new Promise((resolve) => setTimeout(resolve, 5100));
softKillDb = true;
const gKill = googleTranslateCalls();
const killPhrase = "Emergency cutoff phrase " + Date.now();
res = await invoke("POST", authHeaders, {
  body: { text: killPhrase, targetLanguage: "fa" }
});
assert.equal(res.statusCode, 200);
assert.equal(JSON.parse(res.body).translatedText, killPhrase);
assert.equal(googleTranslateCalls(), gKill, "soft kill does not call Google");
softKillDb = false;

console.log("TRANSLATE_COST_CONTROLS_TEST_OK");
console.log(
  JSON.stringify({
    google_calls_total: googleTranslateCalls(),
    reopen_5x_google_delta: 1,
    cache_hit_paid_budget_delta: 0
  })
);
