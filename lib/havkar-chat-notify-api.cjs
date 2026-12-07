/*
 * Chat / call Web Push after confirmed persistence or outgoing ring.
 * Preview Messenger Dual-Inbox Auth is Staging — validate JWT against Staging,
 * never against Production service_role (that caused 401 invalid_session).
 * Web Push uses VAPID env keys when present. FCM optional via FCM_SERVER_KEY.
 * Never claims delivery when permission denied or tokens missing.
 * Never bypasses auth.
 */

const { createClient } = require("@supabase/supabase-js");
const {
  formatCallPreview,
  isCallPayload
} = require("./havkar-messenger-call-preview.cjs");

function env(name) {
  return String(process.env[name] || "").trim();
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

/** Public Staging publishable key (same as havkar-supabase-config.js). Not a secret. */
const STAGING_URL_DEFAULT = "https://keglioewbkgdabsizvys.supabase.co";
const STAGING_PUBLISHABLE_DEFAULT =
  "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";

/**
 * Preview Dual-Inbox uses Staging Auth/DB in the browser.
 * Align server Auth + data with Staging on Preview; Production hosts stay Production.
 * Never pair a Production service_role key with the Staging URL.
 */
function resolveNotifySupabase(envObj = process.env) {
  const preview =
    String(envObj.VERCEL_ENV || "").trim().toLowerCase() === "preview";
  if (preview) {
    const url =
      env("HAVKAR_STAGING_SUPABASE_URL") ||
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
    env("HAVKAR_STAGING_SUPABASE_URL");
  const service = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  const publishable =
    env("SUPABASE_ANON_KEY") ||
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY") ||
    env("HAVKAR_STAGING_PUBLISHABLE_KEY") ||
    "";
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

/**
 * Legacy FCM HTTP. Call payloads are data-only + high priority so the Android
 * shell can render CallStyle without embedding private chat text in the system
 * notification body. Message payloads may include a short non-secret preview
 * only when the client requested a tray title (never invents secrets).
 * Requires FCM_SERVER_KEY / HAVKAR_FCM_SERVER_KEY — absent ⇒ skipped, not faked.
 */
async function sendFcmLegacy(token, payload) {
  const serverKey = env("FCM_SERVER_KEY") || env("HAVKAR_FCM_SERVER_KEY");
  if (!serverKey) {
    return { ok: false, skipped: true, reason: "fcm_not_configured" };
  }
  try {
    const kind = String((payload && payload.kind) || "message");
    const isCall = kind === "call" || kind === "call_clear";
    const data = {
      conversation_id: String((payload && payload.conversation_id) || ""),
      message_id: String((payload && payload.message_id) || ""),
      call_id: String((payload && payload.call_id) || ""),
      kind: kind,
      modality: String((payload && payload.modality) || ""),
      tag: String((payload && payload.tag) || ""),
      event: String((payload && payload.event) || ""),
      url: String((payload && payload.url) || ""),
      // Public caller label only — never private message body.
      caller_name: String((payload && payload.caller_name) || "").slice(0, 80),
      title: String((payload && payload.title) || "HAVKAR").slice(0, 80)
    };
    const body = {
      to: token,
      priority: "high",
      content_available: true,
      data: data
    };
    if (!isCall) {
      // Generic tray for messages only; still avoid dumping long private text.
      body.notification = {
        title: String((payload && payload.title) || "HAVKAR").slice(0, 80),
        body: String((payload && payload.body) || "پیام جدید").slice(0, 120),
        click_action: String((payload && payload.url) || ""),
        sound: "default",
        tag: String((payload && payload.tag) || "")
      };
    }
    const res = await fetch("https://fcm.googleapis.com/fcm/send", {
      method: "POST",
      headers: {
        Authorization: "key=" + serverKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      return { ok: false, error: "fcm_http_" + res.status };
    }
    return { ok: true, mode: isCall ? "fcm_data_call" : "fcm_notify" };
  } catch (err) {
    return { ok: false, error: String(err && err.message) };
  }
}

function chatUrl(conversationId, extra) {
  const q =
    "havkar_db=staging&conversation_id=" +
    encodeURIComponent(conversationId || "");
  const more = extra ? "&" + extra : "";
  return "/chat.html?" + q + more;
}

async function loadPeerTokens(auth, conversationId) {
  const admin = getAdminClient();
  if (admin.ok) {
    const conv = await admin.client
      .from("conversations")
      .select("id,buyer_id,seller_id")
      .eq("id", conversationId)
      .maybeSingle();
    if (conv.error || !conv.data) {
      return { ok: false, error: "conversation_not_found", status: 404 };
    }
    const peerId =
      String(conv.data.buyer_id) === String(auth.user.id)
        ? conv.data.seller_id
        : String(conv.data.seller_id) === String(auth.user.id)
          ? conv.data.buyer_id
          : null;
    if (!peerId) {
      return { ok: false, error: "not_conversation_party", status: 403 };
    }
    const tokens = await admin.client
      .from("havkar_push_device_tokens")
      .select("id,platform,endpoint,p256dh,auth_secret,fcm_token")
      .eq("user_id", peerId)
      .is("revoked_at", null)
      .limit(20);
    return {
      ok: true,
      peerId,
      tokens: tokens.data || [],
      mode: "admin"
    };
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
    .select("id,buyer_id,seller_id")
    .eq("id", conversationId)
    .maybeSingle();
  const peerId =
    conv.data &&
    (String(conv.data.buyer_id) === String(auth.user.id)
      ? conv.data.seller_id
      : conv.data.buyer_id);
  return {
    ok: true,
    peerId: peerId || null,
    tokens: rpc.data || [],
    mode: "user_rpc"
  };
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

async function dispatchToTokens(auth, conversationId, tokens, payload) {
  const results = [];
  for (const token of tokens || []) {
    let result;
    if (token.fcm_token) {
      result = await sendFcmLegacy(token.fcm_token, payload);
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
    results.push(result);
  }
  const summary = {
    sent: results.filter(function (r) {
      return r && r.ok;
    }).length,
    failed: results.filter(function (r) {
      return r && !r.ok && !r.skipped;
    }).length,
    skipped: results.filter(function (r) {
      return r && r.skipped;
    }).length,
    pruned: results.filter(function (r) {
      return r && r.pruned;
    }).length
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

  const auth = await authenticate(req);
  if (!auth.ok) return send(res, auth.status, { error: auth.error });

  if (action === "status" || req.method === "GET") {
    return send(res, 200, {
      ok: true,
      configured: true,
      web_push_configured: Boolean(
        vapidPublicJwk() && env("HAVKAR_VAPID_PRIVATE_KEY")
      ),
      vapid_public_key: vapidPublicJwk() || null,
      fcm_configured: Boolean(env("FCM_SERVER_KEY") || env("HAVKAR_FCM_SERVER_KEY")),
      auth_project: auth.auth_project,
      note:
        "Push delivery requires OS permission, active device token, and network. Denied permission, killed browser process, OEM battery savers, or offline devices are not claimed as delivered."
    });
  }

  if (action === "register") {
    const platform = String((req.body && req.body.platform) || "web");
    const endpoint = String((req.body && req.body.endpoint) || "").trim();
    const p256dh = String((req.body && req.body.p256dh) || "").trim() || null;
    const authSecret = String((req.body && req.body.auth) || "").trim() || null;
    const fcmToken = String((req.body && req.body.fcm_token) || "").trim() || null;
    if (!endpoint && !fcmToken) {
      return send(res, 400, { error: "endpoint_or_fcm_token_required" });
    }
    const row = {
      user_id: auth.user.id,
      platform: ["web", "android", "ios"].indexOf(platform) >= 0 ? platform : "web",
      endpoint: endpoint || "fcm:" + fcmToken,
      p256dh: p256dh,
      auth_secret: authSecret,
      fcm_token: fcmToken,
      user_agent: String((req.headers && req.headers["user-agent"]) || "").slice(0, 400),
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
    const fcmToken = String((req.body && req.body.fcm_token) || "").trim();
    if (!endpoint && !fcmToken) {
      return send(res, 400, { error: "endpoint_or_fcm_token_required" });
    }
    const admin = getAdminClient();
    const now = new Date().toISOString();
    if (admin.ok) {
      let q = admin.client
        .from("havkar_push_device_tokens")
        .update({ revoked_at: now })
        .eq("user_id", auth.user.id)
        .is("revoked_at", null);
      if (endpoint) q = q.eq("endpoint", endpoint);
      if (fcmToken) q = q.eq("fcm_token", fcmToken);
      await q;
      return send(res, 200, { ok: true, revoked: true });
    }
    const userClient = getUserScopedClient(auth.accessToken);
    if (!userClient.ok) {
      return send(res, 503, { error: userClient.error });
    }
    if (endpoint) {
      await userClient.client.rpc("havkar_revoke_push_endpoint", {
        p_endpoint: endpoint
      });
      await userClient.client
        .from("havkar_push_device_tokens")
        .update({ revoked_at: now })
        .eq("endpoint", endpoint);
    }
    if (fcmToken) {
      await userClient.client
        .from("havkar_push_device_tokens")
        .update({ revoked_at: now })
        .eq("fcm_token", fcmToken);
    }
    return send(res, 200, { ok: true, revoked: true });
  }

  // Logout / multi-device: revoke every active token for this user (web + FCM).
  if (action === "unregister_all") {
    const admin = getAdminClient();
    const now = new Date().toISOString();
    if (admin.ok) {
      const { error, count } = await admin.client
        .from("havkar_push_device_tokens")
        .update({ revoked_at: now }, { count: "exact" })
        .eq("user_id", auth.user.id)
        .is("revoked_at", null);
      if (error) return send(res, 400, { error: error.message });
      return send(res, 200, { ok: true, revoked_all: true, count: count || 0 });
    }
    const userClient = getUserScopedClient(auth.accessToken);
    if (!userClient.ok) {
      return send(res, 503, { error: userClient.error });
    }
    const { error } = await userClient.client
      .from("havkar_push_device_tokens")
      .update({ revoked_at: now })
      .eq("user_id", auth.user.id)
      .is("revoked_at", null);
    if (error) return send(res, 400, { error: error.message });
    return send(res, 200, { ok: true, revoked_all: true });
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

    const peerPack = await loadPeerTokens(auth, conversationId);
    if (!peerPack.ok) {
      return send(res, peerPack.status || 400, { error: peerPack.error });
    }
    if (!peerPack.peerId) {
      return send(res, 200, { ok: true, dispatched: 0, guaranteed: false });
    }

    // Respect peer notify prefs when table exists (nine-gaps).
    try {
      const prefsClient = admin.ok ? admin.client : dataClient;
      const prefs = await prefsClient
        .from("messenger_notify_prefs")
        .select("messages_enabled, groups_enabled, channels_enabled")
        .eq("user_id", peerPack.peerId)
        .maybeSingle();
      const convKind = await prefsClient
        .from("conversations")
        .select("kind,is_group")
        .eq("id", conversationId)
        .maybeSingle();
      const kind = (convKind.data && convKind.data.kind) || (convKind.data && convKind.data.is_group ? "group" : "dm");
      if (prefs.data) {
        if (kind === "channel" && prefs.data.channels_enabled === false) {
          return send(res, 200, { ok: true, skipped: "prefs_channels_off", guaranteed: false });
        }
        if (kind === "group" && prefs.data.groups_enabled === false) {
          return send(res, 200, { ok: true, skipped: "prefs_groups_off", guaranteed: false });
        }
        if (kind === "dm" && prefs.data.messages_enabled === false) {
          return send(res, 200, { ok: true, skipped: "prefs_messages_off", guaranteed: false });
        }
      }
    } catch (_prefsMsg) {}

    const rawPreview = String(msg.data.message_text || "");
    let preview;
    if (hideBody) {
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
      peerPack.tokens,
      payload
    );

    return send(res, 200, {
      ok: true,
      peer_id: peerPack.peerId,
      token_count: (peerPack.tokens || []).length,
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

    // Unknown events: skip (never invent a fake ring).
    if (!ringEvents[event] && !clearEvents[event]) {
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
    if (!peerPack.peerId) {
      return send(res, 200, { ok: true, dispatched: 0, guaranteed: false });
    }

    if (ringEvents[event]) {
      try {
        const adminCall = getAdminClient();
        const prefsClient = adminCall.ok
          ? adminCall.client
          : getUserScopedClient(auth.accessToken).client;
        if (prefsClient) {
          const prefs = await prefsClient
            .from("messenger_notify_prefs")
            .select("calls_enabled")
            .eq("user_id", peerPack.peerId)
            .maybeSingle();
          if (prefs.data && prefs.data.calls_enabled === false) {
            return send(res, 200, {
              ok: true,
              skipped: "prefs_calls_off",
              guaranteed: false
            });
          }
        }
      } catch (_prefsCall) {}
    }

    const callTag = "havkar-call-" + callId;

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
        peerPack.tokens,
        clearPayload
      );
      return send(res, 200, {
        ok: true,
        cleared: true,
        event: event,
        peer_id: peerPack.peerId,
        token_count: (peerPack.tokens || []).length,
        results: cleared.results,
        summary: cleared.summary,
        guaranteed: false,
        auth_project: auth.auth_project
      });
    }

    const title =
      modality === "video" ? "تماس تصویری ورودی" : "تماس صوتی ورودی";
    const payload = {
      kind: "call",
      title: title,
      // Caller display name only — never private chat message text.
      body: callerName + " · " + new Date().toISOString().slice(11, 16) + " UTC",
      caller_name: callerName,
      url: chatUrl(conversationId, "hm_incoming_call=1&call_id=" + encodeURIComponent(callId)),
      conversation_id: conversationId,
      call_id: callId,
      modality: modality,
      tag: callTag
    };

    const dispatched = await dispatchToTokens(
      auth,
      conversationId,
      peerPack.tokens,
      payload
    );

    return send(res, 200, {
      ok: true,
      peer_id: peerPack.peerId,
      token_count: (peerPack.tokens || []).length,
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
  _test: { sendWebPush, sendFcmLegacy, resolveNotifySupabase }
};
