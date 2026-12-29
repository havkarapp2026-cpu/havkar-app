/**
 * Verifies Staging Supabase accepts a Vercel Preview redirect_to in Google OAuth URL.
 * Does not complete sign-in. Never prints secrets.
 */
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const staging = {
  url: "https://keglioewbkgdabsizvys.supabase.co",
  publishableKey:
    "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8"
};

const previewOrigin =
  process.env.PREVIEW_ORIGIN ||
  "https://havkar-app-git-cursor-combi-3be0e5-havkarapp2026-4055s-projects.vercel.app";
const redirectTo =
  previewOrigin +
  "/login.html?havkar_db=staging&next=" +
  encodeURIComponent(
    "/chat.html?havkar_db=staging&hm_deliv=hm-wa-20261213x"
  ) +
  "&hm_deliv=hm-wa-20261213x";

const supabase = createClient(staging.url, staging.publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const { data, error } = await supabase.auth.signInWithOAuth({
  provider: "google",
  options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } }
});

if (error) {
  console.error("signInWithOAuth error:", error.message);
  process.exit(1);
}

assert.ok(data?.url, "OAuth authorize URL missing");
const authUrl = new URL(data.url);
const redirectParam =
  authUrl.searchParams.get("redirect_to") ||
  authUrl.searchParams.get("redirect_to_url") ||
  "";
assert.ok(redirectParam, "authorize URL missing redirect_to");
const redirectTarget = new URL(redirectParam);
assert.equal(
  redirectTarget.origin,
  previewOrigin,
  "Supabase must preserve Preview origin in redirect_to, not Site URL fallback"
);
assert.match(redirectTarget.pathname, /login\.html$/);
assert.equal(redirectTarget.searchParams.get("havkar_db"), "staging");

console.log(
  JSON.stringify({
    ok: true,
    authorizeHost: authUrl.hostname,
    redirectToOrigin: redirectTarget.origin,
    redirectToPath: redirectTarget.pathname + redirectTarget.search
  })
);