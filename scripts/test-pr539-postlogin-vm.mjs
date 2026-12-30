/**
 * VM proof: PR539 bridge on preview host never targets staging.havkar.online.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { execSync } from "node:child_process";

const bridge = execSync(
  "git show cursor/messenger-indicator-brown-925e:havkar-messenger-auth-bridge.js",
  { cwd: "/agent/repos/havkar-app", encoding: "utf8" }
);
const canonical = fs.readFileSync(
  "/agent/repos/havkar-app/havkar-canonical-origin.js",
  "utf8"
);

const PREVIEW =
  "https://havkar-app-git-cursor-messe-7e3e4c-havkarapp2026-4055s-projects.vercel.app";

function load(href, local = {}) {
  const u = new URL(href);
  const redirects = [];
  const store = { session: {}, local: { ...local } };
  const sandbox = {
    URL,
    URLSearchParams: globalThis.URLSearchParams,
    location: {
      href,
      origin: u.origin,
      hostname: u.hostname,
      pathname: u.pathname,
      search: u.search,
      hash: u.hash,
      replace: (n) => redirects.push(String(n))
    },
    sessionStorage: mk(store.session),
    localStorage: mk(store.local),
    window: {},
    globalThis: {}
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(canonical, sandbox);
  sandbox.window.HAVKAR_CANONICAL = sandbox.HAVKAR_CANONICAL;
  vm.runInNewContext(bridge, sandbox);
  return {
    auth: sandbox.HAVKAR_MESSENGER_AUTH,
    redirects,
    store
  };
}

function mk(obj) {
  return {
    getItem: (k) => (k in obj ? obj[k] : null),
    setItem: (k, v) => {
      obj[k] = String(v);
    },
    removeItem: (k) => {
      delete obj[k];
    }
  };
}

const pin = {
  havkar_messenger_return_v1:
    "https://staging.havkar.online/chat.html?havkar_db=staging&hm_deliv=hm-wa-20261213x",
  havkar_messenger_auth_intent_v1: "messenger",
  havkar_db: "staging"
};

const login = load(PREVIEW + "/login.html?havkar_db=staging", pin);
const target = login.auth.resolvePostLoginTarget();
assert.doesNotMatch(target, /staging\.havkar/);
assert.match(target, /^\/chat\.html/);
login.auth.goMessengerAfterAuth();
assert.equal(login.redirects.length, 1);
assert.ok(login.redirects[0].startsWith(PREVIEW + "/chat.html"));
assert.doesNotMatch(login.redirects[0], /staging\.havkar/);

const origin = login.auth;
assert.equal(
  new URL(PREVIEW + "/x").origin,
  PREVIEW
);
// messengerOrigin via pinnedMessengerUrl
const pinned = origin.pinnedMessengerUrl(origin.defaultMessengerPath());
assert.ok(pinned.startsWith(PREVIEW + "/"));
assert.doesNotMatch(pinned, /staging\.havkar/);

console.log(
  JSON.stringify({
    ok: true,
    resolvePostLoginTarget: target,
    goMessengerAfterAuthRedirect: login.redirects[0],
    messengerOriginPinned: pinned
  })
);