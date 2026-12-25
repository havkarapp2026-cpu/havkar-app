import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync("havkar-finance-preview-oauth.js", "utf8");
const preview =
  "https://havkar-9jadpj4r3-havkarapp2026-4055s-projects.vercel.app";

function load(href) {
  const sandbox = {
    window: {},
    globalThis: {},
    URL,
    URLSearchParams,
    location: new URL(href)
  };
  sandbox.globalThis = sandbox;
  sandbox.window.location = sandbox.location;
  vm.runInNewContext(source, sandbox);
  return sandbox.window.HAVKAR_FINANCE_PREVIEW_OAUTH;
}

const api = load(preview + "/login.html?next=%2Fowner-finance.html");
assert.equal(api.financeNextPath("/owner-finance.html"), "/owner-finance.html");
assert.equal(api.financeNextPath("/finance.html"), "/finance.html");
assert.equal(api.financeNextPath("/chat.html"), "");
assert.equal(api.financeNextPath("https://evil.example/"), "");
assert.equal(api.previewOrigin(preview), preview);
assert.equal(api.previewOrigin("https://evil.example"), "");
assert.equal(api.previewOrigin("https://havkar.online"), "");
assert.equal(api.previewOrigin("http://" + new URL(preview).hostname), "");

const redirect = api.oauthRedirectUrl("/owner-finance.html", preview + "/login.html");
assert.equal(
  redirect.startsWith("https://havkar.online/login.html?"),
  true
);
assert.match(redirect, /next=%2Fowner-finance\.html/);
assert.match(
  redirect,
  /havkar_preview_return=https%3A%2F%2Fhavkar-9jadpj4r3-havkarapp2026-4055s-projects\.vercel\.app/
);
assert.doesNotMatch(redirect, /staging\.havkar\.online/);
assert.doesNotMatch(redirect, /havkar_db=staging/);

const production = load("https://havkar.online/login.html?next=%2Fowner-finance.html");
assert.equal(
  production.oauthRedirectUrl(
    "/finance.html",
    "https://havkar.online/login.html?next=%2Ffinance.html"
  ),
  "https://havkar.online/login.html?next=%2Ffinance.html"
);

const login = fs.readFileSync("login.html", "utf8");
assert.match(login, /havkar-finance-preview-oauth\.js/);
assert.match(login, /env: "production"/);
assert.doesNotMatch(
  login,
  /financeNext[\s\S]{0,180}previewLoginUrl\(financeNext\)/
);

const gate = fs.readFileSync("lib/havkar-page-gate.cjs", "utf8");
assert.match(gate, /financePage/);
assert.match(gate, /gispovnciifgikvgpzck/);
assert.match(gate, /owner-finance\.html/);

const financeApi = fs.readFileSync("lib/havkar-finance-api.cjs", "utf8");
assert.match(financeApi, /synthetic_export_stream/);
assert.match(financeApi, /owner_only/);
assert.match(financeApi, /synthetic_export_preview_only/);

const ownerPage = fs.readFileSync("owner-finance.html", "utf8");
assert.match(ownerPage, /synthetic_export_stream/);
assert.match(ownerPage, /synthetic50Btn/);

function loadBounce(href) {
  let replaced = "";
  const current = new URL(href);
  const sandbox = {
    window: {},
    globalThis: {},
    URL,
    URLSearchParams,
    location: {
      hostname: current.hostname,
      search: current.search,
      hash: current.hash,
      replace(next) {
        replaced = String(next);
      }
    }
  };
  sandbox.globalThis = sandbox;
  sandbox.window.location = sandbox.location;
  vm.runInNewContext(source, sandbox);
  return replaced;
}

const bounced = loadBounce(
  "https://havkar.online/login.html?next=%2Fowner-finance.html&havkar_preview_return=" +
    encodeURIComponent(preview) +
    "&code=pkce-code"
);
assert.equal(
  bounced.startsWith(preview + "/login.html?"),
  true
);
assert.match(bounced, /next=%2Fowner-finance\.html/);
assert.match(bounced, /code=pkce-code/);
assert.doesNotMatch(bounced, /havkar_preview_return=/);

assert.equal(
  loadBounce(
    "https://havkar.online/login.html?next=%2Fowner-finance.html&havkar_preview_return=" +
      encodeURIComponent("https://evil.example") +
      "&code=pkce-code"
  ),
  ""
);
assert.equal(
  loadBounce(
    "https://staging.havkar.online/login.html?next=%2Fowner-finance.html&havkar_preview_return=" +
      encodeURIComponent(preview) +
      "&code=pkce-code"
  ),
  ""
);

console.log("havkar-finance-preview-oauth.test.mjs ok");
