/**
 * HAVKAR Messenger voice/video readiness + signaling helpers.
 * Production stays OFF until Owner-authorized flags + real TURN secrets.
 * Never invents TURN credentials or pretends a call is live.
 */

const crypto = require("crypto");

const SIGNAL_KINDS = Object.freeze([
  "offer",
  "answer",
  "ice_candidate",
  "hangup",
  "reject",
  "ringing"
]);

const REQUIRED_TURN_SECRETS = Object.freeze([
  "HAVKAR_TURN_URL",
  "HAVKAR_TURN_USERNAME",
  "HAVKAR_TURN_CREDENTIAL"
]);

const REQUIRED_LIVE_FLAGS = Object.freeze([
  "HAVKAR_MESSENGER_CALLS_ENABLED",
  "HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED"
]);

function flagTrue(env, name) {
  return String(env[name] || "").trim().toLowerCase() === "true";
}

function iceServersFromEnv(env = process.env) {
  const servers = [{ urls: "stun:stun.l.google.com:19302" }];
  const turnUrl = String(env.HAVKAR_TURN_URL || "").trim();
  const turnUser = String(env.HAVKAR_TURN_USERNAME || "").trim();
  const turnCred = String(env.HAVKAR_TURN_CREDENTIAL || "").trim();
  const turnConfigured = Boolean(turnUrl && turnUser && turnCred);
  if (turnConfigured) {
    servers.push({
      urls: turnUrl,
      username: turnUser,
      credential: turnCred
    });
  }
  return {
    iceServers: servers,
    turn_configured: turnConfigured,
    stun_only: !turnConfigured,
    note: turnConfigured
      ? "TURN present for NAT traversal."
      : "Public STUN only until HAVKAR_TURN_* secrets are bound."
  };
}

function messengerCallsReadiness(env = process.env) {
  const ice = iceServersFromEnv(env);
  const enabled = flagTrue(env, "HAVKAR_MESSENGER_CALLS_ENABLED");
  const ownerAuthorized = flagTrue(env, "HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED");
  const testMode = flagTrue(env, "HAVKAR_MESSENGER_CALLS_TEST_MODE");

  const missing = [];
  if (!enabled) missing.push("HAVKAR_MESSENGER_CALLS_ENABLED");
  if (!ownerAuthorized) missing.push("HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED");
  if (!ice.turn_configured) {
    REQUIRED_TURN_SECRETS.forEach((name) => missing.push(name));
  }

  const productionLive = missing.length === 0;
  const authorizedTest =
    testMode && ice.turn_configured && !productionLive && enabled;

  return {
    adapter: "messenger_calls",
    architecture: "webrtc_1to1_membership_gated",
    production_calls: productionLive ? "READY" : "OFF",
    voice: productionLive || authorizedTest ? "READY" : "BLOCKED",
    video: productionLive || authorizedTest ? "READY" : "BLOCKED",
    live_sessions_allowed: productionLive || authorizedTest,
    production_live: productionLive,
    authorized_test_sessions_allowed: authorizedTest,
    flags: {
      HAVKAR_MESSENGER_CALLS_ENABLED: enabled,
      HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED: ownerAuthorized,
      HAVKAR_MESSENGER_CALLS_TEST_MODE: testMode
    },
    ice: {
      turn_configured: ice.turn_configured,
      stun_only: ice.stun_only,
      note: ice.note
    },
    missing_requirements: missing,
    external_secrets_required: ice.turn_configured ? [] : REQUIRED_TURN_SECRETS.slice(),
    signaling: {
      transport: "supabase_rpc_plus_realtime",
      kinds: SIGNAL_KINDS.slice(),
      membership_acl: true,
      anonymous_join: false,
      group_sfu: "deferred"
    },
    security: {
      conversation_membership_required: true,
      ice_credentials_public_status: false,
      media_recording_default: "OFF",
      e2ee_media_path: "dtls_srtp_browser_default"
    },
    blocker: productionLive
      ? null
      : "Messenger voice/video stays OFF until Owner sets HAVKAR_MESSENGER_CALLS_ENABLED + HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED and binds real HAVKAR_TURN_* secrets. No simulated calls."
  };
}

function publicMessengerCallsStatus(env = process.env) {
  const ready = messengerCallsReadiness(env);
  return {
    ok: true,
    action: "messenger_calls_status",
    production_calls: ready.production_calls,
    voice: { status: ready.voice, reason: ready.blocker },
    video: { status: ready.video, reason: ready.blocker },
    live_sessions_allowed: ready.live_sessions_allowed === true,
    authorized_test_sessions_allowed: ready.authorized_test_sessions_allowed === true,
    readiness: {
      adapter: ready.adapter,
      architecture: ready.architecture,
      flags: ready.flags,
      ice: ready.ice,
      missing_requirements: ready.missing_requirements,
      signaling: ready.signaling,
      security: ready.security
    },
    external_secrets_required: ready.external_secrets_required,
    note: ready.blocker,
    ui: "/calls.html"
  };
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || "")
  );
}

/**
 * Pure ACL check for call access. membershipIds = conversation participant user ids.
 * blockedPeerIds = user ids blocked either direction relative to caller.
 */
function authorizeCallAccess({
  callerId,
  calleeId,
  conversationId,
  membershipIds,
  blockedPeerIds,
  isGroup
} = {}) {
  if (!isUuid(callerId)) {
    return { ok: false, error: "caller_required" };
  }
  if (!isUuid(calleeId)) {
    return { ok: false, error: "callee_required" };
  }
  if (!isUuid(conversationId)) {
    return { ok: false, error: "conversation_required" };
  }
  if (String(callerId) === String(calleeId)) {
    return { ok: false, error: "cannot_call_self" };
  }
  if (isGroup === true) {
    return {
      ok: false,
      error: "group_calls_deferred",
      reason: "1:1 only until SFU + cost approval."
    };
  }
  const members = Array.isArray(membershipIds)
    ? membershipIds.map((id) => String(id))
    : [];
  if (!members.includes(String(callerId)) || !members.includes(String(calleeId))) {
    return { ok: false, error: "not_conversation_party" };
  }
  const blocked = new Set(
    (Array.isArray(blockedPeerIds) ? blockedPeerIds : []).map((id) => String(id))
  );
  if (blocked.has(String(calleeId)) || blocked.has(String(callerId))) {
    return { ok: false, error: "blocked_by_user" };
  }
  return {
    ok: true,
    caller_id: String(callerId),
    callee_id: String(calleeId),
    conversation_id: String(conversationId),
    modality_allowed: ["voice", "video"]
  };
}

function validateSignalPayload(input = {}) {
  const kind = String(input.kind || "").trim().toLowerCase();
  if (!SIGNAL_KINDS.includes(kind)) {
    return { ok: false, error: "invalid_signal_kind", allowed: SIGNAL_KINDS.slice() };
  }
  if (!isUuid(input.call_id)) {
    return { ok: false, error: "call_id_required" };
  }
  if (!isUuid(input.conversation_id)) {
    return { ok: false, error: "conversation_required" };
  }
  if (!isUuid(input.from_user_id)) {
    return { ok: false, error: "from_user_required" };
  }
  if (!isUuid(input.to_user_id)) {
    return { ok: false, error: "to_user_required" };
  }
  if (String(input.from_user_id) === String(input.to_user_id)) {
    return { ok: false, error: "invalid_signal_party" };
  }
  const payload = input.payload;
  if (kind === "offer" || kind === "answer") {
    if (!payload || typeof payload !== "object" || typeof payload.sdp !== "string") {
      return { ok: false, error: "sdp_required" };
    }
    if (!payload.type || String(payload.type) !== kind) {
      return { ok: false, error: "sdp_type_mismatch" };
    }
  }
  if (kind === "ice_candidate") {
    if (!payload || typeof payload !== "object") {
      return { ok: false, error: "ice_candidate_required" };
    }
  }
  return {
    ok: true,
    signal: {
      kind,
      call_id: String(input.call_id),
      conversation_id: String(input.conversation_id),
      from_user_id: String(input.from_user_id),
      to_user_id: String(input.to_user_id),
      payload: payload && typeof payload === "object" ? payload : {}
    }
  };
}

function createOpaqueToken(prefix) {
  return `${prefix}_${crypto.randomBytes(24).toString("base64url")}`;
}

/**
 * Create an authorized call session descriptor.
 * Returns blocked unless readiness allows live/test sessions.
 * Never returns iceServers on public/blocked paths.
 */
function createMessengerCallSession(input = {}, env = process.env) {
  const ready = messengerCallsReadiness(env);
  const modality = String(input.modality || "voice").trim().toLowerCase();
  if (modality !== "voice" && modality !== "video") {
    return { ok: false, error: "invalid_modality", allowed: ["voice", "video"] };
  }

  const acl = authorizeCallAccess({
    callerId: input.caller_id,
    calleeId: input.callee_id,
    conversationId: input.conversation_id,
    membershipIds: input.membership_ids,
    blockedPeerIds: input.blocked_peer_ids,
    isGroup: input.is_group
  });
  if (!acl.ok) {
    return { ok: false, error: acl.error, reason: acl.reason || null };
  }

  if (!ready.live_sessions_allowed) {
    return {
      ok: false,
      error: "messenger_calls_blocked",
      status: "BLOCKED",
      production_calls: "OFF",
      readiness: {
        missing_requirements: ready.missing_requirements,
        ice: ready.ice,
        flags: ready.flags
      },
      reason: ready.blocker
    };
  }

  const ice = iceServersFromEnv(env);
  const callId = createOpaqueToken("mcall");
  return {
    ok: true,
    action: "messenger_calls_session_create",
    session: {
      id: callId,
      modality,
      conversation_id: acl.conversation_id,
      caller_id: acl.caller_id,
      callee_id: acl.callee_id,
      created_at: new Date().toISOString(),
      mode: ready.production_live ? "production" : "authorized_test",
      iceServers: ice.iceServers,
      controls: {
        mute: true,
        camera: modality === "video",
        camera_switch: modality === "video",
        reconnect: true,
        end_call: true
      },
      recording: "OFF"
    },
    signaling: {
      token: createOpaqueToken("msig"),
      expires_in_sec: 600,
      kinds: SIGNAL_KINDS.slice()
    }
  };
}

function endMessengerCallSession(callId) {
  const id = String(callId || "").trim();
  if (!id) return { ok: false, error: "call_id_required" };
  return {
    ok: true,
    action: "messenger_calls_session_end",
    call_id: id,
    ended_at: new Date().toISOString(),
    media_recorded: false
  };
}

module.exports = {
  SIGNAL_KINDS,
  REQUIRED_TURN_SECRETS,
  REQUIRED_LIVE_FLAGS,
  iceServersFromEnv,
  messengerCallsReadiness,
  publicMessengerCallsStatus,
  authorizeCallAccess,
  validateSignalPayload,
  createMessengerCallSession,
  endMessengerCallSession
};
