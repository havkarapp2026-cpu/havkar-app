/**
 * Same-origin presence heartbeat for chat unload.
 * Cross-origin keepalive calls to Supabase are often aborted when the page
 * navigates away. This route accepts the signed-in user token and calls the
 * existing auth-bound heartbeat RPC. It does not use a service role and cannot
 * mark another user offline.
 */

const { createClient } = require("@supabase/supabase-js");

const PRODUCTION_URL = process.env.SUPABASE_URL || "https://gispovnciifgikvgpzck.supabase.co";
const PRODUCTION_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const STAGING_URL =
  process.env.HAVKAR_STAGING_SUPABASE_URL ||
  process.env.STAGING_SUPABASE_URL ||
  "https://keglioewbkgdabsizvys.supabase.co";
const STAGING_KEY =
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY ||
  process.env.HAVKAR_STAGING_ANON_KEY ||
  process.env.STAGING_SUPABASE_ANON_KEY ||
  "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";

function headerValue(req, name) {
  const headers = req.headers || {};
  const raw = headers[name] || headers[name.toLowerCase()] || "";
  return Array.isArray(raw) ? String(raw[0] || "") : String(raw || "");
}

function bearerToken(req) {
  const authorization = headerValue(req, "authorization");
  if (!authorization.startsWith("Bearer ")) return "";
  return authorization.slice(7).trim();
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body) {
    try {
      return JSON.parse(req.body);
    } catch (_e) {
      return {};
    }
  }
  return {};
}

function userClient(url, key, token) {
  return createClient(url, key, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function stagingPresenceTarget() {
  const preview = require("./havkar-preview-supabase.cjs");
  const cfg = preview.previewStagingConfig();
  if (!cfg.ok || !cfg.url || !cfg.publishable || preview.isProductionSupabaseUrl(cfg.url)) {
    return null;
  }
  return { url: cfg.url, key: cfg.publishable };
}

async function resolveProject(token, req) {
  const preview = require("./havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime(process.env, req)) {
    const target = stagingPresenceTarget();
    if (!target) return null;
    const staging = userClient(target.url, target.key, token);
    const staged = await staging.auth.getUser(token);
    if (!staged.error && staged.data && staged.data.user) {
      return { client: staging, project: "staging" };
    }
    return null;
  }
  const production = userClient(PRODUCTION_URL, PRODUCTION_KEY, token);
  const primary = await production.auth.getUser(token);
  if (!primary.error && primary.data && primary.data.user) {
    return { client: production, project: "production" };
  }
  const staging = userClient(STAGING_URL, STAGING_KEY, token);
  const staged = await staging.auth.getUser(token);
  if (!staged.error && staged.data && staged.data.user) {
    return { client: staging, project: "staging" };
  }
  return null;
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: "method_not_allowed" }));
    return;
  }
  const token = bearerToken(req);
  if (!token) {
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false, error: "auth_required" }));
    return;
  }
  const body = readBody(req);
  const deviceId = String(body.deviceId || body.p_device_id || "").trim().slice(0, 80);
  if (!deviceId) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: "device_id_required" }));
    return;
  }
  const seq = Number(body.seq || body.p_seq || 0);
  try {
    const resolved = await resolveProject(token, req);
    if (!resolved) {
      res.statusCode = 401;
      res.end(JSON.stringify({ ok: false, error: "invalid_session" }));
      return;
    }
    const rpc = await resolved.client.rpc("havkar_presence_heartbeat", {
      p_device_id: deviceId,
      p_offline: body.offline === true || body.p_offline === true,
      p_seq: Number.isFinite(seq) && seq > 0 ? seq : null
    });
    if (rpc.error) {
      res.statusCode = 502;
      res.end(JSON.stringify({ ok: false, error: "heartbeat_failed" }));
      return;
    }
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, project: resolved.project }));
  } catch (_e) {
    res.statusCode = 502;
    res.end(JSON.stringify({ ok: false, error: "heartbeat_failed" }));
  }
}

module.exports = function previewIsolatedPresenceHandler(req, res) {
  return require("./havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
};
