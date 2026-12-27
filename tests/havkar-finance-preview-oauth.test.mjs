import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync("havkar-finance-preview-oauth.js", "utf8");
const alias =
  "https://havkar-app-git-cursor-finan-fa2067-havkarapp2026-4055s-projects.vercel.app";
const unique =
  "https://havkar-f01xhkck6-havkarapp2026-4055s-projects.vercel.app";

function load(href) {
  const store = {};
  const current = new URL(href);
  const sandbox = {
    window: {},
    globalThis: {},
    URL,
    URLSearchParams,
    document: { title: "login" },
    history: {
      replaceState(_state, _title, next) {
        sandbox.location.href = new URL(next, current.origin).href;
        const updated = new URL(sandbox.location.href);
        sandbox.location.search = updated.search;
        sandbox.location.hash = updated.hash;
        sandbox.location.pathname = updated.pathname;
      }
    },
    sessionStorage: {
      getItem: (key) => (key in store ? store[key] : null),
      setItem: (key, value) => {
        store[key] = String(value);
      }
    },
    location: {
      href: current.href,
      origin: current.origin,
      hostname: current.hostname,
      pathname: current.pathname,
      search: current.search,
      hash: current.hash
    }
  };
  sandbox.globalThis = sandbox;
  sandbox.window.location = sandbox.location;
  sandbox.window.sessionStorage = sandbox.sessionStorage;
  sandbox.window.history = sandbox.history;
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(source, sandbox);
  return { api: sandbox.window.HAVKAR_FINANCE_PREVIEW_OAUTH, sandbox, store };
}

const aliasLogin = load(alias + "/login.html?next=%2Fowner-finance.html");
assert.equal(aliasLogin.api.financeNextPath("/owner-finance.html"), "/owner-finance.html");
assert.equal(aliasLogin.api.financeNextPath("/finance.html"), "/finance.html");
assert.equal(aliasLogin.api.financeNextPath("/chat.html"), "");
assert.equal(aliasLogin.api.isPreviewHost(new URL(alias).hostname), true);
assert.equal(aliasLogin.api.isBranchAliasHost(new URL(alias).hostname), true);
assert.equal(aliasLogin.api.isBranchAliasHost(new URL(unique).hostname), false);
assert.equal(aliasLogin.api.previewOrigin("https://havkar.online"), "");

const redirect = aliasLogin.api.oauthRedirectUrl(
  "/owner-finance.html",
  alias + "/login.html?next=%2Fowner-finance.html"
);
assert.equal(redirect, alias + "/login.html");
assert.doesNotMatch(redirect, /[?#]/);
assert.doesNotMatch(redirect, /staging\.havkar\.online/);
assert.doesNotMatch(redirect, /havkar\.online/);
assert.equal(aliasLogin.store.havkar_finance_preview_next, "/owner-finance.html");

assert.equal(
  aliasLogin.api.oauthRedirectUrl("/owner-finance.html", unique + "/login.html"),
  ""
);

const production = load("https://havkar.online/login.html?next=%2Fowner-finance.html");
assert.equal(
  production.api.oauthRedirectUrl(
    "/finance.html",
    "https://havkar.online/login.html?next=%2Ffinance.html"
  ),
  "https://havkar.online/login.html?next=%2Ffinance.html"
);

const callback = load(alias + "/login.html?code=pkce-code");
callback.store.havkar_finance_preview_next = "/owner-finance.html";
assert.equal(callback.api.restoreFinanceNextInUrl(), "/owner-finance.html");
assert.match(callback.sandbox.location.search, /next=%2Fowner-finance\.html/);
assert.match(callback.sandbox.location.search, /code=pkce-code/);

const login = fs.readFileSync("login.html", "utf8");
assert.match(login, /havkar-finance-preview-oauth\.js/);
assert.match(login, /HAVKAR_PREVIEW_FINANCE_LOGIN/);
assert.match(login, /HAVKAR_SUPABASE_STAGING_CONFIG/);
assert.match(login, /env: "staging"/);
assert.doesNotMatch(login, /havkar_preview_return/);
assert.doesNotMatch(
  login,
  /financeNext[\s\S]{0,180}previewLoginUrl\(financeNext\)/
);

const gate = fs.readFileSync("lib/havkar-page-gate.cjs", "utf8");
assert.match(gate, /financePage/);
assert.match(gate, /previewHost/);
assert.match(gate, /previewStagingConfig/);
assert.match(gate, /gispovnciifgikvgpzck/);
assert.match(gate, /HAVKAR_SUPABASE_STAGING_CONFIG/);
assert.match(gate, /previewFinanceOwnerEmail/);
assert.match(gate, /PRIMARY_OWNER_EMAIL/);
assert.doesNotMatch(gate, /cfg\.url \|\| "https:\/\/keglioewbkgdabsizvys\.supabase\.co"/);

const ownerFinance = fs.readFileSync("owner-finance.html", "utf8");
const classicFinance = fs.readFileSync("finance.html", "utf8");
for (const page of [ownerFinance, classicFinance]) {
  assert.match(page, /HAVKAR_SUPABASE_STAGING_CONFIG/);
  assert.match(page, /havkar-app\.vercel\.app/);
  assert.match(page, /previewHost/);
}

const middleware = fs.readFileSync("middleware.js", "utf8");
assert.match(middleware, /\/login\.html/);
assert.match(middleware, /VERCEL_BRANCH_URL/);
assert.match(middleware, /previewBranchLoginRedirect/);

const financeApi = fs.readFileSync("lib/havkar-finance-api.cjs", "utf8");
assert.match(financeApi, /synthetic_export_stream/);
assert.match(financeApi, /owner_only/);
assert.match(financeApi, /synthetic_export_preview_only/);

const ownerPage = fs.readFileSync("owner-finance.html", "utf8");
assert.match(ownerPage, /synthetic_export_stream/);
assert.match(ownerPage, /synthetic50Btn/);

console.log("havkar-finance-preview-oauth.test.mjs ok");
