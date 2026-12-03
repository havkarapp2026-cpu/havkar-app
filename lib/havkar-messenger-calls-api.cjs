/**
 * Messenger calls HTTP API.
 * Status is public (no ICE credentials). Session create stays blocked until armed.
 */

const { createClient } = require("@supabase/supabase-js");
const {
  publicMessengerCallsStatus,
  createMessengerCallSession,
  endMessengerCallSession,
  validateSignalPayload,
  authorizeCallAccess,
  probeTurnFromEnv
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

  if (action === "messenger_calls_turn_probe") {
    // Authenticated server-side TURN allocate probe. Never returns secrets.
    const db = getAdminClient();
    if (!db.ok) return send(res, 503, { ok: false, error: db.error });
    const auth = await authenticateBearer(req, db.client);
    if (!auth.ok) {
      return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    }
    const probe = await probeTurnFromEnv(process.env);
    const status = publicMessengerCallsStatus(process.env);
    return send(res, probe.ok ? 200 : 503, {
      ok: probe.ok === true,
      action: "messenger_calls_turn_probe",
      turn_configured: status.readiness.ice.turn_configured === true,
      ephemeral_client_ready: status.readiness.ice.ephemeral_client_ready === true,
      auth_ok: probe.auth_ok === true,
      relay_allocated: probe.relay_allocated === true,
      error: probe.error || null,
      production_calls: status.production_calls,
      note:
        "Server-side probe only. Permanent TURN credentials are not returned. Client sessions still need ephemeral minting."
    });
  }

  if (action === "messenger_calls_session_create") {
    const db = getAdminClient();
    if (!db.ok) return send(res, 503, { ok: false, error: db.error });
    const auth = await authenticateBearer(req, db.client);
    if (!auth.ok) {
      return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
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
        created.error === "ephemeral_turn_required"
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
      "messenger_calls_turn_probe",
      "messenger_calls_session_create",
      "messenger_calls_session_end",
      "messenger_calls_signal_validate"
    ]
  });
}

module.exports = { handler };
