/*
 * Chat / call Web Push after confirmed persistence or outgoing ring.
 * Preview Messenger Dual-Inbox Auth is Staging — validate JWT against Staging,
 * never against Production service_role (that caused 401 invalid_session).
 * Web Push uses VAPID env keys when present.
 * FCM: prefer HTTP v1 (service account). Legacy FCM_SERVER_KEY is deprecated.
 * APNs/CallKit/PushKit require native iOS secrets not present in this repo.
 * Never claims delivery when permission denied or tokens missing.
 * Never bypasses auth. Never invents E2EE.
 */

const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const {
  formatCallPreview,
  isCallPayload
} = require("./havkar-messenger-call-preview.cjs");

const PRIMARY_OWNER_USER_ID = "9b34b0bb-271a-49ee-aeb7-a9d28be06a06";

function env(name) {
  return String(process.env[name] || "").trim();
}

function missingPushSecrets() {
  const missing = [];
  if (!env("HAVKAR_VAPID_PUBLIC_KEY") || !env("HAVKAR_VAPID_PRIVATE_KEY")) {
    missing.push({
      name: "HAVKAR_VAPID_PUBLIC_KEY + HAVKAR_VAPID_PRIVATE_KEY",
      where:
        "Generate with `npx web-push generate-vapid-keys` and set in Vercel Production/Preview env. Subject optional: HAVKAR_VAPID_SUBJECT."
    });
  }
  if (!fcmHttpV1Configured()) {
    missing.push({
      name: "HAVKAR_FCM_SERVICE_ACCOUNT_JSON (+ HAVKAR_FCM_PROJECT_ID if not inside JSON)",
      where:
        "Firebase Console → Project settings → Service accounts → Generate new private key. Store JSON in Vercel env (server-only). Also add android/app/google-services.json from the same Firebase Android app (do not commit private keys)."
    });
  }
  if (!env("HAVKAR_APNS_KEY_P8") || !env("HAVKAR_APNS_KEY_ID") || !env("HAVKAR_APNS_TEAM_ID") || !env("HAVKAR_APNS_BUNDLE_ID")) {
    missing.push({
      name: "HAVKAR_APNS_KEY_P8, HAVKAR_APNS_KEY_ID, HAVKAR_APNS_TEAM_ID, HAVKAR_APNS_BUNDLE_ID",
      where:
        "Vercel → Project → Settings → Environment Variables (Production + Preview). Values from Apple Developer → Certificates, Identifiers & Profiles → Keys → create/download APNs Auth Key (.p8). Same .p8 sends alert AND VoIP (topic {BUNDLE_ID}.voip); no separate VoIP certificate. Also set optional HAVKAR_APNS_PRODUCTION=1 for api.push.apple.com (default sandbox)."
    });
  }
  return missing;
}

function fcmServiceAccount() {
  const raw =
    env("HAVKAR_FCM_SERVICE_ACCOUNT_JSON") ||
    env("FIREBASE_SERVICE_ACCOUNT_JSON") ||
    env("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.client_email || !parsed.private_key) return null;
    return parsed;
  } catch (_e) {
    return null;
  }
}

function fcmProjectId() {
  const fromEnv = env("HAVKAR_FCM_PROJECT_ID") || env("FIREBASE_PROJECT_ID");
  if (fromEnv) return fromEnv;
  const sa = fcmServiceAccount();
  return sa && sa.project_id ? String(sa.project_id) : "";
}

function fcmHttpV1Configured() {
  return Boolean(fcmServiceAccount() && fcmProjectId());
}

function fcmLegacyConfigured() {
  return Boolean(env("FCM_SERVER_KEY") || env("HAVKAR_FCM_SERVER_KEY"));
}

let cachedFcmAccess = { token: "", exp: 0 };

async function getFcmAccessToken() {
  const sa = fcmServiceAccount();
  if (!sa) return { ok: false, reason: "fcm_v1_not_configured" };
  const now = Math.floor(Date.now() / 1000);
  if (cachedFcmAccess.token && cachedFcmAccess.exp > now + 60) {
    return { ok: true, token: cachedFcmAccess.token };
  }
  const header = b64url(Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = b64url(
    Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600
      })
    )
  );
  const unsigned = header + "." + claim;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const sig = b64url(signer.sign(sa.private_key));
  const assertion = unsigned + "." + sig;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body:
      "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" +
      encodeURIComponent(assertion)
  });
  if (!res.ok) {
    return { ok: false, reason: "fcm_oauth_http_" + res.status };
  }
  const body = await res.json().catch(function () {
    return null;
  });
  if (!body || !body.access_token) {
    return { ok: false, reason: "fcm_oauth_no_token" };
  }
  cachedFcmAccess = {
    token: String(body.access_token),
    exp: now + Number(body.expires_in || 3600)
  };
  return { ok: true, token: cachedFcmAccess.token };
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function bearer(req) {
  const h = String((req.headers && req.headers.authorization) || "");
  if (!h.toLowerCase().startsWith("bearer ")) return "";
  return h.slice(7).trim();
}

function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

/** Public publishable keys (same as havkar-supabase-config.js). Not secrets. */
const STAGING_URL_DEFAULT = "https://keglioewbkgdabsizvys.supabase.co";
const STAGING_PUBLISHABLE_DEFAULT =
  "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";
const PRODUCTION_URL_DEFAULT = "https://gispovnciifgikvgpzck.supabase.co";
const PRODUCTION_PUBLISHABLE_DEFAULT =
  "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";

/**
 * Preview Dual-Inbox uses Staging Auth/DB in the browser.
 * Align server Auth + data with Staging on Preview; Production hosts stay Production.
 * Never pair a Production service_role key with the Staging URL.
 */
function resolveNotifySupabase(envObj = process.env) {
  const preview =
    String(envObj.VERCEL_ENV || "").trim().toLowerCase() === "preview";
  if (preview) {
    const configuredUrl = env("HAVKAR_STAGING_SUPABASE_URL");
    const url =
      (configuredUrl && !configuredUrl.includes("gispovnciifgikvgpzck")
        ? configuredUrl
        : "") ||
      (env("SUPABASE_URL").includes("keglioewbkgdabsizvys")
        ? env("SUPABASE_URL")
        : "") ||
      STAGING_URL_DEFAULT;
    const publishable =
      env("HAVKAR_STAGING_PUBLISHABLE_KEY") || STAGING_PUBLISHABLE_DEFAULT;
    const service = env("HAVKAR_STAGING_SERVICE_ROLE_KEY") || "";
    return { project: "staging", url, publishable, service };
  }
  const url =
    env("SUPABASE_URL") ||
    env("NEXT_PUBLIC_SUPABASE_URL") ||
    PRODUCTION_URL_DEFAULT;
  const service = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  const publishable =
    env("SUPABASE_ANON_KEY") ||
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY") ||
    env("HAVKAR_PRODUCTION_PUBLISHABLE_KEY") ||
    PRODUCTION_PUBLISHABLE_DEFAULT;
  return { project: "production", url, publishable, service: service || "" };
}

function getAuthValidationClient() {
  const cfg = resolveNotifySupabase(process.env);
  if (!cfg.url || !cfg.publishable) {
    return { ok: false, error: "supabase_auth_unavailable", project: cfg.project };
  }
  return {
    ok: true,
    project: cfg.project,
    client: createClient(cfg.url, cfg.publishable, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  };
}

function getAdminClient() {
  const cfg = resolveNotifySupabase(process.env);
  if (!cfg.url || !cfg.service) {
    return {
      ok: false,
      error: "supabase_admin_unavailable",
      project: cfg.project,
      url: cfg.url || null
    };
  }
  return {
    ok: true,
    project: cfg.project,
    client: createClient(cfg.url, cfg.service, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  };
}

function getUserScopedClient(accessToken) {
  const cfg = resolveNotifySupabase(process.env);
  if (!cfg.url || !cfg.publishable || !accessToken) {
    return { ok: false, error: "supabase_user_client_unavailable" };
  }
  return {
    ok: true,
    project: cfg.project,
    client: createClient(cfg.url, cfg.publishable, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + accessToken } }
    })
  };
}

function vapidPublicJwk() {
  // Browser PushManager expects applicationServerKey as URL-safe base64.
  return env("HAVKAR_VAPID_PUBLIC_KEY");
}

async function authenticate(req) {
  const token = bearer(req);
  if (!token) return { ok: false, error: "missing_bearer_token", status: 401 };
  const authClient = getAuthValidationClient();
  if (!authClient.ok) {
    return { ok: false, error: authClient.error, status: 503 };
  }
  const { data, error } = await authClient.client.auth.getUser(token);
  if (error || !data || !data.user) {
    return { ok: false, error: "invalid_session", status: 401 };
  }
  return {
    ok: true,
    user: data.user,
    accessToken: token,
    auth_project: authClient.project
  };
}

async function sendWebPush(subscription, payload) {
  const vapidPublic = env("HAVKAR_VAPID_PUBLIC_KEY");
  const vapidPrivate = env("HAVKAR_VAPID_PRIVATE_KEY");
  const subject = env("HAVKAR_VAPID_SUBJECT") || "mailto:support@havkar.online";
  if (!vapidPublic || !vapidPrivate) {
    return { ok: false, skipped: true, reason: "vapid_not_configured" };
  }
  try {
    let webpush;
    try {
      webpush = require("web-push");
    } catch (_e) {
      return { ok: false, skipped: true, reason: "web_push_package_missing" };
    }
    webpush.setVapidDetails(subject, vapidPublic, vapidPrivate);
    await webpush.sendNotification(subscription, JSON.stringify(payload));
    return { ok: true };
  } catch (err) {
    const statusCode = err && (err.statusCode || err.status);
    return {
      ok: false,
      error: String(err && err.message),
      statusCode: statusCode || null,
      gone: statusCode === 404 || statusCode === 410
    };
  }
}

function fcmCollapseKey(payload) {
  const tag = String((payload && payload.tag) || "").trim();
  if (tag) return tag.slice(0, 64);
  const kind = String((payload && payload.kind) || "message");
  if (kind === "call" || kind === "call_clear" || kind === "missed_call") {
    return ("havkar-call-" + String((payload && payload.call_id) || "x")).slice(
      0,
      64
    );
  }
  return (
    "havkar-msg-" + String((payload && payload.message_id) || "x")
  ).slice(0, 64);
}

function fcmDataOnlyKind(kind) {
  return kind === "call_clear";
}

/**
 * Android must receive call/missed/clear as data-only so
 * HavkarFirebaseMessagingService can attach Answer/Decline and cancel by tag.
 * Top-level FCM `notification` would be shown by the OS in background and
 * skip onMessageReceived (no actions / unreliable clear).
 * iOS still gets aps.alert for call/missed (CallKit/PushKit remain OFF).
 */
function fcmAndroidDataOnlyKind(kind) {
  return (
    kind === "call" || kind === "missed_call" || kind === "call_clear"
  );
}

/**
 * FCM HTTP v1 send. Pass validateOnly:true to exercise OAuth+API without
 * delivering to a device (Firebase messages:send validate_only).
 */
async function sendFcmHttpV1(token, payload, options) {
  const opts = options || {};
  if (!fcmHttpV1Configured()) {
    return { ok: false, skipped: true, reason: "fcm_v1_not_configured" };
  }
  try {
    const access = await getFcmAccessToken();
    if (!access.ok) {
      return { ok: false, skipped: true, reason: access.reason };
    }
    const projectId = fcmProjectId();
    const kind = String((payload && payload.kind) || "message");
    const dataOnly = Boolean(opts.dataOnly) || fcmDataOnlyKind(kind);
    const androidDataOnly =
      dataOnly || Boolean(opts.androidDataOnly) || fcmAndroidDataOnlyKind(kind);
    const collapse = fcmCollapseKey(payload);
    const isCallish =
      kind === "call" || kind === "missed_call" || kind === "call_clear";
    const message = {
      token: token,
      data: {
        conversation_id: String((payload && payload.conversation_id) || ""),
        message_id: String((payload && payload.message_id) || ""),
        call_id: String((payload && payload.call_id) || ""),
        kind: kind,
        url: String((payload && payload.url) || ""),
        tag: String((payload && payload.tag) || ""),
        modality: String((payload && payload.modality) || ""),
        title: String((payload && payload.title) || ""),
        body: String((payload && payload.body) || "")
      },
      android: {
        priority: isCallish ? "HIGH" : "NORMAL",
        collapse_key: collapse
      },
      apns: {
        headers: {
          "apns-priority": isCallish ? "10" : "5",
          "apns-collapse-id": collapse
        },
        payload: {
          aps: dataOnly
            ? { "content-available": 1 }
            : {
                alert: {
                  title: String((payload && payload.title) || "HAVKAR"),
                  body: String((payload && payload.body) || "")
                },
                sound: "default",
                "thread-id": String(
                  (payload && payload.conversation_id) || "havkar"
                )
              }
        }
      }
    };
    /* Skip top-level + android.notification for callish so Android client code runs. */
    if (!androidDataOnly) {
      message.notification = {
        title: String((payload && payload.title) || "HAVKAR"),
        body: String((payload && payload.body) || "")
      };
      message.android.notification = {
        channel_id:
          kind === "call" || kind === "missed_call"
            ? "havkar_calls"
            : "havkar_messages",
        tag: collapse,
        notification_count: 1
      };
    }
    const body = { message: message };
    if (opts.validateOnly) {
      body.validate_only = true;
    }
    const res = await fetch(
      "https://fcm.googleapis.com/v1/projects/" +
        encodeURIComponent(projectId) +
        "/messages:send",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + access.token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(function () {
        return "";
      });
      const detail = String(errText || "").slice(0, 240);
      const gone = /UNREGISTERED|NOT_FOUND|INVALID_ARGUMENT|Requested entity was not found/i.test(
        detail
      );
      return {
        ok: false,
        error: "fcm_v1_http_" + res.status,
        detail: detail,
        gone: gone,
        validate_only: Boolean(opts.validateOnly)
      };
    }
    return {
      ok: true,
      transport: "fcm_http_v1",
      validate_only: Boolean(opts.validateOnly),
      data_only: dataOnly
    };
  } catch (err) {
    return { ok: false, error: String(err && err.message) };
  }
}

/** @deprecated Legacy FCM HTTP — keep only as fallback until Owner removes FCM_SERVER_KEY. */
async function sendFcmLegacy(token, payload) {
  const serverKey = env("FCM_SERVER_KEY") || env("HAVKAR_FCM_SERVER_KEY");
  if (!serverKey) {
    return { ok: false, skipped: true, reason: "fcm_legacy_not_configured" };
  }
  try {
    const res = await fetch("https://fcm.googleapis.com/fcm/send", {
      method: "POST",
      headers: {
        Authorization: "key=" + serverKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        to: token,
        notification: {
          title: payload.title,
          body: payload.body,
          click_action: payload.url,
          sound: "default",
          tag: payload.tag || undefined
        },
        data: {
          conversation_id: payload.conversation_id || "",
          message_id: payload.message_id || "",
          call_id: payload.call_id || "",
          kind: payload.kind || "message",
          url: payload.url || ""
        }
      })
    });
    if (!res.ok) {
      return { ok: false, error: "fcm_legacy_http_" + res.status };
    }
    return { ok: true, transport: "fcm_legacy" };
  } catch (err) {
    return { ok: false, error: String(err && err.message) };
  }
}

async function sendFcm(token, payload) {
  if (fcmHttpV1Configured()) {
    return sendFcmHttpV1(token, payload);
  }
  if (fcmLegacyConfigured()) {
    return sendFcmLegacy(token, payload);
  }
  return { ok: false, skipped: true, reason: "fcm_not_configured" };
}

function apnsConfigured() {
  return Boolean(
    env("HAVKAR_APNS_KEY_P8") &&
      env("HAVKAR_APNS_KEY_ID") &&
      env("HAVKAR_APNS_TEAM_ID") &&
      env("HAVKAR_APNS_BUNDLE_ID")
  );
}

function googleServicesJsonInRepo() {
  try {
    const fs = require("fs");
    const path = require("path");
    return fs.existsSync(
      path.join(__dirname, "..", "android", "app", "google-services.json")
    );
  } catch (_e) {
    return false;
  }
}

function apnsHost() {
  const force = env("HAVKAR_APNS_HOST");
  if (force) return force;
  /* Production host only when explicitly armed — default sandbox keeps
     accidental sends off until Owner sets HAVKAR_APNS_PRODUCTION=1. */
  if (env("HAVKAR_APNS_PRODUCTION") === "1" || /^true$/i.test(env("HAVKAR_APNS_PRODUCTION"))) {
    return "api.push.apple.com";
  }
  return "api.sandbox.push.apple.com";
}

function normalizeApnsP8(raw) {
  let key = String(raw || "").trim();
  if (!key) return "";
  /* Vercel env often stores newlines as literal \n */
  key = key.replace(/\\n/g, "\n");
  if (key.indexOf("BEGIN PRIVATE KEY") === -1) {
    key =
      "-----BEGIN PRIVATE KEY-----\n" +
      key.replace(/\s+/g, "\n") +
      "\n-----END PRIVATE KEY-----";
  }
  return key;
}

let cachedApnsJwt = { token: "", exp: 0 };

function getApnsJwt() {
  if (!apnsConfigured()) return { ok: false, reason: "apns_not_configured" };
  const now = Math.floor(Date.now() / 1000);
  if (cachedApnsJwt.token && cachedApnsJwt.exp > now + 60) {
    return { ok: true, token: cachedApnsJwt.token };
  }
  try {
    const header = b64url(
      Buffer.from(
        JSON.stringify({
          alg: "ES256",
          kid: env("HAVKAR_APNS_KEY_ID")
        })
      )
    );
    const claim = b64url(
      Buffer.from(
        JSON.stringify({
          iss: env("HAVKAR_APNS_TEAM_ID"),
          iat: now
        })
      )
    );
    const unsigned = header + "." + claim;
    const key = crypto.createPrivateKey(normalizeApnsP8(env("HAVKAR_APNS_KEY_P8")));
    const sig = b64url(
      crypto.sign("sha256", Buffer.from(unsigned), {
        key: key,
        dsaEncoding: "ieee-p1363"
      })
    );
    const token = unsigned + "." + sig;
    cachedApnsJwt = { token: token, exp: now + 3500 };
    return { ok: true, token: token };
  } catch (err) {
    return { ok: false, reason: "apns_jwt_" + String(err && err.message).slice(0, 80) };
  }
}

function normalizeApnsDeviceToken(deviceToken) {
  return String(deviceToken || "")
    .replace(/[^0-9a-fA-F]/g, "")
    .toLowerCase();
}

function isVoipTokenRow(token) {
  const endpoint = String((token && token.endpoint) || "");
  const ua = String((token && token.user_agent) || "");
  return (
    endpoint.indexOf("voip:") === 0 ||
    /havkar-ios-voip/i.test(ua) ||
    String((token && token.token_kind) || "") === "voip"
  );
}

/**
 * Build + validate VoIP JSON for APNs (no message body / minimal PII).
 * exp is unix seconds; default ~8s (Apple: short expiration).
 */
function buildVoipApnsPayload(payload, nowSec) {
  const now = typeof nowSec === "number" ? nowSec : Math.floor(Date.now() / 1000);
  const callId = String((payload && payload.call_id) || "").trim();
  const conversationId = String((payload && payload.conversation_id) || "").trim();
  const kind = String((payload && payload.kind) || "call").trim() || "call";
  const modality = String((payload && payload.modality) || "audio").trim() || "audio";
  let caller = String(
    (payload && (payload.caller_name || payload.from_name || payload.body)) || "HAVKAR"
  ).trim();
  if (caller.length > 64) caller = caller.slice(0, 64);
  if (!callId || callId.length > 80) {
    return { ok: false, reason: "call_id_invalid" };
  }
  if (!conversationId || conversationId.length > 80) {
    return { ok: false, reason: "conversation_id_invalid" };
  }
  let exp = Number((payload && payload.exp) || 0);
  if (!exp || !isFinite(exp)) exp = now + 8;
  if (exp < now - 5 || exp > now + 120) {
    return { ok: false, reason: "exp_out_of_range" };
  }
  const body = {
    call_id: callId,
    conversation_id: conversationId,
    kind: kind,
    modality: modality,
    caller_name: caller,
    exp: exp,
    uuid: String((payload && payload.uuid) || callId)
  };
  return {
    ok: true,
    body: body,
    expiration: String(Math.floor(exp)),
    topicSuffix: ".voip"
  };
}

function buildAlertApnsBody(payload) {
  return {
    aps: {
      alert: {
        title: String((payload && payload.title) || "HAVKAR"),
        body: String((payload && payload.body) || "")
      },
      sound: "default",
      "thread-id": String((payload && payload.conversation_id) || "havkar"),
      "mutable-content": 1
    },
    conversation_id: String((payload && payload.conversation_id) || ""),
    message_id: String((payload && payload.message_id) || ""),
    call_id: String((payload && payload.call_id) || ""),
    kind: String((payload && payload.kind) || "message"),
    url: String((payload && payload.url) || ""),
    tag: String((payload && payload.tag) || "")
  };
}

/**
 * Shared APNs HTTP/2 POST. opts.http2Connect injects a mock for tests
 * (labelled test-only; never used in production paths unless HAVKAR_APNS_HOST set).
 */
function postApnsHttp2(opts) {
  const http2 = require("http2");
  const host = opts.host || apnsHost();
  const connect =
    typeof opts.http2Connect === "function"
      ? opts.http2Connect
      : function () {
          return http2.connect("https://" + host);
        };
  return new Promise(function (resolve) {
    let settled = false;
    let client;
    const finish = function (result) {
      if (settled) return;
      settled = true;
      try {
        if (client && client.close) client.close();
      } catch (_e) {}
      resolve(result);
    };
    try {
      client = connect();
    } catch (err) {
      return resolve({
        ok: false,
        error: "apns_connect_" + String(err && err.message)
      });
    }
    client.on("error", function (err) {
      finish({ ok: false, error: "apns_http2_" + String(err && err.message) });
    });
    const headers = Object.assign(
      {
        ":method": "POST",
        ":path": opts.path,
        authorization: "bearer " + opts.jwt,
        "apns-topic": opts.topic,
        "apns-push-type": opts.pushType,
        "apns-priority": opts.priority,
        "content-type": "application/json"
      },
      opts.extraHeaders || {}
    );
    const req = client.request(headers);
    let respStatus = 0;
    let respBody = "";
    req.on("response", function (h) {
      respStatus = Number(h[":status"] || 0);
    });
    req.setEncoding("utf8");
    req.on("data", function (chunk) {
      respBody += chunk;
    });
    req.on("end", function () {
      if (respStatus >= 200 && respStatus < 300) {
        finish({
          ok: true,
          status: respStatus,
          transport: opts.transport || "apns_http2",
          host: host,
          push_type: opts.pushType,
          topic: opts.topic
        });
        return;
      }
      let appleReason = null;
      try {
        const parsed = JSON.parse(String(respBody || ""));
        if (parsed && parsed.reason) appleReason = String(parsed.reason).slice(0, 80);
      } catch (_e) {}
      finish({
        ok: false,
        error: "apns_http_" + respStatus,
        status: respStatus,
        reason: appleReason,
        detail: String(respBody || "").slice(0, 200),
        gone: respStatus === 410,
        push_type: opts.pushType,
        topic: opts.topic,
        host: host
      });
    });
    req.on("error", function (err) {
      finish({ ok: false, error: "apns_req_" + String(err && err.message) });
    });
    req.end(opts.body);
  });
}

/** Fixed invalid hex token — never a real device; used only by ?probe=apns / apns_dry_run. */
const APNS_PROBE_DUMMY_TOKEN = "00".repeat(32);
let apnsProbeGate = { lastAt: 0 };
const APNS_PROBE_COOLDOWN_MS = 5 * 60 * 1000;

function summarizeApnsProbeResult(result, topicFallback) {
  const status =
    typeof (result && result.status) === "number"
      ? result.status
      : result && result.ok
        ? 200
        : result && typeof result.error === "string" && /^apns_http_\d+/.test(result.error)
          ? Number(String(result.error).replace("apns_http_", ""))
          : null;
  return {
    topic: (result && result.topic) || topicFallback || null,
    host: (result && result.host) || null,
    http_status: status,
    reason:
      (result && result.reason) ||
      (result && result.skipped ? String(result.reason || "skipped") : null) ||
      (result && result.error ? String(result.error).slice(0, 80) : null),
    skipped: Boolean(result && result.skipped)
  };
}

async function runApnsDummyTokenProbe() {
  if (!apnsConfigured()) {
    return {
      attempted: false,
      reason: "apns_not_configured",
      dummy_token: true
    };
  }
  const bundleId = env("HAVKAR_APNS_BUNDLE_ID");
  const host = apnsHost();
  const alert = await sendApns(APNS_PROBE_DUMMY_TOKEN, {
    kind: "message",
    title: "HAVKAR",
    body: "apns_probe",
    tag: "havkar-apns-status-probe"
  });
  const voip = await sendApnsVoip(APNS_PROBE_DUMMY_TOKEN, {
    kind: "call",
    call_id: "probe-call-not-a-user",
    conversation_id: "probe-conv-not-a-user",
    modality: "audio",
    caller_name: "probe",
    exp: Math.floor(Date.now() / 1000) + 8
  });
  return {
    attempted: true,
    dummy_token: true,
    host: host,
    note:
      "Dummy device token only. No real user notified. Expected Apple 400 BadDeviceToken when key/team/topic are accepted.",
    alert: summarizeApnsProbeResult(alert, bundleId),
    voip: summarizeApnsProbeResult(voip, bundleId ? bundleId + ".voip" : null)
  };
}

/**
 * APNs HTTP/2 alert push. Device token in havkar_push_device_tokens.fcm_token
 * with platform=ios (register accepts apns_token alias).
 */
async function sendApns(deviceToken, payload, options) {
  const opts = options || {};
  if (!apnsConfigured()) {
    return { ok: false, skipped: true, reason: "apns_not_configured" };
  }
  const jwt = getApnsJwt();
  if (!jwt.ok) {
    return { ok: false, skipped: true, reason: jwt.reason };
  }
  const tokenHex = normalizeApnsDeviceToken(deviceToken);
  if (tokenHex.length < 16) {
    return { ok: false, skipped: true, reason: "apns_token_invalid" };
  }
  const bundleId = env("HAVKAR_APNS_BUNDLE_ID");
  const isCallish =
    String((payload && payload.kind) || "") === "call" ||
    String((payload && payload.kind) || "") === "missed_call";
  return postApnsHttp2({
    host: opts.host,
    http2Connect: opts.http2Connect,
    path: "/3/device/" + encodeURIComponent(tokenHex),
    jwt: jwt.token,
    topic: bundleId,
    pushType: "alert",
    priority: isCallish ? "10" : "5",
    body: JSON.stringify(buildAlertApnsBody(payload)),
    transport: "apns_http2_alert"
  });
}

/**
 * Direct APNs VoIP push for CallKit/PushKit. Cannot go through FCM.
 * Topic: {HAVKAR_APNS_BUNDLE_ID}.voip — same .p8 auth key.
 */
async function sendApnsVoip(deviceToken, payload, options) {
  const opts = options || {};
  if (!apnsConfigured()) {
    return { ok: false, skipped: true, reason: "apns_not_configured" };
  }
  const jwt = getApnsJwt();
  if (!jwt.ok) {
    return { ok: false, skipped: true, reason: jwt.reason };
  }
  const tokenHex = normalizeApnsDeviceToken(deviceToken);
  if (tokenHex.length < 64) {
    return { ok: false, skipped: true, reason: "voip_token_invalid" };
  }
  const built = buildVoipApnsPayload(payload);
  if (!built.ok) {
    return { ok: false, skipped: true, reason: built.reason };
  }
  const bundleId = env("HAVKAR_APNS_BUNDLE_ID");
  return postApnsHttp2({
    host: opts.host,
    http2Connect: opts.http2Connect,
    path: "/3/device/" + encodeURIComponent(tokenHex),
    jwt: jwt.token,
    topic: bundleId + ".voip",
    pushType: "voip",
    priority: "10",
    extraHeaders: {
      "apns-expiration": built.expiration
    },
    body: JSON.stringify(built.body),
    transport: "apns_http2_voip"
  });
}

function chatUrl(conversationId, extra) {
  /* Match auth project: Production push must not force Staging DB. */
  const cfg = resolveNotifySupabase(process.env);
  const db = cfg.project === "staging" ? "staging" : "production";
  const q =
    "havkar_db=" +
    db +
    "&conversation_id=" +
    encodeURIComponent(conversationId || "");
  const more = extra ? "&" + extra : "";
  return "/chat.html?" + q + more;
}

function conversationIsGroupish(conv) {
  if (!conv) return false;
  if (conv.is_group === true) return true;
  const kind = String(conv.kind || "").toLowerCase();
  return (
    kind === "group" ||
    kind === "channel" ||
    kind === "community" ||
    kind === "community_announce" ||
    kind.indexOf("community") === 0
  );
}

function uniqueUuidList(ids) {
  const out = [];
  const seen = new Set();
  (Array.isArray(ids) ? ids : []).forEach(function (id) {
    const s = String(id || "").trim();
    if (!s || seen.has(s)) return;
    seen.add(s);
    out.push(s);
  });
  return out;
}

/**
 * Admin-path peer discovery: DM + group/channel participants, minus blocked
 * (either direction) and muted_until peers. Tokens include user_id.
 */
async function loadPeerTokensAdmin(adminClient, authUserId, conversationId) {
  const conv = await adminClient
    .from("conversations")
    .select("id,buyer_id,seller_id,is_group,kind")
    .eq("id", conversationId)
    .maybeSingle();
  if (conv.error || !conv.data) {
    return { ok: false, error: "conversation_not_found", status: 404 };
  }

  const parts = await adminClient
    .from("conversation_participants")
    .select("user_id,muted_until")
    .eq("conversation_id", conversationId)
    .limit(200);

  const memberIds = uniqueUuidList(
    [conv.data.buyer_id, conv.data.seller_id].concat(
      (parts.data || []).map(function (row) {
        return row.user_id;
      })
    )
  );
  if (memberIds.indexOf(String(authUserId)) < 0) {
    return { ok: false, error: "not_conversation_party", status: 403 };
  }

  const muted = new Set();
  (parts.data || []).forEach(function (row) {
    if (!row || !row.user_id || !row.muted_until) return;
    const until = Date.parse(row.muted_until);
    if (Number.isFinite(until) && until > Date.now()) {
      muted.add(String(row.user_id));
    }
  });

  let peerIds = memberIds.filter(function (id) {
    return id !== String(authUserId) && !muted.has(id);
  });

  if (peerIds.length) {
    const blocks = await adminClient
      .from("user_blocks")
      .select("blocker_id,blocked_id")
      .or(
        "blocker_id.eq." +
          authUserId +
          ",blocked_id.eq." +
          authUserId
      )
      .limit(500);
    const blocked = new Set();
    (blocks.data || []).forEach(function (row) {
      if (!row) return;
      if (String(row.blocker_id) === String(authUserId)) {
        blocked.add(String(row.blocked_id));
      }
      if (String(row.blocked_id) === String(authUserId)) {
        blocked.add(String(row.blocker_id));
      }
    });
    peerIds = peerIds.filter(function (id) {
      return !blocked.has(id);
    });
  }

  if (!peerIds.length) {
    return {
      ok: true,
      peerId: null,
      peerIds: [],
      tokens: [],
      isGroup: conversationIsGroupish(conv.data),
      mode: "admin",
      skipped: "no_eligible_peers"
    };
  }

  const tokens = await adminClient
    .from("havkar_push_device_tokens")
    .select("id,platform,endpoint,p256dh,auth_secret,fcm_token,user_id")
    .in("user_id", peerIds)
    .is("revoked_at", null)
    .limit(100);

  return {
    ok: true,
    peerId: peerIds.length === 1 ? peerIds[0] : peerIds[0] || null,
    peerIds: peerIds,
    tokens: tokens.data || [],
    isGroup: conversationIsGroupish(conv.data),
    mode: "admin"
  };
}

async function loadPeerTokens(auth, conversationId) {
  const admin = getAdminClient();
  if (admin.ok) {
    return loadPeerTokensAdmin(admin.client, auth.user.id, conversationId);
  }

  const userClient = getUserScopedClient(auth.accessToken);
  if (!userClient.ok) {
    return { ok: false, error: userClient.error, status: 503 };
  }
  const rpc = await userClient.client.rpc("havkar_list_peer_push_tokens", {
    p_conversation_id: conversationId
  });
  if (rpc.error) {
    const msg = String(rpc.error.message || "");
    if (/not_conversation_party/i.test(msg)) {
      return { ok: false, error: "not_conversation_party", status: 403 };
    }
    return { ok: false, error: msg || "peer_token_rpc_failed", status: 400 };
  }
  const conv = await userClient.client
    .from("conversations")
    .select("id,buyer_id,seller_id,is_group,kind")
    .eq("id", conversationId)
    .maybeSingle();
  const tokenRows = Array.isArray(rpc.data) ? rpc.data : [];
  /* Peer ids come from RPC rows only — muted/blocked peers are already
     excluded server-side. Do not re-add buyer/seller or mute looks like
     prefs_or_no_tokens instead of no_eligible_peers. */
  const peerIds = uniqueUuidList(
    tokenRows.map(function (row) {
      return row && row.user_id;
    })
  ).filter(function (id) {
    return id && id !== String(auth.user.id);
  });
  return {
    ok: true,
    peerId: peerIds[0] || null,
    peerIds: peerIds,
    tokens: tokenRows,
    isGroup: conversationIsGroupish(conv.data),
    mode: "user_rpc",
    skipped: peerIds.length ? undefined : "no_eligible_peers"
  };
}

/**
 * Drop tokens for peers whose notify prefs disable this conversation kind.
 * Returns { tokens, skippedPeers: [{peer_id, reason}] }.
 */
async function filterTokensByPeerPrefs(prefsClient, tokens, conversationKind) {
  const list = Array.isArray(tokens) ? tokens.slice() : [];
  const byUser = {};
  list.forEach(function (t) {
    const uid = String((t && t.user_id) || "").trim();
    if (!uid) return;
    if (!byUser[uid]) byUser[uid] = [];
    byUser[uid].push(t);
  });
  const userIds = Object.keys(byUser);
  if (!userIds.length) {
    return { tokens: list, skippedPeers: [], peerPreview: {} };
  }
  const prefs = await prefsClient
    .from("messenger_notify_prefs")
    .select(
      "user_id,messages_enabled,groups_enabled,channels_enabled,calls_enabled,preview_enabled"
    )
    .in("user_id", userIds);
  const prefMap = {};
  (prefs.data || []).forEach(function (row) {
    if (row && row.user_id) prefMap[String(row.user_id)] = row;
  });
  const kind = String(conversationKind || "dm").toLowerCase();
  const kept = [];
  const skippedPeers = [];
  const peerPreview = {};
  userIds.forEach(function (uid) {
    const p = prefMap[uid];
    peerPreview[uid] = !(p && p.preview_enabled === false);
    let skipReason = null;
    if (p) {
      if (
        (kind === "channel" || kind === "community_announce") &&
        p.channels_enabled === false
      ) {
        skipReason = "prefs_channels_off";
      } else if (
        (kind === "group" ||
          kind === "community" ||
          kind.indexOf("community") === 0) &&
        kind !== "community_announce" &&
        p.groups_enabled === false
      ) {
        skipReason = "prefs_groups_off";
      } else if (
        (kind === "dm" || !kind) &&
        p.messages_enabled === false
      ) {
        skipReason = "prefs_messages_off";
      } else if (
        kind !== "dm" &&
        kind !== "channel" &&
        kind !== "community_announce" &&
        kind !== "group" &&
        kind !== "community" &&
        kind.indexOf("community") !== 0 &&
        p.messages_enabled === false
      ) {
        /* Fallback kinds still respect messages_enabled. */
        skipReason = "prefs_messages_off";
      }
    }
    if (skipReason) {
      skippedPeers.push({ peer_id: uid, reason: skipReason });
      return;
    }
    kept.push.apply(kept, byUser[uid]);
  });
  /* Tokens without user_id (legacy RPC) keep previous single-peer behavior. */
  list.forEach(function (t) {
    if (t && !String(t.user_id || "").trim()) kept.push(t);
  });
  return { tokens: kept, skippedPeers: skippedPeers, peerPreview: peerPreview };
}

async function pruneGoneEndpoint(auth, conversationId, endpoint) {
  if (!endpoint) return;
  const admin = getAdminClient();
  if (admin.ok) {
    await admin.client
      .from("havkar_push_device_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("endpoint", endpoint)
      .is("revoked_at", null);
    return;
  }
  const userClient = getUserScopedClient(auth.accessToken);
  if (!userClient.ok) return;
  await userClient.client.rpc("havkar_prune_peer_push_endpoint", {
    p_conversation_id: conversationId,
    p_endpoint: endpoint
  });
}

/** True APNs device tokens are hex; Firebase iOS registration tokens are not. */
function looksLikeApnsDeviceToken(token) {
  const hex = String(token || "")
    .replace(/[^0-9a-fA-F]/g, "")
    .toLowerCase();
  return hex.length >= 64 && hex.length <= 200 && hex === String(token || "").replace(/\s+/g, "").toLowerCase();
}

/**
 * Prefer native FCM/APNs over Web Push when the same peer has both — avoids
 * duplicate tray entries on phones that also subscribed in Chrome/WebView.
 */
function preferNativeOverWeb(tokens) {
  const list = Array.isArray(tokens) ? tokens.slice() : [];
  const hasNative = list.some(function (t) {
    const p = String((t && t.platform) || "").toLowerCase();
    return Boolean(t && t.fcm_token) && (p === "android" || p === "ios");
  });
  if (!hasNative) return { tokens: list, skipped_web: 0 };
  const kept = [];
  let skippedWeb = 0;
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i];
    const p = String((t && t.platform) || "").toLowerCase();
    if (p === "web" && !String((t && t.fcm_token) || "").trim()) {
      skippedWeb += 1;
      continue;
    }
    kept.push(t);
  }
  return { tokens: kept, skipped_web: skippedWeb };
}

async function dispatchToTokens(auth, conversationId, tokens, payload) {
  const preferred = preferNativeOverWeb(tokens);
  const results = [];
  if (preferred.skipped_web > 0) {
    results.push({
      ok: true,
      skipped: true,
      reason: "web_skipped_native_preferred",
      count: preferred.skipped_web
    });
  }
  const kind = String((payload && payload.kind) || "");
  const callish =
    kind === "call" || kind === "call_clear" || kind === "missed_call";

  for (const token of preferred.tokens || []) {
    let result;
    const platform = String(token.platform || "").toLowerCase();
    const nativeToken = String(token.fcm_token || "").trim();
    const voipRow = isVoipTokenRow(token);
    if (nativeToken && platform === "ios" && voipRow) {
      /* VoIP tokens MUST use direct APNs (topic .voip) — never FCM. */
      if (callish && apnsConfigured()) {
        result = await sendApnsVoip(nativeToken, payload);
      } else if (callish) {
        result = { ok: false, skipped: true, reason: "apns_voip_not_configured" };
      } else {
        /* VoIP tokens are not used for ordinary message alerts. */
        result = { ok: true, skipped: true, reason: "voip_token_skipped_for_message" };
      }
    } else if (nativeToken && platform === "ios") {
      /*
       * Firebase iOS registration tokens → FCM HTTP v1.
       * Raw hex alert device tokens → direct APNs when HAVKAR_APNS_* armed.
       * Incoming call ring prefers VoIP rows above; FCM alert remains fallback.
       */
      if (looksLikeApnsDeviceToken(nativeToken) && apnsConfigured()) {
        result = await sendApns(nativeToken, payload);
      } else if (fcmHttpV1Configured() || fcmLegacyConfigured()) {
        result = await sendFcm(nativeToken, payload);
      } else if (apnsConfigured()) {
        result = await sendApns(nativeToken, payload);
      } else {
        result = { ok: false, skipped: true, reason: "ios_push_not_configured" };
      }
    } else if (nativeToken) {
      result = await sendFcm(nativeToken, payload);
    } else if (token.endpoint && token.p256dh && token.auth_secret) {
      result = await sendWebPush(
        {
          endpoint: token.endpoint,
          keys: { p256dh: token.p256dh, auth: token.auth_secret }
        },
        payload
      );
      if (result && result.gone) {
        await pruneGoneEndpoint(auth, conversationId, token.endpoint);
        result.pruned = true;
      }
    } else {
      result = { ok: false, skipped: true, reason: "incomplete_token" };
    }
    if (result && result.gone && token.endpoint) {
      await pruneGoneEndpoint(auth, conversationId, token.endpoint);
      result.pruned = true;
    }
    results.push(result);
  }
  const summary = {
    sent: results.filter(function (r) {
      return r && r.ok && !r.skipped;
    }).length,
    failed: results.filter(function (r) {
      return r && !r.ok && !r.skipped;
    }).length,
    skipped: results.filter(function (r) {
      return r && r.skipped;
    }).length,
    pruned: results.filter(function (r) {
      return r && r.pruned;
    }).length,
    web_skipped_native_preferred: preferred.skipped_web
  };
  return { results: results, summary: summary };
}

async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed" });
  }

  const action = String(
    (req.query && req.query.action) ||
      (req.body && req.body.action) ||
      "status"
  );

  const cfg = resolveNotifySupabase(process.env);
  if (!cfg.url || !cfg.publishable) {
    if (action === "status" || req.method === "GET") {
      return send(res, 200, {
        ok: false,
        configured: false,
        web_push_configured: false,
        vapid_public_key: null,
        fcm_configured: false,
        auth_project: cfg.project,
        error: "supabase_config_missing",
        note:
          "Server Supabase Auth credentials are not bound for this deployment. Push notify stays disabled until Staging/Production URL + publishable key are available."
      });
    }
    return send(res, 503, {
      ok: false,
      error: "supabase_config_missing"
    });
  }

  if (action === "owner_ops") {
    const auth = await authenticate(req);
    if (!auth.ok) return send(res, auth.status, { error: auth.error });
    if (String(auth.user.id) !== PRIMARY_OWNER_USER_ID) {
      return send(res, 403, { error: "owner_only" });
    }
    let dbSnap = null;
    const userClient = getUserScopedClient(auth.accessToken);
    if (userClient.ok) {
      const rpc = await userClient.client.rpc("havkar_messenger_owner_ops_snapshot");
      if (!rpc.error) dbSnap = rpc.data;
      else dbSnap = { ok: false, error: String(rpc.error.message || "rpc_failed") };
    }
    return send(res, 200, {
      ok: true,
      privacy: "aggregates_and_config_flags_only",
      notifications: {
        web_push_configured: Boolean(
          vapidPublicJwk() && env("HAVKAR_VAPID_PRIVATE_KEY")
        ),
        fcm_http_v1_configured: fcmHttpV1Configured(),
        fcm_legacy_configured: fcmLegacyConfigured(),
        apns_configured: apnsConfigured(),
        apns_send_implemented: true,
        apns_voip_send_implemented: true,
        callkit_pushkit_ready: true,
        google_services_json_in_repo: googleServicesJsonInRepo(),
        missing_secret_names: missingPushSecrets().map(function (row) {
          return row.name;
        })
      },
      message_queue: {
        kind: "client_local_outbox",
        note: "Server has no durable outbox; offline queue lives in browser localStorage key havkar_chat_outbox_v1 (device-local, not readable here)."
      },
      storage: {
        chat_bucket: "marketplace-media",
        path_pattern: "{uid}/chat/{conversation_id}/...",
        note: "Object listing size not queried here to avoid cost; RLS restricts chat paths to conversation members."
      },
      server_errors: {
        note: "Use Vercel runtime logs / Supabase advisors for live errors; this endpoint does not expose stack traces or private payloads."
      },
      db: dbSnap,
      auth_project: auth.auth_project
    });
  }

  if (action === "status" || req.method === "GET") {
    // Config status is public (no secrets). Register/notify still require Bearer.
    const token = bearer(req);
    let authProject = cfg.project;
    if (token) {
      const auth = await authenticate(req);
      if (!auth.ok) return send(res, auth.status, { error: auth.error });
      authProject = auth.auth_project || cfg.project;
    }
    const probeName = String(
      (req.query && req.query.probe) || (req.body && req.body.probe) || ""
    ).toLowerCase();
    const wantFcmProbe = probeName === "fcm";
    const wantApnsProbe = probeName === "apns";
    let fcmOauthOk = null;
    let fcmValidateOnly = null;
    let apnsProbe = null;
    if (wantFcmProbe || wantApnsProbe) {
      const probeAuth = await authenticate(req);
      if (!probeAuth.ok) {
        return send(res, probeAuth.status || 401, { error: probeAuth.error || "auth_required" });
      }
      const previewEnv =
        String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "preview";
      if (!previewEnv && String(probeAuth.user.id) !== PRIMARY_OWNER_USER_ID) {
        return send(res, 403, { error: "owner_only" });
      }
      authProject = probeAuth.auth_project || authProject;
    }
    if (wantFcmProbe && fcmHttpV1Configured()) {
      const access = await getFcmAccessToken();
      fcmOauthOk = Boolean(access && access.ok);
      if (fcmOauthOk) {
        const probe = await sendFcmHttpV1(
          "havkar_fcm_validate_only_probe",
          {
            kind: "message",
            title: "HAVKAR",
            body: "validate_only",
            tag: "havkar-fcm-status-probe"
          },
          { validateOnly: true }
        );
        fcmValidateOnly = {
          attempted: true,
          /* Invalid probe token is expected to fail; oauth_ok is the proof. */
          fcm_accepted: Boolean(probe && probe.ok),
          error: probe && probe.error ? String(probe.error) : null,
          gone_or_invalid: Boolean(probe && probe.gone)
        };
      } else {
        fcmValidateOnly = {
          attempted: false,
          reason: access && access.reason ? String(access.reason) : "oauth_failed"
        };
      }
    }
    if (wantApnsProbe) {
      /* Owner or Preview authenticated probe only. Dummy token, never a client device token. */
      const nowMs = Date.now();
      if (nowMs - apnsProbeGate.lastAt < APNS_PROBE_COOLDOWN_MS) {
        return send(res, 429, {
          error: "apns_probe_rate_limited",
          retry_after_sec: Math.ceil(
            (APNS_PROBE_COOLDOWN_MS - (nowMs - apnsProbeGate.lastAt)) / 1000
          )
        });
      }
      apnsProbeGate.lastAt = nowMs;
      apnsProbe = await runApnsDummyTokenProbe();
    }
    let deviceRegistered = false;
    const endpointQ = String(
      (req.query && req.query.endpoint) || (req.body && req.body.endpoint) || ""
    ).trim();
    if (token && endpointQ) {
      try {
        const authForDevice = await authenticate(req);
        if (authForDevice.ok) {
          const admin = getAdminClient();
          const client = admin.ok
            ? admin.client
            : getUserScopedClient(authForDevice.accessToken).ok
              ? getUserScopedClient(authForDevice.accessToken).client
              : null;
          if (client) {
            const row = await client
              .from("havkar_push_device_tokens")
              .select("id,revoked_at")
              .eq("user_id", authForDevice.user.id)
              .eq("endpoint", endpointQ)
              .is("revoked_at", null)
              .maybeSingle();
            deviceRegistered = Boolean(row && row.data && row.data.id);
          }
        }
      } catch (_devReg) {}
    }
    return send(res, 200, {
      ok: true,
      configured: true,
      device_registered: deviceRegistered,
      web_push_configured: Boolean(
        vapidPublicJwk() && env("HAVKAR_VAPID_PRIVATE_KEY")
      ),
      vapid_public_key: vapidPublicJwk() || null,
      fcm_configured: fcmHttpV1Configured() || fcmLegacyConfigured(),
      fcm_http_v1_configured: fcmHttpV1Configured(),
      fcm_legacy_configured: fcmLegacyConfigured(),
      fcm_project_id_present: Boolean(fcmProjectId()),
      fcm_oauth_ok: fcmOauthOk,
      fcm_validate_only: fcmValidateOnly,
      apns_configured: apnsConfigured(),
      apns_send_implemented: true,
      apns_voip_send_implemented: true,
      callkit_pushkit_ready: true,
      apns_probe: apnsProbe,
      google_services_json_in_repo: googleServicesJsonInRepo(),
      android_fcm_client_flag: "HAVKAR_FCM_CLIENT_ENABLED (BuildConfig; false until google-services.json present)",
      missing_secrets: missingPushSecrets().map(function (row) {
        return { name: row.name, where: row.where };
      }),
      auth_project: authProject,
      e2ee_status: "not_implemented",
      e2ee_public_enabled: false,
      e2ee_protocol_ready: false,
      e2ee_scaffold: true,
      e2ee_claims: false,
      firebase_project_id_hint: fcmProjectId() || null,
      ios_via_fcm:
        "Alert/message: Firebase iOS registration tokens via FCM HTTP v1 when APNs key is in Firebase. CallKit incoming calls: PushKit VoIP token via direct APNs HTTP/2 topic {HAVKAR_APNS_BUNDLE_ID}.voip (same .p8; not FCM).",
      note:
        "Push delivery requires OS permission, active device token, and network. VoIP/CallKit requires Vercel HAVKAR_APNS_KEY_P8 + HAVKAR_APNS_KEY_ID + HAVKAR_APNS_TEAM_ID + HAVKAR_APNS_BUNDLE_ID (+ optional HAVKAR_APNS_PRODUCTION=1). Tokens stored in havkar_push_device_tokens (voip: endpoint prefix). Lock-screen CallKit UI needs a real iPhone. Authenticated Owner probe: ?probe=fcm for oauth+validate_only, or ?probe=apns for dummy-token Apple HTTP/2 (rate-limited; no real device). Unauthenticated probes are denied."
    });
  }

  const auth = await authenticate(req);
  if (!auth.ok) return send(res, auth.status, { error: auth.error });

  if (action === "register") {
    const userClientRate = getUserScopedClient(auth.accessToken);
    if (userClientRate.ok) {
      const rate = await userClientRate.client.rpc("havkar_messenger_rate_allow", {
        p_action: "push_register",
        p_limit: 30,
        p_window_seconds: 3600
      });
      if (!rate.error && rate.data === false) {
        return send(res, 429, { error: "rate_limited" });
      }
    }
    const platformRaw = String((req.body && req.body.platform) || "web");
    const platform =
      ["web", "android", "ios"].indexOf(platformRaw) >= 0 ? platformRaw : "web";
    const endpoint = String((req.body && req.body.endpoint) || "").trim();
    const p256dh = String((req.body && req.body.p256dh) || "").trim() || null;
    const authSecret = String((req.body && req.body.auth) || "").trim() || null;
    const tokenKind = String(
      (req.body && (req.body.token_kind || req.body.push_type)) || ""
    )
      .trim()
      .toLowerCase();
    const voipToken =
      String((req.body && req.body.voip_token) || "").trim() ||
      (tokenKind === "voip"
        ? String((req.body && req.body.fcm_token) || "").trim()
        : "");
    const fcmToken =
      voipToken ||
      String((req.body && req.body.fcm_token) || "").trim() ||
      String((req.body && req.body.apns_token) || "").trim() ||
      null;
    if (!endpoint && !fcmToken) {
      return send(res, 400, { error: "endpoint_or_fcm_token_required" });
    }
    const isVoip =
      Boolean(voipToken) ||
      tokenKind === "voip" ||
      String(endpoint || "").indexOf("voip:") === 0;
    const syntheticEndpoint = isVoip
      ? "voip:" + fcmToken
      : platform === "ios"
        ? "apns:" + fcmToken
        : "fcm:" + fcmToken;
    const uaBase = String((req.headers && req.headers["user-agent"]) || "").slice(
      0,
      360
    );
    const row = {
      user_id: auth.user.id,
      platform: platform,
      endpoint: endpoint || syntheticEndpoint,
      p256dh: p256dh,
      auth_secret: authSecret,
      fcm_token: fcmToken,
      user_agent: isVoip
        ? ("HAVKAR-iOS-VoIP " + uaBase).slice(0, 400)
        : uaBase,
      permission_state: "granted",
      last_seen_at: new Date().toISOString(),
      revoked_at: null
    };

    const admin = getAdminClient();
    if (admin.ok) {
      const { error } = await admin.client
        .from("havkar_push_device_tokens")
        .upsert(row, { onConflict: "endpoint" });
      if (error) return send(res, 400, { error: error.message });
      return send(res, 200, { ok: true, registered: true, mode: "admin" });
    }

    const userClient = getUserScopedClient(auth.accessToken);
    if (!userClient.ok) {
      return send(res, 503, { error: userClient.error });
    }
    const { error } = await userClient.client
      .from("havkar_push_device_tokens")
      .upsert(row, { onConflict: "endpoint" });
    if (error) return send(res, 400, { error: error.message });
    return send(res, 200, { ok: true, registered: true, mode: "user" });
  }

  if (action === "unregister") {
    const endpoint = String((req.body && req.body.endpoint) || "").trim();
    if (!endpoint) return send(res, 400, { error: "endpoint_required" });
    const admin = getAdminClient();
    if (admin.ok) {
      await admin.client
        .from("havkar_push_device_tokens")
        .update({ revoked_at: new Date().toISOString() })
        .eq("user_id", auth.user.id)
        .eq("endpoint", endpoint);
      return send(res, 200, { ok: true, revoked: true });
    }
    const userClient = getUserScopedClient(auth.accessToken);
    if (!userClient.ok) {
      return send(res, 503, { error: userClient.error });
    }
    await userClient.client.rpc("havkar_revoke_push_endpoint", {
      p_endpoint: endpoint
    });
    await userClient.client
      .from("havkar_push_device_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("endpoint", endpoint);
    return send(res, 200, { ok: true, revoked: true });
  }

  if (action === "unregister_all") {
    const now = new Date().toISOString();
    const admin = getAdminClient();
    if (admin.ok) {
      const { data, error } = await admin.client
        .from("havkar_push_device_tokens")
        .update({ revoked_at: now })
        .eq("user_id", auth.user.id)
        .is("revoked_at", null)
        .select("id");
      if (error) return send(res, 400, { error: error.message });
      return send(res, 200, {
        ok: true,
        revoked_all: true,
        count: Array.isArray(data) ? data.length : 0
      });
    }
    const userClient = getUserScopedClient(auth.accessToken);
    if (!userClient.ok) {
      return send(res, 503, { error: userClient.error });
    }
    const { data, error } = await userClient.client
      .from("havkar_push_device_tokens")
      .update({ revoked_at: now })
      .eq("user_id", auth.user.id)
      .is("revoked_at", null)
      .select("id");
    if (error) return send(res, 400, { error: error.message });
    return send(res, 200, {
      ok: true,
      revoked_all: true,
      count: Array.isArray(data) ? data.length : 0,
      mode: "user"
    });
  }

  if (action === "apns_dry_run") {
    const previewEnv =
      String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "preview";
    if (!previewEnv && String(auth.user.id) !== PRIMARY_OWNER_USER_ID) {
      return send(res, 403, { error: "owner_only" });
    }
    const nowMs = Date.now();
    if (nowMs - apnsProbeGate.lastAt < APNS_PROBE_COOLDOWN_MS) {
      return send(res, 429, {
        error: "apns_probe_rate_limited",
        retry_after_sec: Math.ceil(
          (APNS_PROBE_COOLDOWN_MS - (nowMs - apnsProbeGate.lastAt)) / 1000
        )
      });
    }
    apnsProbeGate.lastAt = nowMs;
    const apnsProbe = await runApnsDummyTokenProbe();
    return send(res, 200, {
      ok: true,
      dry_run: true,
      apns_configured: apnsConfigured(),
      apns_probe: apnsProbe
    });
  }

  if (action === "fcm_dry_run") {
    const previewEnv =
      String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "preview";
    /* Production: Owner only. Preview: any authenticated Staging test user
       may run validate_only (no real device notify). */
    if (!previewEnv && String(auth.user.id) !== PRIMARY_OWNER_USER_ID) {
      return send(res, 403, { error: "owner_only" });
    }
    if (!fcmHttpV1Configured()) {
      return send(res, 200, {
        ok: false,
        dry_run: true,
        reason: "fcm_v1_not_configured"
      });
    }
    const access = await getFcmAccessToken();
    if (!access.ok) {
      return send(res, 200, {
        ok: false,
        dry_run: true,
        oauth_ok: false,
        reason: access.reason
      });
    }
    /* Intentionally invalid registration token — proves OAuth + FCM endpoint
       without notifying any real device. Never logs the access token. */
    const probe = await sendFcmHttpV1(
      "havkar_fcm_validate_only_probe",
      {
        kind: "message",
        title: "HAVKAR",
        body: "validate_only",
        tag: "havkar-fcm-dry-run"
      },
      { validateOnly: true }
    );
    return send(res, 200, {
      ok: true,
      dry_run: true,
      oauth_ok: true,
      fcm_project_id_present: Boolean(fcmProjectId()),
      validate_only: true,
      /* Expected: FCM rejects the probe token; that still proves the pipeline. */
      fcm_accepted: Boolean(probe && probe.ok),
      fcm_error: probe && probe.error ? String(probe.error) : null,
      fcm_gone_or_invalid: Boolean(probe && probe.gone),
      note:
        "validate_only probe uses a non-device token. No real user was notified. Owner physical devices remain unverified."
    });
  }

  if (action === "notify_message") {
    const conversationId = String(
      (req.body && req.body.conversation_id) || ""
    ).trim();
    const messageId = String((req.body && req.body.message_id) || "").trim();
    const hideBody = Boolean(req.body && req.body.hide_body);
    if (!conversationId || !messageId) {
      return send(res, 400, { error: "conversation_id_and_message_id_required" });
    }

    const userClient = getUserScopedClient(auth.accessToken);
    const admin = getAdminClient();
    const dataClient = admin.ok
      ? admin.client
      : userClient.ok
        ? userClient.client
        : null;
    if (!dataClient) {
      return send(res, 503, { error: "supabase_data_unavailable" });
    }

    const msg = await dataClient
      .from("messages")
      .select("id,conversation_id,sender_id,message_text,created_at")
      .eq("id", messageId)
      .eq("conversation_id", conversationId)
      .maybeSingle();
    if (msg.error || !msg.data) {
      return send(res, 404, { error: "message_not_found" });
    }
    if (String(msg.data.sender_id) !== String(auth.user.id)) {
      return send(res, 403, { error: "sender_only" });
    }

    // Dedupe BEFORE token/prefs early-returns so retries cannot re-fan-out
    // after a prior attempt pruned an invalid device token.
    // Prefer user-scoped client: claim RPC requires auth.uid(); service_role
    // admin calls leave uid null and silently skip the claim on Production.
    try {
      const dedupeClient = userClient.ok
        ? userClient.client
        : admin.ok
          ? admin.client
          : null;
      if (dedupeClient) {
        const claim = await dedupeClient.rpc("havkar_messenger_push_dedupe_claim", {
          p_dedupe_key: "msg:" + messageId
        });
        if (!claim.error && claim.data === false) {
          return send(res, 200, {
            ok: true,
            skipped: "duplicate_message_notify",
            guaranteed: false
          });
        }
      }
    } catch (_dedupeMsg) {}

    try {
      const rateClient = userClient.ok ? userClient.client : null;
      if (rateClient) {
        const rate = await rateClient.rpc("havkar_messenger_rate_allow", {
          p_action: "push_notify",
          p_limit: 120,
          p_window_seconds: 60
        });
        if (!rate.error && rate.data === false) {
          return send(res, 429, { error: "rate_limited" });
        }
      }
    } catch (_rateMsg) {}

    const peerPack = await loadPeerTokens(auth, conversationId);
    if (!peerPack.ok) {
      return send(res, peerPack.status || 400, { error: peerPack.error });
    }
    const peerIds = Array.isArray(peerPack.peerIds)
      ? peerPack.peerIds
      : peerPack.peerId
        ? [peerPack.peerId]
        : [];
    if (!peerIds.length && !(peerPack.tokens || []).length) {
      return send(res, 200, {
        ok: true,
        dispatched: 0,
        guaranteed: false,
        skipped: peerPack.skipped || "no_eligible_peers"
      });
    }

    const prefsClient = admin.ok ? admin.client : dataClient;
    let convKind = "dm";
    try {
      const kindRow = await prefsClient
        .from("conversations")
        .select("kind,is_group")
        .eq("id", conversationId)
        .maybeSingle();
      if (kindRow.data) {
        if (kindRow.data.kind) convKind = String(kindRow.data.kind);
        else if (kindRow.data.is_group) convKind = "group";
      } else if (peerPack.isGroup) {
        convKind = "group";
      }
    } catch (_kindMsg) {
      if (peerPack.isGroup) convKind = "group";
    }

    let eligibleTokens = peerPack.tokens || [];
    let skippedPeers = [];
    let peerPreview = {};
    try {
      const filtered = await filterTokensByPeerPrefs(
        prefsClient,
        eligibleTokens,
        convKind
      );
      eligibleTokens = filtered.tokens;
      skippedPeers = filtered.skippedPeers || [];
      peerPreview = filtered.peerPreview || {};
    } catch (_prefsMsg) {}

    if (!eligibleTokens.length) {
      return send(res, 200, {
        ok: true,
        skipped:
          skippedPeers.length === 1
            ? skippedPeers[0].reason
            : "prefs_or_no_tokens",
        skipped_peers: skippedPeers,
        guaranteed: false
      });
    }

    const rawPreview = String(msg.data.message_text || "");
    const anyPreviewOff = Object.keys(peerPreview).some(function (uid) {
      return peerPreview[uid] === false;
    });
    /* If any recipient hid previews, keep body generic for the whole fan-out
       (same payload). Safer than leaking preview to a prefs-off peer. */
    const peerPreviewEnabled = !hideBody && !anyPreviewOff;
    let preview;
    if (hideBody || !peerPreviewEnabled) {
      preview = "پیام جدید";
    } else if (isCallPayload(rawPreview)) {
      preview =
        formatCallPreview(rawPreview, "fa") || "تماس";
    } else if (/HAVKAR_MEDIA|HAVKAR_SHARE|data:image|\[havkar-media\]/i.test(rawPreview)) {
      preview = /video|تصویر|image|photo/i.test(rawPreview)
        ? "عکس / رسانه جدید"
        : "پیام رسانه / تصویر جدید";
    } else {
      preview = rawPreview.slice(0, 120) || "پیام جدید";
    }

    const senderName =
      String((req.body && req.body.sender_name) || "").trim().slice(0, 80) ||
      "HAVKAR";
    const when = msg.data.created_at
      ? new Date(msg.data.created_at).toISOString()
      : new Date().toISOString();

    const payload = {
      kind: "message",
      title: senderName,
      body: preview,
      url: chatUrl(conversationId),
      conversation_id: conversationId,
      message_id: messageId,
      created_at: when,
      /* Same tag replaces prior notify for this message (no dupe tray stack). */
      tag: "havkar-msg-" + messageId
    };

    const dispatched = await dispatchToTokens(
      auth,
      conversationId,
      eligibleTokens,
      payload
    );

    return send(res, 200, {
      ok: true,
      peer_id: peerPack.peerId,
      peer_ids: peerIds,
      token_count: eligibleTokens.length,
      skipped_peers: skippedPeers,
      results: dispatched.results,
      summary: dispatched.summary,
      guaranteed: false,
      auth_project: auth.auth_project
    });
  }

  if (action === "notify_call") {
    const conversationId = String(
      (req.body && req.body.conversation_id) || ""
    ).trim();
    const callId = String((req.body && req.body.call_id) || "").trim();
    const modality =
      String((req.body && req.body.modality) || "voice").toLowerCase() ===
      "video"
        ? "video"
        : "voice";
    const event = String((req.body && req.body.event) || "incoming").toLowerCase();
    const callerName =
      String((req.body && req.body.caller_name) || "").trim().slice(0, 80) ||
      "HAVKAR";

    if (!conversationId || !callId) {
      return send(res, 400, { error: "conversation_id_and_call_id_required" });
    }

    const clearEvents = {
      ended: true,
      cancelled: true,
      canceled: true,
      rejected: true,
      reject: true,
      clear: true
    };
    const ringEvents = { incoming: true, ring: true };
    const missedEvents = { missed: true, no_answer: true, timeout: true };

    // Unknown events: skip (never invent a fake ring).
    if (!ringEvents[event] && !clearEvents[event] && !missedEvents[event]) {
      return send(res, 200, {
        ok: true,
        skipped: true,
        reason: "event_not_notifiable",
        event
      });
    }

    const peerPack = await loadPeerTokens(auth, conversationId);
    if (!peerPack.ok) {
      return send(res, peerPack.status || 400, { error: peerPack.error });
    }
    /* Group/channel/community calls: mesh cap 4; rollback via env. */
    if (peerPack.isGroup) {
      const groupN =
        (Array.isArray(peerPack.peerIds) ? peerPack.peerIds.length : 0) + 1;
      const meshOff =
        String(process.env.HAVKAR_GROUP_MESH_PROD || "").toLowerCase() ===
        "false";
      if (meshOff) {
        return send(res, 200, {
          ok: true,
          skipped: "group_calls_deferred",
          reason: "group mesh rollback",
          guaranteed: false
        });
      }
      if (groupN > 4) {
        return send(res, 200, {
          ok: true,
          skipped: "group_calls_capacity_exceeded",
          reason: "mesh cap is 4 participants",
          guaranteed: false
        });
      }
    }
    const peerIds = Array.isArray(peerPack.peerIds)
      ? peerPack.peerIds
      : peerPack.peerId
        ? [peerPack.peerId]
        : [];
    if (!peerIds.length && !(peerPack.tokens || []).length) {
      return send(res, 200, {
        ok: true,
        dispatched: 0,
        guaranteed: false,
        skipped: peerPack.skipped || "no_eligible_peers"
      });
    }

    let callTokens = peerPack.tokens || [];
    if (ringEvents[event] || missedEvents[event]) {
      try {
        const adminCall = getAdminClient();
        const prefsClient = adminCall.ok
          ? adminCall.client
          : getUserScopedClient(auth.accessToken).client;
        if (prefsClient && peerIds.length) {
          const prefs = await prefsClient
            .from("messenger_notify_prefs")
            .select("user_id,calls_enabled")
            .in("user_id", peerIds);
          const off = new Set();
          (prefs.data || []).forEach(function (row) {
            if (row && row.calls_enabled === false) {
              off.add(String(row.user_id));
            }
          });
          if (off.size) {
            callTokens = callTokens.filter(function (t) {
              const uid = String((t && t.user_id) || "");
              return !uid || !off.has(uid);
            });
            if (!callTokens.length) {
              return send(res, 200, {
                ok: true,
                skipped: "prefs_calls_off",
                guaranteed: false
              });
            }
          }
        }
      } catch (_prefsCall) {}
    }

    const callTag = "havkar-call-" + callId;
    const missedTag = "havkar-missed-" + callId;

    // Clear path: push a call_clear payload so closed-browser tray can drop the ring.
    // Does NOT show a new ringing notification (SW closes by tag).
    if (clearEvents[event]) {
      const clearPayload = {
        kind: "call_clear",
        action: "clear",
        title: "HAVKAR",
        body: "تماس پایان یافت",
        conversation_id: conversationId,
        call_id: callId,
        modality: modality,
        tag: callTag,
        event: event
      };
      const cleared = await dispatchToTokens(
        auth,
        conversationId,
        callTokens,
        clearPayload
      );
      return send(res, 200, {
        ok: true,
        cleared: true,
        event: event,
        peer_id: peerPack.peerId,
        peer_ids: peerIds,
        token_count: callTokens.length,
        results: cleared.results,
        summary: cleared.summary,
        guaranteed: false,
        auth_project: auth.auth_project
      });
    }

    // Missed / no-answer: drop ring tag via clear semantics on clients, then
    // leave a non-interactive missed-call notification (no plaintext beyond name).
    if (missedEvents[event]) {
      try {
        const userDedupe = getUserScopedClient(auth.accessToken);
        const adminDedupe = getAdminClient();
        const dedupeClient = userDedupe.ok
          ? userDedupe.client
          : adminDedupe.ok
            ? adminDedupe.client
            : null;
        if (dedupeClient) {
          const claim = await dedupeClient.rpc("havkar_messenger_push_dedupe_claim", {
            p_dedupe_key: "missed:" + callId
          });
          if (!claim.error && claim.data === false) {
            return send(res, 200, {
              ok: true,
              skipped: "duplicate_missed_notify",
              guaranteed: false
            });
          }
        }
      } catch (_dedupeMiss) {}

      const missedTitle =
        modality === "video" ? "تماس تصویری از‌دست‌رفته" : "تماس صوتی از‌دست‌رفته";
      const missedPayload = {
        kind: "missed_call",
        title: missedTitle,
        body: callerName,
        url: chatUrl(conversationId),
        conversation_id: conversationId,
        call_id: callId,
        modality: modality,
        tag: missedTag,
        event: event
      };
      const missed = await dispatchToTokens(
        auth,
        conversationId,
        callTokens,
        missedPayload
      );
      return send(res, 200, {
        ok: true,
        missed: true,
        event: event,
        peer_id: peerPack.peerId,
        peer_ids: peerIds,
        token_count: callTokens.length,
        results: missed.results,
        summary: missed.summary,
        guaranteed: false,
        auth_project: auth.auth_project
      });
    }

    const title =
      modality === "video" ? "تماس تصویری ورودی" : "تماس صوتی ورودی";
    const payload = {
      kind: "call",
      title: title,
      body: callerName + " · " + new Date().toISOString().slice(11, 16) + " UTC",
      url: chatUrl(conversationId, "hm_incoming_call=1&call_id=" + encodeURIComponent(callId)),
      conversation_id: conversationId,
      call_id: callId,
      modality: modality,
      tag: callTag
    };

    const dispatched = await dispatchToTokens(
      auth,
      conversationId,
      callTokens,
      payload
    );

    return send(res, 200, {
      ok: true,
      peer_id: peerPack.peerId,
      peer_ids: peerIds,
      token_count: callTokens.length,
      results: dispatched.results,
      summary: dispatched.summary,
      guaranteed: false,
      auth_project: auth.auth_project
    });
  }

  return send(res, 400, { error: "unknown_action" });
}

module.exports = {
  handler,
  vapidPublicJwk,
  b64url,
  resolveNotifySupabase,
  // exported for tests
  _test: {
    sendWebPush,
    sendFcmLegacy,
    sendFcmHttpV1,
    sendFcm,
    sendApns,
    sendApnsVoip,
    runApnsDummyTokenProbe,
    summarizeApnsProbeResult,
    APNS_PROBE_DUMMY_TOKEN,
    buildVoipApnsPayload,
    buildAlertApnsBody,
    isVoipTokenRow,
    postApnsHttp2,
    fcmHttpV1Configured,
    fcmLegacyConfigured,
    missingPushSecrets,
    resolveNotifySupabase,
    apnsConfigured,
    googleServicesJsonInRepo,
    apnsHost,
    getApnsJwt,
    fcmCollapseKey,
    looksLikeApnsDeviceToken,
    preferNativeOverWeb,
    fcmDataOnlyKind,
    fcmAndroidDataOnlyKind,
    chatUrl,
    fcmProjectId,
    getFcmAccessToken,
    conversationIsGroupish,
    uniqueUuidList,
    filterTokensByPeerPrefs,
    loadPeerTokensAdmin,
    normalizeApnsDeviceToken
  }
};
