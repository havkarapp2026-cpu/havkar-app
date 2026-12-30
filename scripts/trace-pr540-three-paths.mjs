/**
 * PR #540 preview — three owner-requested paths (no passwords, no secrets in output).
 */
import { chromium } from "playwright";

const BASE =
  process.env.PREVIEW_BASE ||
  "https://havkar-app-git-cursor-combi-3be0e5-havkarapp2026-4055s-projects.vercel.app";
const SHARE = process.env.VERCEL_SHARE || "";
const STAGING_SB_KEY = "sb-keglioewbkgdabsizvys-auth-token";

function withShare(path) {
  const u = new URL(path, BASE);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.href;
}

function hostsInChain(chain) {
  return chain.map((url) => {
    try {
      return new URL(url).hostname;
    } catch {
      return String(url);
    }
  });
}

function summarize(name, chain, finalUrl, extra = {}) {
  const hosts = hostsInChain(chain);
  const stagingInChain = hosts.some((h) => /staging\.havkar\.online/i.test(h));
  const previewHost = new URL(BASE).hostname;
  return {
    path: name,
    finalHost: new URL(finalUrl).hostname,
    staysOnPreview:
      new URL(finalUrl).hostname === previewHost && !stagingInChain,
    stagingInChain,
    hostSequence: [...new Set(hosts)],
    ...extra
  };
}

/** Invalid JWT shape — triggers getUser failure / local sign-out on preview. */
const hollowStagingSession = {
  access_token: "hollow.access.token",
  refresh_token: "hollow-refresh",
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: "bearer",
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: "synthetic-hollow@invalid.example"
  }
};

const stagingReturnSeed = {
  havkar_messenger_return_v1:
    "https://staging.havkar.online/chat.html?havkar_db=staging&hm_deliv=hm-wa-20261213x",
  havkar_messenger_auth_intent_v1: "messenger",
  havkar_db: "staging",
  [STAGING_SB_KEY]: JSON.stringify(hollowStagingSession)
};

const storedDbOnlySeed = {
  havkar_db: "staging",
  sessionStorage_havkar_db: "staging"
};

async function traceOpens(seed, path, waitMs = 4000) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  if (seed) {
    await context.addInitScript((s) => {
      for (const [k, v] of Object.entries(s.local || {})) {
        localStorage.setItem(k, v);
      }
      for (const [k, v] of Object.entries(s.session || {})) {
        sessionStorage.setItem(k, v);
      }
    }, {
      local: seed.local || seed,
      session: seed.session || {}
    });
  }
  const page = await context.newPage();
  const chain = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) chain.push(frame.url());
  });
  const start = withShare(path);
  chain.push(start);
  await page.goto(start, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForTimeout(waitMs);
  const finalUrl = page.url();
  await browser.close();
  return { chain, finalUrl };
}

async function path1Sessions() {
  const preview = new URL(BASE).hostname;
  const out = [];

  let r = await traceOpens(
    { local: { [STAGING_SB_KEY]: JSON.stringify(hollowStagingSession), havkar_db: "staging" } },
    "/chat.html?havkar_db=staging"
  );
  out.push(
    summarize("1a_chat_hollow_staging_session", r.chain, r.finalUrl, {
      note: "Hollow sb token; chat probes getUser and clears local session"
    })
  );

  r = await traceOpens(
    {
      local: stagingReturnSeed,
      session: { havkar_db: "staging", havkar_messenger_return_v1: stagingReturnSeed.havkar_messenger_return_v1 }
    },
    "/chat.html?havkar_db=staging",
    5000
  );
  out.push(
    summarize("1b_chat_hollow_session_plus_staging_return_pin", r.chain, r.finalUrl)
  );

  r = await traceOpens(
    {
      local: { havkar_db: "staging" },
      session: { havkar_db: "staging" }
    },
    "/chat.html?havkar_db=staging"
  );
  out.push(
    summarize("1c_chat_stored_havkar_db_only_no_auth_token", r.chain, r.finalUrl)
  );

  r = await traceOpens(
  {
    local: {
      ...stagingReturnSeed,
      [STAGING_SB_KEY]: JSON.stringify(hollowStagingSession)
    }
  },
    "/login.html?havkar_db=staging",
    5000
  );
  out.push(
    summarize("1d_login_hollow_session_plus_staging_return_pin", r.chain, r.finalUrl, {
      note: "Login does not auto-redirect on valid UI session without messenger hash; hollow may show expired message"
    })
  );

  return { previewHost: preview, scenarios: out };
}

async function path2LoginGoogleButton() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const chain = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) chain.push(frame.url());
  });

  const loginUrl = withShare("/login.html?havkar_db=staging");
  chain.push(loginUrl);
  await page.goto(loginUrl, { waitUntil: "networkidle", timeout: 120000 });

  const previewOrigin = new URL(BASE).origin;
  const bridge = await page.evaluate(() => {
    const a = window.HAVKAR_MESSENGER_AUTH;
    return {
      host: location.hostname,
      previewLoginUrl: a && a.previewLoginUrl ? a.previewLoginUrl() : null,
      vercelPreviewMessengerOAuthLoginUrl:
        a && a.vercelPreviewMessengerOAuthLoginUrl
          ? a.vercelPreviewMessengerOAuthLoginUrl()
          : null
    };
  });

  let oauthCapture = null;
  page.on("request", (req) => {
    const u = req.url();
    if (/supabase\.co\/auth\/v1\/authorize/i.test(u) && !oauthCapture) {
      oauthCapture = u;
    }
  });

  const popupPromise = page
    .waitForEvent("popup", { timeout: 8000 })
    .catch(() => null);

  await page.route("**/*", async (route) => {
    const u = route.request().url();
    if (/accounts\.google\.com/i.test(u)) {
      await route.abort();
      return;
    }
    await route.continue();
  });

  await page.click("#googleBtn", { timeout: 15000 });
  await page.waitForTimeout(3500);

  const popup = await popupPromise;
  if (popup) {
    try {
      await popup.close();
    } catch (_e) {}
  }

  let redirectToHost = null;
  let authorizeHost = null;
  if (oauthCapture) {
    try {
      const auth = new URL(oauthCapture);
      authorizeHost = auth.hostname;
      const redirectParam =
        auth.searchParams.get("redirect_to") ||
        auth.searchParams.get("redirect_to_url") ||
        "";
      if (redirectParam) redirectToHost = new URL(redirectParam).hostname;
    } catch (_e) {}
  }

  const inPageOAuth = await page.evaluate(async () => {
    try {
      const cfg = window.HAVKAR_RESOLVE_SUPABASE_CONFIG();
      const { createClient } = await import(
        "https://esm.sh/@supabase/supabase-js@2"
      );
      const sb = createClient(cfg.url, cfg.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const redirectTo =
        window.HAVKAR_MESSENGER_AUTH.vercelPreviewMessengerOAuthLoginUrl();
      const { data, error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true }
      });
      if (error) return { error: error.message };
      const u = new URL(data.url);
      const rt =
        u.searchParams.get("redirect_to") || u.searchParams.get("redirect_to_url");
      return {
        authorizeHost: u.hostname,
        redirectToHost: rt ? new URL(rt).hostname : null,
        redirectToOrigin: rt ? new URL(rt).origin : null
      };
    } catch (e) {
      return { error: String(e && e.message ? e.message : e) };
    }
  });

  const finalUrl = page.url();
  await browser.close();

  const preview = new URL(BASE).hostname;
  return summarize("2_login_page_and_google_button", chain, finalUrl, {
    bridgeOnLoad: {
      previewLoginOrigin: bridge.previewLoginUrl
        ? new URL(bridge.previewLoginUrl).origin
        : null,
      vercelPreviewOAuthLoginOrigin: bridge.vercelPreviewMessengerOAuthLoginUrl
        ? new URL(bridge.vercelPreviewMessengerOAuthLoginUrl).origin
        : null
    },
    googleClick: {
      capturedAuthorizeHost: authorizeHost,
      capturedRedirectToHost: redirectToHost,
      stayedOnPreviewAfterClick: new URL(finalUrl).hostname === preview
    },
    inPageSignInWithOAuth: inPageOAuth,
    redirectToOnPreview:
      inPageOAuth.redirectToHost === preview ||
      inPageOAuth.redirectToOrigin === previewOrigin
  });
}

async function path3GoogleReturnServerSide() {
  const previewOrigin = new URL(BASE).origin;
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(
    "https://keglioewbkgdabsizvys.supabase.co",
    "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8",
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const redirectTo =
    previewOrigin +
    "/login.html?havkar_db=staging&next=" +
    encodeURIComponent("/chat.html?havkar_db=staging&hm_deliv=hm-wa-20261213x") +
    "&hm_deliv=hm-wa-20261213x";
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } }
  });
  if (error) {
    return { path: "3_google_oauth_api", error: error.message };
  }
  const authUrl = new URL(data.url);
  const redirectParam =
    authUrl.searchParams.get("redirect_to") ||
    authUrl.searchParams.get("redirect_to_url") ||
    "";
  const rt = new URL(redirectParam);
  return {
    path: "3_google_oauth_api",
    authorizeHost: authUrl.hostname,
    redirectToHost: rt.hostname,
    redirectToIsPreview: rt.origin === previewOrigin,
    redirectToIsStaging: /staging\.havkar\.online/i.test(rt.hostname),
    stoppedBeforeGooglePassword: true
  };
}

const report = {
  deployment: "dd1f86fa",
  previewBase: BASE,
  path1: await path1Sessions(),
  path2: await path2LoginGoogleButton(),
  path3: await path3GoogleReturnServerSide()
};

console.log(JSON.stringify(report, null, 2));