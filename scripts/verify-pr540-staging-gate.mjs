/**
 * Pre-alias gate for PR #540 deployment (fetch + optional Playwright flicker).
 * No secrets printed.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE =
  process.env.DEPLOY_BASE ||
  "https://havkar-app-git-cursor-combi-3be0e5-havkarapp2026-4055s-projects.vercel.app";
const SHARE = process.env.VERCEL_SHARE || "";

function url(path) {
  const u = new URL(path, BASE);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.href;
}

async function fetchText(request, path) {
  const r = await request.get(url(path));
  assert.equal(r.status(), 200, `${path} status ${r.status()}`);
  return r.text();
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const request = context.request;

const report = { base: BASE, checks: {} };

const configJs = await fetchText(request, "/havkar-supabase-config.js");
assert.match(configJs, /keglioewbkgdabsizvys\.supabase\.co/, "staging project url in config");
assert.match(configJs, /gispovnciifgikvgpzck\.supabase\.co/, "production project url in config");
assert.match(configJs, /HAVKAR_RESOLVE_SUPABASE_CONFIG/, "resolver present");

function runResolver(hostname, search) {
  const location = {
    hostname,
    search,
    href: `https://${hostname}/${search}`
  };
  const sessionStorage = { getItem: () => null, setItem: () => {} };
  const window = { location, sessionStorage };
  const fn = new Function(
    "window",
    "location",
    "sessionStorage",
    configJs + "; return window.HAVKAR_RESOLVE_SUPABASE_CONFIG();"
  );
  return fn(window, location, sessionStorage);
}
const stagingHostDb = runResolver("staging.havkar.online", "");
assert.equal(stagingHostDb.env, "staging", "staging hostname selects staging env");
assert.match(stagingHostDb.url, /keglioewbkgdabsizvys/, "staging hostname uses staging DB project");
assert.match(
  runResolver("staging.havkar.online", "?havkar_db=staging").url,
  /keglioewbkgdabsizvys/
);
assert.match(
  runResolver(
    "havkar-app-git-cursor-combi-3be0e5-havkarapp2026-4055s-projects.vercel.app",
    "?havkar_db=staging"
  ).url,
  /keglioewbkgdabsizvys/
);

report.checks.stagingDatabase = "pass";

const secretNeedles = [
  /service_role/i,
  /sb_secret_/i,
  /SUPABASE_SERVICE_ROLE/i,
  /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}/
];
for (const p of ["login.html", "chat.html", "index.html"]) {
  const html = await fetchText(request, "/" + p.replace(/^\//, ""));
  for (const n of secretNeedles) {
    assert.doesNotMatch(html, n, `${p} must not expose secrets`);
  }
}
report.checks.noSecretsInHtml = "pass";

const loginHtml = await fetchText(request, "/login.html");
assert.match(loginHtml, /staging-google-one-tap-1/, "PR536 one-tap cache marker");
assert.match(loginHtml, /havkar-google-one-tap\.js/, "Google One Tap script");
assert.match(loginHtml, /pinPreviewMessengerHostIfNeeded/, "PR539 preview pin");
assert.match(
  loginHtml,
  /PASSWORD_RECOVERY|resetPasswordForEmail|type=recovery|Forgot Password/i,
  "password recovery path"
);

const bridge = await fetchText(request, "/havkar-messenger-auth-bridge.js");
assert.match(bridge, /pinPreviewMessengerHostIfNeeded/, "PR539 bridge pin");
assert.match(bridge, /assertOAuthRedirectStaysOnPreview/, "PR539 OAuth guard");
assert.match(bridge, /hm-wa-20261213x/, "delivery marker");

report.checks.pr536_pr539_markers = "pass";

const theme = await fetchText(request, "/havkar-messenger-theme.css");
const brown = (theme.match(/#8A4B08/gi) || []).length;
assert.ok(brown >= 8, `expected #8A4B08 rules, got ${brown}`);
assert.match(theme, /\.message-checks[\s\S]*#8A4B08/i, "tick color");
assert.match(theme, /\.message-checks\.read[\s\S]*hm-read-ring[\s\S]*#8A4B08/i, "read circle");
assert.match(theme, /\.unread[\s\S]*#8A4B08[\s\S]*color:\s*#FFFFFF/i, "counter brown bg white text");
assert.match(theme, /border:\s*0\s*!important/, "no counter border");
assert.match(theme, /box-shadow:\s*none\s*!important/, "no counter glow");
assert.match(theme, /animation:\s*none\s*!important/, "no counter blink");
const tickSection = theme.slice(theme.indexOf("Messenger delivery / read"));
assert.doesNotMatch(tickSection, /#D4AF37|#FFD700/i, "no gold hex in tick section");
report.checks.indicatorColors = "pass";

await context.addInitScript(() => {
  window.__hmFlickerSamples = [];
  const start = () => {
    const el = document.getElementById("conversationList");
    if (!el) return requestAnimationFrame(start);
    const obs = new MutationObserver(() => {
      const t = el.innerText || "";
      const loading = /loading conversations|inboxloadingcount|بارگذاری|caricamento/i.test(t);
      const empty = /sign in to use|no conversations|empty-state/i.test(t);
      window.__hmFlickerSamples.push({ loading, empty, len: t.length, head: t.slice(0, 80) });
    });
    obs.observe(el, { childList: true, subtree: true, characterData: true });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else start();
});
const page = await context.newPage();
await page.goto(url("/chat.html?havkar_db=staging"), {
  waitUntil: "domcontentloaded",
  timeout: 120000
});
const polled = [];
for (let i = 0; i < 20; i++) {
  polled.push(
    await page.evaluate(() => {
      const el = document.getElementById("conversationList");
      const t = el ? el.innerText || "" : "";
      return {
        loading: /loading conversations/i.test(t),
        empty: /sign in to use messenger/i.test(t),
        head: t.slice(0, 100)
      };
    })
  );
  await page.waitForTimeout(500);
}
await browser.close();

let alternations = 0;
for (let i = 1; i < polled.length; i++) {
  const a = polled[i - 1];
  const b = polled[i];
  if (a.loading !== b.loading && (a.loading || b.loading)) alternations++;
  if (a.empty !== b.empty && (a.empty || b.empty)) alternations++;
}
assert.ok(alternations < 3, `inbox flicker alternations=${alternations}`);
report.checks.inboxFlicker = { alternations, polledSamples: polled.length, pass: alternations < 3 };

report.ok = true;
console.log(JSON.stringify(report, null, 2));