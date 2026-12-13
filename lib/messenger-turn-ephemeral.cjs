/**
 * Ephemeral TURN credential helpers for Messenger calls.
 * Permanent HAVKAR_TURN_USERNAME / HAVKAR_TURN_CREDENTIAL must never be
 * returned to browsers. Prefer Metered short-lived minting (official REST),
 * or server-side probe only.
 *
 * Official Metered Create Credential:
 * POST https://<appname>.metered.live/api/v1/turn/credential?secretKey=...
 * Body JSON: { expiryInSeconds, label }
 * Docs: https://www.metered.ca/docs/turn-rest-api/post-create-credential/
 */

const crypto = require("crypto");
const dgram = require("dgram");
const net = require("net");
const { URL } = require("url");

// Official Metered rotation: 48h lifetime, rotate every 24h (docs/rotating-turn-credentials).
// Never mint short-lived creds at call join — propagation can take up to 120s.
const DEFAULT_TTL_SEC = 3600;
const MIN_TTL_SEC = 300;
const MAX_TTL_SEC = 172800; // 48h — Metered recommended production lifetime
const SLOT_TTL_SEC = 172800;
const SLOT_ROTATE_AFTER_SEC = 86400; // mint replacement after 24h
const CAP_SOFT_LIMIT_GB = 0.45; // stay under 0.5 GB hard free-plan cap
const METERED_PROPAGATION_HINT_SEC = 120;
const PROD_SLOT_LABEL = "havkar-prod-pool-0";
const PREVIEW_SLOT_LABEL = "havkar-preview-pool-0";

/** Public free STUN (no credentials, EUR 0). Not a substitute for TURN on hard NATs. */
const FREE_PUBLIC_STUN_SERVERS = Object.freeze([
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" }
]);

function envStr(env, name) {
  return String((env && env[name]) || "").trim();
}

function clampTtl(ttlSec) {
  const n = Number(ttlSec);
  if (!Number.isFinite(n)) return DEFAULT_TTL_SEC;
  return Math.max(MIN_TTL_SEC, Math.min(Math.floor(n), MAX_TTL_SEC));
}

/** Static permanent TURN triple (server probe / HMAC only). Not required for Metered mint. */
function permanentTurnConfigured(env = process.env) {
  return Boolean(
    envStr(env, "HAVKAR_TURN_URL") &&
      envStr(env, "HAVKAR_TURN_USERNAME") &&
      envStr(env, "HAVKAR_TURN_CREDENTIAL")
  );
}

/**
 * ICE relay path ready for client sessions.
 * Dynamic Metered mint needs API secret + API base only — static CREDENTIAL is optional.
 */
function turnConfigured(env = process.env) {
  if (meteredSecretPresent(env)) {
    const base = resolveMeteredApiBase(env);
    if (base.ok) return true;
  }
  return permanentTurnConfigured(env);
}

function meteredSecretPresent(env = process.env) {
  return Boolean(
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY")
  );
}

/** Owner-safe fingerprint — never returns secret values. */
function secretFingerprint(value) {
  const raw = String(value || "");
  if (!raw) {
    return { present: false, len: 0, prefix3: null, sha12: null };
  }
  return {
    present: true,
    len: raw.length,
    prefix3: raw.slice(0, 3),
    sha12: crypto.createHash("sha256").update(raw, "utf8").digest("hex").slice(0, 12)
  };
}

/**
 * Production runtime proof for TURN/Metered env — fingerprints + live probe status only.
 * Never returns secret values, ICE passwords, or full URLs with credentials.
 */
async function getRuntimeTurnEnvFingerprint(env = process.env) {
  const apiSecret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  const credential = envStr(env, "HAVKAR_TURN_CREDENTIAL");
  const username = envStr(env, "HAVKAR_TURN_USERNAME");
  const turnUrl = envStr(env, "HAVKAR_TURN_URL");
  const base = resolveMeteredApiBase(env);
  let turnHost = null;
  if (turnUrl) {
    const parsed = parseTurnUrl(turnUrl);
    turnHost = parsed && parsed.host ? parsed.host : null;
  }
  const equal =
    Boolean(apiSecret) && Boolean(credential) && apiSecret === credential;
  const auth = apiSecret
    ? await probeMeteredSecretAuth(env, apiSecret)
    : { ok: false, auth_ok: false, error: "metered_secret_missing", status: null };
  const ephemeral = ephemeralMintAvailable(env);
  return {
    ok: true,
    vercel_env: envStr(env, "VERCEL_ENV") || null,
    vercel_url_host: (() => {
      const u = envStr(env, "VERCEL_URL");
      if (!u) return null;
      try {
        return new URL(u.startsWith("http") ? u : "https://" + u).hostname;
      } catch (_e) {
        return null;
      }
    })(),
    api_secret: secretFingerprint(apiSecret),
    credential: secretFingerprint(credential),
    username: secretFingerprint(username),
    api_secret_equals_credential: equal,
    api_base_ok: base.ok === true,
    api_base_error: base.ok ? null : base.error || null,
    api_base_host: base.ok
      ? (() => {
          try {
            return new URL(base.base).hostname;
          } catch (_e) {
            return null;
          }
        })()
      : null,
    turn_url_host: turnHost,
    permanent_turn_configured: permanentTurnConfigured(env),
    turn_configured: turnConfigured(env),
    ephemeral_mint: {
      ok: ephemeral.ok === true,
      mode: ephemeral.mode || null,
      error: ephemeral.ok ? null : ephemeral.error || null
    },
    metered_auth_probe: {
      auth_ok: auth.auth_ok === true,
      status: auth.status != null ? auth.status : null,
      error: auth.auth_ok ? null : auth.error || null
    },
    diagnosis: !apiSecret
      ? "metered_secret_missing"
      : !base.ok
        ? "metered_api_base_missing"
        : auth.auth_ok !== true
          ? equal
            ? "production_secret_invalid_equals_credential"
            : "production_secret_invalid"
          : equal
            ? "auth_ok_but_secret_equals_credential_harmless"
            : "auth_ok",
    note:
      "Fingerprints only. Compare api_secret.sha12 to Cursor agent key. Never treat Cursor VM probe as Production proof."
  };
}

/**
 * Resolve Metered API origin from explicit env or TURN URL hostname.
 * Never invents an app name. Only accepts explicit base or *.metered.live host.
 */
function resolveMeteredApiBase(env = process.env) {
  const explicit =
    envStr(env, "HAVKAR_TURN_API_BASE") || envStr(env, "HAVKAR_METERED_API_BASE");
  if (explicit) {
    try {
      const u = new URL(explicit.includes("://") ? explicit : `https://${explicit}`);
      if (u.protocol !== "https:") {
        return { ok: false, error: "metered_api_base_https_required" };
      }
      return { ok: true, base: `${u.protocol}//${u.host}` };
    } catch (_e) {
      return { ok: false, error: "metered_api_base_invalid" };
    }
  }

  const appName = envStr(env, "HAVKAR_METERED_APP_NAME");
  if (appName) {
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(appName)) {
      return { ok: false, error: "metered_app_name_invalid" };
    }
    return { ok: true, base: `https://${appName}.metered.live` };
  }

  const turnUrl = envStr(env, "HAVKAR_TURN_URL");
  const parsed = parseTurnUrl(turnUrl);
  if (parsed && parsed.host) {
    const host = String(parsed.host).toLowerCase();
    const m = host.match(/^([a-z0-9-]+)\.metered\.live$/i);
    if (m) {
      return { ok: true, base: `https://${m[1]}.metered.live` };
    }
  }

  return {
    ok: false,
    error: "metered_api_base_missing",
    note:
      "Set Preview-only HAVKAR_TURN_API_BASE=https://<appname>.metered.live (from Metered Dashboard → Developers). Do not invent the app name."
  };
}

function ephemeralMintAvailable(env = process.env) {
  if (meteredSecretPresent(env)) {
    const base = resolveMeteredApiBase(env);
    if (!base.ok) {
      return {
        ok: false,
        mode: "metered_api_incomplete",
        error: base.error,
        note: base.note
      };
    }
    return { ok: true, mode: "metered_api", api_base_ready: true };
  }
  if (envStr(env, "HAVKAR_TURN_AUTH_MODE").toLowerCase() === "hmac") {
    return { ok: true, mode: "hmac" };
  }
  return {
    ok: false,
    mode: "none",
    error: "ephemeral_turn_required",
    note:
      "Permanent HAVKAR_TURN_USERNAME/CREDENTIAL stay server-only. Bind HAVKAR_TURN_API_SECRET (Metered Dashboard secretKey) plus resolvable API base, or set HAVKAR_TURN_AUTH_MODE=hmac."
  };
}

function parseTurnUrl(turnUrl) {
  const raw = String(turnUrl || "").trim();
  if (!raw) return null;
  // Support comma-separated ICE url lists — use the first turn:/turns: entry.
  const first = raw
    .split(",")
    .map((s) => s.trim())
    .find((s) => /^turns?:/i.test(s) || (!s.includes("://") && s.length > 0)) || raw;
  const normalized = first.includes("://") ? first : `turn://${first.replace(/^turns?:/i, "")}`;
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch (_e) {
    return null;
  }
  const host = parsed.hostname;
  const port = Number(parsed.port || 3478);
  const proto = (parsed.protocol || "turn:").replace(":", "").toLowerCase();
  return { host, port, proto, href: first };
}

function mintHmacCredentials(env = process.env, ttlSec = DEFAULT_TTL_SEC) {
  const turnUrl = envStr(env, "HAVKAR_TURN_URL");
  const secret = envStr(env, "HAVKAR_TURN_CREDENTIAL");
  if (!turnUrl || !secret) {
    return { ok: false, error: "turn_hmac_secret_missing" };
  }
  const ttl = clampTtl(ttlSec);
  const expiry = Math.floor(Date.now() / 1000) + ttl;
  const username = `${expiry}:havkar`;
  const credential = crypto
    .createHmac("sha1", secret)
    .update(username)
    .digest("base64");
  return {
    ok: true,
    mode: "hmac",
    expires_in_sec: ttl,
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      {
        urls: turnUrl.split(",").map((s) => s.trim()).filter(Boolean),
        username,
        credential
      }
    ]
  };
}

function sanitizeIceServers(servers) {
  if (!Array.isArray(servers)) return null;
  const out = [];
  for (const entry of servers) {
    if (!entry || typeof entry !== "object") continue;
    const urls = entry.urls || entry.urls;
    if (!urls) continue;
    const item = { urls };
    if (entry.username) item.username = String(entry.username);
    if (entry.credential) item.credential = String(entry.credential);
    // Never forward credential-scoped apiKey or account secretKey to clients via iceServers.
    out.push(item);
  }
  return out.length ? out : null;
}

async function fetchMeteredIceServers(apiBase, credentialApiKey) {
  const endpoint = `${apiBase.replace(/\/$/, "")}/api/v1/turn/credentials?apiKey=${encodeURIComponent(
    credentialApiKey
  )}`;
  let res;
  try {
    res = await fetch(endpoint, { method: "GET" });
  } catch (_err) {
    return { ok: false, error: "metered_ice_network_failed" };
  }
  if (!res.ok) {
    return { ok: false, error: "metered_ice_http_failed", status: res.status };
  }
  const body = await res.json().catch(() => null);
  const iceServers = sanitizeIceServers(body);
  if (!iceServers) {
    return { ok: false, error: "metered_ice_incomplete" };
  }
  return { ok: true, iceServers };
}

/** Stable slot labels — reuse/rotate; never unique-per-call (Metered anti-pattern). */
const METERED_SLOT_LABELS = Object.freeze([
  PREVIEW_SLOT_LABEL,
  PROD_SLOT_LABEL,
  "havkar-preview-slot", // legacy
  "havkar-preview",
  "havkar-slot-a",
  "havkar-slot-b"
]);

function resolveSlotLabel(env = process.env, options = {}) {
  if (options.label) return normalizeMeteredLabel(options.label, PREVIEW_SLOT_LABEL);
  const explicit = envStr(env, "HAVKAR_TURN_CREDENTIAL_LABEL");
  if (explicit) return normalizeMeteredLabel(explicit, PREVIEW_SLOT_LABEL);
  const isProd =
    String(env.VERCEL_ENV || "").toLowerCase() === "production" ||
    String(env.NODE_ENV || "").toLowerCase() === "production";
  return isProd ? PROD_SLOT_LABEL : PREVIEW_SLOT_LABEL;
}

function normalizeMeteredLabel(raw, fallback = "havkar-preview-slot") {
  const label = String(raw || fallback)
    .trim()
    .slice(0, 64);
  return label || fallback;
}

function shouldRetryMeteredMint(status) {
  const code = Number(status);
  return code === 403 || code === 409 || code === 429 || code === 400;
}

async function deleteMeteredCredentialsByLabel(env, label) {
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  const base = resolveMeteredApiBase(env);
  if (!secret || !base.ok || !label) {
    return { ok: false, deleted: 0, error: "metered_delete_label_unavailable" };
  }
  const endpoint = `${base.base}/api/v2/turn/credential/by_label?secretKey=${encodeURIComponent(
    secret
  )}&label=${encodeURIComponent(String(label).slice(0, 99))}`;
  let res;
  try {
    res = await fetch(endpoint, { method: "DELETE" });
  } catch (_err) {
    return { ok: false, deleted: 0, error: "metered_delete_label_network_failed" };
  }
  if (!res.ok) {
    return { ok: false, deleted: 0, error: "metered_delete_label_http_failed", status: res.status };
  }
  const body = await res.json().catch(() => null);
  const deleted = body && Number(body.deleted);
  return {
    ok: true,
    deleted: Number.isFinite(deleted) ? deleted : 0,
    status: res.status
  };
}

/**
 * List Metered credentials (detailed, in-process). Passwords/apiKeys stay server-side only.
 * Free-plan list may be unavailable (listed_ok=false) — that is NOT the same as 0 credentials.
 */
async function listMeteredCredentialsDetailed(env = process.env, options = {}) {
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  const base = resolveMeteredApiBase(env);
  if (!secret || !base.ok) {
    return {
      ok: false,
      credentials: [],
      usernames: [],
      error: "metered_list_unavailable",
      status: null,
      active_count: 0,
      expired_count: 0
    };
  }
  const credentials = [];
  let page = 1;
  let listStatus = null;
  const includeAll = options.all !== false;
  const labelFilter = options.label ? normalizeMeteredLabel(options.label, "") : "";
  for (let guard = 0; guard < 10; guard += 1) {
    let endpoint = `${base.base}/api/v2/turn/credentials?secretKey=${encodeURIComponent(
      secret
    )}&page=${page}`;
    if (includeAll) endpoint += "&all=true";
    if (labelFilter) endpoint += `&label=${encodeURIComponent(labelFilter)}`;
    let res;
    try {
      res = await fetch(endpoint, { method: "GET" });
    } catch (_err) {
      return {
        ok: false,
        credentials,
        usernames: credentials.map((c) => c.username),
        error: "metered_list_network_failed",
        status: null,
        active_count: credentials.filter((c) => !c.expired).length,
        expired_count: credentials.filter((c) => c.expired).length
      };
    }
    listStatus = res.status;
    if (!res.ok) {
      return {
        ok: false,
        credentials,
        usernames: credentials.map((c) => c.username),
        error: "metered_list_http_failed",
        status: res.status,
        active_count: credentials.filter((c) => !c.expired).length,
        expired_count: credentials.filter((c) => c.expired).length,
        note:
          res.status === 400
            ? "List API may be unavailable on free plan — 0 listed ≠ 0 active credentials."
            : null
      };
    }
    const body = await res.json().catch(() => null);
    const rows = body && Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
    for (const row of rows) {
      if (!row) continue;
      const u = row.username || row.userName;
      if (!u) continue;
      credentials.push({
        username: String(u),
        label: row.label ? String(row.label) : null,
        expired: row.expired === true,
        expiryInSeconds:
          row.expiryInSeconds != null ? Number(row.expiryInSeconds) : null,
        has_api_key: Boolean(row.apiKey),
        // Keep apiKey/password only in-process for reuse — never export publicly.
        _apiKey: row.apiKey ? String(row.apiKey) : null,
        _password: row.password ? String(row.password) : null
      });
    }
    const totalPages =
      body && body.pagination && Number(body.pagination.total_pages) > 0
        ? Number(body.pagination.total_pages)
        : 1;
    if (page >= totalPages || rows.length === 0) break;
    page += 1;
  }
  const active = credentials.filter((c) => !c.expired);
  return {
    ok: true,
    credentials,
    usernames: [...new Set(credentials.map((c) => c.username))],
    count: credentials.length,
    active_count: active.length,
    expired_count: credentials.length - active.length,
    status: listStatus
  };
}

async function listMeteredCredentialUsernames(env = process.env) {
  const detailed = await listMeteredCredentialsDetailed(env, { all: true });
  return {
    ok: detailed.ok === true,
    usernames: detailed.usernames || [],
    count: detailed.count || 0,
    status: detailed.status || null,
    error: detailed.error || null,
    active_count: detailed.active_count || 0
  };
}

/**
 * Metered payment/usage-charges (for Owner $30 pending investigation).
 * Never returns card numbers — only type/status/total/date/description.
 */
async function fetchMeteredUsageCharges(env = process.env, options = {}) {
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  const base = resolveMeteredApiBase(env);
  if (!secret || !base.ok) {
    return { ok: false, error: "metered_charges_unavailable", charges: [] };
  }
  const end = options.endDate || new Date().toISOString().slice(0, 10);
  const startDate = new Date();
  startDate.setUTCDate(startDate.getUTCDate() - (Number(options.days) > 0 ? Number(options.days) : 90));
  const start = options.startDate || startDate.toISOString().slice(0, 10);
  const endpoint = `${base.base}/api/v2/payment/usage-charges?secretKey=${encodeURIComponent(
    secret
  )}&startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(end)}`;
  let res;
  try {
    res = await fetch(endpoint, { method: "GET" });
  } catch (_err) {
    return { ok: false, error: "metered_charges_network_failed", charges: [] };
  }
  if (!res.ok) {
    return {
      ok: false,
      error: "metered_charges_http_failed",
      status: res.status,
      charges: [],
      note:
        res.status === 400
          ? "Usage-charges API unavailable for this plan/account — cannot verify $30 pending from API."
          : null
    };
  }
  const body = await res.json().catch(() => null);
  const rows = body && Array.isArray(body.data) ? body.data : [];
  const charges = rows.map((row) => ({
    date: row && row.date ? String(row.date) : null,
    type: row && row.type ? String(row.type) : null,
    description: row && row.description ? String(row.description).slice(0, 160) : null,
    total_usd: row && row.total != null ? Number(row.total) : null,
    status: row && row.status ? String(row.status) : null,
    planName: row && row.planName ? String(row.planName) : null,
    paymentMethod: row && row.paymentMethod ? String(row.paymentMethod) : null,
    usage: row && row.usage != null ? Number(row.usage) : null,
    unit: row && row.unit ? String(row.unit) : null
  }));
  const pending = charges.filter((c) => String(c.status || "").toLowerCase() === "pending");
  const pending_total_usd = pending.reduce(
    (sum, c) => sum + (Number.isFinite(c.total_usd) ? c.total_usd : 0),
    0
  );
  return {
    ok: true,
    charges,
    pending_count: pending.length,
    pending_total_usd,
    start_date: start,
    end_date: end
  };
}

async function fetchUsageGate(env = process.env) {
  const usage = await fetchMeteredUsage(env);
  if (!usage.ok) {
    return { ok: false, allow_mint: true, usage, reason: "usage_unknown" };
  }
  const used = Number(usage.usage_in_gb);
  const nearCap = Number.isFinite(used) && used >= CAP_SOFT_LIMIT_GB;
  return {
    ok: true,
    allow_mint: !nearCap,
    near_cap: nearCap,
    usage,
    reason: nearCap ? "cap_soft_limit" : null
  };
}

/**
 * Free-plan safe cleanup: retire known HAVKAR slot labels, then delete listed usernames.
 * Never prints secrets/usernames to API clients — only counts.
 */
async function cleanupMeteredSlotLabels(env = process.env, extraLabels = []) {
  const labels = [
    ...METERED_SLOT_LABELS,
    ...extraLabels.map((s) => normalizeMeteredLabel(s, "")).filter(Boolean)
  ];
  const unique = [...new Set(labels)];
  let deletedTotal = 0;
  const results = [];
  for (const label of unique) {
    const r = await deleteMeteredCredentialsByLabel(env, label);
    deletedTotal += r.deleted || 0;
    results.push({ label, ok: r.ok === true, deleted: r.deleted || 0, status: r.status || null });
  }

  // Unique-per-call labels from older builds are invisible to delete-by-label.
  // Free-plan list may be unavailable or return a false-empty set — best-effort.
  const listed = await listMeteredCredentialUsernames(env);
  let listedDeleted = 0;
  if (listed.ok && listed.usernames.length) {
    for (const username of listed.usernames) {
      const del = await deleteMeteredCredential(env, username);
      if (del.ok) {
        listedDeleted += 1;
        deletedTotal += 1;
      }
    }
  }

  // Free-plan single-slot: dashboard static credential often fills the only slot and
  // does not appear in the list API. Retire HAVKAR_TURN_USERNAME so ephemeral mint can proceed.
  let staticDeleted = false;
  const staticUser = envStr(env, "HAVKAR_TURN_USERNAME");
  if (staticUser) {
    const delStatic = await deleteMeteredCredential(env, staticUser);
    if (delStatic.ok) {
      staticDeleted = true;
      deletedTotal += 1;
    }
  }

  return {
    ok: true,
    deleted: deletedTotal,
    listed_ok: listed.ok === true,
    listed_count: listed.count || listed.usernames.length || 0,
    listed_http_status: listed.status || null,
    listed_deleted: listedDeleted,
    static_username_deleted: staticDeleted,
    results
  };
}

async function postMeteredCredential(env, base, secret, ttl, label) {
  const endpoint = `${base.base}/api/v1/turn/credential?secretKey=${encodeURIComponent(secret)}`;
  let res;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expiryInSeconds: ttl,
        label
      })
    });
  } catch (_err) {
    return { ok: false, error: "metered_mint_network_failed" };
  }

  if (!res.ok) {
    // Classify Metered error message into a safe code — never echo raw body/secrets.
    const rawText = await res.text().catch(() => "");
    let messageCode = "unknown";
    try {
      const j = rawText ? JSON.parse(rawText) : null;
      const msg = String((j && (j.message || j.error || j.msg)) || rawText || "")
        .toLowerCase()
        .slice(0, 240);
      if (msg.includes("maximum credential") || msg.includes("credential limit")) {
        messageCode = "max_credentials";
      } else if (msg.includes("upgrade")) {
        messageCode = "upgrade_required";
      } else if (msg.includes("not subscribed")) {
        messageCode = "not_subscribed";
      } else if (msg.includes("invalid") || msg.includes("expiry")) {
        messageCode = "invalid_request";
      } else if (msg.includes("unauthorized") || msg.includes("forbidden")) {
        messageCode = "auth_rejected";
      } else if (msg.trim()) {
        messageCode = "other";
      }
    } catch (_e) {
      messageCode = "unparseable";
    }
    return {
      ok: false,
      error: "metered_mint_http_failed",
      status: res.status,
      message_code: messageCode
    };
  }

  const body = await res.json().catch(() => null);
  const username = body && (body.username || body.userName);
  const password = body && (body.password || body.credential);
  const credentialApiKey = body && body.apiKey;
  const expiresIn =
    body && Number(body.expiryInSeconds) > 0 ? Number(body.expiryInSeconds) : ttl;

  if (!username || !password) {
    return { ok: false, error: "metered_mint_incomplete", status: res.status };
  }

  let iceServers = null;
  if (credentialApiKey) {
    const ice = await fetchMeteredIceServers(base.base, credentialApiKey);
    if (ice.ok) iceServers = ice.iceServers;
  }

  if (!iceServers) {
    const turnUrl = envStr(env, "HAVKAR_TURN_URL");
    if (!turnUrl) {
      return { ok: false, error: "metered_ice_urls_missing" };
    }
    iceServers = [
      { urls: "stun:stun.l.google.com:19302" },
      {
        urls: turnUrl.split(",").map((s) => s.trim()).filter(Boolean),
        username: String(username),
        credential: String(password)
      }
    ];
  }

  // Ensure permanent static username is never present in returned ICE.
  const permanentUser = envStr(env, "HAVKAR_TURN_USERNAME");
  if (permanentUser) {
    for (const entry of iceServers) {
      if (entry && entry.username && String(entry.username) === permanentUser) {
        return {
          ok: false,
          error: "metered_mint_returned_permanent_username",
          permanent_credentials_exposed: false
        };
      }
    }
  }

  return {
    ok: true,
    mode: "metered_api",
    expires_in_sec: expiresIn,
    propagation_hint_sec: METERED_PROPAGATION_HINT_SEC,
    label,
    // Internal-only fields for server probe/cleanup — strip before client responses.
    _metered_username: String(username),
    _metered_password: String(password),
    _metered_api_key: credentialApiKey ? String(credentialApiKey) : null,
    _metered_api_key_present: Boolean(credentialApiKey),
    iceServers
  };
}

/**
 * Create expiring Metered TURN credential via official REST API.
 * Uses Dashboard secretKey (HAVKAR_TURN_API_SECRET) — never the static TURN password.
 * On free-plan credential-cap HTTP failures, retires known HAVKAR slot labels and retries once.
 */
/**
 * Authenticate HAVKAR_TURN_API_SECRET against Metered with a real HTTP call.
 * Never prints or returns the secret. Used to avoid false-positive equality
 * when Owner pasted the same Dashboard secretKey into HAVKAR_TURN_CREDENTIAL.
 */
async function probeMeteredSecretAuth(env = process.env, secretOverride = null) {
  const secret =
    secretOverride ||
    envStr(env, "HAVKAR_TURN_API_SECRET") ||
    envStr(env, "HAVKAR_METERED_SECRET_KEY");
  if (!secret) {
    return { ok: false, error: "metered_secret_missing", auth_ok: false };
  }
  const base = resolveMeteredApiBase(env);
  if (!base.ok) {
    return {
      ok: false,
      error: base.error || "metered_api_base_missing",
      auth_ok: false,
      note: base.note || null
    };
  }
  const endpoint = `${base.base}/api/v1/turn/current_usage?secretKey=${encodeURIComponent(
    secret
  )}`;
  let res;
  try {
    res = await fetch(endpoint, { method: "GET" });
  } catch (_err) {
    return { ok: false, error: "metered_auth_probe_network_failed", auth_ok: false };
  }
  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      error: "metered_auth_probe_rejected",
      auth_ok: false,
      status: res.status
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      error: "metered_auth_probe_http_failed",
      auth_ok: false,
      status: res.status
    };
  }
  return { ok: true, auth_ok: true, status: res.status };
}

async function mintMeteredCredentials(env = process.env, ttlSec = DEFAULT_TTL_SEC, options = {}) {
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  if (!secret) {
    return { ok: false, error: "metered_secret_missing" };
  }
  // Guard: static TURN password must not be reused as API secretKey.
  // Equality alone is NOT enough — Production often has the same Dashboard
  // secretKey copied into HAVKAR_TURN_CREDENTIAL (false positive). Probe Metered.
  const staticCred = envStr(env, "HAVKAR_TURN_CREDENTIAL");
  if (staticCred && staticCred === secret) {
    const auth = await probeMeteredSecretAuth(env, secret);
    if (!auth.auth_ok) {
      return {
        ok: false,
        error: "metered_secret_looks_like_turn_password",
        auth_probe_status: auth.status || null,
        auth_probe_error: auth.error || null,
        note:
          "HAVKAR_TURN_API_SECRET equals HAVKAR_TURN_CREDENTIAL and Metered auth failed. Set HAVKAR_TURN_API_SECRET to Metered Dashboard → Developers → Secret Key (not the TURN password). Optionally clear or set HAVKAR_TURN_CREDENTIAL to the static TURN password only."
      };
    }
    // Secret authenticates — treat as valid Dashboard key despite equality.
  }

  const base = resolveMeteredApiBase(env);
  if (!base.ok) {
    return { ok: false, error: base.error, note: base.note };
  }

  const ttl = clampTtl(ttlSec);
  const label = resolveSlotLabel(env, options);

  let minted = await postMeteredCredential(env, base, secret, ttl, label);
  if (
    !minted.ok &&
    minted.error === "metered_mint_http_failed" &&
    shouldRetryMeteredMint(minted.status) &&
    options.skip_slot_cleanup !== true
  ) {
    const firstStatus = minted.status;
    const firstMessageCode = minted.message_code || null;
    const cleanup = await cleanupMeteredSlotLabels(env, [label]);
    minted = await postMeteredCredential(env, base, secret, ttl, label);
    minted.slot_cleanup_deleted = cleanup.deleted;
    minted.slot_cleanup_retried = true;
    minted.listed_ok = cleanup.listed_ok === true;
    minted.listed_count = cleanup.listed_count || 0;
    minted.listed_deleted = cleanup.listed_deleted || 0;
    minted.listed_http_status = cleanup.listed_http_status || null;
    minted.static_username_deleted = cleanup.static_username_deleted === true;
    minted.first_status = firstStatus;
    minted.first_message_code = firstMessageCode;
    if (!minted.message_code) minted.message_code = firstMessageCode;
    if (!minted.ok && minted.status == null) {
      minted.status = firstStatus;
    }
  }
  return minted;
}

// Process-local warm-slot cache — reuse within TTL; avoid mint-per-call (Metered anti-pattern).
let ephemeralIceCache = null;

function clearEphemeralIceCache() {
  ephemeralIceCache = null;
}

function cacheFromMint(minted, now = Date.now(), meta = {}) {
  const expiresIn = Number(minted.expires_in_sec) || SLOT_TTL_SEC;
  ephemeralIceCache = {
    mode: minted.mode || "metered_api",
    iceServers: minted.iceServers,
    expires_at_ms: now + expiresIn * 1000,
    minted_at_ms: now,
    propagation_hint_sec: minted.propagation_hint_sec || METERED_PROPAGATION_HINT_SEC,
    label: minted.label || meta.label || null,
    _metered_username: minted._metered_username,
    _metered_password: minted._metered_password,
    _metered_api_key: minted._metered_api_key || null,
    source: meta.source || "mint"
  };
  return ephemeralIceCache;
}

function publicWarmResult(cache, now = Date.now(), extras = {}) {
  return {
    ok: true,
    mode: cache.mode || "metered_api",
    expires_in_sec: Math.max(1, Math.floor((cache.expires_at_ms - now) / 1000)),
    propagation_hint_sec: cache.propagation_hint_sec || METERED_PROPAGATION_HINT_SEC,
    iceServers: cache.iceServers,
    label: cache.label || null,
    permanent_credentials_exposed: false,
    _metered_username: cache._metered_username,
    _metered_password: cache._metered_password,
    ...extras
  };
}

/**
 * Ensure one warm Metered credential exists for the environment slot.
 * Official pattern: 48h lifetime, rotate every 24h, reuse across calls, never mint at join.
 */
async function ensureWarmMeteredSlot(env = process.env, options = {}) {
  const now = Date.now();
  const slotLabel = resolveSlotLabel(env, options);
  // Reuse while >60s remain (call setup). Rotation uses SLOT_ROTATE_AFTER_SEC separately.
  const minRemainingMs =
    Number(options.min_remaining_ms) > 0 ? Number(options.min_remaining_ms) : 60_000;
  const rotateAfterMs = SLOT_ROTATE_AFTER_SEC * 1000;

  if (
    options.bypass_cache !== true &&
    ephemeralIceCache &&
    ephemeralIceCache.label === slotLabel &&
    ephemeralIceCache.expires_at_ms > now + minRemainingMs &&
    Array.isArray(ephemeralIceCache.iceServers) &&
    ephemeralIceCache.iceServers.length
  ) {
    const ageMs = now - (ephemeralIceCache.minted_at_ms || 0);
    const needsRotate =
      options.force_rotate === true ||
      (ageMs >= rotateAfterMs && ephemeralIceCache.expires_at_ms - now > minRemainingMs);
    if (!needsRotate) {
      return publicWarmResult(ephemeralIceCache, now, {
        cache_hit: true,
        warm: true,
        rotated: false,
        source: ephemeralIceCache.source || "cache"
      });
    }
    // Fall through to mint a replacement while old still valid (rotation).
  }

  const gate = await fetchUsageGate(env);
  if (gate.near_cap && options.allow_over_cap !== true) {
    // Prefer any still-valid cache over minting past soft cap.
    if (
      ephemeralIceCache &&
      ephemeralIceCache.expires_at_ms > now + 60_000 &&
      Array.isArray(ephemeralIceCache.iceServers) &&
      ephemeralIceCache.iceServers.length
    ) {
      return publicWarmResult(ephemeralIceCache, now, {
        cache_hit: true,
        warm: true,
        rotated: false,
        near_cap: true,
        cap_soft_limit_gb: CAP_SOFT_LIMIT_GB,
        usage_in_gb: gate.usage && gate.usage.usage_in_gb,
        source: "cache_near_cap",
        note: "Near 0.5 GB soft cap — reusing warm credential; no new mint."
      });
    }
    return {
      ok: false,
      error: "metered_cap_soft_limit",
      near_cap: true,
      cap_soft_limit_gb: CAP_SOFT_LIMIT_GB,
      usage_in_gb: gate.usage && gate.usage.usage_in_gb,
      permanent_credentials_exposed: false,
      note:
        "Metered usage >= soft cap (0.45 GB of 0.5 GB). Refusing new credential mint to protect free-plan quota."
    };
  }

  // Try reuse from Metered list (when free-plan list works) before minting a duplicate.
  if (options.skip_list_reuse !== true) {
    const listed = await listMeteredCredentialsDetailed(env, {
      all: false,
      label: slotLabel
    });
    if (listed.ok && listed.active_count > 0) {
      const active = (listed.credentials || []).find((c) => !c.expired && c._apiKey);
      if (active && active._apiKey) {
        const base = resolveMeteredApiBase(env);
        if (base.ok) {
          const ice = await fetchMeteredIceServers(base.base, active._apiKey);
          if (ice.ok && ice.iceServers) {
            const expiresIn =
              active.expiryInSeconds != null && Number.isFinite(Number(active.expiryInSeconds))
                ? Math.max(MIN_TTL_SEC, Math.min(Number(active.expiryInSeconds), MAX_TTL_SEC))
                : SLOT_TTL_SEC;
            const reused = {
              ok: true,
              mode: "metered_api",
              expires_in_sec: expiresIn,
              propagation_hint_sec: 0,
              label: slotLabel,
              iceServers: ice.iceServers,
              _metered_username: active.username,
              _metered_password: active._password || null,
              _metered_api_key: active._apiKey
            };
            cacheFromMint(reused, now, { label: slotLabel, source: "list_reuse" });
            return publicWarmResult(ephemeralIceCache, now, {
              cache_hit: false,
              warm: true,
              rotated: false,
              source: "list_reuse",
              listed_active_count: listed.active_count
            });
          }
        }
      }
    }
  }

  const mintTtl =
    options.ttlSec != null || options.ttl != null
      ? clampTtl(options.ttlSec != null ? options.ttlSec : options.ttl)
      : SLOT_TTL_SEC;
  const previousUsername =
    ephemeralIceCache && ephemeralIceCache.label === slotLabel
      ? ephemeralIceCache._metered_username
      : null;

  const minted = await mintMeteredCredentials(env, mintTtl, {
    ...options,
    label: slotLabel,
    // On rotation, skip aggressive slot wipe of the warm label unless mint fails.
    skip_slot_cleanup: options.force_rotate === true ? false : options.skip_slot_cleanup
  });
  if (!minted.ok) {
    // Last resort: reuse any process cache still valid briefly.
    if (
      ephemeralIceCache &&
      ephemeralIceCache.expires_at_ms > now + 15_000 &&
      Array.isArray(ephemeralIceCache.iceServers) &&
      ephemeralIceCache.iceServers.length
    ) {
      return publicWarmResult(ephemeralIceCache, now, {
        cache_hit: true,
        warm: true,
        rotated: false,
        mint_failed: true,
        mint_error: minted.error,
        source: "cache_after_mint_fail",
        note: "Mint failed; serving still-valid warm cache."
      });
    }
    return {
      ...minted,
      permanent_credentials_exposed: false,
      warm: false
    };
  }

  cacheFromMint(minted, now, { label: slotLabel, source: "mint" });

  // After successful rotation mint, delete previous username (not the new one).
  let rotatedDeleted = false;
  if (
    previousUsername &&
    minted._metered_username &&
    previousUsername !== minted._metered_username
  ) {
    try {
      const del = await deleteMeteredCredential(env, previousUsername);
      rotatedDeleted = del.ok === true;
    } catch (_e) {
      rotatedDeleted = false;
    }
  }

  return publicWarmResult(ephemeralIceCache, now, {
    cache_hit: false,
    warm: true,
    rotated: Boolean(previousUsername),
    rotated_deleted_previous: rotatedDeleted,
    source: "mint",
    slot_cleanup_retried: minted.slot_cleanup_retried === true,
    slot_cleanup_deleted: minted.slot_cleanup_deleted || 0,
    mint_http_status: minted.status || null
  });
}

/**
 * Build ICE servers for an authorized client session.
 * Metered mode uses warm 48h slots (reuse/cache) — never mint-per-call.
 * Never returns permanent HAVKAR_TURN_USERNAME / HAVKAR_TURN_CREDENTIAL.
 */
async function issueEphemeralIceServers(env = process.env, ttlSec = DEFAULT_TTL_SEC, options = {}) {
  const availability = ephemeralMintAvailable(env);
  if (!availability.ok) {
    const stunOk =
      String(env.HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY || "")
        .trim()
        .toLowerCase() === "true";
    if (stunOk || options.allow_stun_only === true) {
      return {
        ok: true,
        mode: "stun_only_free",
        expires_in_sec: clampTtl(ttlSec),
        propagation_hint_sec: 0,
        iceServers: FREE_PUBLIC_STUN_SERVERS.slice(),
        permanent_credentials_exposed: false,
        note:
          "EUR-0 public STUN only. Direct peer connection when NAT allows; relay/TURN not included."
      };
    }
    return {
      ok: false,
      error: availability.error,
      note: availability.note,
      permanent_credentials_exposed: false
    };
  }
  if (availability.mode === "metered_api") {
    // Ignore short client ttl for Metered warm slots — use official 48h pool unless force_short_ttl.
    const warmOpts = { ...options };
    if (options.force_short_ttl === true) {
      warmOpts.ttlSec = ttlSec;
    }
    return ensureWarmMeteredSlot(env, warmOpts);
  }
  return mintHmacCredentials(env, ttlSec);
}

/**
 * Owner-safe Metered + credential status (no secrets).
 * Explicitly documents what the API cannot show.
 */
async function getMeteredOwnerDiagnostics(env = process.env, options = {}) {
  const base = resolveMeteredApiBase(env);
  const secretPresent = meteredSecretPresent(env);
  const slotLabel = resolveSlotLabel(env, options);
  const usage = await fetchMeteredUsage(env);
  const listed = secretPresent && base.ok
    ? await listMeteredCredentialsDetailed(env, { all: true })
    : { ok: false, error: "list_skipped", active_count: 0, expired_count: 0, count: 0 };
  const charges =
    options.include_charges === true
      ? await fetchMeteredUsageCharges(env, { days: options.charge_days || 90 })
      : null;

  const cache = ephemeralIceCache;
  const now = Date.now();
  const cacheValid =
    cache &&
    Array.isArray(cache.iceServers) &&
    cache.iceServers.length &&
    cache.expires_at_ms > now;

  const apiCannotShow = [
    "Browser WebRTC ICE candidate pairs / selected candidate type (direct vs relay) — client getStats only",
    "Per-call bytes through Metered relay — Metered current_usage is account-level GB, not per-session",
    "Dashboard 'Active Credentials' live count when List API returns HTTP 400 (free-plan limitation)",
    "Card brand / full payment method for pending charges — API may omit or redact",
    "Whether a pending $30 is auto-recharge vs manual invoice without Dashboard confirmation"
  ];

  const nearCap =
    usage.ok &&
    Number.isFinite(Number(usage.usage_in_gb)) &&
    Number(usage.usage_in_gb) >= CAP_SOFT_LIMIT_GB;

  return {
    ok: true,
    metered_secret_configured: secretPresent,
    api_base_ok: base.ok === true,
    api_base_error: base.ok ? null : base.error || null,
    slot_label: slotLabel,
    preview_slot_label: PREVIEW_SLOT_LABEL,
    prod_slot_label: PROD_SLOT_LABEL,
    vercel_env: envStr(env, "VERCEL_ENV") || null,
    usage: usage.ok
      ? {
          quota_in_gb: usage.quota_in_gb,
          usage_in_gb: usage.usage_in_gb,
          overage_in_gb: usage.overage_in_gb,
          hard_cap_likely: usage.hard_cap_likely === true,
          soft_cap_gb: CAP_SOFT_LIMIT_GB,
          near_cap: nearCap,
          cap_warning: nearCap
            ? `Usage ${usage.usage_in_gb} GB >= soft cap ${CAP_SOFT_LIMIT_GB} GB (hard free-plan 0.5 GB)`
            : null
        }
      : { error: usage.error || "usage_unavailable", status: usage.status || null },
    credentials: {
      list_ok: listed.ok === true,
      list_error: listed.ok ? null : listed.error || null,
      list_http_status: listed.status || null,
      list_note: listed.note || null,
      listed_total: listed.count || 0,
      listed_active: listed.active_count || 0,
      listed_expired: listed.expired_count || 0,
      // Critical: free-plan list failure must not be reported as "0 active credentials".
      zero_active_is_authoritative:
        listed.ok === true && listed.active_count === 0,
      explanation_if_dashboard_shows_zero:
        "If selfcheck previously deleted credentials after mint, dashboard Active can read 0 even while mint works. Warm-slot path retains 48h credentials and does not delete on selfcheck by default."
    },
    warm_cache: {
      present: Boolean(cache),
      valid: Boolean(cacheValid),
      label: cache && cache.label ? cache.label : null,
      source: cache && cache.source ? cache.source : null,
      expires_in_sec: cacheValid
        ? Math.max(1, Math.floor((cache.expires_at_ms - now) / 1000))
        : null,
      age_sec:
        cache && cache.minted_at_ms
          ? Math.max(0, Math.floor((now - cache.minted_at_ms) / 1000))
          : null,
      rotate_after_sec: SLOT_ROTATE_AFTER_SEC,
      slot_ttl_sec: SLOT_TTL_SEC
    },
    usage_charges: charges
      ? {
          ok: charges.ok === true,
          error: charges.ok ? null : charges.error || null,
          note: charges.note || null,
          pending_count: charges.pending_count || 0,
          pending_total_usd: charges.pending_total_usd || 0,
          charge_count: Array.isArray(charges.charges) ? charges.charges.length : 0,
          // Strip to Owner-safe fields already sanitized in fetchMeteredUsageCharges
          recent: (charges.charges || []).slice(0, 12)
        }
      : { skipped: true, note: "Pass include_charges=true to probe payment/usage-charges." },
    api_cannot_show: apiCannotShow,
    policy: {
      slot_ttl_sec: SLOT_TTL_SEC,
      rotate_after_sec: SLOT_ROTATE_AFTER_SEC,
      cap_soft_limit_gb: CAP_SOFT_LIMIT_GB,
      selfcheck_deletes_by_default: false,
      mint_per_call: false
    }
  };
}

function publicIceMintResult(minted) {
  if (!minted || !minted.ok) {
    return {
      ok: false,
      error: (minted && minted.error) || "ephemeral_turn_required",
      note: minted && minted.note,
      permanent_credentials_exposed: false
    };
  }
  return {
    ok: true,
    mode: minted.mode,
    expires_in_sec: minted.expires_in_sec,
    propagation_hint_sec: minted.propagation_hint_sec || null,
    iceServers: minted.iceServers
  };
}

async function fetchMeteredUsage(env = process.env) {
  if (!meteredSecretPresent(env)) {
    return { ok: false, error: "metered_secret_missing" };
  }
  const base = resolveMeteredApiBase(env);
  if (!base.ok) return { ok: false, error: base.error, note: base.note };
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  const endpoint = `${base.base}/api/v1/turn/current_usage?secretKey=${encodeURIComponent(secret)}`;
  let res;
  try {
    res = await fetch(endpoint, { method: "GET" });
  } catch (_err) {
    return { ok: false, error: "metered_usage_network_failed" };
  }
  if (!res.ok) {
    return { ok: false, error: "metered_usage_http_failed", status: res.status };
  }
  const body = await res.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return { ok: false, error: "metered_usage_incomplete" };
  }
  const quota = Number(body.quotaInGB);
  const usage = Number(body.usageInGB);
  const overage = Number(body.overageInGB);
  return {
    ok: true,
    quota_in_gb: Number.isFinite(quota) ? quota : null,
    usage_in_gb: Number.isFinite(usage) ? usage : null,
    overage_in_gb: Number.isFinite(overage) ? overage : null,
    // Free plan is hard-capped at 0.5 GB per Metered pricing docs; do not invent plan name.
    hard_cap_likely: Number.isFinite(quota) && quota > 0 && quota <= 0.5
  };
}

async function deleteMeteredCredential(env, username) {
  if (!username) return { ok: false, error: "username_required" };
  const base = resolveMeteredApiBase(env);
  if (!base.ok) return { ok: false, error: base.error };
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  if (!secret) return { ok: false, error: "metered_secret_missing" };
  // Official Metered Delete: DELETE .../credential?secretKey= with JSON body { username }
  const endpoint = `${base.base}/api/v1/turn/credential?secretKey=${encodeURIComponent(secret)}`;
  let res;
  try {
    res = await fetch(endpoint, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: String(username) })
    });
  } catch (_err) {
    return { ok: false, error: "metered_delete_network_failed" };
  }
  return { ok: res.ok, status: res.status };
}

function buildStunMessage(type, attrs = Buffer.alloc(0)) {
  const txn = crypto.randomBytes(12);
  const header = Buffer.alloc(20);
  header.writeUInt16BE(type, 0);
  header.writeUInt16BE(attrs.length, 2);
  header.writeUInt32BE(0x2112a442, 4);
  txn.copy(header, 8);
  return { packet: Buffer.concat([header, attrs]), txn };
}

function readAttr(buf, typeWanted) {
  let offset = 20;
  while (offset + 4 <= buf.length) {
    const type = buf.readUInt16BE(offset);
    const len = buf.readUInt16BE(offset + 2);
    const value = buf.slice(offset + 4, offset + 4 + len);
    if (type === typeWanted) return value;
    offset += 4 + len;
    if (len % 4 !== 0) offset += 4 - (len % 4);
  }
  return null;
}

function udpExchange(host, port, packet, timeoutMs = 2500) {
  const expectTxn = packet.length >= 20 ? packet.subarray(8, 20) : null;
  return new Promise((resolve) => {
    const socket = dgram.createSocket("udp4");
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      try {
        socket.close();
      } catch (_e) {}
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, error: "udp_timeout" }), timeoutMs);
    socket.on("message", (msg) => {
      if (!msg || msg.length < 20) return;
      if (expectTxn && !msg.subarray(8, 20).equals(expectTxn)) return;
      clearTimeout(timer);
      finish({ ok: true, msg });
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      finish({ ok: false, error: "udp_error", detail: String(err && err.message) });
    });
    socket.send(packet, port, host, (err) => {
      if (err) {
        clearTimeout(timer);
        finish({ ok: false, error: "udp_send_failed", detail: String(err.message) });
      }
    });
  });
}

/** STUN/TURN over TCP (no extra framing per RFC 6062). */
function tcpExchange(host, port, packet, timeoutMs = 4000) {
  const expectTxn = packet.length >= 20 ? packet.subarray(8, 20) : null;
  return new Promise((resolve) => {
    let done = false;
    let buf = Buffer.alloc(0);
    const socket = net.connect({ host, port });
    const finish = (result) => {
      if (done) return;
      done = true;
      try {
        socket.destroy();
      } catch (_e) {}
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, error: "tcp_timeout" }), timeoutMs);
    socket.on("connect", () => {
      socket.write(packet);
    });
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 20) {
        const len = buf.readUInt16BE(2);
        const total = 20 + len;
        if (buf.length < total) return;
        const msg = buf.subarray(0, total);
        buf = buf.subarray(total);
        if (expectTxn && !msg.subarray(8, 20).equals(expectTxn)) continue;
        clearTimeout(timer);
        finish({ ok: true, msg });
        return;
      }
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      finish({ ok: false, error: "tcp_error", detail: String(err && err.message) });
    });
  });
}

function longTermKey(username, realm, password) {
  return crypto
    .createHash("md5")
    .update(`${username}:${realm}:${password}`)
    .digest();
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Append MESSAGE-INTEGRITY (+ optional FINGERPRINT) per RFC 5389 §15.4 / §15.5.
 *
 * miStyle:
 * - "rfc" (default): HMAC over header+attrs through MI *header* only (exclude 20-byte value)
 * - "zeros": HMAC over full message including 20 zero MI value bytes (some TURN stacks)
 */
function addMessageIntegrity(
  msgWithoutMi,
  key,
  { fingerprint = true, miStyle = "rfc" } = {}
) {
  const miHeader = Buffer.alloc(4);
  miHeader.writeUInt16BE(0x0008, 0); // MESSAGE-INTEGRITY
  miHeader.writeUInt16BE(20, 2);
  const miPlaceholder = Buffer.alloc(20, 0);
  const withMi = Buffer.concat([msgWithoutMi, miHeader, miPlaceholder]);
  withMi.writeUInt16BE(withMi.length - 20, 2);
  let hmac;
  if (miStyle === "pre_mi") {
    // HMAC over bytes preceding MI entirely; length still includes MI (24).
    const pre = Buffer.from(msgWithoutMi);
    pre.writeUInt16BE(pre.length - 20 + 24, 2);
    hmac = crypto.createHmac("sha1", key).update(pre).digest();
  } else {
    const hmacInput =
      miStyle === "zeros" ? withMi : withMi.subarray(0, withMi.length - 20);
    hmac = crypto.createHmac("sha1", key).update(hmacInput).digest();
  }
  hmac.copy(withMi, withMi.length - 20);

  if (!fingerprint) return withMi;

  // FINGERPRINT: length includes FP; CRC covers message excluding FP attribute.
  const withFpLen = Buffer.from(withMi);
  withFpLen.writeUInt16BE(withFpLen.length - 20 + 8, 2);
  const crc = (crc32(withFpLen) ^ 0x5354554e) >>> 0;
  const fp = Buffer.alloc(8);
  fp.writeUInt16BE(0x8028, 0); // FINGERPRINT
  fp.writeUInt16BE(4, 2);
  fp.writeUInt32BE(crc, 4);
  return Buffer.concat([withFpLen, fp]);
}

function asAttrBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  return Buffer.from(String(value), "utf8");
}

function buildAllocateRequest({
  username,
  realm,
  nonce,
  key,
  fingerprint = true,
  miStyle = "rfc"
} = {}) {
  const attrs = [];
  const pushAttr = (type, value) => {
    const len = value.length;
    const header = Buffer.alloc(4);
    header.writeUInt16BE(type, 0);
    header.writeUInt16BE(len, 2);
    const pad = len % 4 === 0 ? 0 : 4 - (len % 4);
    attrs.push(header, value, Buffer.alloc(pad));
  };
  const transport = Buffer.alloc(4);
  transport[0] = 17; // UDP
  pushAttr(0x0019, transport); // REQUESTED-TRANSPORT
  if (username) pushAttr(0x0006, asAttrBuffer(username));
  // REALM is text; NONCE is opaque — never UTF-8 round-trip the nonce bytes.
  if (realm) pushAttr(0x0014, asAttrBuffer(realm));
  if (nonce) pushAttr(0x0015, asAttrBuffer(nonce));
  const body = Buffer.concat(attrs);
  const base = buildStunMessage(0x0003, body); // Allocate
  if (!key) return base.packet;
  return addMessageIntegrity(base.packet, key, { fingerprint, miStyle });
}

function pickTurnHostPort(iceServers, fallbackTurnUrl) {
  const candidates = [];
  const pushUrl = (u) => {
    if (!u || !/^turns?:/i.test(String(u))) return;
    const parsed = parseTurnUrl(String(u));
    if (parsed && parsed.host) candidates.push({ raw: String(u), parsed });
  };
  if (Array.isArray(iceServers)) {
    for (const entry of iceServers) {
      const urls = entry && entry.urls;
      const list = Array.isArray(urls) ? urls : urls ? [urls] : [];
      list.forEach(pushUrl);
    }
  }
  // Prefer plain UDP TURN (turn: host:80/3478) over TURNS/TCP for serverless UDP probe.
  const preferred =
    candidates.find(
      (c) =>
        c.parsed.proto === "turn" &&
        (c.parsed.port === 80 || c.parsed.port === 3478) &&
        !/transport=tcp/i.test(c.raw)
    ) ||
    candidates.find((c) => c.parsed.proto === "turn" && !/transport=tcp/i.test(c.raw)) ||
    candidates[0];
  if (preferred) return preferred.parsed;
  return parseTurnUrl(fallbackTurnUrl);
}

/**
 * TURN Allocate probe with explicit username/password (ephemeral or static).
 * Returns only boolean/status fields — never username/credential values.
 */
async function probeTurnAllocate({ turnUrl, username, password, iceServers } = {}) {
  const parsed = pickTurnHostPort(iceServers, turnUrl);
  if (!parsed || !parsed.host) {
    return {
      ok: false,
      auth_ok: false,
      relay_allocated: false,
      error: "turn_url_invalid"
    };
  }
  if (!username || !password) {
    return {
      ok: false,
      auth_ok: false,
      relay_allocated: false,
      error: "turn_credentials_missing"
    };
  }

  const exchangeFor = (channel) =>
    channel === "tcp"
      ? (host, port, packet, ms) => tcpExchange(host, port, packet, ms)
      : (host, port, packet, ms) => udpExchange(host, port, packet, ms);

  // Prefer UDP then TCP control channel. REQUESTED-TRANSPORT stays UDP (media).
  const channels = ["udp", "tcp"];
  // pre_mi proven against node-turn; rfc per RFC 8489 / Chromium.
  const miStyles = ["pre_mi", "rfc"];
  const fingerprintModes = [true, false];
  const keyModes = ["long_term", "short_term"];

  let lastStunError = null;
  let lastFingerprint = true;
  let lastKeyMode = "long_term";
  let lastMiStyle = "pre_mi";
  let lastChannel = "udp";
  let totalNonceRetries = 0;
  let challengeNonceLen = null;
  let challengeRealmLen = null;
  let challengeAttrTypes = null;
  let challengeResponseType = null;
  let sawChallenge = false;

  for (const channel of channels) {
    const exchange = exchangeFor(channel);
    const unauth = buildAllocateRequest({});
    const first = await exchange(parsed.host, parsed.port, unauth, 3500);
    if (!first.ok) {
      if (channel === "tcp") {
        break;
      }
      continue;
    }
    const msg = first.msg;
    challengeResponseType = msg.readUInt16BE(0);
    const realmBuf = readAttr(msg, 0x0014);
    const nonceBuf = readAttr(msg, 0x0015);
    if (!realmBuf || !nonceBuf) {
      continue;
    }
    sawChallenge = true;
    let realmBytes = Buffer.from(realmBuf);
    let nonceBytes = Buffer.from(nonceBuf);
    let realmForKey = realmBytes.toString("utf8");
    challengeNonceLen = nonceBytes.length;
    challengeRealmLen = realmBytes.length;
    challengeAttrTypes = listStunAttrTypes(msg);

    for (const keyMode of keyModes) {
      for (const miStyle of miStyles) {
        for (const fingerprint of fingerprintModes) {
          for (let attempt = 0; attempt < 2; attempt += 1) {
            const key =
              keyMode === "short_term"
                ? Buffer.from(String(password), "utf8")
                : longTermKey(username, realmForKey, password);
            const authedPacket = buildAllocateRequest({
              username,
              realm: realmBytes,
              nonce: nonceBytes,
              key,
              fingerprint,
              miStyle
            });
            const second = await exchange(parsed.host, parsed.port, authedPacket, 4000);
            if (!second.ok) {
              lastChannel = channel;
              break;
            }
            const msg2 = second.msg;
            const type2 = msg2.readUInt16BE(0);
            if (type2 === 0x0103) {
              const xorRelayed = readAttr(msg2, 0x0016);
              return {
                ok: true,
                auth_ok: true,
                relay_allocated: Boolean(xorRelayed && xorRelayed.length),
                host_checked: true,
                transport: channel,
                fingerprint_used: fingerprint,
                key_mode: keyMode,
                mi_style: miStyle,
                nonce_retries: totalNonceRetries + attempt,
                turn_host: parsed.host,
                turn_port: parsed.port,
                challenge_response_type: challengeResponseType
              };
            }
            const errCodeBuf = readAttr(msg2, 0x0009);
            let stunErrorClass = null;
            if (errCodeBuf && errCodeBuf.length >= 4) {
              stunErrorClass = (errCodeBuf[2] & 0x07) * 100 + errCodeBuf[3];
            }
            lastStunError = stunErrorClass;
            lastFingerprint = fingerprint;
            lastKeyMode = keyMode;
            lastMiStyle = miStyle;
            lastChannel = channel;
            const nextRealm = readAttr(msg2, 0x0014);
            const nextNonce = readAttr(msg2, 0x0015);
            if (
              (stunErrorClass === 438 || stunErrorClass === 401) &&
              nextNonce &&
              attempt < 1
            ) {
              if (nextRealm) {
                realmBytes = Buffer.from(nextRealm);
                realmForKey = realmBytes.toString("utf8");
              }
              nonceBytes = Buffer.from(nextNonce);
              totalNonceRetries += 1;
              continue;
            }
            break;
          }
        }
      }
    }
  }

  if (!sawChallenge) {
    return {
      ok: false,
      auth_ok: false,
      relay_allocated: false,
      error: "turn_unreachable",
      host_checked: true,
      turn_host: parsed.host,
      turn_port: parsed.port
    };
  }

  return {
    ok: false,
    auth_ok: false,
    relay_allocated: false,
    error: "turn_allocate_rejected",
    stun_error_code: lastStunError,
    host_checked: true,
    fingerprint_used: lastFingerprint,
    key_mode: lastKeyMode,
    mi_style: lastMiStyle,
    transport: lastChannel,
    nonce_retries: totalNonceRetries,
    turn_host: parsed.host,
    turn_port: parsed.port,
    challenge_nonce_len: challengeNonceLen,
    challenge_realm_len: challengeRealmLen,
    challenge_attr_types: challengeAttrTypes,
    challenge_response_type: challengeResponseType
  };
}

function listStunAttrTypes(buf) {
  const types = [];
  let offset = 20;
  while (offset + 4 <= buf.length) {
    const type = buf.readUInt16BE(offset);
    const len = buf.readUInt16BE(offset + 2);
    types.push(`0x${type.toString(16).padStart(4, "0")}`);
    offset += 4 + len;
    if (len % 4 !== 0) offset += 4 - (len % 4);
  }
  return types;
}

/** Test helper: RFC 5389 example long-term key + MI construction smoke. */
function stunMessageIntegritySelfTest() {
  const key = longTermKey("user", "realm", "pass");
  const expectedKey = Buffer.from("8493fbc53ba582fb4c044c456bdc40eb", "hex");
  if (!key.equals(expectedKey)) {
    return { ok: false, error: "rfc5389_key_mismatch" };
  }
  const packet = buildAllocateRequest({
    username: "user",
    realm: "realm",
    nonce: "nonce",
    key,
    fingerprint: true
  });
  if (!packet || packet.length < 44) {
    return { ok: false, error: "packet_too_short" };
  }
  // MESSAGE-INTEGRITY must be present; FINGERPRINT last.
  const mi = readAttr(packet, 0x0008);
  const fp = readAttr(packet, 0x8028);
  if (!mi || mi.length !== 20) return { ok: false, error: "mi_missing" };
  if (!fp || fp.length !== 4) return { ok: false, error: "fp_missing" };
  // Recompute MI without fingerprint and confirm match.
  const noFp = buildAllocateRequest({
    username: "user",
    realm: "realm",
    nonce: "nonce",
    key,
    fingerprint: false
  });
  // Same txn differs — only verify length/structure for noFp.
  const mi2 = readAttr(noFp, 0x0008);
  if (!mi2 || mi2.length !== 20) return { ok: false, error: "mi_nofp_missing" };
  return { ok: true, packet_len: packet.length, mi_ok: true, fp_ok: true };
}

/**
 * Server-side TURN probe using permanent env credentials.
 * Returns only boolean/status fields — never username/credential/values.
 */
async function probeTurnFromEnv(env = process.env) {
  // Permanent allocate probe needs the static triple — not Metered API secret alone.
  if (!permanentTurnConfigured(env)) {
    return {
      ok: false,
      turn_configured: false,
      permanent_turn_configured: false,
      auth_ok: false,
      relay_allocated: false,
      error: "turn_env_incomplete"
    };
  }
  const result = await probeTurnAllocate({
    turnUrl: envStr(env, "HAVKAR_TURN_URL"),
    username: envStr(env, "HAVKAR_TURN_USERNAME"),
    password: envStr(env, "HAVKAR_TURN_CREDENTIAL")
  });
  return {
    ...result,
    turn_configured: true,
    permanent_turn_configured: true
  };
}

// Preview-only in-memory retain for deferred allocate after Metered ~2 min propagation.
let retainedSelfcheckCred = null;

function clearRetainedSelfcheckCred() {
  retainedSelfcheckCred = null;
}

/**
 * Preview diagnostic: mint ephemeral via Metered, optionally allocate, then delete.
 * Never returns secrets/usernames/passwords/apiKeys.
 * If immediate allocate fails, credential may be retained in-process for a later retry
 * after official Metered propagation delay (call again with retry_retained=true).
 */
async function meteredEphemeralSelfcheck(env = process.env, options = {}) {
  const availability = ephemeralMintAvailable(env);
  if (!availability.ok || availability.mode !== "metered_api") {
    return {
      ok: false,
      mint_ok: false,
      auth_ok: false,
      relay_allocated: false,
      error: availability.error || "metered_api_unavailable",
      note: availability.note || null
    };
  }

  const permanentProbe = permanentTurnConfigured(env)
    ? await probeTurnFromEnv(env)
    : {
        ok: false,
        auth_ok: false,
        relay_allocated: false,
        error: "turn_env_incomplete"
      };

  const usageSnapshot = async () => {
    const usage = await fetchMeteredUsage(env);
    return {
      usage: usage.ok
        ? {
            quota_in_gb: usage.quota_in_gb,
            usage_in_gb: usage.usage_in_gb,
            overage_in_gb: usage.overage_in_gb,
            hard_cap_likely: usage.hard_cap_likely
          }
        : null,
      usage_error: usage.ok ? null : usage.error || null
    };
  };

  const now = Date.now();
  const wantRetry = options.retry_retained === true;
  let minted = null;
  let usedRetained = false;

  if (wantRetry && retainedSelfcheckCred) {
    const ageSec = Math.floor((now - retainedSelfcheckCred.created_at_ms) / 1000);
    if (ageSec >= METERED_PROPAGATION_HINT_SEC) {
      minted = retainedSelfcheckCred;
      usedRetained = true;
    } else {
      const usage = await usageSnapshot();
      return {
        ok: false,
        mint_ok: true,
        retained_ready: false,
        retained_age_sec: ageSec,
        propagation_hint_sec: METERED_PROPAGATION_HINT_SEC,
        auth_ok: false,
        relay_allocated: false,
        error: "propagation_wait",
        permanent_probe: {
          auth_ok: permanentProbe.auth_ok === true,
          relay_allocated: permanentProbe.relay_allocated === true,
          error: permanentProbe.error || null
        },
        ...usage,
        note: `Retained credential age ${ageSec}s < ${METERED_PROPAGATION_HINT_SEC}s; retry after propagation.`
      };
    }
  }

  if (!minted) {
    // Prefer warm-slot issue (48h reuse) — do NOT clear warm cache or mint disposable 900s creds.
    // Root cause of dashboard "active credentials = 0": previous selfcheck deleted after mint.
    const warm = await ensureWarmMeteredSlot(env, {
      label: resolveSlotLabel(env, options),
      bypass_cache: options.bypass_cache === true,
      force_short_ttl: options.force_short_ttl === true,
      ttlSec: options.force_short_ttl === true ? clampTtl(options.ttlSec || 900) : undefined
    });
    if (!warm.ok) {
      const usage = await usageSnapshot();
      return {
        ok: false,
        mint_ok: false,
        auth_ok: false,
        relay_allocated: false,
        error: warm.error,
        status: warm.status || warm.mint_http_status || null,
        mint_http_status: warm.mint_http_status || warm.status || null,
        message_code: warm.message_code || null,
        slot_cleanup_retried: warm.slot_cleanup_retried === true,
        slot_cleanup_deleted: warm.slot_cleanup_deleted || 0,
        near_cap: warm.near_cap === true,
        permanent_probe: {
          auth_ok: permanentProbe.auth_ok === true,
          relay_allocated: permanentProbe.relay_allocated === true,
          error: permanentProbe.error || null
        },
        ...usage
      };
    }
    minted = {
      ...warm,
      created_at_ms: now
    };
    // Keep process retain aligned with warm cache for deferred allocate retries.
    retainedSelfcheckCred = {
      _metered_username: warm._metered_username,
      _metered_password: warm._metered_password,
      iceServers: warm.iceServers,
      expires_in_sec: warm.expires_in_sec,
      created_at_ms: now,
      label: warm.label || null
    };
  }

  let allocate = {
    ok: false,
    auth_ok: false,
    relay_allocated: false,
    error: "allocate_skipped"
  };
  if (options.allocate !== false) {
    const waitSec = Number(options.wait_propagation_sec);
    const shouldWait =
      !usedRetained &&
      (options.wait_propagation === true ||
        (Number.isFinite(waitSec) && waitSec > 0));
    if (shouldWait) {
      const delayMs =
        Math.max(
          5,
          Math.min(
            Number.isFinite(waitSec) && waitSec > 0
              ? Math.floor(waitSec)
              : METERED_PROPAGATION_HINT_SEC,
            150
          )
        ) * 1000;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    allocate = await probeTurnAllocate({
      turnUrl: envStr(env, "HAVKAR_TURN_URL"),
      username: minted._metered_username,
      password: minted._metered_password,
      iceServers: minted.iceServers
    });
  }

  // CRITICAL: do NOT delete warm credentials after selfcheck (that caused Active=0).
  // Only delete when Owner explicitly requests cleanup/delete_after.
  const wantDelete =
    options.delete_after === true ||
    options.cleanup === true ||
    options.delete_credential === true;
  let deleted = { ok: false, skipped: true };
  let retained = true;
  if (wantDelete && minted._metered_username) {
    deleted = await deleteMeteredCredential(env, minted._metered_username);
    clearRetainedSelfcheckCred();
    if (deleted.ok) {
      clearEphemeralIceCache();
      retained = false;
    }
  } else {
    retainedSelfcheckCred = {
      _metered_username: minted._metered_username,
      _metered_password: minted._metered_password,
      iceServers: minted.iceServers,
      expires_in_sec: minted.expires_in_sec,
      created_at_ms: minted.created_at_ms || now,
      label: minted.label || null
    };
    retained = true;
    deleted = { ok: false, skipped: true, retained: true };
  }

  const usage = await usageSnapshot();
  const listed = await listMeteredCredentialUsernames(env);
  const diagnosis = classifyStun438({
    allocate,
    permanentProbe,
    waitedPropagation: Boolean(
      options.wait_propagation === true || Number(options.wait_propagation_sec) > 0
    ),
    usedRetained
  });
  return {
    ok: minted.ok !== false,
    mint_ok: true,
    warm: minted.warm === true || minted.cache_hit === true,
    cache_hit: minted.cache_hit === true,
    source: minted.source || null,
    label: minted.label || null,
    used_retained_credential: usedRetained,
    expires_in_sec: minted.expires_in_sec,
    propagation_hint_sec: METERED_PROPAGATION_HINT_SEC,
    ice_server_count: Array.isArray(minted.iceServers) ? minted.iceServers.length : 0,
    auth_ok: allocate.auth_ok === true,
    relay_allocated: allocate.relay_allocated === true,
    allocate_error: allocate.ok ? null : allocate.error || null,
    stun_error_code: allocate.stun_error_code || null,
    fingerprint_used: allocate.fingerprint_used ?? null,
    key_mode: allocate.key_mode || null,
    mi_style: allocate.mi_style || null,
    transport: allocate.transport || null,
    turn_host: allocate.turn_host || null,
    turn_port: allocate.turn_port || null,
    challenge_nonce_len: allocate.challenge_nonce_len ?? null,
    challenge_realm_len: allocate.challenge_realm_len ?? null,
    challenge_attr_types: allocate.challenge_attr_types || null,
    challenge_response_type: allocate.challenge_response_type ?? null,
    nonce_retries: allocate.nonce_retries ?? null,
    credential_deleted: deleted.ok === true,
    credential_delete_skipped: deleted.skipped === true,
    credential_retained_for_retry: retained,
    listed_ok: listed.ok === true,
    listed_count: listed.count || 0,
    listed_active_count: listed.active_count || 0,
    listed_http_status: listed.status || null,
    listed_error: listed.ok ? null : listed.error || null,
    permanent_probe: {
      auth_ok: permanentProbe.auth_ok === true,
      relay_allocated: permanentProbe.relay_allocated === true,
      error: permanentProbe.error || null,
      stun_error_code: permanentProbe.stun_error_code || null,
      nonce_retries: permanentProbe.nonce_retries ?? null,
      fingerprint_used: permanentProbe.fingerprint_used ?? null,
      key_mode: permanentProbe.key_mode || null,
      turn_host: permanentProbe.turn_host || null,
      turn_port: permanentProbe.turn_port || null
    },
    stun_438_diagnosis: diagnosis,
    ...usage,
    note: wantDelete
      ? deleted.ok
        ? "Selfcheck deleted credential because delete_after/cleanup was explicitly requested."
        : "Selfcheck requested delete but Metered delete failed."
      : allocate.ok
        ? "Warm Metered credential verified; credential RETAINED (not deleted) so dashboard Active stays non-zero."
        : retained
          ? "Warm credential retained. STUN 438 from serverless Allocate is non-definitive — confirm with browser WebRTC relay gather. Active credentials are kept (selfcheck no longer deletes by default)."
          : "Metered mint succeeded; allocate did not succeed. Credential retained."
  };
}

/**
 * Classify STUN 438 from TURN long-term auth exchanges (RFC 8489 / 8656).
 * Does not treat serverless 438 alone as definitive Metered outage.
 */
function classifyStun438({ allocate, permanentProbe, waitedPropagation, usedRetained }) {
  const code = allocate && allocate.stun_error_code;
  const challengeType = allocate && allocate.challenge_response_type;
  const sawChallenge =
    challengeType === 0x0113 ||
    (Array.isArray(allocate && allocate.challenge_attr_types) &&
      allocate.challenge_attr_types.includes("0x0015") &&
      allocate.challenge_attr_types.includes("0x0014"));
  const hostReachable = Boolean(
    (allocate && allocate.turn_host) || (permanentProbe && permanentProbe.turn_host)
  );
  const both438 =
    code === 438 &&
    permanentProbe &&
    permanentProbe.stun_error_code === 438;

  if (allocate && allocate.relay_allocated === true) {
    return {
      code: "allocate_ok",
      stale_nonce: false,
      auth_challenge_seen: true,
      vercel_udp_unreachable: false,
      client_incapable: false,
      definitive_metered_outage: false,
      summary:
        "Authenticated Allocate succeeded; STUN 438 is not the current failure mode."
    };
  }

  if (!hostReachable && allocate && allocate.error === "turn_unreachable") {
    return {
      code: "network_unreachable",
      stale_nonce: false,
      auth_challenge_seen: false,
      vercel_udp_unreachable: true,
      client_incapable: false,
      definitive_metered_outage: false,
      summary:
        "No TURN challenge received — possible Vercel egress/network block to TURN host."
    };
  }

  if (sawChallenge && code === 438) {
    return {
      code: "auth_challenge_then_438",
      stale_nonce: true,
      // RFC: 438 means server rejected the nonce as stale. Immediate 438 after a
      // fresh challenge nonce (with MI retries) often means auth mismatch or
      // credential not yet accepted — not a multi-minute TTL expiry alone.
      auth_challenge_seen: true,
      vercel_udp_unreachable: false,
      client_incapable: false,
      definitive_metered_outage: false,
      waited_propagation: Boolean(waitedPropagation || usedRetained),
      permanent_also_438: Boolean(both438),
      summary: both438
        ? "Unauthenticated Allocate got REALM+NONCE (challenge OK — path not blocked). Authenticated Allocate returned 438 for ephemeral and permanent credentials across MI/TCP retries. Per RFC 8489, 438 is Stale Nonce; repeated 438 after echoing the new nonce indicates credential/realm acceptance or server policy — not Vercel UDP blackhole. Confirm with browser WebRTC iceTransportPolicy=relay before declaring Metered down."
        : "Challenge received then authenticated Allocate returned 438. Treat as stale-nonce/auth path; verify with browser relay gather."
    };
  }

  if (code === 401) {
    return {
      code: "unauthorized_401",
      stale_nonce: false,
      auth_challenge_seen: Boolean(sawChallenge),
      vercel_udp_unreachable: false,
      client_incapable: false,
      definitive_metered_outage: false,
      summary:
        "STUN 401 Unauthorized after challenge — credential/MI mismatch more likely than stale nonce."
    };
  }

  return {
    code: "inconclusive",
    stale_nonce: code === 438,
    auth_challenge_seen: Boolean(sawChallenge),
    vercel_udp_unreachable: false,
    client_incapable: false,
    definitive_metered_outage: false,
    summary:
      "Allocate did not succeed; insufficient signal to blame Metered outage. Run browser WebRTC relay probe."
  };
}

// Simple process-local rate limit (best-effort on serverless).
const rateBuckets = new Map();
function allowRate(key, windowMs, maxCount) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const fresh = bucket.filter((t) => now - t < windowMs);
  if (fresh.length >= maxCount) {
    rateBuckets.set(key, fresh);
    return false;
  }
  fresh.push(now);
  rateBuckets.set(key, fresh);
  return true;
}

module.exports = {
  turnConfigured,
  permanentTurnConfigured,
  secretFingerprint,
  getRuntimeTurnEnvFingerprint,
  ephemeralMintAvailable,
  issueEphemeralIceServers,
  ensureWarmMeteredSlot,
  getMeteredOwnerDiagnostics,
  publicIceMintResult,
  mintHmacCredentials,
  mintMeteredCredentials,
  probeMeteredSecretAuth,
  cleanupMeteredSlotLabels,
  deleteMeteredCredentialsByLabel,
  listMeteredCredentialUsernames,
  listMeteredCredentialsDetailed,
  fetchMeteredUsageCharges,
  fetchUsageGate,
  clearEphemeralIceCache,
  resolveMeteredApiBase,
  resolveSlotLabel,
  fetchMeteredUsage,
  meteredEphemeralSelfcheck,
  probeTurnFromEnv,
  probeTurnAllocate,
  parseTurnUrl,
  allowRate,
  clampTtl,
  stunMessageIntegritySelfTest,
  classifyStun438,
  longTermKey,
  buildAllocateRequest,
  DEFAULT_TTL_SEC,
  SLOT_TTL_SEC,
  SLOT_ROTATE_AFTER_SEC,
  CAP_SOFT_LIMIT_GB,
  METERED_PROPAGATION_HINT_SEC,
  METERED_SLOT_LABELS,
  PROD_SLOT_LABEL,
  PREVIEW_SLOT_LABEL,
  FREE_PUBLIC_STUN_SERVERS
};
