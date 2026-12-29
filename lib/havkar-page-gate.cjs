/**
 * Server-side access gate for owner, admin, staff, and test pages.
 * noindex is not authorization. HTML for these pages is returned only after
 * a verified session and role check.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const { isStagingFinanceTester } = require("./havkar-staging-finance-tester.cjs");
const { isConfirmedStagingOwner } = require("./havkar-staging-owner.cjs");

const PRIMARY_OWNER_USER_ID = "9b34b0bb-271a-49ee-aeb7-a9d28be06a06";
const PRIMARY_OWNER_EMAIL = "havkarapp2026@gmail.com";
const COOKIE_NAME = "havkar_page_gate";
const REVIEW_PAGES = new Set([
  "accommodation-review.html",
  "accommodation-review-case.html"
]);

const PAGE_ROLES = Object.freeze({
  "admin.html": ["owner", "admin"],
  "staff.html": ["owner", "admin", "staff", "support"],
  "owner-finance.html": ["owner"],
  "owner-staging-receipt-test.html": ["owner"],
  "finance.html": ["owner"],
  "accommodation-review.html": ["owner", "admin", "staff"],
  "accommodation-review-case.html": ["owner", "admin", "staff"],
  "owner-eur1-checkout.html": ["owner"],
  "owner-ads-live-verify.html": ["owner"],
  "health-owner-review.html": ["owner"],
  "verification-review.html": ["owner", "admin", "staff"],
  "checkout-currency.html": ["owner"],
  "calls-ice-probe.html": ["owner"],
  "wallet-ownership.html": ["owner"],
  "mainnet-wallet-ownership.html": ["owner"],
  "messenger-owner-entry.html": ["owner"],
  "messenger-dual-inbox-preview.html": ["owner"],
  "messenger-preview-login.html": ["owner"],
  "pi-a2u-test.html": ["owner"],
  "pi-testnet-signin.html": ["owner"],
  "xlm-invoice.html": ["owner"],
  "havkar-owner-finance-status.js": ["owner"],
  "havkar-owner-finance-page-i18n.js": ["owner"]
});

function gatedPages() {
  return Object.keys(PAGE_ROLES);
}

function isGatedPage(page) {
  return Boolean(PAGE_ROLES[String(page || "")]);
}

function isGatedScript(page) {
  return isGatedPage(page) && String(page).endsWith(".js");
}

// Literal paths so Vercel file tracing can include each gated HTML file in the
// serverless bundle. A runtime join such as path.join(process.cwd(), page)
// is not traced, and the authorized owner then receives plain-text "Not found".
const GATED_HTML_PATHS = Object.freeze({
  "admin.html": [
    path.join(process.cwd(), "admin.html"),
    path.join(__dirname, "..", "admin.html")
  ],
  "staff.html": [
    path.join(process.cwd(), "staff.html"),
    path.join(__dirname, "..", "staff.html")
  ],
  "owner-finance.html": [
    path.join(process.cwd(), "owner-finance.html"),
    path.join(__dirname, "..", "owner-finance.html")
  ],
  "owner-staging-receipt-test.html": [
    path.join(process.cwd(), "owner-staging-receipt-test.html"),
    path.join(__dirname, "..", "owner-staging-receipt-test.html")
  ],
  "finance.html": [
    path.join(process.cwd(), "finance.html"),
    path.join(__dirname, "..", "finance.html")
  ],
  "accommodation-review.html": [
    path.join(process.cwd(), "accommodation-review.html"),
    path.join(__dirname, "..", "accommodation-review.html")
  ],
  "accommodation-review-case.html": [
    path.join(process.cwd(), "accommodation-review-case.html"),
    path.join(__dirname, "..", "accommodation-review-case.html")
  ],
  "owner-eur1-checkout.html": [
    path.join(process.cwd(), "owner-eur1-checkout.html"),
    path.join(__dirname, "..", "owner-eur1-checkout.html")
  ],
  "owner-ads-live-verify.html": [
    path.join(process.cwd(), "owner-ads-live-verify.html"),
    path.join(__dirname, "..", "owner-ads-live-verify.html")
  ],
  "health-owner-review.html": [
    path.join(process.cwd(), "health-owner-review.html"),
    path.join(__dirname, "..", "health-owner-review.html")
  ],
  "verification-review.html": [
    path.join(process.cwd(), "verification-review.html"),
    path.join(__dirname, "..", "verification-review.html")
  ],
  "checkout-currency.html": [
    path.join(process.cwd(), "checkout-currency.html"),
    path.join(__dirname, "..", "checkout-currency.html")
  ],
  "calls-ice-probe.html": [
    path.join(process.cwd(), "calls-ice-probe.html"),
    path.join(__dirname, "..", "calls-ice-probe.html")
  ],
  "wallet-ownership.html": [
    path.join(process.cwd(), "wallet-ownership.html"),
    path.join(__dirname, "..", "wallet-ownership.html")
  ],
  "mainnet-wallet-ownership.html": [
    path.join(process.cwd(), "mainnet-wallet-ownership.html"),
    path.join(__dirname, "..", "mainnet-wallet-ownership.html")
  ],
  "messenger-owner-entry.html": [
    path.join(process.cwd(), "messenger-owner-entry.html"),
    path.join(__dirname, "..", "messenger-owner-entry.html")
  ],
  "messenger-dual-inbox-preview.html": [
    path.join(process.cwd(), "messenger-dual-inbox-preview.html"),
    path.join(__dirname, "..", "messenger-dual-inbox-preview.html")
  ],
  "messenger-preview-login.html": [
    path.join(process.cwd(), "messenger-preview-login.html"),
    path.join(__dirname, "..", "messenger-preview-login.html")
  ],
  "pi-a2u-test.html": [
    path.join(process.cwd(), "pi-a2u-test.html"),
    path.join(__dirname, "..", "pi-a2u-test.html")
  ],
  "pi-testnet-signin.html": [
    path.join(process.cwd(), "pi-testnet-signin.html"),
    path.join(__dirname, "..", "pi-testnet-signin.html")
  ],
  "xlm-invoice.html": [
    path.join(process.cwd(), "xlm-invoice.html"),
    path.join(__dirname, "..", "xlm-invoice.html")
  ],
  "havkar-owner-finance-status.js": [
    path.join(process.cwd(), "havkar-owner-finance-status.js"),
    path.join(__dirname, "..", "havkar-owner-finance-status.js")
  ],
  "havkar-owner-finance-page-i18n.js": [
    path.join(process.cwd(), "havkar-owner-finance-page-i18n.js"),
    path.join(__dirname, "..", "havkar-owner-finance-page-i18n.js")
  ]
});

function readCookie(req, name) {
  const raw = String((req && req.headers && req.headers.cookie) || "");
  const parts = raw.split(";");
  for (let i = 0; i < parts.length; i += 1) {
    const piece = parts[i].trim();
    if (piece.startsWith(name + "=")) {
      return decodeURIComponent(piece.slice(name.length + 1));
    }
  }
  return "";
}

function bearerFromReq(req) {
  const header = String((req && req.headers && req.headers.authorization) || "");
  if (header.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim();
  }
  return readCookie(req, COOKIE_NAME);
}

function requestHost(req) {
  return String(
    (req && req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || ""
  )
    .split(":")[0]
    .toLowerCase();
}

function previewFinanceOwnerEmail(req, page, user, supabaseUrl) {
  if (page !== "owner-finance.html" && page !== "finance.html") return false;
  return isConfirmedStagingOwner(user, req, supabaseUrl);
}

// Staging Auth user ids differ from the Production owner id, and Staging
// owner_identity is empty, so the Production id check and owner RPC cannot
// recognize the Staging owner. Isolated hosts require the verified Staging
// Auth user id and the confirmed owner email together. Email alone is refused.
// Production hosts keep the Production id check and RPC.
function isolatedStagingOwnerSession(req, user, supabaseUrl) {
  return isConfirmedStagingOwner(user, req, supabaseUrl);
}

function resolveSupabaseEnv(req, page) {
  const preview = require("./havkar-preview-supabase.cjs");
  const stagingHost = preview.isIsolatedTestHost(preview.requestHost(req));
  const financePage = page === "owner-finance.html" || page === "finance.html";
  if (stagingHost) {
    const cfg = preview.previewStagingConfig(process.env);
    const key = cfg.ok ? cfg.publishable || cfg.service : "";
    if (!cfg.ok || !cfg.url || !key || preview.isProductionSupabaseUrl(cfg.url)) {
      return { url: "", key: "" };
    }
    return { url: cfg.url, key: key };
  }
  if (financePage) {
    return {
      url: "https://gispovnciifgikvgpzck.supabase.co",
      key: "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq"
    };
  }
  return {
    url:
      process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      "https://gispovnciifgikvgpzck.supabase.co",
    key:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq"
  };
}

async function resolveRole(client, userId) {
  if (!userId) return "user";
  if (userId === PRIMARY_OWNER_USER_ID) return "owner";
  try {
    const owner = await client.rpc("havkar_session_is_owner");
    if (!owner.error && owner.data === true) return "owner";
  } catch (_e) {}
  try {
    const role = await client.rpc("havkar_session_role");
    if (!role.error && role.data) return String(role.data);
  } catch (_e2) {}
  return "user";
}

async function authorizePage(req, page) {
  const allowed = PAGE_ROLES[page];
  if (!allowed) return { ok: false, status: 404, error: "not_gated" };
  if (
    page === "owner-staging-receipt-test.html" &&
    !require("./havkar-preview-supabase.cjs").stagingReceiptTestAllowed(req)
  ) {
    return { ok: false, status: 404, error: "not_found" };
  }
  const token = bearerFromReq(req);
  if (!token) return { ok: false, status: 401, error: "sign_in_required" };
  const cfg = resolveSupabaseEnv(req, page);
  if (!cfg.url || !cfg.key) {
    return { ok: false, status: 503, error: "auth_not_configured" };
  }
  const client = createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: "Bearer " + token } }
  });
  const userRes = await client.auth.getUser(token);
  const user = userRes && userRes.data && userRes.data.user;
  if (!user || !user.id) return { ok: false, status: 401, error: "sign_in_required" };
  let role = await resolveRole(client, user.id);
  if (!allowed.includes(role) && previewFinanceOwnerEmail(req, page, user, cfg.url)) {
    role = "owner";
  }
  if (
    !allowed.includes(role) &&
    (page === "owner-finance.html" || page === "finance.html") &&
    isStagingFinanceTester(user, req, { supabaseUrl: cfg.url })
  ) {
    role = "owner";
  }
  if (!allowed.includes(role) && isolatedStagingOwnerSession(req, user, cfg.url)) {
    role = "owner";
  }
  if (allowed.includes(role)) {
    return { ok: true, role, userId: user.id };
  }
  if (REVIEW_PAGES.has(page)) {
    try {
      const reviewer = await client
        .from("accommodation_reviewers")
        .select("user_id")
        .eq("user_id", user.id)
        .eq("active", true)
        .maybeSingle();
      if (!reviewer.error && reviewer.data && reviewer.data.user_id === user.id) {
        return { ok: true, role: "reviewer", userId: user.id };
      }
    } catch (_e) {}
  }
  const preview = require("./havkar-preview-supabase.cjs");
  const isolated = preview.isIsolatedTestHost(preview.requestHost(req));
  if (isolated && !user.email_confirmed_at && !user.confirmed_at) {
    return { ok: false, status: 403, error: "session_unconfirmed", role };
  }
  if (isolated) {
    return { ok: false, status: 403, error: "owner_required", role };
  }
  return { ok: false, status: 403, error: "forbidden", role };
}

function readPageHtml(page) {
  const safe = path.basename(String(page || ""));
  if (!isGatedPage(safe)) return null;
  const candidates = GATED_HTML_PATHS[safe] || [];
  for (let i = 0; i < candidates.length; i += 1) {
    const file = candidates[i];
    if (file && fs.existsSync(file)) {
      return fs.readFileSync(file, "utf8");
    }
  }
  return null;
}

function loaderHtml(page) {
  const next = encodeURIComponent("/" + page);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>HAVKAR</title>
<style>
body{margin:0;font-family:Georgia,serif;background:#f4faf5;color:#123;padding:24px}
main{max-width:520px;margin:40px auto;background:#fff;border:1px solid #d7e6db;border-radius:16px;padding:20px}
a{color:#1b5e20;font-weight:700}
</style>
</head>
<body>
<main>
<h1 id="gateTitle">Sign in required</h1>
<p id="status">Checking access…</p>
<p><a href="/login.html?next=${next}">Sign in</a> · <a href="/index.html">Home</a></p>
</main>
<script src="/havkar-supabase-config.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script>
(async function () {
  var status = document.getElementById("status");
  try {
    var financePage = ${JSON.stringify(page)} === "owner-finance.html" || ${JSON.stringify(page)} === "finance.html";
    var previewHost = /\\.vercel\\.app$/i.test(location.hostname) && ["havkar-app.vercel.app","havkar-app-havkarapp2026-4055s-projects.vercel.app","havkar-app-git-main-havkarapp2026-4055s-projects.vercel.app"].indexOf(location.hostname) === -1;
    var cfg = financePage
      ? (previewHost
        ? (window.HAVKAR_SUPABASE_STAGING_CONFIG || window.HAVKAR_SUPABASE_CONFIG)
        : window.HAVKAR_SUPABASE_CONFIG)
      : (window.HAVKAR_RESOLVE_SUPABASE_CONFIG
        ? window.HAVKAR_RESOLVE_SUPABASE_CONFIG()
        : window.HAVKAR_SUPABASE_CONFIG);
    var client = window.supabase.createClient(cfg.url, cfg.publishableKey || cfg.anonKey);
    var session = (await client.auth.getSession()).data.session;
    var title = document.getElementById("gateTitle");
    if (!session || !session.access_token) {
      if (title) title.textContent = "Sign in required";
      status.textContent = "No session was found. Sign in to continue.";
      return;
    }
    var res = await fetch("/api/page-access", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + session.access_token
      },
      body: JSON.stringify({ page: ${JSON.stringify(page)} })
    });
    if (!res.ok) {
      var body = {};
      try { body = await res.json(); } catch (_json) {}
      if (res.status === 401 || body.error === "sign_in_required") {
        if (title) title.textContent = "Sign in required";
        status.textContent = "No session was found. Sign in to continue.";
        return;
      }
      if (title) title.textContent = "Access refused";
      if (body.error === "session_unconfirmed") {
        status.textContent = "This session is not confirmed.";
        return;
      }
      status.textContent = "This signed-in account is not authorized for this page.";
      return;
    }
    location.reload();
  } catch (_e) {
    status.textContent = "Access could not be checked.";
  }
})();
</script>
</body>
</html>`;
}

function cookieHeader(token) {
  return (
    COOKIE_NAME +
    "=" +
    encodeURIComponent(token) +
    "; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Lax"
  );
}

module.exports = {
  COOKIE_NAME,
  PAGE_ROLES,
  gatedPages,
  isGatedPage,
  isGatedScript,
  bearerFromReq,
  authorizePage,
  resolveSupabaseEnv,
  readPageHtml,
  loaderHtml,
  cookieHeader
};
