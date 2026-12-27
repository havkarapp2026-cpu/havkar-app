"use strict";

const { createClient } = require("@supabase/supabase-js");

function bearerToken(req) {
  const header = req.headers?.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  const authorization = typeof value === "string" ? value : "";
  if (!authorization.startsWith("Bearer ")) {
    return "";
  }
  return authorization.slice(7).trim();
}

function getSupabaseAdmin(env = process.env) {
  const preview = require("./havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime(env)) {
    const authClient = preview.previewAuthClient(env);
    return authClient.ok ? authClient.client : null;
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}

async function requireHavkarUser(req, env = process.env) {
  const accessToken = bearerToken(req);
  if (!accessToken) {
    return { user: null, status: 401, error: "Authentication required" };
  }
  const supabaseAdmin = getSupabaseAdmin(env);
  if (!supabaseAdmin) {
    return { user: null, status: 500, error: "Server configuration error" };
  }
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data?.user) {
    return { user: null, status: 401, error: "Invalid or expired session" };
  }
  return { user: data.user, status: null, error: null, supabaseAdmin };
}

const PRIMARY_OWNER_USER_ID = "9b34b0bb-271a-49ee-aeb7-a9d28be06a06";

async function isPrimaryHavkarOwner(userId, env = process.env) {
  const id = String(userId || "").trim();
  if (!id) return false;
  if (id === PRIMARY_OWNER_USER_ID) return true;
  const admin = getSupabaseAdmin(env);
  if (!admin) return false;
  try {
    const { data, error } = await admin
      .from("owner_identity")
      .select("user_id")
      .eq("user_id", id)
      .maybeSingle();
    if (!error && data && data.user_id) return true;
  } catch (_err) {
    /* ignore */
  }
  return false;
}

function readIdempotencyKey(req, body) {
  const header = req.headers && (req.headers["idempotency-key"] || req.headers["Idempotency-Key"]);
  const fromHeader = Array.isArray(header) ? header[0] : header;
  return String(fromHeader || (body && body.idempotency_key) || "").trim();
}

module.exports = {
  bearerToken,
  getSupabaseAdmin,
  requireHavkarUser,
  isPrimaryHavkarOwner,
  readIdempotencyKey,
  PRIMARY_OWNER_USER_ID
};
