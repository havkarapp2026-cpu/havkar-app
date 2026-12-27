/**
 * HAVKAR Translation API
 * Server-side Google Cloud Translation (v3) with durable cache, auth,
 * skip rules, Preview uses configured Google credentials, and Owner usage monitoring.
 *
 * Env (Vercel):
 *   GOOGLE_TRANSLATION_PROJECT_ID | GOOGLE_CLOUD_PROJECT_ID
 *   GOOGLE_TRANSLATION_CLIENT_EMAIL
 *   GOOGLE_TRANSLATION_PRIVATE_KEY
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *   HAVKAR_STAGING_SUPABASE_URL, HAVKAR_STAGING_SERVICE_ROLE_KEY
 *     → Preview-only JWT fallback (Staging logins). Never used to authorize
 *       Production Staging sessions stay mock. Preview may call Google when credentials are present.
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY (Owner usage RPC)
 *   HAVKAR_TRANSLATE_SOFT_KILL=1  → no Google; cache/mock only (Owner)
 *   HAVKAR_TRANSLATE_PRICE_PER_MILLION (default 20)
 *   HAVKAR_TRANSLATE_BUDGET_ALERT_USD (alert level only)
 *   HAVKAR_TRANSLATE_USER_DAILY_CHARS (default 100000)
 *   HAVKAR_TRANSLATE_USER_DAILY_REQUESTS (default 500)
 *   HAVKAR_ADDITIONAL_ORIGINS
 */

const crypto = require("crypto");
const net = require("net");
const { createClient } = require("@supabase/supabase-js");

const PROJECT_ID =
  process.env.GOOGLE_TRANSLATION_PROJECT_ID ||
  process.env.GOOGLE_CLOUD_PROJECT_ID ||
  "havkar-d6c40";

const CLIENT_EMAIL = process.env.GOOGLE_TRANSLATION_CLIENT_EMAIL || "";
const PRIVATE_KEY = normalizePrivateKey(
  process.env.GOOGLE_TRANSLATION_PRIVATE_KEY || ""
);

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const TRANSLATE_URL = `https://translation.googleapis.com/v3/projects/${encodeURIComponent(
  PROJECT_ID
)}/locations/global:translateText`;
const LANGUAGES_URL = `https://translation.googleapis.com/v3/projects/${encodeURIComponent(
  PROJECT_ID
)}/locations/global/supportedLanguages`;
const GOOGLE_SCOPE = "https://www.googleapis.com/auth/cloud-platform";

const PRICE_PER_MILLION = Number(
  process.env.HAVKAR_TRANSLATE_PRICE_PER_MILLION || 20
);
const BUDGET_ALERT_USD = Number(
  process.env.HAVKAR_TRANSLATE_BUDGET_ALERT_USD || 5
);
const USER_DAILY_CHARS = Number(
  process.env.HAVKAR_TRANSLATE_USER_DAILY_CHARS || 100000
);
const USER_DAILY_REQUESTS = Number(
  process.env.HAVKAR_TRANSLATE_USER_DAILY_REQUESTS || 500
);

const memoryCache = new Map();
const CACHE_TTL = 1000 * 60 * 60;
const MAX_CACHE_ITEMS = 1000;
const singleFlight = new Map();

let cachedAccessToken = null;
let cachedAccessTokenExpiresAt = 0;

function normalizePrivateKey(value) {
  if (!value) return "";
  let key = String(value).trim();
  key = key.replace(/\\n/g, "\n");
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1).replace(/\\n/g, "\n");
  }
  return key;
}

function base64url(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(String(input));
  return buffer
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function jsonBase64url(value) {
  return base64url(Buffer.from(JSON.stringify(value), "utf8"));
}

function sendJSON(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  return res.end(JSON.stringify(body));
}

const BUILTIN_TRUSTED_ORIGINS = [
  "https://havkar.online",
  "https://www.havkar.online",
  "https://havkar-app.vercel.app",
  "https://testnet.havkar.online",
  "https://staging.havkar.online"
];

function additionalTrustedOrigins(raw) {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const accepted = [];
  for (const part of raw.split(",")) {
    const value = part.trim();
    if (!value || value.includes("*")) continue;
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      continue;
    }
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash ||
      value !== parsed.origin
    ) {
      continue;
    }
    accepted.push(parsed.origin);
  }
  return accepted;
}

const ALLOWED_ORIGINS = new Set([
  ...BUILTIN_TRUSTED_ORIGINS,
  ...additionalTrustedOrigins(process.env.HAVKAR_ADDITIONAL_ORIGINS)
]);

function isHavkarAppOrigin(origin) {
  if (!origin || typeof origin !== "string") return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "havkar.online" || host === "www.havkar.online") return true;
    if (host.endsWith(".havkar.online")) return true;
    if (
      host.endsWith("-havkarapp2026-4055s-projects.vercel.app") ||
      host === "havkar-app.vercel.app"
    ) {
      return true;
    }
  } catch (_e) {
    return false;
  }
  return false;
}

function isProductionPaidHost(origin) {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "havkar.online" || host === "www.havkar.online";
  } catch (_e) {
    return false;
  }
}

/**
 * Paid Google calls only on Production host (havkar.online).
 * Preview / non-production / soft-kill (env or DB) → mock or cache only.
 * Cross-instance duplicate prevention uses a Staging/Production claim row.
 * If the claim cannot be taken, this instance waits for the durable cache
 * and does not call Google. A missing claim function fails closed.
 */
function mayCallGoogle(origin, softKillDb, authProject) {
  if (softKillDb === true) {
    return false;
  }
  /* Staging sessions on Production stay mock-only.
     Preview may use the already configured translation credentials. */
  if (
    String(authProject || "") === "staging" &&
    String(process.env.VERCEL_ENV || "").toLowerCase() !== "preview"
  ) {
    return false;
  }
  if (String(process.env.HAVKAR_TRANSLATE_SOFT_KILL || "").trim() === "1") {
    return false;
  }
  if (String(process.env.VERCEL_ENV || "").toLowerCase() === "preview") {
    return true;
  }
  if (String(process.env.NODE_ENV || "").toLowerCase() === "test") {
    return false;
  }
  if (String(process.env.HAVKAR_TRANSLATE_FORCE_MOCK || "").trim() === "1") {
    return false;
  }
  // Unit tests may set HAVKAR_TRANSLATE_ALLOW_GOOGLE=1 with mocked fetch.
  if (String(process.env.HAVKAR_TRANSLATE_ALLOW_GOOGLE || "").trim() === "1") {
    return true;
  }
  if (String(process.env.VERCEL_ENV || "").toLowerCase() === "production") {
    return isProductionPaidHost(origin) || !origin;
  }
  return false;
}

let softKillCache = { value: null, expiresAt: 0 };

async function readSoftKillFromDb() {
  const now = Date.now();
  if (softKillCache.value !== null && softKillCache.expiresAt > now) {
    return softKillCache.value;
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return false;
  }
  try {
    const { data, error } = await supabase.rpc(
      "havkar_translation_get_soft_kill"
    );
    if (error) {
      return false;
    }
    const enabled = data === true;
    softKillCache = { value: enabled, expiresAt: now + 5000 };
    return enabled;
  } catch (_e) {
    return false;
  }
}

function sanitizeUsageMeta(meta) {
  const src = meta && typeof meta === "object" ? meta : {};
  const out = {};
  const allowed = [
    "texts",
    "cacheHits",
    "skippedCount",
    "missing",
    "softKill",
    "reason",
    "skipReason"
  ];
  for (const key of allowed) {
    if (src[key] === undefined) continue;
    const value = src[key];
    if (
      typeof value === "number" ||
      typeof value === "boolean" ||
      (typeof value === "string" && value.length <= 64)
    ) {
      out[key] = value;
    }
  }
  return out;
}

const VERCEL_TRUSTED_IP_HEADER = "x-vercel-forwarded-for";

function headerValue(req, name) {
  const value = req.headers?.[name];
  const selected = Array.isArray(value) ? value[0] : value;
  return typeof selected === "string" ? selected.trim() : "";
}

/*
 * Android WebView on https://havkar.online sends Origin: https://havkar.online
 * for fetch('/api/translate'). Missing that origin caused production
 * "Translation failed. Retry sends the original text."
 * POST still requires a non-empty trusted Origin (empty Origin rejected).
 */
function applyCors(req, res) {
  const origin = headerValue(req, "origin");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );
  if (origin && isHavkarAppOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    return { allowed: true, origin };
  }
  if (!origin) {
    return { allowed: true, origin: "" };
  }
  return { allowed: false, origin };
}

function trustedIpHeaderName() {
  if (process.env.VERCEL === "1") {
    return VERCEL_TRUSTED_IP_HEADER;
  }
  const configured = String(process.env.TRUSTED_CLIENT_IP_HEADER || "")
    .trim()
    .toLowerCase();
  if (
    !configured ||
    configured === "x-forwarded-for" ||
    configured === "x-real-ip" ||
    configured === "x-vercel-forwarded-for" ||
    !/^[a-z0-9-]{1,64}$/.test(configured)
  ) {
    return "";
  }
  return configured;
}

function normalizeClientIp(value) {
  let token = String(value || "").trim();
  if (!token || token.length > 128) return "";
  if (token.startsWith("[") && token.includes("]")) {
    token = token.slice(1, token.indexOf("]"));
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(token)) {
    token = token.slice(0, token.lastIndexOf(":"));
  }
  if (net.isIP(token) === 4) {
    return token
      .split(".")
      .map((part) => String(Number(part)))
      .join(".");
  }
  if (net.isIP(token) === 6) {
    return token.toLowerCase();
  }
  return "";
}

function trustedClientIp(req) {
  const headerName = trustedIpHeaderName();
  if (!headerName) return "";
  const raw = headerValue(req, headerName);
  if (!raw || raw.length > 512) return "";
  return normalizeClientIp(raw.split(",")[0]);
}

function getSupabaseAdmin() {
  const preview = require("../lib/havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime()) {
    const admin = preview.previewAdminClient();
    if (!admin.ok || preview.isProductionSupabaseUrl(admin.url)) return null;
    return admin.client;
  }
  const url = process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

/**
 * Staging Auth client for JWT validation.
 * Prefers service role when present; otherwise publishable/anon is enough for
 * auth.getUser(accessToken). Production may validate Staging JWTs for
 * havkar.online?havkar_db=staging sessions, but those sessions stay mock-only.
 * Public Staging URL/publishable key match the browser bundle when Production
 * env does not carry Staging secrets.
 */
function getStagingSupabaseAdmin() {
  const preview = require("../lib/havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime()) {
    const cfg = preview.previewStagingConfig();
    if (!cfg.ok) return null;
    const key = cfg.service || cfg.publishable;
    if (!cfg.url || !key || preview.isProductionSupabaseUrl(cfg.url)) return null;
    return createClient(cfg.url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  const url =
    process.env.HAVKAR_STAGING_SUPABASE_URL ||
    process.env.STAGING_SUPABASE_URL ||
    "https://keglioewbkgdabsizvys.supabase.co";
  const key =
    process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY ||
    process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.HAVKAR_STAGING_PUBLISHABLE_KEY ||
    process.env.HAVKAR_STAGING_ANON_KEY ||
    process.env.STAGING_SUPABASE_ANON_KEY ||
    "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function translateUserRpcTarget() {
  const preview = require("../lib/havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime()) {
    const cfg = preview.previewStagingConfig();
    if (!cfg.ok) return { url: "", anon: "" };
    return { url: cfg.url, anon: cfg.publishable };
  }
  return {
    url: process.env.SUPABASE_URL || "",
    anon:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ""
  };
}

function bearerToken(req) {
  const authorization = headerValue(req, "authorization");
  if (!authorization.startsWith("Bearer ")) return "";
  return authorization.slice(7).trim();
}

async function requireHavkarUser(req) {
  const accessToken = bearerToken(req);
  if (!accessToken) {
    return { user: null, status: 401, error: "Authentication required." };
  }
  const preview = require("../lib/havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime()) {
    const staging = getStagingSupabaseAdmin();
    if (!staging) {
      return { user: null, status: 503, error: "Translation is temporarily unavailable." };
    }
    const staged = await staging.auth.getUser(accessToken);
    if (!staged.error && staged.data?.user) {
      return {
        user: staged.data.user,
        status: null,
        error: null,
        accessToken,
        authProject: "staging"
      };
    }
    return { user: null, status: 401, error: "Invalid or expired session." };
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { user: null, status: 503, error: "Translation is temporarily unavailable." };
  }
  const { data, error } = await supabase.auth.getUser(accessToken);
  if (!error && data?.user) {
    return {
      user: data.user,
      status: null,
      error: null,
      accessToken,
      authProject: "primary"
    };
  }

  /*
   * Accept Staging JWTs after a Production miss. Messenger on havkar.online
   * can be Staging-bound via havkar_db=staging; those tokens are invalid for
   * Production Auth and previously returned 401. Staging sessions stay
   * authenticated and rate-limited, but mayCallGoogle blocks paid Google.
   */
  const staging = getStagingSupabaseAdmin();
  if (staging) {
    const staged = await staging.auth.getUser(accessToken);
    if (!staged.error && staged.data?.user) {
      return {
        user: staged.data.user,
        status: null,
        error: null,
        accessToken,
        authProject: "staging"
      };
    }
  }

  return { user: null, status: 401, error: "Invalid or expired session." };
}

async function translateUserRpcTarget() {
  const preview = require("./../lib/havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime()) {
    const cfg = preview.previewStagingConfig();
    if (!cfg.ok) return { url: "", anon: "" };
    return { url: cfg.url, anon: cfg.publishable };
  }
  return {
    url: process.env.SUPABASE_URL || "",
    anon:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ""
  };
}

async function userIsOwner(accessToken) {
  const target = translateUserRpcTarget();
  const url = target.url;
  const anon = target.anon;
  if (!url || !anon || !accessToken) return false;
  try {
    const client = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data, error } = await client.rpc("havkar_session_is_owner");
    return !error && data === true;
  } catch (_e) {
    return false;
  }
}

function sendRateLimited(res, retryAfter) {
  const seconds =
    Number.isInteger(retryAfter) && retryAfter > 0 ? retryAfter : 60;
  res.setHeader("Retry-After", String(seconds));
  return sendJSON(res, 429, {
    ok: false,
    error: "Too many translation requests. Please wait and try again."
  });
}

function sendLimiterFailure(res) {
  return sendJSON(res, 503, {
    ok: false,
    error: "Translation is temporarily unavailable."
  });
}

function budgetRow(data) {
  return Array.isArray(data) ? data[0] : data;
}

async function consumeFlood(kind, clientIp, userId) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !clientIp) {
    return { ok: false, status: 503 };
  }
  const { data, error } = await supabase.rpc("consume_translation_flood", {
    p_kind: kind,
    p_client_ip: clientIp,
    p_user_id: userId || null,
    p_requests: 1
  });
  if (error) {
    console.error("[HAVKAR Translation] flood limit failed");
    return { ok: false, status: 503 };
  }
  const row = budgetRow(data);
  if (!row || typeof row.allowed !== "boolean") {
    return { ok: false, status: 503 };
  }
  if (!row.allowed) {
    const retryAfter = Number(row.retry_after);
    return {
      ok: false,
      status: 429,
      retryAfter:
        Number.isInteger(retryAfter) && retryAfter > 0 ? retryAfter : 60
    };
  }
  return { ok: true };
}

async function consumePaid(clientIp, userId, characters) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !clientIp) {
    return { ok: false, status: 503 };
  }
  const { data, error } = await supabase.rpc(
    "consume_translation_paid_budget",
    {
      p_client_ip: clientIp,
      p_user_id: userId || null,
      p_characters: characters
    }
  );
  if (error) {
    console.error("[HAVKAR Translation] paid budget failed");
    return { ok: false, status: 503 };
  }
  const row = budgetRow(data);
  if (!row || typeof row.allowed !== "boolean") {
    return { ok: false, status: 503 };
  }
  if (!row.allowed) {
    const retryAfter = Number(row.retry_after);
    return {
      ok: false,
      status: 429,
      retryAfter:
        Number.isInteger(retryAfter) && retryAfter > 0 ? retryAfter : 60
    };
  }
  return { ok: true };
}

async function consumeUserDaily(userId, characters) {
  if (!userId) {
    return { ok: false, status: 401 };
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { ok: false, status: 503 };
  }
  const { data, error } = await supabase.rpc(
    "consume_translation_user_daily",
    {
      p_user_id: userId,
      p_characters: characters,
      p_max_requests: USER_DAILY_REQUESTS,
      p_max_characters: USER_DAILY_CHARS
    }
  );
  if (error) {
    console.error("[HAVKAR Translation] daily quota failed");
    return { ok: false, status: 503 };
  }
  const row = budgetRow(data);
  if (!row || typeof row.allowed !== "boolean") {
    return { ok: false, status: 503 };
  }
  if (!row.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfter: Number(row.retry_after) || 86400
    };
  }
  return { ok: true };
}

async function logUsage(payload) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    await supabase.rpc("log_translation_usage", {
      p_user_id: payload.userId || null,
      p_client_ip: payload.clientIp || null,
      p_kind: payload.kind || "post",
      p_cache_hit: Boolean(payload.cacheHit),
      p_mocked: Boolean(payload.mocked),
      p_skipped: Boolean(payload.skipped),
      p_google_called: Boolean(payload.googleCalled),
      p_request_count: payload.requestCount || 1,
      p_char_count: payload.charCount || 0,
      p_billed_chars: payload.billedChars || 0,
      p_price_per_million: PRICE_PER_MILLION,
      p_target_lang: payload.targetLang || null,
      p_meta: sanitizeUsageMeta(payload.meta)
    });
  } catch (_e) {
    console.error("[HAVKAR Translation] usage log failed");
  }
}

function sendBudgetResult(res, budget) {
  if (budget.status === 429) {
    return sendRateLimited(res, budget.retryAfter);
  }
  return sendLimiterFailure(res);
}

function cleanLanguageCode(value) {
  if (!value) return "";
  return String(value).trim().replace(/_/g, "-");
}

function cleanText(value) {
  if (typeof value !== "string") return "";
  return value.trim();
}

function normalizeForHash(text) {
  return String(text || "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

function textHash(text) {
  return crypto
    .createHash("sha256")
    .update(normalizeForHash(text), "utf8")
    .digest("hex");
}

function makeCacheKey(text, source, target) {
  const hash = textHash(text);
  return `${hash}::${source || "auto"}::${target}`;
}

function memoryGet(key) {
  const item = memoryCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return item.value;
}

function memorySet(key, value) {
  if (memoryCache.size >= MAX_CACHE_ITEMS) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + CACHE_TTL
  });
}

/**
 * Skip rules: structured payloads, URL-only, emoji/symbol-only (no letters).
 * Short meaningful words (hello, ok, سلام, بله, نه, erê, …) are NOT skipped.
 */
function shouldSkipTranslation(text) {
  const raw = String(text || "").trim();
  if (!raw) {
    return { skip: true, reason: "empty" };
  }
  if (
    raw.indexOf("[havkar-call]") === 0 ||
    raw.indexOf("[havkar-media]") === 0 ||
    raw.indexOf("[havkar-loc]") === 0 ||
    raw.indexOf("[havkar-deleted]") === 0 ||
    raw.indexOf("[havkar-system]") === 0
  ) {
    return { skip: true, reason: "structured_payload" };
  }
  if (/^\s*\{[\s\S]*\}\s*$/.test(raw) || /^\s*\[[\s\S]*\]\s*$/.test(raw)) {
    if (
      /"call_id"|"kind"\s*:\s*"(audio|video|image|file)"|"lat"\s*:|"lng"\s*:/.test(
        raw
      )
    ) {
      return { skip: true, reason: "json_payload" };
    }
  }
  const noUrl = raw.replace(/https?:\/\/\S+/gi, "").trim();
  if (!noUrl && /https?:\/\//i.test(raw)) {
    return { skip: true, reason: "url_only" };
  }
  // Any letter (Latin/Arabic/Cyrillic/CJK/…) means translate — including
  // short words like "ok", "no", "سلام", "بله", "نه", "erê".
  const hasLetter = /[\p{L}]/u.test(raw);
  if (!hasLetter) {
    return { skip: true, reason: "emoji_or_symbol_only" };
  }
  return { skip: false, reason: "" };
}

function credentialsReady() {
  return Boolean(PROJECT_ID && CLIENT_EMAIL && PRIVATE_KEY);
}

function createServiceAccountJWT() {
  if (!CLIENT_EMAIL) {
    throw new Error("GOOGLE_TRANSLATION_CLIENT_EMAIL is missing.");
  }
  if (!PRIVATE_KEY) {
    throw new Error("GOOGLE_TRANSLATION_PRIVATE_KEY is missing.");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: CLIENT_EMAIL,
    scope: GOOGLE_SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600
  };
  const unsignedToken = `${jsonBase64url(header)}.${jsonBase64url(payload)}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsignedToken);
  signer.end();
  return `${unsignedToken}.${base64url(signer.sign(PRIVATE_KEY))}`;
}

async function getGoogleAccessToken() {
  const now = Date.now();
  if (cachedAccessToken && cachedAccessTokenExpiresAt > now + 60_000) {
    return cachedAccessToken;
  }
  const assertion = createServiceAccountJWT();
  const body = new URLSearchParams();
  body.set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer");
  body.set("assertion", assertion);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data?.error_description || data?.error || "Unable to obtain Google access token."
    );
  }
  if (!data.access_token) {
    throw new Error("Google did not return an access token.");
  }
  cachedAccessToken = data.access_token;
  cachedAccessTokenExpiresAt =
    Date.now() + (Number(data.expires_in) || 3600) * 1000;
  return cachedAccessToken;
}

function havkarLanguageCode(language) {
  const code = String(language || "").trim();
  if (code === "ku") return "kmr";
  return code;
}

function googleLanguageCode(language) {
  const code = havkarLanguageCode(language);
  if (code === "kmr") return "ku";
  return code;
}

function mockTranslateText(text, targetLanguage) {
  const target = havkarLanguageCode(targetLanguage) || "en";
  return `[mock:${target}] ${text}`;
}

async function translateTextsGoogle({
  texts,
  sourceLanguage,
  targetLanguage,
  mimeType = "text/plain"
}) {
  const token = await getGoogleAccessToken();
  const payload = {
    contents: texts,
    targetLanguageCode: googleLanguageCode(targetLanguage),
    mimeType: mimeType === "text/html" ? "text/html" : "text/plain"
  };
  if (sourceLanguage && sourceLanguage !== "auto") {
    payload.sourceLanguageCode = googleLanguageCode(sourceLanguage);
  }
  const response = await fetch(TRANSLATE_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data?.error?.message || "Google Translation API request failed."
    );
    error.status = Number(data?.error?.code) || response.status || 500;
    throw error;
  }
  return Array.isArray(data?.translations) ? data.translations : [];
}

async function getSupportedLanguages(displayLanguage = "en") {
  const token = await getGoogleAccessToken();
  const url =
    `${LANGUAGES_URL}?displayLanguageCode=` +
    encodeURIComponent(displayLanguage || "en");
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json"
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data?.error?.message || "Unable to load supported languages."
    );
  }
  const languages = Array.isArray(data?.languages) ? data.languages : [];
  return languages.map((item) => ({
    code: item.languageCode || "",
    name: item.displayName || item.languageCode || ""
  }));
}

function normalizeRequestBody(body) {
  if (!body) return {};
  if (typeof body === "object") return body;
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return {};
}

function extractTexts(body) {
  if (Array.isArray(body.texts)) {
    return body.texts
      .filter((item) => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (Array.isArray(body.contents)) {
    return body.contents
      .filter((item) => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (typeof body.text === "string") {
    const text = cleanText(body.text);
    return text ? [text] : [];
  }
  if (typeof body.content === "string") {
    const text = cleanText(body.content);
    return text ? [text] : [];
  }
  if (typeof body.q === "string") {
    const text = cleanText(body.q);
    return text ? [text] : [];
  }
  return [];
}

function extractTargetLanguage(body) {
  return cleanLanguageCode(
    body.targetLanguage ||
      body.target_language ||
      body.targetLanguageCode ||
      body.target ||
      body.to ||
      body.language ||
      body.lang ||
      ""
  );
}

function extractSourceLanguage(body) {
  return cleanLanguageCode(
    body.sourceLanguage ||
      body.source_language ||
      body.sourceLanguageCode ||
      body.source ||
      body.from ||
      "auto"
  );
}

function healthResponse() {
  return {
    ok: true,
    service: "HAVKAR Translation API",
    provider: "Google Cloud Translation",
    version: "2.0.0",
    projectConfigured: Boolean(PROJECT_ID),
    credentialsConfigured: Boolean(CLIENT_EMAIL && PRIVATE_KEY),
    softKill:
      String(process.env.HAVKAR_TRANSLATE_SOFT_KILL || "").trim() === "1",
    budgetAlertUsd: BUDGET_ALERT_USD,
    endpoints: {
      translate: "POST /api/translate",
      languages: "GET /api/translate?action=languages",
      usage: "GET /api/translate?action=usage",
      health: "GET /api/translate"
    }
  };
}

async function lookupDurableCache(cacheKey) {
  const mem = memoryGet(cacheKey);
  if (mem) {
    return { ...mem, cached: true, durable: false };
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc("translation_cache_lookup", {
      p_cache_key: cacheKey
    });
    if (error) return null;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.translated_text) return null;
    const normalized = {
      text: row.translated_text,
      translatedText: row.translated_text,
      sourceLanguage: row.source_lang || "auto",
      targetLanguage: row.target_lang,
      cached: true,
      durable: true,
      skipped: false,
      sameLanguage: false
    };
    memorySet(cacheKey, normalized);
    return normalized;
  } catch (_e) {
    return null;
  }
}

async function storeDurableCache(cacheKey, source, target, original, translated) {
  memorySet(cacheKey, {
    text: translated,
    translatedText: translated,
    sourceLanguage: source || "auto",
    targetLanguage: target,
    cached: true,
    skipped: false,
    sameLanguage: false
  });
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    await supabase.rpc("translation_cache_store", {
      p_cache_key: cacheKey,
      p_text_hash: textHash(original),
      p_source_lang: source || "auto",
      p_target_lang: target,
      p_source_text: original,
      p_translated_text: translated,
      p_char_count: original.length
    });
  } catch (_e) {
    console.error("[HAVKAR Translation] cache store failed");
  }
}

async function singleFlightRun(key, fn) {
  if (singleFlight.has(key)) {
    return singleFlight.get(key);
  }
  const promise = Promise.resolve()
    .then(fn)
    .finally(() => {
      singleFlight.delete(key);
    });
  singleFlight.set(key, promise);
  return promise;
}

function translationClaimKey(flightKey) {
  return crypto.createHash("sha256").update(String(flightKey || "")).digest("hex");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function claimGoogleFlight(claimKey) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, owned: false, token: "" };
  const token = crypto.randomUUID();
  try {
    const { data, error } = await supabase.rpc("translation_google_claim", {
      p_cache_key: claimKey,
      p_claim_token: token,
      p_ttl_seconds: 20
    });
    if (error) return { ok: false, owned: false, token: "" };
    return { ok: true, owned: data === true, token };
  } catch (_e) {
    return { ok: false, owned: false, token: "" };
  }
}

async function releaseGoogleFlight(claimKey, token) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !token) return;
  try {
    await supabase.rpc("translation_google_release", {
      p_cache_key: claimKey,
      p_claim_token: token
    });
  } catch (_e) {
    console.error("[HAVKAR Translation] claim release failed");
  }
}

async function waitForDurableTexts(texts, sourceLanguage, targetLanguage) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const hits = [];
    for (const text of texts) {
      const cached = await lookupDurableCache(
        makeCacheKey(text, sourceLanguage, targetLanguage)
      );
      if (!cached) {
        hits.length = 0;
        break;
      }
      hits.push(cached);
    }
    if (hits.length === texts.length) return hits;
    await sleep(150);
  }
  return null;
}

async function handler(req, res) {
  const cors = applyCors(req, res);
  if (!cors.allowed) {
    return sendJSON(res, 403, {
      ok: false,
      error: "Origin is not allowed."
    });
  }

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method === "GET") {
    try {
      const action = String(req.query?.action || "")
        .trim()
        .toLowerCase();

      if (action === "usage") {
        const auth = await requireHavkarUser(req);
        if (!auth.user) {
          return sendJSON(res, auth.status || 401, {
            ok: false,
            error: auth.error
          });
        }
        const owner = await userIsOwner(auth.accessToken);
        if (!owner) {
          return sendJSON(res, 403, {
            ok: false,
            error: "Owner only."
          });
        }
        const days = Math.min(
          90,
          Math.max(1, Number(req.query?.days) || 14)
        );
        const target = translateUserRpcTarget();
        const url = target.url;
        const anon = target.anon;
        const client = createClient(url, anon, {
          global: {
            headers: { Authorization: `Bearer ${auth.accessToken}` }
          },
          auth: { persistSession: false, autoRefreshToken: false }
        });
        const { data, error } = await client.rpc(
          "havkar_translation_usage_summary",
          { p_days: days }
        );
        if (error) {
          return sendJSON(res, 500, {
            ok: false,
            error: "Unable to load usage."
          });
        }
        const softKillDb = await readSoftKillFromDb();
        const softKillEnv =
          String(process.env.HAVKAR_TRANSLATE_SOFT_KILL || "").trim() === "1";
        return sendJSON(res, 200, {
          ...(data && typeof data === "object" ? data : { ok: true, data }),
          softKill: softKillDb || softKillEnv,
          softKillDb,
          softKillEnv,
          budgetAlertUsd: BUDGET_ALERT_USD,
          pricePerMillion: PRICE_PER_MILLION
        });
      }

      if (action === "settings") {
        const auth = await requireHavkarUser(req);
        if (!auth.user) {
          return sendJSON(res, auth.status || 401, {
            ok: false,
            error: auth.error
          });
        }
        const owner = await userIsOwner(auth.accessToken);
        if (!owner) {
          return sendJSON(res, 403, {
            ok: false,
            error: "Owner only."
          });
        }
        const softKillDb = await readSoftKillFromDb();
        const softKillEnv =
          String(process.env.HAVKAR_TRANSLATE_SOFT_KILL || "").trim() === "1";
        return sendJSON(res, 200, {
          ok: true,
          softKill: softKillDb || softKillEnv,
          softKillDb,
          softKillEnv,
          budgetAlertUsd: BUDGET_ALERT_USD,
          pricePerMillion: PRICE_PER_MILLION
        });
      }

      if (action === "languages") {
        const clientIp = trustedClientIp(req);
        // Languages stays cheap: flood limit only; no user auth required.
        const flood = await consumeFlood("languages", clientIp, null);
        if (!flood.ok) {
          return sendBudgetResult(res, flood);
        }
        const softKillDb = await readSoftKillFromDb();
        if (!mayCallGoogle(cors.origin, softKillDb) || !credentialsReady()) {
          return sendJSON(res, 200, {
            ok: true,
            mocked: true,
            count: 3,
            languages: [
              { code: "en", name: "English" },
              { code: "fa", name: "Persian" },
              { code: "it", name: "Italian" }
            ]
          });
        }
        const displayLanguage =
          cleanLanguageCode(
            req.query?.displayLanguage ||
              req.query?.display ||
              req.query?.lang ||
              "en"
          ) || "en";
        const languages = await getSupportedLanguages(displayLanguage);
        return sendJSON(res, 200, {
          ok: true,
          count: languages.length,
          languages
        });
      }

      return sendJSON(res, 200, healthResponse());
    } catch (error) {
      console.error("[HAVKAR Translation GET]", error);
      return sendJSON(res, 500, {
        ok: false,
        error: error?.message || "Translation service error."
      });
    }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, OPTIONS");
    return sendJSON(res, 405, {
      ok: false,
      error: "Method not allowed."
    });
  }

  try {
    // POST: require Origin (block referrer-less abuse) + Supabase session.
    if (!cors.origin) {
      return sendJSON(res, 403, {
        ok: false,
        error: "Origin is required for translation requests."
      });
    }

    const auth = await requireHavkarUser(req);
    if (!auth.user) {
      return sendJSON(res, auth.status || 401, {
        ok: false,
        error: auth.error || "Authentication required."
      });
    }

    const body = normalizeRequestBody(req.body);

    /*
     * Owner soft-kill toggle (DB). Cache / originals still served.
     * body: { ownerAction: "set_soft_kill", softKill: true|false }
     */
    if (
      body &&
      (body.ownerAction === "set_soft_kill" ||
        body.action === "set_soft_kill")
    ) {
      const owner = await userIsOwner(auth.accessToken);
      if (!owner) {
        return sendJSON(res, 403, {
          ok: false,
          error: "Owner only."
        });
      }
      const enabled = body.softKill === true || body.soft_kill === true;
      const target = translateUserRpcTarget();
      const url = target.url;
      const anon = target.anon;
      const client = createClient(url, anon, {
        global: {
          headers: { Authorization: `Bearer ${auth.accessToken}` }
        },
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { data, error } = await client.rpc(
        "havkar_translation_set_soft_kill",
        { p_enabled: enabled }
      );
      if (error) {
        return sendJSON(res, 500, {
          ok: false,
          error: "Unable to update soft kill."
        });
      }
      softKillCache = { value: enabled, expiresAt: 0 };
      return sendJSON(res, 200, {
        ok: true,
        softKill: enabled,
        result: data
      });
    }

    const clientIp = trustedClientIp(req);
    const flood = await consumeFlood("post", clientIp, auth.user.id);
    if (!flood.ok) {
      return sendBudgetResult(res, flood);
    }

    if (!PROJECT_ID) {
      return sendJSON(res, 503, {
        ok: false,
        disabled: true,
        error: "Google Cloud project ID is not configured."
      });
    }

    const texts = extractTexts(body);
    const targetLanguage = havkarLanguageCode(extractTargetLanguage(body));
    const sourceLanguage = havkarLanguageCode(extractSourceLanguage(body));
    const mimeType =
      body.mimeType === "text/html" || body.mime_type === "text/html"
        ? "text/html"
        : "text/plain";

    if (!texts.length) {
      return sendJSON(res, 400, {
        ok: false,
        error: "Text is required."
      });
    }
    if (!targetLanguage) {
      return sendJSON(res, 400, {
        ok: false,
        error: "Target language is required."
      });
    }
    if (texts.length > 100) {
      return sendJSON(res, 400, {
        ok: false,
        error: "Too many text items. Maximum is 100 per request."
      });
    }

    const totalCharacters = texts.reduce((sum, item) => sum + item.length, 0);
    if (totalCharacters > 30000) {
      return sendJSON(res, 413, {
        ok: false,
        error: "Translation request is too large."
      });
    }

    if (
      sourceLanguage &&
      sourceLanguage !== "auto" &&
      sourceLanguage === targetLanguage
    ) {
      const skipped = texts.map((text) => ({
        text,
        translatedText: text,
        sourceLanguage,
        targetLanguage,
        cached: false,
        skipped: true,
        sameLanguage: true
      }));
      await logUsage({
        userId: auth.user.id,
        clientIp,
        kind: "skip",
        skipped: true,
        charCount: totalCharacters,
        billedChars: 0,
        targetLang: targetLanguage,
        meta: { reason: "same_language" }
      });
      if (skipped.length === 1) {
        return sendJSON(res, 200, {
          ok: true,
          translatedText: skipped[0].translatedText,
          translation: skipped[0].translatedText,
          text: skipped[0].translatedText,
          sourceLanguage,
          targetLanguage,
          cached: false,
          skipped: true,
          sameLanguage: true,
          translations: skipped
        });
      }
      return sendJSON(res, 200, {
        ok: true,
        count: skipped.length,
        skipped: true,
        sameLanguage: true,
        translations: skipped
      });
    }

    const results = new Array(texts.length);
    const missingTexts = [];
    const missingIndexes = [];
    let skippedCount = 0;
    let cacheHits = 0;

    for (let index = 0; index < texts.length; index += 1) {
      const text = texts[index];
      const skip = shouldSkipTranslation(text);
      if (skip.skip) {
        skippedCount += 1;
        results[index] = {
          text,
          translatedText: text,
          sourceLanguage: sourceLanguage || "auto",
          targetLanguage,
          cached: false,
          skipped: true,
          skipReason: skip.reason,
          sameLanguage: false
        };
        continue;
      }

      const cacheKey = makeCacheKey(text, sourceLanguage, targetLanguage);
      const cached = await lookupDurableCache(cacheKey);
      if (cached) {
        cacheHits += 1;
        results[index] = {
          ...cached,
          cached: true
        };
        continue;
      }

      missingTexts.push(text);
      missingIndexes.push(index);
    }

    let googleCalled = false;
    let mocked = false;
    let billedChars = 0;

    if (missingTexts.length) {
      const missChars = missingTexts.reduce((s, t) => s + t.length, 0);
      const softKillDb = await readSoftKillFromDb();
      const translationDbReady = Boolean(getSupabaseAdmin());
      const allowGoogle =
        translationDbReady &&
        mayCallGoogle(cors.origin, softKillDb, auth.authProject) &&
        credentialsReady();

      if (allowGoogle) {
        const flightKey = missingTexts
          .map((t) => makeCacheKey(t, sourceLanguage, targetLanguage))
          .join("|");
        const claimKey = translationClaimKey(flightKey);
        const claim = await claimGoogleFlight(claimKey);
        if (!claim.ok) {
          return sendJSON(res, 503, {
            ok: false,
            error: "Translation is temporarily unavailable."
          });
        }
        if (!claim.owned) {
          const waited = await waitForDurableTexts(
            missingTexts,
            sourceLanguage,
            targetLanguage
          );
          if (!waited) {
            return sendJSON(res, 503, {
              ok: false,
              error: "Translation is temporarily unavailable."
            });
          }
          for (let position = 0; position < waited.length; position += 1) {
            results[missingIndexes[position]] = {
              ...waited[position],
              cached: true
            };
          }
          cacheHits += waited.length;
        } else {
        const already = [];
        for (const text of missingTexts) {
          const cached = await lookupDurableCache(
            makeCacheKey(text, sourceLanguage, targetLanguage)
          );
          if (!cached) {
            already.length = 0;
            break;
          }
          already.push(cached);
        }
        if (already.length === missingTexts.length) {
          await releaseGoogleFlight(claimKey, claim.token);
          for (let position = 0; position < already.length; position += 1) {
            results[missingIndexes[position]] = {
              ...already[position],
              cached: true
            };
          }
          cacheHits += already.length;
        } else {
        const daily = await consumeUserDaily(auth.user.id, missChars);
        if (!daily.ok) {
          await releaseGoogleFlight(claimKey, claim.token);
          return sendBudgetResult(res, daily);
        }
        const paid = await consumePaid(clientIp, auth.user.id, missChars);
        if (!paid.ok) {
          await releaseGoogleFlight(claimKey, claim.token);
          return sendBudgetResult(res, paid);
        }

        let googleTranslations;
        try {
        googleTranslations = await singleFlightRun(flightKey, () =>
          translateTextsGoogle({
            texts: missingTexts,
            sourceLanguage,
            targetLanguage,
            mimeType
          })
        );
        } catch (googleError) {
          await releaseGoogleFlight(claimKey, claim.token);
          throw googleError;
        }

        if (googleTranslations.length !== missingTexts.length) {
          await releaseGoogleFlight(claimKey, claim.token);
          throw new Error(
            "Google returned an unexpected number of translations."
          );
        }

        googleCalled = true;
        billedChars = missChars;

        for (let position = 0; position < googleTranslations.length; position += 1) {
          const translation = googleTranslations[position];
          const originalIndex = missingIndexes[position];
          const originalText = missingTexts[position];
          const translatedText = translation?.translatedText || "";
          const detectedLanguage =
            translation?.detectedLanguageCode ||
            (sourceLanguage === "auto" ? "" : sourceLanguage);

          const detectedNorm = String(detectedLanguage || "")
            .trim()
            .toLowerCase()
            .slice(0, 2);
          const targetNorm = String(targetLanguage || "")
            .trim()
            .toLowerCase()
            .slice(0, 2);
          const sameLanguage =
            (detectedNorm && targetNorm && detectedNorm === targetNorm) ||
            String(translatedText || "")
              .replace(/\s+/g, " ")
              .trim()
              .toLowerCase() ===
              String(originalText || "")
                .replace(/\s+/g, " ")
                .trim()
                .toLowerCase();

          const finalText = sameLanguage ? originalText : translatedText;
          const normalized = {
            text: finalText,
            translatedText: finalText,
            sourceLanguage: detectedLanguage || sourceLanguage || "auto",
            targetLanguage,
            cached: false,
            skipped: sameLanguage,
            sameLanguage
          };
          results[originalIndex] = normalized;
          const cacheKey = makeCacheKey(
            originalText,
            sourceLanguage,
            targetLanguage
          );
          await storeDurableCache(
            cacheKey,
            sourceLanguage,
            targetLanguage,
            originalText,
            finalText
          );
        }
        await releaseGoogleFlight(claimKey, claim.token);
        }
        }
      } else {
        const softKill =
          softKillDb ||
          String(process.env.HAVKAR_TRANSLATE_SOFT_KILL || "").trim() === "1";
        mocked = !softKill;
        for (let position = 0; position < missingTexts.length; position += 1) {
          const originalIndex = missingIndexes[position];
          const originalText = missingTexts[position];
          /*
           * Soft-kill (Owner): no Google; keep original if uncached.
           * Preview/test: deterministic mock clearly marked.
           */
          const finalText = softKill
            ? originalText
            : mockTranslateText(originalText, targetLanguage);
          const normalized = {
            text: finalText,
            translatedText: finalText,
            sourceLanguage: sourceLanguage || "auto",
            targetLanguage,
            cached: false,
            skipped: softKill,
            sameLanguage: false,
            mocked: !softKill,
            softKill
          };
          results[originalIndex] = normalized;
          const cacheKey = makeCacheKey(
            originalText,
            sourceLanguage,
            targetLanguage
          );
          // Memory-only for mocks/soft-kill; do not pollute durable prod cache.
          memorySet(cacheKey, normalized);
        }
      }
    }

    await logUsage({
      userId: auth.user.id,
      clientIp,
      kind: mocked ? "mock" : googleCalled ? "post" : cacheHits ? "cache" : "skip",
      cacheHit: cacheHits > 0 && !googleCalled && !mocked,
      mocked,
      skipped: skippedCount > 0 && !googleCalled && !mocked && cacheHits === 0,
      googleCalled,
      requestCount: 1,
      charCount: totalCharacters,
      billedChars,
      targetLang: targetLanguage,
      meta: {
        texts: texts.length,
        cacheHits,
        skippedCount,
        missing: missingTexts.length,
        softKill:
          String(process.env.HAVKAR_TRANSLATE_SOFT_KILL || "").trim() === "1"
      }
    });

    if (results.length === 1) {
      const result = results[0];
      return sendJSON(res, 200, {
        ok: true,
        translatedText: result.translatedText,
        translation: result.translatedText,
        text: result.translatedText,
        sourceLanguage: result.sourceLanguage,
        targetLanguage: result.targetLanguage,
        cached: Boolean(result.cached),
        skipped: Boolean(result.skipped),
        sameLanguage: Boolean(result.sameLanguage),
        mocked: Boolean(result.mocked || mocked),
        detectedSourceLanguage: result.sourceLanguage || null,
        translations: results
      });
    }

    return sendJSON(res, 200, {
      ok: true,
      sourceLanguage,
      targetLanguage,
      mocked,
      translations: results
    });
  } catch (error) {
    console.error("[HAVKAR Translation API]", error);
    const status =
      Number(error?.status) >= 400 && Number(error?.status) <= 599
        ? Number(error.status)
        : 500;
    return sendJSON(res, status, {
      ok: false,
      error: error?.message || "Translation failed."
    });
  }
}

module.exports = handler;
module.exports.googleLanguageCode = googleLanguageCode;
module.exports.havkarLanguageCode = havkarLanguageCode;
module.exports.shouldSkipTranslation = shouldSkipTranslation;
module.exports.makeCacheKey = makeCacheKey;
module.exports.mayCallGoogle = mayCallGoogle;
module.exports.mockTranslateText = mockTranslateText;
module.exports.textHash = textHash;
