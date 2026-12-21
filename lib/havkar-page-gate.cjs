/**
 * Server-side access gate for owner, admin, staff, and test pages.
 * noindex is not authorization. HTML for these pages is returned only after
 * a verified session and role check.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const PRIMARY_OWNER_USER_ID = "9b34b0bb-271a-49ee-aeb7-a9d28be06a06";
const COOKIE_NAME = "havkar_page_gate";
const REVIEW_PAGES = new Set([
  "accommodation-review.html",
  "accommodation-review-case.html"
]);

const PAGE_ROLES = Object.freeze({
  "admin.html": ["owner", "admin"],
  "staff.html": ["owner", "admin", "staff", "support"],
  "owner-finance.html": ["owner"],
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
  "xlm-invoice.html": ["owner"]
});

function gatedPages() {
  return Object.keys(PAGE_ROLES);
}

function isGatedPage(page) {
  return Boolean(PAGE_ROLES[String(page || "")]);
}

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

function resolveSupabaseEnv(req) {
  const host = String(
    (req && req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || ""
  ).toLowerCase();
  const previewHost = host.endsWith(".vercel.app") && host !== "havkar-app.vercel.app";
  const stagingHost = host === "staging.havkar.online" || previewHost;
  if (stagingHost) {
    return {
      url:
        process.env.HAVKAR_STAGING_SUPABASE_URL ||
        "https://keglioewbkgdabsizvys.supabase.co",
      key:
        process.env.HAVKAR_STAGING_PUBLISHABLE_KEY ||
        process.env.HAVKAR_STAGING_SUPABASE_PUBLISHABLE_KEY ||
        "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8"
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
  const token = bearerFromReq(req);
  if (!token) return { ok: false, status: 401, error: "sign_in_required" };
  const cfg = resolveSupabaseEnv(req);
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
  const role = await resolveRole(client, user.id);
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
  return { ok: false, status: 403, error: "forbidden", role };
}

function readPageHtml(page) {
  const safe = path.basename(String(page || ""));
  if (!isGatedPage(safe)) return null;
  const file = path.join(process.cwd(), safe);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, "utf8");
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
<h1>Sign in required</h1>
<p id="status">Checking access…</p>
<p><a href="/login.html?next=${next}">Sign in</a> · <a href="/index.html">Home</a></p>
</main>
<script src="/havkar-supabase-config.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script>
(async function () {
  var status = document.getElementById("status");
  try {
    var cfg = window.HAVKAR_RESOLVE_SUPABASE_CONFIG
      ? window.HAVKAR_RESOLVE_SUPABASE_CONFIG()
      : window.HAVKAR_SUPABASE_CONFIG;
    var client = window.supabase.createClient(cfg.url, cfg.publishableKey || cfg.anonKey);
    var session = (await client.auth.getSession()).data.session;
    if (!session || !session.access_token) {
      status.textContent = "This page is private. Sign in with an authorized account.";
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
      status.textContent = "This account cannot open this page.";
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
  bearerFromReq,
  authorizePage,
  readPageHtml,
  loaderHtml,
  cookieHeader
};
