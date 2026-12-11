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

const DEFAULT_TTL_SEC = 3600;
const MIN_TTL_SEC = 300;
const MAX_TTL_SEC = 7200;
const METERED_PROPAGATION_HINT_SEC = 120;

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

function turnConfigured(env = process.env) {
  return Boolean(
    envStr(env, "HAVKAR_TURN_URL") &&
      envStr(env, "HAVKAR_TURN_USERNAME") &&
      envStr(env, "HAVKAR_TURN_CREDENTIAL")
  );
}

function meteredSecretPresent(env = process.env) {
  return Boolean(
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY")
  );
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

/** Fixed Preview slot labels — avoid unique-per-call labels that exhaust free-plan credential caps. */
const METERED_SLOT_LABELS = Object.freeze([
  "havkar-preview-slot",
  "havkar-preview",
  "havkar-slot-a",
  "havkar-slot-b"
]);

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
 * List Metered credentials (usernames only kept in-process). Never returns secrets to callers.
 */
async function listMeteredCredentialUsernames(env = process.env) {
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  const base = resolveMeteredApiBase(env);
  if (!secret || !base.ok) {
    return { ok: false, usernames: [], error: "metered_list_unavailable", status: null };
  }
  const usernames = [];
  let page = 1;
  let listStatus = null;
  for (let guard = 0; guard < 10; guard += 1) {
    const endpoint = `${base.base}/api/v2/turn/credentials?secretKey=${encodeURIComponent(
      secret
    )}&all=true&page=${page}`;
    let res;
    try {
      res = await fetch(endpoint, { method: "GET" });
    } catch (_err) {
      return { ok: false, usernames, error: "metered_list_network_failed", status: null };
    }
    listStatus = res.status;
    if (!res.ok) {
      return {
        ok: false,
        usernames,
        error: "metered_list_http_failed",
        status: res.status
      };
    }
    const body = await res.json().catch(() => null);
    const rows = body && Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
    for (const row of rows) {
      const u = row && (row.username || row.userName);
      if (u) usernames.push(String(u));
    }
    const totalPages =
      body && body.pagination && Number(body.pagination.total_pages) > 0
        ? Number(body.pagination.total_pages)
        : 1;
    if (page >= totalPages || rows.length === 0) break;
    page += 1;
  }
  return {
    ok: true,
    usernames: [...new Set(usernames)],
    count: usernames.length,
    status: listStatus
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
    _metered_api_key_present: Boolean(credentialApiKey),
    iceServers
  };
}

/**
 * Create expiring Metered TURN credential via official REST API.
 * Uses Dashboard secretKey (HAVKAR_TURN_API_SECRET) — never the static TURN password.
 * On free-plan credential-cap HTTP failures, retires known HAVKAR slot labels and retries once.
 */
async function mintMeteredCredentials(env = process.env, ttlSec = DEFAULT_TTL_SEC, options = {}) {
  const secret =
    envStr(env, "HAVKAR_TURN_API_SECRET") || envStr(env, "HAVKAR_METERED_SECRET_KEY");
  if (!secret) {
    return { ok: false, error: "metered_secret_missing" };
  }
  // Guard: static TURN password must not be reused as API secretKey.
  const staticCred = envStr(env, "HAVKAR_TURN_CREDENTIAL");
  if (staticCred && staticCred === secret) {
    return {
      ok: false,
      error: "metered_secret_looks_like_turn_password",
      note:
        "HAVKAR_TURN_API_SECRET must be Metered Dashboard → Developers → Secret Key, not HAVKAR_TURN_CREDENTIAL."
    };
  }

  const base = resolveMeteredApiBase(env);
  if (!base.ok) {
    return { ok: false, error: base.error, note: base.note };
  }

  const ttl = clampTtl(ttlSec);
  const label = normalizeMeteredLabel(
    options.label || envStr(env, "HAVKAR_TURN_CREDENTIAL_LABEL") || "havkar-preview-slot"
  );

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

// Process-local ephemeral ICE cache — reuse within TTL to avoid exhausting Metered free credential slots.
let ephemeralIceCache = null;

function clearEphemeralIceCache() {
  ephemeralIceCache = null;
}

/**
 * Build short-lived ICE servers for an authorized client session.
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
    const now = Date.now();
    const minRemainingMs = 60_000;
    if (
      options.bypass_cache !== true &&
      ephemeralIceCache &&
      ephemeralIceCache.expires_at_ms > now + minRemainingMs &&
      Array.isArray(ephemeralIceCache.iceServers) &&
      ephemeralIceCache.iceServers.length
    ) {
      return {
        ok: true,
        mode: ephemeralIceCache.mode || "metered_api",
        expires_in_sec: Math.max(
          1,
          Math.floor((ephemeralIceCache.expires_at_ms - now) / 1000)
        ),
        propagation_hint_sec: ephemeralIceCache.propagation_hint_sec || METERED_PROPAGATION_HINT_SEC,
        iceServers: ephemeralIceCache.iceServers,
        cache_hit: true,
        _metered_username: ephemeralIceCache._metered_username,
        _metered_password: ephemeralIceCache._metered_password
      };
    }

    // Prefer a stable slot label so cleanup/retry can free the free-plan credential cap.
    const slotLabel = normalizeMeteredLabel(
      options.label || envStr(env, "HAVKAR_TURN_CREDENTIAL_LABEL") || "havkar-preview-slot"
    );
    const minted = await mintMeteredCredentials(env, ttlSec, {
      ...options,
      label: slotLabel
    });
    if (!minted.ok) {
      return {
        ...minted,
        permanent_credentials_exposed: false
      };
    }
    const expiresIn = Number(minted.expires_in_sec) || clampTtl(ttlSec);
    ephemeralIceCache = {
      mode: minted.mode,
      iceServers: minted.iceServers,
      expires_at_ms: now + expiresIn * 1000,
      propagation_hint_sec: minted.propagation_hint_sec,
      _metered_username: minted._metered_username,
      _metered_password: minted._metered_password
    };
    return {
      ok: true,
      mode: minted.mode,
      expires_in_sec: expiresIn,
      propagation_hint_sec: minted.propagation_hint_sec,
      iceServers: minted.iceServers,
      cache_hit: false,
      slot_cleanup_retried: minted.slot_cleanup_retried === true,
      slot_cleanup_deleted: minted.slot_cleanup_deleted || 0,
      mint_http_status: minted.status || null,
      // keep internal fields for optional server-side allocate probe
      _metered_username: minted._metered_username,
      _metered_password: minted._metered_password
    };
  }
  return mintHmacCredentials(env, ttlSec);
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
  if (!turnConfigured(env)) {
    return {
      ok: false,
      turn_configured: false,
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
    turn_configured: true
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

  const permanentProbe = turnConfigured(env)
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
    // Drop stale retain before minting a new one.
    if (retainedSelfcheckCred) {
      try {
        await deleteMeteredCredential(env, retainedSelfcheckCred._metered_username);
      } catch (_e) {}
      clearRetainedSelfcheckCred();
    }
    const ttl = clampTtl(options.ttlSec || 900);
    clearEphemeralIceCache();
    const fresh = await mintMeteredCredentials(env, ttl, {
      label: "havkar-preview-slot"
    });
    if (!fresh.ok) {
      const usage = await usageSnapshot();
      return {
        ok: false,
        mint_ok: false,
        auth_ok: false,
        relay_allocated: false,
        error: fresh.error,
        status: fresh.status || null,
        mint_http_status: fresh.status || null,
        message_code: fresh.message_code || null,
        slot_cleanup_retried: fresh.slot_cleanup_retried === true,
        slot_cleanup_deleted: fresh.slot_cleanup_deleted || 0,
        listed_ok: fresh.listed_ok === true,
        listed_count: fresh.listed_count || 0,
        listed_deleted: fresh.listed_deleted || 0,
        listed_http_status: fresh.listed_http_status || null,
        static_username_deleted: fresh.static_username_deleted === true,
        permanent_probe: {
          auth_ok: permanentProbe.auth_ok === true,
          relay_allocated: permanentProbe.relay_allocated === true,
          error: permanentProbe.error || null
        },
        ...usage
      };
    }
    minted = {
      ...fresh,
      created_at_ms: now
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

  let deleted = { ok: false };
  let retained = false;
  if (allocate.ok || options.allocate === false) {
    deleted = await deleteMeteredCredential(env, minted._metered_username);
    clearRetainedSelfcheckCred();
  } else {
    // Keep for deferred allocate after Metered propagation (Preview in-process only).
    retainedSelfcheckCred = {
      _metered_username: minted._metered_username,
      _metered_password: minted._metered_password,
      iceServers: minted.iceServers,
      expires_in_sec: minted.expires_in_sec,
      created_at_ms: minted.created_at_ms || now
    };
    retained = true;
    deleted = { ok: false, retained: true };
  }

  const usage = await usageSnapshot();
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
    credential_retained_for_retry: retained,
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
    note: allocate.ok
      ? "Metered mint + TURN allocate succeeded; ephemeral credential deleted after probe."
      : retained
        ? "Metered mint succeeded; allocate deferred. Wait ~2 minutes then call selfcheck with retry_retained=true. STUN 438 from serverless Allocate is not a final Metered outage verdict — confirm with browser WebRTC relay gather."
        : "Metered mint succeeded; allocate did not succeed. Confirm with browser WebRTC relay gather before treating as service failure."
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
  ephemeralMintAvailable,
  issueEphemeralIceServers,
  publicIceMintResult,
  mintHmacCredentials,
  mintMeteredCredentials,
  cleanupMeteredSlotLabels,
  deleteMeteredCredentialsByLabel,
  listMeteredCredentialUsernames,
  clearEphemeralIceCache,
  resolveMeteredApiBase,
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
  METERED_PROPAGATION_HINT_SEC,
  METERED_SLOT_LABELS,
  FREE_PUBLIC_STUN_SERVERS
};
