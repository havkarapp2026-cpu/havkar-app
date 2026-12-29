/**
 * Messenger social HTTP API (Workstream D).
 * Sensitive ops: expire/archive stories (service role), invite resolve for non-members.
 * Never returns other users' phone numbers.
 * Expire/archive requires cron secret or authenticated user (no anonymous service-role).
 */

const { createClient } = require("@supabase/supabase-js");

function env(name) {
  return String(process.env[name] || "").trim();
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

const STAGING_URL_DEFAULT = "https://keglioewbkgdabsizvys.supabase.co";
const STAGING_PUBLISHABLE_DEFAULT =
  "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";

function resolveMessengerSupabase(envObj = process.env) {
  const preview = require("./havkar-preview-supabase.cjs").isPreviewRuntime(envObj);
  if (preview) {
    const helper = require("./havkar-preview-supabase.cjs");
    const cfg = helper.previewStagingConfig(envObj);
    if (!cfg.ok) {
      return { project: "staging", url: "", publishable: "", service: "" };
    }
    return {
      project: "staging",
      url: cfg.url,
      publishable: cfg.publishable,
      service: cfg.service
    };
  }
  const url =
    env("SUPABASE_URL") ||
    env("NEXT_PUBLIC_SUPABASE_URL") ||
    "https://gispovnciifgikvgpzck.supabase.co";
  const service = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  const publishable =
    env("SUPABASE_ANON_KEY") ||
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY") ||
    env("HAVKAR_PRODUCTION_PUBLISHABLE_KEY") ||
    "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
  return { project: "production", url, publishable, service: service || "" };
}

function adminClient() {
  const cfg = resolveMessengerSupabase();
  if (!cfg.service) return { cfg, client: null };
  return {
    cfg,
    client: createClient(cfg.url, cfg.service, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  };
}

function userClient(accessToken) {
  const cfg = resolveMessengerSupabase();
  if (!accessToken) return null;
  return createClient(cfg.url, cfg.publishable, {
    global: { headers: { Authorization: "Bearer " + accessToken } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function bearer(req) {
  const h = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "");
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : "";
}

function cronAuthorized(req, body) {
  const vercelCron = String(
    (req &&
      req.headers &&
      (req.headers["x-vercel-cron"] || req.headers["X-Vercel-Cron"])) ||
      ""
  );
  if (vercelCron === "1") {
    return { ok: true, mode: "vercel_cron" };
  }

  const secret =
    env("HAVKAR_MESSENGER_SOCIAL_CRON_SECRET") || env("CRON_SECRET");
  if (!secret) {
    return { ok: false, error: "cron_secret_not_configured" };
  }

  const authHeader = String(
    (req.headers &&
      (req.headers.authorization ||
        req.headers.Authorization ||
        req.headers["x-havkar-cron-secret"])) ||
      ""
  ).trim();
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : authHeader;
  const bodySecret =
    body && typeof body.cron_secret === "string" ? body.cron_secret : "";
  if (token === secret || bodySecret === secret) {
    return { ok: true, mode: "secret" };
  }
  return { ok: false, error: "unauthorized" };
}

async function requireAuthUser(req, body) {
  const token = bearer(req) || String((body && body.access_token) || "");
  const uc = userClient(token);
  if (!uc) return { ok: false, error: "auth_required" };
  const { data, error } = await uc.auth.getUser();
  if (error || !data || !data.user) {
    return { ok: false, error: "invalid_token" };
  }
  return { ok: true, user: data.user, token };
}

async function expireStories(admin) {
  const { data, error } = await admin.rpc("havkar_expire_and_archive_stories");
  if (error) throw error;
  return { ok: true, archived_or_expired: data };
}

/**
 * Opaque invite probe — never returns phone numbers or raw token material.
 * Redeem remains via authenticated client RPCs after login.
 */
async function resolveInvite(_admin, token) {
  const raw = String(token || "").trim();
  if (!/^[a-f0-9]{32,128}$/i.test(raw)) {
    return { ok: false, error: "invalid_token" };
  }
  return {
    ok: true,
    invite: null,
    note: "Use authenticated client RPCs to redeem; this endpoint never returns invite payload over unauthenticated admin paths."
  };
}

async function handleMessengerSocial(req, res) {
  if (req.method === "GET") {
    return send(res, 200, {
      ok: true,
      module: "messenger-social",
      features: [
        "contacts",
        "invites",
        "groups",
        "communities",
        "polls",
        "stories",
        "live_location"
      ],
      group_calls: false,
      project: resolveMessengerSupabase().project
    });
  }

  if (req.method !== "POST") {
    return send(res, 405, { ok: false, error: "method_not_allowed" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body || "{}");
    } catch (_e) {
      body = {};
    }
  }
  body = body || {};
  const action = String(body.action || "");

  if (action === "messenger_social_expire_stories" || action === "expire_stories") {
    const cron = cronAuthorized(req, body);
    let auth = null;
    if (!cron.ok) {
      auth = await requireAuthUser(req, body);
      if (!auth.ok) {
        return send(res, 401, {
          ok: false,
          error: "auth_or_cron_required",
          note: "Expire/archive uses service role; callers must be authenticated or cron-authorized. Client RLS still hides expired stories."
        });
      }
    }

    const { cfg, client } = adminClient();
    if (!client) {
      return send(res, 200, {
        ok: false,
        error: "service_role_missing",
        project: cfg.project,
        note: "Client-side soft expiry still hides expired rows via RLS filters."
      });
    }
    try {
      const out = await expireStories(client);
      return send(
        res,
        200,
        Object.assign(
          {
            project: cfg.project,
            auth_mode: cron.ok ? cron.mode : "user"
          },
          out
        )
      );
    } catch (err) {
      return send(res, 500, {
        ok: false,
        error: (err && err.message) || "expire_failed",
        project: cfg.project
      });
    }
  }

  if (action === "messenger_social_status") {
    return send(res, 200, {
      ok: true,
      project: resolveMessengerSupabase().project,
      phones_never_shared: true,
      group_calls_owned_by: "workstream_A"
    });
  }

  if (action === "messenger_social_resolve_invite") {
    const auth = await requireAuthUser(req, body);
    if (!auth.ok) {
      return send(res, 401, {
        ok: false,
        error: auth.error || "auth_required",
        note: "Invite links work after login via token hash match on authenticated path."
      });
    }
    try {
      const out = await resolveInvite(null, body.token);
      return send(res, 200, out);
    } catch (err) {
      return send(res, 500, { ok: false, error: (err && err.message) || "resolve_failed" });
    }
  }

  if (action === "messenger_social_whoami") {
    const auth = await requireAuthUser(req, body);
    if (!auth.ok) return send(res, 401, { ok: false, error: auth.error || "auth_required" });
    return send(res, 200, { ok: true, user_id: auth.user.id });
  }

  return send(res, 400, { ok: false, error: "unknown_action", action: action });
}

function isMessengerSocialRequest(req) {
  const url = String((req && req.url) || "");
  const action = String((req && req.body && req.body.action) || "");
  return Boolean(
    (req && req.query && req.query.havkarAction === "messengerSocial") ||
      url.indexOf("havkarAction=messengerSocial") !== -1 ||
      url.indexOf("/api/messenger-social") !== -1 ||
      action.indexOf("messenger_social_") === 0
  );
}

module.exports = {
  handler: function previewIsolatedMessengerSocialHandler(req, res) {
    return require("./havkar-preview-supabase.cjs").runWithRequest(req, () =>
      handleMessengerSocial(req, res)
    );
  },
  handleMessengerSocial: function previewIsolatedMessengerSocial(req, res) {
    return require("./havkar-preview-supabase.cjs").runWithRequest(req, () =>
      handleMessengerSocial(req, res)
    );
  },
  resolveMessengerSupabase,
  isMessengerSocialRequest,
  cronAuthorized
};
