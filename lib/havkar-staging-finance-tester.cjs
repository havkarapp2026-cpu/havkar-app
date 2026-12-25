"use strict";

/**
 * Staging-only finance tester for the Preview button check.
 * Production hosts, Production Auth, and non-preview requests stay closed.
 * This does not make every Preview visitor an owner.
 */

const STAGING_SUPABASE_HOST = "keglioewbkgdabsizvys.supabase.co";
const PRODUCTION_SUPABASE_HOST = "gispovnciifgikvgpzck.supabase.co";
const STAGING_FINANCE_TESTER_EMAIL = "finance.preview.check.20261225@havkar.test";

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

function isStagingFinanceTester(user, req, options) {
  const opts = options || {};
  const email = String((user && user.email) || "")
    .trim()
    .toLowerCase();
  if (email !== STAGING_FINANCE_TESTER_EMAIL) return false;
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
  isStagingFinanceTester
};
