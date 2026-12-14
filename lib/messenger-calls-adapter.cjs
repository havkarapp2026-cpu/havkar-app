/**
 * HAVKAR Messenger voice/video readiness + signaling helpers.
 * Production stays OFF until Owner-authorized flags.
 * Free path: HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY=true uses public STUN only (EUR 0).
 * TURN/Metered remains optional for restricted NATs; never invents TURN credentials.
 */

const crypto = require("crypto");
const groupCallsGate = require("../havkar-messenger-group-calls-gate.js");
const {
  turnConfigured,
  permanentTurnConfigured,
  ephemeralMintAvailable,
  issueEphemeralIceServers,
  ensureWarmMeteredSlot,
  getMeteredOwnerDiagnostics,
  getRuntimeTurnEnvFingerprint,
  publicIceMintResult,
  probeTurnFromEnv,
  resolveMeteredApiBase,
  fetchMeteredUsage,
  fetchMeteredUsageCharges,
  meteredEphemeralSelfcheck,
  classifyStun438,
  allowRate,
  clampTtl,
  DEFAULT_TTL_SEC,
  SLOT_TTL_SEC,
  CAP_SOFT_LIMIT_GB,
  FREE_PUBLIC_STUN_SERVERS
} = require("./messenger-turn-ephemeral.cjs");

const SIGNAL_KINDS = Object.freeze([
  "offer",
  "answer",
  "ice_candidate",
  "hangup",
  "reject",
  "ringing",
  "ice_restart",
  "accepted",
  "modality_request",
  "modality_accept",
  "modality_reject",
  "screen_share_request",
  "screen_share_stop",
  "mesh_offer",
  "mesh_answer",
  "mesh_ice",
  "mesh_leave"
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

/** Owner-authorized EUR-0 path: public STUN only (no TURN billing). */
function stunOnlyAllowed(env = process.env) {
  return flagTrue(env, "HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY");
}

/**
 * Preview-limited test allowlist: comma/space-separated account UUIDs.
 * Empty / missing → no limited test enable (Owner must supply the two accounts).
 */
function parseTestAllowlist(env = process.env) {
  const raw = String(env.HAVKAR_MESSENGER_CALLS_TEST_ALLOWLIST || "").trim();
  if (!raw) return [];
  const ids = raw
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(ids)];
}

function isOnTestAllowlist(userId, allowlist) {
  if (!userId || !Array.isArray(allowlist) || allowlist.length === 0) return false;
  return allowlist.includes(String(userId).trim().toLowerCase());
}

/**
 * Server-side ICE readiness from env names only.
 * Permanent username/credential are NEVER attached for client use here.
 */
function iceServersFromEnv(env = process.env) {
  const configured = turnConfigured(env);
  const permanent = permanentTurnConfigured(env);
  const ephemeral = ephemeralMintAvailable(env);
  const stunOk = stunOnlyAllowed(env);
  let note = "Public STUN only until HAVKAR_TURN_* secrets are bound.";
  if (ephemeral.ok && ephemeral.mode === "metered_api") {
    note = permanent
      ? "Metered dynamic ICE mint ready (static CREDENTIAL optional for allocate probe only)."
      : "Metered dynamic ICE mint ready without static HAVKAR_TURN_CREDENTIAL.";
  } else if (configured && ephemeral.mode === "metered_api_incomplete") {
    note =
      ephemeral.note ||
      "Metered secretKey is present but HAVKAR_TURN_API_BASE (https://<appname>.metered.live) is missing.";
  } else if (configured && ephemeral.ok) {
    note = "TURN bound; short-lived client ICE minting available.";
  } else if (configured) {
    note =
      "TURN bound server-side; client ICE requires ephemeral mint (API secret or hmac mode).";
  } else if (stunOk) {
    note =
      "EUR-0 STUN-only mode: public Google/Cloudflare STUN. Direct peer connection when NAT allows; restricted/mobile NATs may fail without free-tier TURN.";
  }
  return {
    // Intentionally STUN-only in this descriptor — permanent TURN secrets stay server-side.
    iceServers: FREE_PUBLIC_STUN_SERVERS.slice(),
    turn_configured: configured,
    permanent_turn_configured: permanent,
    stun_only: !configured,
    stun_only_allowed: stunOk,
    ephemeral_client_ready: ephemeral.ok === true || (stunOk && !configured),
    ephemeral_mode: ephemeral.ok ? ephemeral.mode || "none" : stunOk && !configured ? "stun_only_free" : ephemeral.mode || "none",
    note
  };
}

function messengerCallsReadiness(env = process.env) {
  const ice = iceServersFromEnv(env);
  const enabled = flagTrue(env, "HAVKAR_MESSENGER_CALLS_ENABLED");
  const ownerAuthorized = flagTrue(env, "HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED");
  const testMode = flagTrue(env, "HAVKAR_MESSENGER_CALLS_TEST_MODE");
  const testAllowlist = parseTestAllowlist(env);
  const stunOk = stunOnlyAllowed(env);

  const missing = [];
  if (!enabled) missing.push("HAVKAR_MESSENGER_CALLS_ENABLED");
  if (!ownerAuthorized) missing.push("HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED");
  if (!ice.turn_configured && !stunOk) {
    REQUIRED_TURN_SECRETS.forEach((name) => missing.push(name));
    missing.push("HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY");
  }

  const productionLive = missing.length === 0;
  // Limited Preview test: ENABLED + TEST_MODE + allowlist (≥2) + ICE path
  // (TURN when bound, else Owner-authorized STUN-only — EUR 0, NAT-limited).
  // Never open test sessions to all Preview users when allowlist is empty.
  const previewIceOk = ice.turn_configured || stunOk;
  const authorizedTest =
    testMode &&
    previewIceOk &&
    !productionLive &&
    enabled &&
    testAllowlist.length >= 2;

  let blocker = null;
  if (productionLive) {
    blocker = null;
  } else if (
    testMode &&
    enabled &&
    previewIceOk &&
    !productionLive &&
    testAllowlist.length < 2
  ) {
    blocker =
      "Preview limited test requires HAVKAR_MESSENGER_CALLS_TEST_ALLOWLIST with at least two authorized account UUIDs (caller+callee). Account IDs were not provided — calls stay BLOCKED.";
  } else if (enabled && ownerAuthorized && !ice.turn_configured && !stunOk) {
    blocker =
      "Flags are on but ICE path missing: bind free-tier TURN secrets OR set HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY=true (EUR 0, NAT-limited).";
  } else {
    blocker =
      "Messenger voice/video stays OFF until Owner sets HAVKAR_MESSENGER_CALLS_ENABLED + HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED and either binds TURN or allows STUN-only. No simulated calls.";
  }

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
      HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY: stunOk,
      HAVKAR_MESSENGER_CALLS_TEST_MODE: testMode,
      HAVKAR_MESSENGER_CALLS_TEST_ALLOWLIST_COUNT: testAllowlist.length
    },
    ice: {
      turn_configured: ice.turn_configured,
      stun_only: ice.stun_only,
      stun_only_allowed: stunOk,
      ephemeral_client_ready: ice.ephemeral_client_ready === true,
      ephemeral_mode: ice.ephemeral_mode,
      metered_api_base_ready: resolveMeteredApiBase(env).ok === true,
      note: ice.note
    },
    missing_requirements: missing,
    external_secrets_required:
      ice.turn_configured || stunOk ? [] : REQUIRED_TURN_SECRETS.slice(),
    cost: {
      current_eur: 0,
      path: ice.turn_configured
        ? "turn_or_metered"
        : stunOk
          ? "stun_only_free"
          : "blocked",
      note:
        stunOk && !ice.turn_configured
          ? "Public STUN is EUR 0. Metered Free TURN (500MB hard-cap, no card) is optional for better NAT coverage."
          : ice.turn_configured
            ? "TURN bound — confirm provider remains on hard-capped free tier to keep EUR 0."
            : "Calls blocked until STUN-only or TURN path is authorized."
    },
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
      permanent_turn_credentials_to_browser: false,
      ephemeral_client_ice_required: ice.turn_configured === true,
      media_recording_default: "OFF",
      e2ee_media_path: "dtls_srtp_browser_default",
      preview_test_allowlist_required: true,
      preview_test_allowlist_ready: testAllowlist.length >= 2
    },
    blocker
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
    cost: ready.cost || null,
    readiness: {
      adapter: ready.adapter,
      architecture: ready.architecture,
      flags: ready.flags,
      ice: ready.ice,
      cost: ready.cost || null,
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
  isGroup,
  participant_count,
  env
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
  if (String(callerId) === String(calleeId) && isGroup !== true) {
    return { ok: false, error: "cannot_call_self" };
  }
  const members = Array.isArray(membershipIds)
    ? membershipIds.map((id) => String(id))
    : [];
  if (isGroup === true) {
    const participantCount =
      Number(participant_count) ||
      (Array.isArray(membershipIds) ? membershipIds.length : 0) ||
      0;
    const runtimeEnv = env || process.env;
    const meshCheck = groupCallsGate.assertMayStartGroupCall(participantCount, {
      env: runtimeEnv
    });
    if (!meshCheck.ok) {
      return {
        ok: false,
        error: meshCheck.error || "group_calls_deferred",
        reason: meshCheck.reason || "mesh_capacity_exceeded"
      };
    }
    if (!members.includes(String(callerId))) {
      return { ok: false, error: "not_conversation_party" };
    }
    const blocked = new Set(
      (Array.isArray(blockedPeerIds) ? blockedPeerIds : []).map((id) => String(id))
    );
    for (const mid of members) {
      if (mid !== String(callerId) && blocked.has(mid)) {
        return { ok: false, error: "blocked_by_user" };
      }
    }
    return {
      ok: true,
      mode: meshCheck.mode || "small_mesh",
      caller_id: String(callerId),
      conversation_id: String(conversationId),
      participant_count: participantCount,
      membership_ids: members,
      modality_allowed: ["voice", "video"],
      mesh_max: groupCallsGate.SMALL_MESH_MAX_PARTICIPANTS
    };
  }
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

/** Call session ids must be UUID so hangup can post idempotent chat cards via client_message_id. */
function createCallSessionId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // RFC4122-ish v4 from random bytes
  const b = crypto.randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return (
    h.slice(0, 8) +
    "-" +
    h.slice(8, 12) +
    "-" +
    h.slice(12, 16) +
    "-" +
    h.slice(16, 20) +
    "-" +
    h.slice(20)
  );
}

/**
 * Create an authorized call session descriptor.
 * Returns blocked unless readiness allows live/test sessions.
 * Never returns permanent TURN username/credential; only short-lived ICE.
 */
async function createMessengerCallSession(input = {}, env = process.env) {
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
    isGroup: input.is_group,
    participant_count:
      input.participant_count ||
      (Array.isArray(input.membership_ids) ? input.membership_ids.length : 0),
    env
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

  // Preview authorized_test: both parties must be on the Owner allowlist.
  if (!ready.production_live && ready.authorized_test_sessions_allowed) {
    const allowlist = parseTestAllowlist(env);
    const callerOk = isOnTestAllowlist(acl.caller_id, allowlist);
    const calleeOk = isOnTestAllowlist(acl.callee_id, allowlist);
    if (!callerOk || !calleeOk) {
      const failParts = [];
      if (!callerOk) failParts.push("caller");
      if (!calleeOk) failParts.push("callee");
      return {
        ok: false,
        error: "messenger_calls_not_on_allowlist",
        status: "BLOCKED",
        production_calls: "OFF",
        caller_on_allowlist: callerOk,
        callee_on_allowlist: calleeOk,
        allowlist_count: allowlist.length,
        failed_party: failParts.join("+") || "unknown",
        reason:
          "Preview limited test calls are restricted to HAVKAR_MESSENGER_CALLS_TEST_ALLOWLIST accounts only. Failed party: " +
          (failParts.join("+") || "unknown") +
          "."
      };
    }
  }

  // Prefer ephemeral TURN mint when Metered/HMAC ready; else EUR-0 public STUN.
  // Dynamic Metered path does not require static HAVKAR_TURN_CREDENTIAL.
  // Never hardcode preview-slot label — resolveSlotLabel picks prod vs preview pool.
  // When TURN/Metered is configured, do NOT silently fall back to STUN-only on mint failure
  // (that produced Owner hang: iceServers=3 stun-only + policy=relay).
  // Prefetched ICE (API overlaps membership/gate with mint) skips a second Metered round-trip.
  let publicIce = { ok: false };
  let ephemeral = null;
  const pref = input.prefetched_ice || input.prefetchedIce || null;
  if (
    pref &&
    pref.ok !== false &&
    Array.isArray(pref.iceServers) &&
    pref.iceServers.length
  ) {
    publicIce = {
      ok: true,
      mode: pref.mode || "metered_api",
      expires_in_sec: pref.expires_in_sec || DEFAULT_TTL_SEC,
      propagation_hint_sec: pref.propagation_hint_sec || 0,
      iceServers: pref.iceServers
    };
    ephemeral = pref;
  }
  const mintReady =
    ready.ice.ephemeral_client_ready === true || ready.ice.turn_configured === true;
  if (!publicIce.ok && mintReady && ready.ice.ephemeral_mode !== "stun_only_free") {
    ephemeral = await issueEphemeralIceServers(env, DEFAULT_TTL_SEC, {});
    publicIce = publicIceMintResult(ephemeral);
  }
  if (!publicIce.ok && !ready.ice.turn_configured && stunOnlyAllowed(env)) {
    publicIce = {
      ok: true,
      mode: "stun_only_free",
      expires_in_sec: 3600,
      propagation_hint_sec: 0,
      iceServers: FREE_PUBLIC_STUN_SERVERS.slice()
    };
  }
  if (!publicIce.ok) {
    return {
      ok: false,
      error: publicIce.error || (ephemeral && ephemeral.error) || "ephemeral_turn_required",
      status: "BLOCKED",
      production_calls: ready.production_calls,
      mint_http_status:
        (ephemeral && ephemeral.status != null
          ? ephemeral.status
          : null) ||
        (ephemeral && ephemeral.mint_http_status != null
          ? ephemeral.mint_http_status
          : null),
      auth_probe_status:
        ephemeral && ephemeral.auth_probe_status != null
          ? ephemeral.auth_probe_status
          : null,
      auth_probe_error:
        ephemeral && ephemeral.auth_probe_error
          ? ephemeral.auth_probe_error
          : null,
      message_code: ephemeral && ephemeral.message_code ? ephemeral.message_code : null,
      slot_cleanup_retried: ephemeral && ephemeral.slot_cleanup_retried === true,
      turn_configured: ready.ice.turn_configured === true,
      permanent_turn_configured: ready.ice.permanent_turn_configured === true,
      stun_fallback_suppressed: ready.ice.turn_configured === true,
      permanent_credentials_exposed: false,
      reason:
        (publicIce && publicIce.note) ||
        (ephemeral && ephemeral.note) ||
        (ready.ice.turn_configured
          ? "TURN mint failed; STUN-only fallback suppressed while Metered/TURN is configured."
          : "Client sessions need TURN mint or HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY=true.")
    };
  }

  const rawClientId = String(input.client_call_id || input.clientCallId || "").trim();
  const callId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    rawClientId
  )
    ? rawClientId
    : createCallSessionId();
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
      iceServers: publicIce.iceServers,
      ice_mode: publicIce.mode,
      ice_expires_in_sec: publicIce.expires_in_sec || DEFAULT_TTL_SEC,
      ice_propagation_hint_sec: publicIce.propagation_hint_sec || null,
      ice_limitation:
        publicIce.mode === "stun_only_free"
          ? "stun_only_nat_may_block"
          : null,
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

function endMessengerCallSession(callId, meta = {}) {
  const id = String(callId || "").trim();
  if (!id) return { ok: false, error: "call_id_required" };
  const durationSec = Math.max(0, Math.floor(Number(meta.duration_sec) || 0));
  const status = String(meta.status || "ended").trim().toLowerCase();
  const allowed = ["ended", "rejected", "failed", "cancelled", "missed"];
  return {
    ok: true,
    action: "messenger_calls_session_end",
    call_id: id,
    ended_at: new Date().toISOString(),
    duration_sec: durationSec,
    status: allowed.includes(status) ? status : "ended",
    modality: meta.modality === "video" ? "video" : meta.modality === "voice" ? "voice" : null,
    media_live: Boolean(meta.media_live),
    media_recorded: false,
    note:
      "Client-reported end. Durable thread card is posted by the client via havkar_send_chat_message; duration 0 unless media_live."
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
  endMessengerCallSession,
  createCallSessionId,
  createOpaqueToken,
  issueEphemeralIceServers,
  ensureWarmMeteredSlot,
  getMeteredOwnerDiagnostics,
  getRuntimeTurnEnvFingerprint,
  publicIceMintResult,
  probeTurnFromEnv,
  ephemeralMintAvailable,
  permanentTurnConfigured,
  resolveMeteredApiBase,
  fetchMeteredUsage,
  fetchMeteredUsageCharges,
  meteredEphemeralSelfcheck,
  classifyStun438,
  parseTestAllowlist,
  isOnTestAllowlist,
  allowRate,
  clampTtl,
  DEFAULT_TTL_SEC,
  SLOT_TTL_SEC,
  CAP_SOFT_LIMIT_GB
};
