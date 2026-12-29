"use strict";

/**
 * Staging finance tester allowlist is closed.
 * Production hosts, Production Auth, and Preview visitors stay on the owner check.
 */

const STAGING_SUPABASE_HOST = "keglioewbkgdabsizvys.supabase.co";
const PRODUCTION_SUPABASE_HOST = "gispovnciifgikvgpzck.supabase.co";
const STAGING_FINANCE_TESTER_EMAIL = "";

function requestHost(req) {
  return String(
    (req && req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || ""
  )
    .split(",")[0]
    .trim()
    .split(":")[0]
    .toLowerCase();
}

function supabaseHost(url) {
  try {
    return new URL(String(url || "")).host.toLowerCase();
  } catch (_err) {
    return "";
  }
}

function isPreviewFinanceRuntime(req, env) {
  const runtime = env || process.env;
  if (String(runtime.VERCEL_ENV || "") === "production") return false;
  if (String(runtime.VERCEL_ENV || "") === "preview") return true;
  const host = requestHost(req);
  return host.endsWith(".vercel.app") && host !== "havkar-app.vercel.app";
}

function normalizedEmail(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function matchesStagingFinanceTesterEmail(email, allowlistEmail) {
  const value = normalizedEmail(email);
  const allowed = normalizedEmail(allowlistEmail);
  if (!value || !allowed) return false;
  return value === allowed;
}

function isStagingFinanceTester(user, req, options) {
  const opts = options || {};
  if (!matchesStagingFinanceTesterEmail(user && user.email, STAGING_FINANCE_TESTER_EMAIL)) {
    return false;
  }
  if (!isPreviewFinanceRuntime(req, opts.env)) return false;
  const host = supabaseHost(opts.supabaseUrl || (opts.env || process.env).SUPABASE_URL);
  if (host !== STAGING_SUPABASE_HOST) return false;
  if (host === PRODUCTION_SUPABASE_HOST) return false;
  return true;
}

module.exports = {
  STAGING_SUPABASE_HOST,
  PRODUCTION_SUPABASE_HOST,
  STAGING_FINANCE_TESTER_EMAIL,
  isPreviewFinanceRuntime,
  matchesStagingFinanceTesterEmail,
  isStagingFinanceTester
};
