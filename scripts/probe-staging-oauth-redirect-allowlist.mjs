/**
 * Infer Staging Supabase allow-list behavior from authorize URL redirect_to
 * (does not complete Google sign-in; no secrets printed).
 */
import { createClient } from "@supabase/supabase-js";

const STAGING_URL = "https://keglioewbkgdabsizvys.supabase.co";
const PUBLISHABLE = "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8";

const PREVIEW_ORIGIN =
  "https://havkar-app-git-cursor-combi-3be0e5-havkarapp2026-4055s-projects.vercel.app";
const PREVIEW_LOGIN_PATH = "/login.html";
const PREVIEW_LOGIN_EXACT = PREVIEW_ORIGIN + PREVIEW_LOGIN_PATH;
const PREVIEW_LOGIN_FULL =
  PREVIEW_ORIGIN +
  "/login.html?havkar_db=staging&next=%2Fchat.html%3Fhavkar_db%3Dstaging%26hm_deliv%3Dhm-wa-20261213x&hm_deliv=hm-wa-20261213x";

function parseRedirectTo(authorizeUrl) {
  const u = new URL(authorizeUrl);
  const raw =
    u.searchParams.get("redirect_to") ||
    u.searchParams.get("redirect_to_url") ||
    "";
  if (!raw) return { raw: "", host: "", origin: "" };
  const t = new URL(raw);
  return {
    raw,
    host: t.hostname,
    origin: t.origin,
    pathname: t.pathname
  };
}

async function oauthRedirectTo(redirectTo) {
  const sb = createClient(STAGING_URL, PUBLISHABLE, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true }
  });
  if (error) throw error;
  return parseRedirectTo(data.url);
}

const unlistedProbe = await oauthRedirectTo("https://not-on-allowlist.invalid/login.html");
const previewExact = await oauthRedirectTo(PREVIEW_LOGIN_EXACT);
const previewFull = await oauthRedirectTo(PREVIEW_LOGIN_FULL);

const siteUrlHost =
  unlistedProbe.host === previewExact.host && unlistedProbe.host === previewFull.host
    ? unlistedProbe.host
    : unlistedProbe.host;

const previewHonored =
  previewExact.host === new URL(PREVIEW_ORIGIN).hostname &&
  previewFull.host === new URL(PREVIEW_ORIGIN).hostname;

const previewPathExactLogin =
  previewExact.pathname === PREVIEW_LOGIN_PATH ||
  previewExact.pathname.endsWith("/login.html");

console.log(
  JSON.stringify(
    {
      method:
        "compare redirect_to in /auth/v1/authorize from signInWithOAuth(skipBrowserRedirect)",
      unlistedRedirectProbe: {
        redirectToRequested: "https://not-on-allowlist.invalid/login.html",
        redirectToEmbedded: {
          host: unlistedProbe.host,
          pathname: unlistedProbe.pathname
        },
        note: "GoTrue replaces disallowed redirect_to with Site URL"
      },
      inferredSiteUrlHost: siteUrlHost,
      combinedPreviewLoginExact: {
        redirectToRequested: PREVIEW_LOGIN_EXACT,
        redirectToEmbedded: {
          host: previewExact.host,
          origin: previewExact.origin,
          pathname: previewExact.pathname
        },
        honoredVsSiteUrl: previewExact.host !== siteUrlHost || previewHonored
      },
      combinedPreviewLoginFullQuery: {
        redirectToRequested: PREVIEW_LOGIN_FULL.slice(0, 80) + "...",
        redirectToEmbedded: {
          host: previewFull.host,
          pathname: previewFull.pathname
        }
      },
      conclusion: {
        previewHostHonoredInAuthorizeUrl: previewHonored,
        likelyFallbackToSiteUrlOnGoogleReturn: !previewHonored,
        exactLoginPathInEmbeddedRedirect: previewPathExactLogin
      },
      wildcardNote:
        "Dashboard allow list not readable via API here; if honored, either exact URL or wildcard *-havkarapp2026-4055s-projects.vercel.app/** matches"
    },
    null,
    2
  )
);