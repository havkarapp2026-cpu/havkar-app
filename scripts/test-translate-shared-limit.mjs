/**
 * Shared translate limiter + auth/cache guards (mocked Google; no paid calls).
 */
import { createRequire } from "node:module";
import { generateKeyPairSync } from "node:crypto";

const require = createRequire(import.meta.url);
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });

const SERVICE_ROLE = "test-service-role-value";

process.env.VERCEL = "1";
process.env.VERCEL_ENV = "production";
process.env.HAVKAR_TRANSLATE_ALLOW_GOOGLE = "1";
process.env.GOOGLE_TRANSLATION_PROJECT_ID = "test-project";
process.env.GOOGLE_TRANSLATION_CLIENT_EMAIL = "translate-test@example.com";
process.env.GOOGLE_TRANSLATION_PRIVATE_KEY = pem;
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon";
delete process.env.TRUSTED_CLIENT_IP_HEADER;
delete process.env.HAVKAR_TRANSLATE_SOFT_KILL;

const calls = { rpc: [], fetch: [] };
const durable = new Map();

let floodResult = { data: [{ allowed: true, retry_after: 0 }], error: null };
let paidResult = { data: [{ allowed: true, retry_after: 0 }], error: null };
let dailyResult = {
  data: [{ allowed: true, retry_after: 0, used_requests: 1, used_characters: 1 }],
  error: null
};

const supabasePath = require.resolve("@supabase/supabase-js");
require.cache[supabasePath] = {
  id: supabasePath,
  filename: supabasePath,
  loaded: true,
  exports: {
    createClient() {
      return {
        auth: {
          getUser(token) {
            if (!token) {
              return Promise.resolve({ data: { user: null }, error: { message: "no" } });
            }
            return Promise.resolve({
              data: { user: { id: "11111111-1111-1111-1111-111111111111" } },
              error: null
            });
          }
        },
        rpc(name, args) {
          calls.rpc.push({ name, args });
          if (name === "consume_translation_flood") return Promise.resolve(floodResult);
          if (name === "consume_translation_paid_budget") return Promise.resolve(paidResult);
          if (name === "consume_translation_user_daily") return Promise.resolve(dailyResult);
          if (name === "translation_cache_lookup") {
            const hit = durable.get(args.p_cache_key);
            return Promise.resolve({ data: hit ? [hit] : [], error: null });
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
          if (name === "havkar_translation_get_soft_kill") {
            return Promise.resolve({ data: false, error: null });
          }
          return Promise.resolve({ data: null, error: { message: "unknown" } });
        }
      };
    }
  }
};

global.fetch = async (url, options = {}) => {
  const href = String(url);
  calls.fetch.push(href);
  if (href.includes("oauth2.googleapis.com")) {
    return jsonResponse({ access_token: "ya29.mock-token", expires_in: 3600 });
  }
  if (href.includes(":translateText")) {
    const body = JSON.parse(options.body);
    return jsonResponse({
      translations: body.contents.map((text) => ({
        translatedText: `tr:${text}`,
        detectedLanguageCode: "en"
      }))
    });
  }
  throw new Error(`unexpected fetch ${href}`);
};

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

const handlerPath = require.resolve("../api/translate.js");
delete require.cache[handlerPath];
const handler = require("../api/translate.js");
const failures = [];

function check(name, condition) {
  if (!condition) {
    failures.push(name);
    console.error("FAIL", name);
    return;
  }
  console.log("PASS", name);
}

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

function noSecret(res) {
  const serialized = `${res.body}\n${JSON.stringify(res.headers)}`;
  return (
    !serialized.includes(SERVICE_ROLE) &&
    !serialized.includes("BEGIN PRIVATE KEY") &&
    !serialized.includes("ya29.mock-token")
  );
}

function googleCalls() {
  return calls.fetch.filter((url) => url.includes("googleapis.com")).length;
}

const authOk = {
  origin: "https://havkar.online",
  authorization: "Bearer user-token",
  "x-vercel-forwarded-for": "203.0.113.10"
};

let beforeFetch = googleCalls();
let res = await invoke("POST", {
  origin: "https://evil.example",
  authorization: "Bearer user-token",
  "x-vercel-forwarded-for": "203.0.113.10"
}, { body: { text: "hello", targetLanguage: "fa" } });
check(
  "evil origin is rejected before Google",
  res.statusCode === 403 && googleCalls() === beforeFetch && noSecret(res)
);

beforeFetch = googleCalls();
res = await invoke("POST", {
  origin: "https://havkar.online",
  "x-vercel-forwarded-for": "203.0.113.10"
}, { body: { text: "hello", targetLanguage: "fa" } });
check(
  "missing auth is rejected",
  res.statusCode === 401 && googleCalls() === beforeFetch
);

beforeFetch = googleCalls();
res = await invoke("POST", {
  authorization: "Bearer user-token",
  "x-vercel-forwarded-for": "203.0.113.10"
}, { body: { text: "hello", targetLanguage: "fa" } });
check(
  "missing Origin on POST is rejected",
  res.statusCode === 403 && googleCalls() === beforeFetch
);

floodResult = { data: [{ allowed: false, retry_after: 17 }], error: null };
beforeFetch = googleCalls();
res = await invoke("POST", authOk, {
  body: { text: "too many", targetLanguage: "fa" }
});
check(
  "flood deny returns 429 before Google",
  res.statusCode === 429 &&
    res.headers["retry-after"] === "17" &&
    googleCalls() === beforeFetch &&
    noSecret(res)
);
floodResult = { data: [{ allowed: true, retry_after: 0 }], error: null };

res = await invoke("POST", authOk, {
  body: { texts: new Array(101).fill("a"), targetLanguage: "fa" }
});
check("100-text limit still rejects", res.statusCode === 400);

res = await invoke("POST", authOk, {
  body: { text: "b".repeat(30001), targetLanguage: "fa" }
});
check("30000-character limit still rejects", res.statusCode === 413);

beforeFetch = googleCalls();
const beforePaid = calls.rpc.filter((r) => r.name === "consume_translation_paid_budget").length;
res = await invoke("POST", authOk, {
  body: { text: "guest page", targetLanguage: "fa" }
});
check(
  "authenticated translation reaches Google once",
  res.statusCode === 200 &&
    JSON.parse(res.body).translatedText === "tr:guest page" &&
    googleCalls() === beforeFetch + 2 &&
    calls.rpc.filter((r) => r.name === "consume_translation_paid_budget").length ===
      beforePaid + 1 &&
    noSecret(res)
);

beforeFetch = googleCalls();
const paidMid = calls.rpc.filter((r) => r.name === "consume_translation_paid_budget").length;
res = await invoke("POST", authOk, {
  body: { text: "guest page", targetLanguage: "fa" }
});
check(
  "cache hit skips paid budget and Google",
  res.statusCode === 200 &&
    JSON.parse(res.body).cached === true &&
    googleCalls() === beforeFetch &&
    calls.rpc.filter((r) => r.name === "consume_translation_paid_budget").length ===
      paidMid
);

if (failures.length) {
  console.error("FAILED", failures);
  process.exit(1);
}
console.log("TRANSLATE_SHARED_LIMIT_TEST_OK");
