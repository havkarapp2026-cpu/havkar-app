"use strict";

/**
 * Preview server Supabase routing.
 * Preview runtimes use Staging only. Production URL and Production service role
 * are never selected on Preview. Auth may use the Staging publishable key.
 * Missing or non-Staging settings fail closed. Admin writes need the Staging
 * service role and fail closed when it is absent.
 */

const { createClient } = require("@supabase/supabase-js");

const STAGING_SUPABASE_HOST = "keglioewbkgdabsizvys.supabase.co";
const PRODUCTION_SUPABASE_HOST = "gispovnciifgikvgpzck.supabase.co";
const STAGING_SUPABASE_URL = "https://" + STAGING_SUPABASE_HOST;

function envValue(env, name) {
  return String((env && env[name]) || "").trim();
}

function isPreviewRuntime(env) {
  const runtime = env || process.env;
  return (
    envValue(runtime, "VERCEL_ENV").toLowerCase() === "preview" ||
    envValue(runtime, "HAVKAR_RUNTIME_ISOLATION").toLowerCase() === "staging"
  );
}

function hostOf(url) {
  try {
    return new URL(String(url || "")).host.toLowerCase();
  } catch (_err) {
    return "";
  }
}

function isProductionSupabaseUrl(url) {
  const host = hostOf(url);
  return host === PRODUCTION_SUPABASE_HOST || String(url || "").includes(PRODUCTION_SUPABASE_HOST);
}

function previewStagingConfig(env) {
  const runtime = env || process.env;
  const configured =
    envValue(runtime, "HAVKAR_STAGING_SUPABASE_URL") ||
    envValue(runtime, "STAGING_SUPABASE_URL");
  const primary = envValue(runtime, "SUPABASE_URL");

  if (configured && isProductionSupabaseUrl(configured)) {
    return {
      ok: false,
      error: "preview_must_not_use_production_supabase",
      project: "staging"
    };
  }

  const url = configured || (hostOf(primary) === STAGING_SUPABASE_HOST ? primary : "");
  if (!url) {
    return {
      ok: false,
      error: "staging_supabase_config_missing",
      project: "staging"
    };
  }

  const host = hostOf(url);
  if (host === PRODUCTION_SUPABASE_HOST || isProductionSupabaseUrl(url)) {
    return {
      ok: false,
      error: "preview_must_not_use_production_supabase",
      project: "staging"
    };
  }
  if (host !== STAGING_SUPABASE_HOST) {
    return {
      ok: false,
      error: "staging_supabase_config_missing",
      project: "staging"
    };
  }

  const publishable =
    envValue(runtime, "HAVKAR_STAGING_PUBLISHABLE_KEY") ||
    envValue(runtime, "HAVKAR_STAGING_ANON_KEY") ||
    envValue(runtime, "STAGING_SUPABASE_ANON_KEY");
  let service =
    envValue(runtime, "HAVKAR_STAGING_SERVICE_ROLE_KEY") ||
    envValue(runtime, "STAGING_SUPABASE_SERVICE_ROLE_KEY");
  // Use the Preview-wide service role only when SUPABASE_URL is already this Staging host.
  if (!service && hostOf(primary) === host && host !== PRODUCTION_SUPABASE_HOST) {
    service =
      envValue(runtime, "SUPABASE_SERVICE_ROLE_KEY") ||
      envValue(runtime, "SUPABASE_SERVICE_KEY");
  }
  return {
    ok: true,
    project: "staging",
    url,
    host,
    publishable: publishable || "",
    service: service || ""
  };
}

function clientOptions() {
  return { auth: { persistSession: false, autoRefreshToken: false } };
}

function previewAuthClient(env) {
  const cfg = previewStagingConfig(env);
  if (!cfg.ok) return cfg;
  const key = cfg.service || cfg.publishable;
  if (!cfg.url || !key) {
    return { ok: false, error: "staging_supabase_config_missing", project: "staging" };
  }
  return {
    ok: true,
    project: "staging",
    url: cfg.url,
    key,
    client: createClient(cfg.url, key, clientOptions())
  };
}

function previewAdminClient(env) {
  const cfg = previewStagingConfig(env);
  if (!cfg.ok) return cfg;
  if (!cfg.url || !cfg.service) {
    return { ok: false, error: "staging_supabase_config_missing", project: "staging" };
  }
  return {
    ok: true,
    project: "staging",
    url: cfg.url,
    key: cfg.service,
    client: createClient(cfg.url, cfg.service, clientOptions())
  };
}

function previewUserClient(accessToken, env) {
  const cfg = previewStagingConfig(env);
  if (!cfg.ok) return cfg;
  if (!cfg.url || !cfg.publishable || !accessToken) {
    return { ok: false, error: "staging_supabase_config_missing", project: "staging" };
  }
  return {
    ok: true,
    project: "staging",
    url: cfg.url,
    client: createClient(cfg.url, cfg.publishable, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + accessToken } }
    })
  };
}

module.exports = {
  STAGING_SUPABASE_HOST,
  PRODUCTION_SUPABASE_HOST,
  STAGING_SUPABASE_URL,
  isPreviewRuntime,
  hostOf,
  isProductionSupabaseUrl,
  previewStagingConfig,
  previewAuthClient,
  previewAdminClient,
  previewUserClient
};
