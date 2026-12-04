/**
 * Messenger calls HTTP API.
 * Status is public (no ICE credentials). Session create stays blocked until armed.
 * Ephemeral ICE mint requires authenticated conversation membership.
 */

const { createClient } = require("@supabase/supabase-js");
const {
  publicMessengerCallsStatus,
  createMessengerCallSession,
  endMessengerCallSession,
  validateSignalPayload,
  authorizeCallAccess,
  probeTurnFromEnv,
  issueEphemeralIceServers,
  publicIceMintResult,
  meteredEphemeralSelfcheck,
  fetchMeteredUsage,
  allowRate,
  clampTtl,
  DEFAULT_TTL_SEC
} = require("./messenger-calls-adapter.cjs");

function env(name) {
  return String(process.env[name] || "").trim();
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function getAdminClient() {
  const url =
    env("SUPABASE_URL") ||
    env("NEXT_PUBLIC_SUPABASE_URL") ||
    env("HAVKAR_STAGING_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  if (!url || !key) return { ok: false, error: "supabase_admin_unavailable" };
  return {
    ok: true,
    client: createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  };
}

function bearer(req) {
  const h = String((req.headers && req.headers.authorization) || "");
  if (!h.toLowerCase().startsWith("bearer ")) return "";
  return h.slice(7).trim();
}

async function authenticateBearer(req, admin) {
  const token = bearer(req);
  if (!token) return { ok: false, error: "missing_bearer_token", httpStatus: 401 };
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data || !data.user) {
    return { ok: false, error: "invalid_session", httpStatus: 401 };
  }
  return { ok: true, user: data.user };
}

async function loadMembershipAndBlocks(admin, conversationId, callerId, calleeId) {
  const { data: parts, error: partErr } = await admin
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", conversationId);
  if (partErr) {
    return { ok: false, error: "membership_lookup_failed", detail: partErr.message };
  }
  const membershipIds = (parts || []).map((row) => String(row.user_id));

  const { data: conv, error: convErr } = await admin
    .from("conversations")
    .select("id,is_group")
    .eq("id", conversationId)
    .maybeSingle();
  if (convErr) {
    return { ok: false, error: "conversation_lookup_failed", detail: convErr.message };
  }
  if (!conv) {
    return { ok: false, error: "conversation_not_found" };
  }

  let blockedPeerIds = [];
  try {
    const { data: blocks } = await admin
      .from("user_blocks")
      .select("blocker_id,blocked_id")
      .or(
        `and(blocker_id.eq.${callerId},blocked_id.eq.${calleeId}),and(blocker_id.eq.${calleeId},blocked_id.eq.${callerId})`
      );
    blockedPeerIds = (blocks || []).flatMap((row) => [
      String(row.blocker_id),
      String(row.blocked_id)
    ]);
  } catch (_e) {
    blockedPeerIds = [];
  }

  return {
    ok: true,
    membershipIds,
    blockedPeerIds,
    isGroup: conv.is_group === true
  };
}

function isPreviewRuntime(envObj = process.env) {
  return String(envObj.VERCEL_ENV || "").trim().toLowerCase() === "preview";
}

async function handler(req, res) {
  const method = String(req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { ok: false, error: "method_not_allowed" });
  }

  let body = {};
  if (method === "POST") {
    body = req.body && typeof req.body === "object" ? req.body : {};
  }
  const action = String(
    (body && body.action) || (req.query && req.query.action) || "messenger_calls_status"
  ).trim();

  if (action === "messenger_calls_status" || action === "status") {
    return send(res, 200, publicMessengerCallsStatus(process.env));
  }

  if (action === "messenger_calls_metered_selfcheck") {
    // Preview-only boolean diagnostic. Never returns secrets or ICE credentials.
    if (!isPreviewRuntime(process.env)) {
      return send(res, 403, {
        ok: false,
        error: "preview_only",
        note: "Metered selfcheck is disabled outside Vercel Preview."
      });
    }
    if (!allowRate("metered_selfcheck_global", 60_000, 2)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const result = await meteredEphemeralSelfcheck(process.env, {
      ttlSec: 900,
      allocate: body.allocate !== false,
      retry_retained: body.retry_retained === true,
      wait_propagation: body.wait_propagation === true,
      wait_propagation_sec: body.wait_propagation_sec
    });
    return send(res, result.mint_ok ? 200 : 503, {
      ok: result.ok === true && result.mint_ok === true && result.relay_allocated === true,
      action: "messenger_calls_metered_selfcheck",
      mint_ok: result.mint_ok === true,
      used_retained_credential: result.used_retained_credential === true,
      expires_in_sec: result.expires_in_sec || null,
      propagation_hint_sec: result.propagation_hint_sec || null,
      ice_server_count: result.ice_server_count || 0,
      auth_ok: result.auth_ok === true,
      relay_allocated: result.relay_allocated === true,
      allocate_error: result.allocate_error || null,
      stun_error_code: result.stun_error_code || null,
      mi_style: result.mi_style || null,
      key_mode: result.key_mode || null,
      fingerprint_used:
        typeof result.fingerprint_used === "boolean" ? result.fingerprint_used : null,
      transport: result.transport || null,
      turn_host: result.turn_host || null,
      turn_port: result.turn_port || null,
      challenge_nonce_len: result.challenge_nonce_len ?? null,
      challenge_realm_len: result.challenge_realm_len ?? null,
      challenge_attr_types: result.challenge_attr_types || null,
      challenge_response_type: result.challenge_response_type ?? null,
      nonce_retries: result.nonce_retries ?? null,
      credential_deleted: result.credential_deleted === true,
      credential_retained_for_retry: result.credential_retained_for_retry === true,
      permanent_probe: result.permanent_probe || null,
      usage: result.usage || null,
      usage_error: result.usage_error || null,
      error: result.error || null,
      production_calls: "OFF",
      note: result.note || null
    });
  }

  if (action === "messenger_calls_turn_probe") {
    // Authenticated server-side TURN allocate probe. Never returns secrets.
    const db = getAdminClient();
    if (!db.ok) return send(res, 503, { ok: false, error: db.error });
    const auth = await authenticateBearer(req, db.client);
    if (!auth.ok) {
      return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    }
    if (!allowRate(`turn_probe:${auth.user.id}`, 60_000, 6)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const probe = await probeTurnFromEnv(process.env);
    const status = publicMessengerCallsStatus(process.env);
    const usage = await fetchMeteredUsage(process.env);
    return send(res, probe.ok ? 200 : 503, {
      ok: probe.ok === true,
      action: "messenger_calls_turn_probe",
      turn_configured: status.readiness.ice.turn_configured === true,
      ephemeral_client_ready: status.readiness.ice.ephemeral_client_ready === true,
      auth_ok: probe.auth_ok === true,
      relay_allocated: probe.relay_allocated === true,
      error: probe.error || null,
      usage: usage.ok
        ? {
            quota_in_gb: usage.quota_in_gb,
            usage_in_gb: usage.usage_in_gb,
            overage_in_gb: usage.overage_in_gb,
            hard_cap_likely: usage.hard_cap_likely
          }
        : null,
      production_calls: status.production_calls,
      note:
        "Server-side probe only. Permanent TURN credentials are not returned. Client sessions still need ephemeral minting."
    });
  }

  if (action === "messenger_calls_ephemeral_ice") {
    // Authenticated + membership-gated short-lived ICE. Never returns Metered secretKey.
    const db = getAdminClient();
    if (!db.ok) return send(res, 503, { ok: false, error: db.error });
    const auth = await authenticateBearer(req, db.client);
    if (!auth.ok) {
      return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    }
    if (!allowRate(`ephemeral_ice:${auth.user.id}`, 60_000, 4)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }

    const conversationId = String(body.conversation_id || "").trim();
    const calleeId = String(body.callee_id || "").trim();
    if (!conversationId || !calleeId) {
      return send(res, 400, {
        ok: false,
        error: "conversation_and_callee_required"
      });
    }

    const ctx = await loadMembershipAndBlocks(
      db.client,
      conversationId,
      auth.user.id,
      calleeId
    );
    if (!ctx.ok) {
      return send(res, 400, { ok: false, error: ctx.error, detail: ctx.detail || null });
    }

    const acl = authorizeCallAccess({
      callerId: auth.user.id,
      calleeId,
      conversationId,
      membershipIds: ctx.membershipIds,
      blockedPeerIds: ctx.blockedPeerIds,
      isGroup: ctx.isGroup
    });
    if (!acl.ok) {
      return send(res, 403, { ok: false, error: acl.error, reason: acl.reason || null });
    }

    const ready = publicMessengerCallsStatus(process.env);
    if (
      ready.live_sessions_allowed !== true &&
      ready.authorized_test_sessions_allowed !== true
    ) {
      // Still allow ICE mint on Preview for infrastructure tests when TURN mint is ready,
      // but only for authenticated conversation members — never unlock public calls UX.
      if (!isPreviewRuntime(process.env) || !ready.readiness.ice.ephemeral_client_ready) {
        return send(res, 409, {
          ok: false,
          error: "messenger_calls_blocked",
          production_calls: ready.production_calls,
          note: ready.note
        });
      }
    }

    const ttl = clampTtl(body.expiry_in_seconds || DEFAULT_TTL_SEC);
    const minted = await issueEphemeralIceServers(process.env, ttl, {
      label: `havkar-member-${String(auth.user.id).slice(0, 8)}`
    });
    const publicIce = publicIceMintResult(minted);
    if (!publicIce.ok) {
      return send(res, 503, {
        ok: false,
        error: publicIce.error,
        note: publicIce.note || null,
        permanent_credentials_exposed: false
      });
    }

    return send(res, 200, {
      ok: true,
      action: "messenger_calls_ephemeral_ice",
      mode: publicIce.mode,
      expires_in_sec: publicIce.expires_in_sec,
      propagation_hint_sec: publicIce.propagation_hint_sec,
      iceServers: publicIce.iceServers,
      conversation_id: acl.conversation_id,
      permanent_credentials_exposed: false,
      note:
        "Short-lived Metered credential for authorized conversation members only. Allow up to ~2 minutes for TURN propagation per Metered docs."
    });
  }

  if (action === "messenger_calls_session_create") {
    const db = getAdminClient();
    if (!db.ok) return send(res, 503, { ok: false, error: db.error });
    const auth = await authenticateBearer(req, db.client);
    if (!auth.ok) {
      return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    }
    if (!allowRate(`session_create:${auth.user.id}`, 60_000, 4)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }

    const conversationId = String(body.conversation_id || "").trim();
    const calleeId = String(body.callee_id || "").trim();
    const modality = String(body.modality || "voice").trim();
    if (!conversationId || !calleeId) {
      return send(res, 400, {
        ok: false,
        error: "conversation_and_callee_required"
      });
    }

    const ctx = await loadMembershipAndBlocks(
      db.client,
      conversationId,
      auth.user.id,
      calleeId
    );
    if (!ctx.ok) {
      return send(res, 400, { ok: false, error: ctx.error, detail: ctx.detail || null });
    }

    const created = await createMessengerCallSession(
      {
        caller_id: auth.user.id,
        callee_id: calleeId,
        conversation_id: conversationId,
        membership_ids: ctx.membershipIds,
        blocked_peer_ids: ctx.blockedPeerIds,
        is_group: ctx.isGroup,
        modality
      },
      process.env
    );

    if (!created.ok) {
      const status =
        created.error === "messenger_calls_blocked" ||
        created.error === "ephemeral_turn_required" ||
        created.error === "metered_api_base_missing" ||
        created.error === "metered_mint_http_failed"
          ? 409
          : created.error === "not_conversation_party" ||
              created.error === "blocked_by_user"
            ? 403
            : 400;
      return send(res, status, created);
    }
    return send(res, 200, created);
  }

  if (action === "messenger_calls_session_end") {
    const ended = endMessengerCallSession(body.call_id || body.session_id);
    if (!ended.ok) return send(res, 400, ended);
    return send(res, 200, ended);
  }

  if (action === "messenger_calls_signal_validate") {
    // Dry-run validation for unit/staging without claiming delivery.
    const validated = validateSignalPayload(body);
    if (!validated.ok) return send(res, 400, validated);
    const acl = authorizeCallAccess({
      callerId: body.from_user_id,
      calleeId: body.to_user_id,
      conversationId: body.conversation_id,
      membershipIds: body.membership_ids,
      blockedPeerIds: body.blocked_peer_ids,
      isGroup: body.is_group
    });
    if (!acl.ok) return send(res, 403, acl);
    return send(res, 200, {
      ok: true,
      action: "messenger_calls_signal_validate",
      accepted: true,
      signal: validated.signal,
      note: "Validation only — signal was not persisted or forwarded."
    });
  }

  return send(res, 400, {
    ok: false,
    error: "unknown_action",
    allowed: [
      "messenger_calls_status",
      "messenger_calls_metered_selfcheck",
      "messenger_calls_turn_probe",
      "messenger_calls_ephemeral_ice",
      "messenger_calls_session_create",
      "messenger_calls_session_end",
      "messenger_calls_signal_validate"
    ]
  });
}

module.exports = { handler };
