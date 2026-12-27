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
  ensureWarmMeteredSlot,
  getMeteredOwnerDiagnostics,
  getRuntimeTurnEnvFingerprint,
  publicIceMintResult,
  meteredEphemeralSelfcheck,
  fetchMeteredUsage,
  allowRate,
  clampTtl,
  DEFAULT_TTL_SEC
} = require("./messenger-calls-adapter.cjs");
const { isOwnerIdentity } = require("./owner-eur1-checkout.cjs");

function env(name) {
  return String(process.env[name] || "").trim();
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

/** Public Staging publishable key (same as havkar-supabase-config.js). Not a secret. */
const STAGING_URL_DEFAULT = "https://keglioewbkgdabsizvys.supabase.co";
const STAGING_PUBLISHABLE_DEFAULT =
  "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";

/**
 * Preview Messenger Dual-Inbox uses Staging Auth/DB on the browser.
 * Production hosts keep Production Supabase.
 * Never pair a Production service_role key with the Staging URL.
 */
function resolveMessengerSupabase(envObj = process.env) {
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
    // Preview Dual-Inbox Auth is Staging. Do NOT fall back to Preview-wide
    // SUPABASE_SERVICE_ROLE_KEY — that key is typically Production and must
    // never be paired with the Staging URL. Prefer user-scoped JWT clients.
    const service = env("HAVKAR_STAGING_SERVICE_ROLE_KEY") || "";
    return {
      project: "staging",
      url,
      publishable,
      service
    };
  }
  const url =
    env("SUPABASE_URL") ||
    env("NEXT_PUBLIC_SUPABASE_URL") ||
    "https://gispovnciifgikvgpzck.supabase.co";
  const service = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  // Public Production publishable (havkar-supabase-config.js). Not a secret.
  const publishable =
    env("SUPABASE_ANON_KEY") ||
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY") ||
    env("HAVKAR_PRODUCTION_PUBLISHABLE_KEY") ||
    "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
  return { project: "production", url, publishable, service: service || "" };
}

function getAdminClient() {
  const cfg = resolveMessengerSupabase(process.env);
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

function getAuthValidationClient() {
  const cfg = resolveMessengerSupabase(process.env);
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

function getUserScopedClient(accessToken) {
  const cfg = resolveMessengerSupabase(process.env);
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

/** Prefer Staging/Production admin; fall back to user-scoped JWT client for membership ACL. */
function resolveDataClient(auth) {
  const admin = getAdminClient();
  if (admin.ok) return admin;
  if (auth && auth.accessToken) {
    const userClient = getUserScopedClient(auth.accessToken);
    if (userClient.ok) {
      return { ok: true, project: userClient.project, client: userClient.client, mode: "user" };
    }
  }
  return {
    ok: false,
    error: admin.error || "supabase_client_unavailable",
    project: admin.project || null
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
  // Prefer project-aligned Auth validation (Preview → Staging publishable).
  const authClient = getAuthValidationClient();
  const client = authClient.ok
    ? authClient.client
    : admin && admin.auth
      ? admin
      : null;
  if (!client) {
    return { ok: false, error: "supabase_auth_unavailable", httpStatus: 503 };
  }
  const { data, error } = await client.auth.getUser(token);
  if (error || !data || !data.user) {
    return { ok: false, error: "invalid_session", httpStatus: 401 };
  }
  return {
    ok: true,
    user: data.user,
    accessToken: token,
    auth_project: authClient.project || null
  };
}

async function loadMembershipAndBlocks(admin, conversationId, callerId, calleeId) {
  // Dual-Inbox 1:1 threads often rely on conversations.buyer_id/seller_id
  // without conversation_participants rows. Prefer conversation parties;
  // participants are additive when readable (table/RLS may be unavailable).
  let membershipIds = [];
  try {
    const { data: parts, error: partErr } = await admin
      .from("conversation_participants")
      .select("user_id")
      .eq("conversation_id", conversationId);
    if (!partErr && Array.isArray(parts)) {
      membershipIds = parts.map((row) => String(row.user_id));
    }
  } catch (_partCatch) {
    membershipIds = [];
  }

  const { data: conv, error: convErr } = await admin
    .from("conversations")
    .select("id,is_group,buyer_id,seller_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (convErr) {
    return { ok: false, error: "conversation_lookup_failed", detail: convErr.message };
  }
  if (!conv) {
    return { ok: false, error: "conversation_not_found" };
  }
  if (conv.buyer_id) membershipIds.push(String(conv.buyer_id));
  if (conv.seller_id) membershipIds.push(String(conv.seller_id));
  const uniqueMembers = Array.from(new Set(membershipIds.filter(Boolean)));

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
    membershipIds: uniqueMembers,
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

  /*
   * Owner 2026-12-14: Messages-simple mode — messenger calls permanently OFF.
   * Reject every create / ICE / TURN / warm / probe path. Status stays readable
   * so clients can see the product is messages-only. session_end remains so any
   * leftover session can be closed without creating new Metered/TURN spend.
   */
  const MESSAGES_ONLY_BLOCKED = new Set([
    "messenger_calls_session_create",
    "messenger_calls_ephemeral_ice",
    "messenger_calls_warm_turn",
    "messenger_calls_preview_browser_ice",
    "messenger_calls_turn_probe",
    "messenger_calls_metered_selfcheck",
    "messenger_calls_metered_diagnostics",
    "messenger_calls_runtime_turn_fingerprint",
    "messenger_calls_preview_test_account_candidates",
    "messenger_calls_signal_validate"
  ]);

  if (action === "messenger_calls_status" || action === "status") {
    const status = publicMessengerCallsStatus(process.env);
    const cfg = resolveMessengerSupabase(process.env);
    status.auth_project = cfg.project;
    status.auth_url_host = (() => {
      try {
        return new URL(cfg.url).host;
      } catch (_e) {
        return null;
      }
    })();
    status.admin_ready = Boolean(cfg.service);
    status.messages_only = true;
    status.calls_disabled = true;
    status.production_calls = "OFF";
    status.status = "MESSAGES_ONLY";
    status.blocker = "messages_only_calls_disabled";
    status.live_sessions_allowed = false;
    status.authorized_test_sessions_allowed = false;
    if (status.readiness) {
      status.readiness.live_sessions_allowed = false;
      status.readiness.authorized_test_sessions_allowed = false;
      status.readiness.blocker = "messages_only_calls_disabled";
    }
    return send(res, 200, status);
  }

  if (MESSAGES_ONLY_BLOCKED.has(action)) {
    return send(res, 403, {
      ok: false,
      error: "messages_only_calls_disabled",
      action: action,
      status: "MESSAGES_ONLY",
      production_calls: "OFF",
      note: "HAVKAR Messages no longer creates calls, mints TURN, or starts WebRTC sessions."
    });
  }

  if (action === "messenger_calls_metered_selfcheck") {
    // Boolean diagnostic only — never returns secrets or ICE credentials.
    // Preview: open. Production: authenticated bearer required (Owner/debug).
    if (!isPreviewRuntime(process.env)) {
      const authGate = await authenticateBearer(req, null);
      if (!authGate.ok) {
        return send(res, authGate.httpStatus || 401, {
          ok: false,
          error: authGate.error || "auth_required",
          note: "Production Metered selfcheck requires a signed-in bearer token."
        });
      }
    }
    if (!allowRate("metered_selfcheck_global", 60_000, 2)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const result = await meteredEphemeralSelfcheck(process.env, {
      ttlSec: 900,
      allocate: body.allocate !== false,
      retry_retained: body.retry_retained === true,
      wait_propagation: body.wait_propagation === true,
      wait_propagation_sec: body.wait_propagation_sec,
      // Never delete warm credentials unless Owner explicitly requests cleanup.
      delete_after: body.delete_after === true || body.cleanup === true,
      cleanup: body.cleanup === true
    });
    return send(res, result.mint_ok ? 200 : 503, {
      ok: result.ok === true && result.mint_ok === true && result.relay_allocated === true,
      action: "messenger_calls_metered_selfcheck",
      mint_ok: result.mint_ok === true,
      warm: result.warm === true,
      cache_hit: result.cache_hit === true,
      source: result.source || null,
      label: result.label || null,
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
      credential_delete_skipped: result.credential_delete_skipped === true,
      credential_retained_for_retry: result.credential_retained_for_retry === true,
      mint_http_status:
        result.mint_http_status != null
          ? result.mint_http_status
          : result.status != null
            ? result.status
            : null,
      message_code: result.message_code || null,
      slot_cleanup_retried: result.slot_cleanup_retried === true,
      slot_cleanup_deleted: result.slot_cleanup_deleted || 0,
      listed_ok: result.listed_ok === true,
      listed_count: result.listed_count || 0,
      listed_active_count: result.listed_active_count || 0,
      listed_deleted: result.listed_deleted || 0,
      listed_http_status: result.listed_http_status || null,
      listed_error: result.listed_error || null,
      static_username_deleted: result.static_username_deleted === true,
      permanent_probe: result.permanent_probe || null,
      stun_438_diagnosis: result.stun_438_diagnosis || null,
      usage: result.usage || null,
      usage_error: result.usage_error || null,
      error: result.error || null,
      production_calls: "OFF",
      note: result.note || null
    });
  }

  if (action === "messenger_calls_metered_diagnostics") {
    // Owner/auth diagnostics for Metered usage, credentials, warm cache, charges.
    // Never returns secrets, passwords, apiKeys, or ICE credentials.
    if (!isPreviewRuntime(process.env)) {
      const authGate = await authenticateBearer(req, null);
      if (!authGate.ok) {
        return send(res, authGate.httpStatus || 401, {
          ok: false,
          error: authGate.error || "auth_required",
          note: "Production Metered diagnostics require a signed-in bearer token."
        });
      }
    }
    if (!allowRate("metered_diag_global", 60_000, 6)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const diag = await getMeteredOwnerDiagnostics(process.env, {
      include_charges: body.include_charges === true,
      charge_days: body.charge_days
    });
    return send(res, 200, {
      ok: true,
      action: "messenger_calls_metered_diagnostics",
      ...diag
    });
  }

  if (action === "messenger_calls_runtime_turn_fingerprint") {
    // Owner-gated Production proof: fingerprints + Metered probe HTTP status only.
    // Never returns secret values. Used to prove Production env vs Cursor env.
    const authGate = await authenticateBearer(req, null);
    if (!authGate.ok) {
      return send(res, authGate.httpStatus || 401, {
        ok: false,
        error: authGate.error || "auth_required"
      });
    }
    const email = String((authGate.user && authGate.user.email) || "")
      .trim()
      .toLowerCase();
    const testAccount = email.endsWith("@havkar.test");
    if (!isOwnerIdentity(authGate.user) && !testAccount) {
      return send(res, 403, {
        ok: false,
        error: "owner_or_test_only",
        note: "Runtime TURN fingerprint is Owner-gated (or @havkar.test accounts for Production proofs)."
      });
    }
    if (!allowRate("runtime_turn_fp_" + (authGate.user && authGate.user.id), 60_000, 8)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const fp = await getRuntimeTurnEnvFingerprint(process.env);
    return send(res, 200, {
      ok: true,
      action: "messenger_calls_runtime_turn_fingerprint",
      ...fp
    });
  }

  if (action === "messenger_calls_warm_turn") {
    // Auth-gated warm-slot ensure (48h reuse). No permanent secrets returned.
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) {
      return send(res, auth.httpStatus || 401, {
        ok: false,
        error: auth.error || "auth_required"
      });
    }
    if (!allowRate("warm_turn_" + (auth.userId || "x"), 60_000, 4)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const warmed = await ensureWarmMeteredSlot(process.env, {
      force_rotate: body.force_rotate === true
    });
    const publicIce = publicIceMintResult(warmed);
    if (!publicIce.ok) {
      return send(res, 503, {
        ok: false,
        error: publicIce.error || warmed.error || "warm_failed",
        near_cap: warmed.near_cap === true,
        note: publicIce.note || warmed.note || null,
        permanent_credentials_exposed: false
      });
    }
    return send(res, 200, {
      ok: true,
      action: "messenger_calls_warm_turn",
      mode: publicIce.mode,
      expires_in_sec: publicIce.expires_in_sec,
      propagation_hint_sec: publicIce.propagation_hint_sec,
      iceServers: publicIce.iceServers,
      cache_hit: warmed.cache_hit === true,
      warm: warmed.warm === true,
      rotated: warmed.rotated === true,
      source: warmed.source || null,
      label: warmed.label || null,
      near_cap: warmed.near_cap === true,
      permanent_credentials_exposed: false
    });
  }

  if (action === "messenger_calls_preview_browser_ice") {
    // Preview-only short-lived ICE for browser WebRTC relay gather tests.
    // Does NOT enable call UI/flags. Never returns permanent TURN secrets.
    if (!isPreviewRuntime(process.env)) {
      return send(res, 403, {
        ok: false,
        error: "preview_only",
        note: "Browser ICE mint is Preview-only."
      });
    }
    if (!allowRate("preview_browser_ice_global", 60_000, 2)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const ttl = clampTtl(body.expiry_in_seconds || 900);
    const minted = await issueEphemeralIceServers(process.env, ttl, {
      label: "havkar-preview-slot"
    });
    const publicIce = publicIceMintResult(minted);
    if (!publicIce.ok) {
      return send(res, 503, {
        ok: false,
        error: publicIce.error || "ephemeral_turn_required",
        note: publicIce.note || null,
        permanent_credentials_exposed: false,
        production_calls: "OFF"
      });
    }
    return send(res, 200, {
      ok: true,
      action: "messenger_calls_preview_browser_ice",
      mode: publicIce.mode,
      expires_in_sec: publicIce.expires_in_sec,
      propagation_hint_sec: publicIce.propagation_hint_sec,
      iceServers: publicIce.iceServers,
      permanent_credentials_exposed: false,
      live_sessions_allowed: false,
      production_calls: "OFF",
      note:
        "Ephemeral Metered ICE for Preview browser relay gather only. Wait ~2 minutes after mint before gathering if Allocate was 438. Does not enable messenger call flags."
    });
  }

  if (action === "messenger_calls_preview_test_account_candidates") {
    // Preview-only: list candidate Auth UUIDs (masked email) for allowlist selection.
    // Never returns passwords, tokens, or service keys.
    if (!isPreviewRuntime(process.env)) {
      return send(res, 403, {
        ok: false,
        error: "preview_only",
        note: "Test account candidate listing is Preview-only."
      });
    }
    if (!allowRate("preview_test_accounts_global", 60_000, 3)) {
      return send(res, 429, { ok: false, error: "rate_limited" });
    }
    const cfg = resolveMessengerSupabase(process.env);
    const db = getAdminClient();
    if (!db.ok) {
      const { parseTestAllowlist } = require("./messenger-calls-adapter.cjs");
      const ids = parseTestAllowlist(process.env);
      return send(res, 200, {
        ok: true,
        action: "messenger_calls_preview_test_account_candidates",
        auth_project: cfg.project,
        count: ids.length,
        candidates: ids.map((id) => ({
          user_id: id,
          email_mask: "allowlist@staging",
          email_confirmed: null,
          last_sign_in_at: null,
          source: "allowlist_env"
        })),
        production_calls: "OFF",
        note:
          "Staging Auth project on Preview; admin list unavailable — returning current allowlist UUIDs only (no secrets)."
      });
    }
    let listed;
    try {
      listed = await db.client.auth.admin.listUsers({ page: 1, perPage: 20 });
    } catch (_err) {
      return send(res, 503, { ok: false, error: "auth_list_failed" });
    }
    if (listed.error) {
      return send(res, 503, {
        ok: false,
        error: "auth_list_failed",
        detail: String(listed.error.message || "").slice(0, 120)
      });
    }
    const users = Array.isArray(listed.data && listed.data.users)
      ? listed.data.users
      : [];
    const candidates = users
      .filter((u) => u && u.id && !u.deleted_at)
      .sort((a, b) => {
        const ta = new Date(a.last_sign_in_at || a.created_at || 0).getTime();
        const tb = new Date(b.last_sign_in_at || b.created_at || 0).getTime();
        return tb - ta;
      })
      .slice(0, 8)
      .map((u) => {
        const email = String(u.email || "");
        const at = email.indexOf("@");
        const email_mask =
          at > 0
            ? `${email.slice(0, 2)}***@${email.slice(at + 1)}`
            : "unknown";
        return {
          user_id: String(u.id),
          email_mask,
          email_confirmed: Boolean(u.email_confirmed_at),
          last_sign_in_at: u.last_sign_in_at || null
        };
      });
    return send(res, 200, {
      ok: true,
      action: "messenger_calls_preview_test_account_candidates",
      auth_project: db.project || cfg.project,
      count: candidates.length,
      candidates,
      production_calls: "OFF",
      note:
        "Owner picks exactly two user_id values for HAVKAR_MESSENGER_CALLS_TEST_ALLOWLIST on Preview. No passwords/tokens returned. Call flags remain OFF until Owner sets allowlist + relay is proven."
    });
  }

  if (action === "messenger_calls_turn_probe") {
    // Authenticated server-side TURN allocate probe. Never returns secrets.
    const auth = await authenticateBearer(req, null);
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
    const auth = await authenticateBearer(req, null);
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

    const db = resolveDataClient(auth);
    if (!db.ok) return send(res, 503, { ok: false, error: db.error });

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
      label: "havkar-preview-slot",
      allow_stun_only:
        ready.readiness &&
        ready.readiness.flags &&
        ready.readiness.flags.HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY === true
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
        publicIce.mode === "stun_only_free"
          ? "EUR-0 public STUN for authorized members. Direct WebRTC when NAT allows; no TURN relay in this mode."
          : "Short-lived Metered credential for authorized conversation members only. Allow up to ~2 minutes for TURN propagation per Metered docs."
    });
  }

  if (action === "messenger_calls_session_create") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) {
      return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    }
    // 4/min blocked honest 30-call latency benches (4/30 failures). Abuse still capped.
    if (!allowRate(`session_create:${auth.user.id}`, 60_000, 60)) {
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

    const db = resolveDataClient(auth);
    if (!db.ok) return send(res, 503, { ok: false, error: db.error });

    // Overlap membership/blocks + market gate + Metered warm ICE (session mint was ~2.5s).
    const [ctx, gateRes, warmIce] = await Promise.all([
      loadMembershipAndBlocks(
        db.client,
        conversationId,
        auth.user.id,
        calleeId
      ),
      db.client
        .rpc("havkar_market_contact_allows_action", {
          p_conversation_id: conversationId,
          p_user_id: auth.user.id
        })
        .then(function (r) {
          return r;
        })
        .catch(function () {
          return null;
        }),
      issueEphemeralIceServers(process.env, DEFAULT_TTL_SEC, {}).catch(function () {
        return null;
      })
    ]);
    if (!ctx.ok) {
      return send(res, 400, { ok: false, error: ctx.error, detail: ctx.detail || null });
    }

    // Market anti-harassment: block voice/video session create after 2 unanswered customer messages.
    try {
      const gate = gateRes && !gateRes.error ? gateRes.data : null;
      if (
        gate &&
        gate.ok === true &&
        gate.allowed === false &&
        String(gate.role || "") === "customer"
      ) {
        return send(res, 403, {
          ok: false,
          error: "market_contact_limit",
          reason: gate.reason || "awaiting_provider_reply",
          outreach_count: gate.outreach_count,
          provider_replied: gate.provider_replied === true
        });
      }
    } catch (_gateErr) {
      /* fail-open only if RPC absent on older DBs; Staging/Prod with migration enforce via call_touch */
    }

    const prefIce = publicIceMintResult(warmIce || {});
    const created = await createMessengerCallSession(
      {
        caller_id: auth.user.id,
        callee_id: calleeId,
        conversation_id: conversationId,
        membership_ids: ctx.membershipIds,
        blocked_peer_ids: ctx.blockedPeerIds,
        is_group: ctx.isGroup,
        participant_count: ctx.membershipIds.length,
        modality,
        client_call_id: body.client_call_id || body.call_id || null,
        prefetched_ice: prefIce.ok ? prefIce : null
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
              created.error === "blocked_by_user" ||
              created.error === "market_contact_limit"
            ? 403
            : 400;
      return send(res, status, created);
    }

    // Best-effort durable ringing row — do NOT await (blocks dial→ring response).
    // Client also touches; this covers races where hangup arrives before client RPC.
    try {
      const userDb = getUserScopedClient(auth.accessToken);
      if (userDb.ok && created.session && created.session.id) {
        Promise.resolve(
          userDb.client.rpc("havkar_messenger_call_touch", {
            p_call_id: created.session.id,
            p_conversation_id: conversationId,
            p_peer_id: calleeId,
            p_modality: modality === "video" ? "video" : "voice",
            p_event: "ringing",
            p_duration_sec: 0
          })
        ).catch(function () {});
      }
    } catch (_touchCreate) {
      /* non-fatal — client path remains authoritative */
    }

    return send(res, 200, created);
  }

  if (action === "messenger_calls_session_end") {
    const authEnd = await authenticateBearer(req, null);
    if (!authEnd.ok) {
      return send(res, authEnd.httpStatus || 401, {
        ok: false,
        error: authEnd.error
      });
    }
    const callId = body.call_id || body.session_id;
    const ended = endMessengerCallSession(callId, {
      duration_sec: body.duration_sec,
      status: body.status,
      modality: body.modality,
      media_live: body.media_live
    });
    if (!ended.ok) return send(res, 400, ended);

    // Persist terminal status + duration into messenger_call_sessions via party RPC.
    let durable = null;
    try {
      const conversationId = String(body.conversation_id || "").trim();
      const peerId = String(body.peer_id || body.callee_id || body.caller_id || "").trim();
      const userDb = getUserScopedClient(authEnd.accessToken);
      if (userDb.ok && callId && conversationId && peerId) {
        const touch = await userDb.client.rpc("havkar_messenger_call_touch", {
          p_call_id: callId,
          p_conversation_id: conversationId,
          p_peer_id: peerId,
          p_modality: body.modality === "video" ? "video" : "voice",
          p_event: ended.status,
          p_duration_sec: ended.duration_sec
        });
        durable = {
          ok: !touch.error,
          error: touch.error ? touch.error.message || String(touch.error) : null
        };
      } else {
        durable = {
          ok: false,
          error: "durable_touch_skipped_missing_ids"
        };
      }
    } catch (touchErr) {
      durable = {
        ok: false,
        error: (touchErr && touchErr.message) || "durable_touch_failed"
      };
    }

    return send(res, 200, Object.assign({}, ended, { durable: durable }));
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
      "messenger_calls_preview_browser_ice",
      "messenger_calls_preview_test_account_candidates",
      "messenger_calls_turn_probe",
      "messenger_calls_ephemeral_ice",
      "messenger_calls_session_create",
      "messenger_calls_session_end",
      "messenger_calls_signal_validate"
    ]
  });
}

module.exports = { handler };
