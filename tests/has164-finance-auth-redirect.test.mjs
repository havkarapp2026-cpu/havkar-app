/**
 * HAS-164: Owner Finance post-login next allowlist + Messenger regression.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const require = createRequire(import.meta.url);

function loadCanonical() {
  const source = read("havkar-canonical-origin.js");
  const sandbox = { window: {}, globalThis: {}, URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox);
  return sandbox.window.HAVKAR_CANONICAL;
}

function loadBridge(locationHref) {
  const canonical = loadCanonical();
  const href = locationHref || "https://havkar-qan49j5et-havkarapp2026-4055s-projects.vercel.app/login.html";
  const u = new URL(href);
  const store = { session: {}, local: {} };
  const sandbox = {
    window: { HAVKAR_CANONICAL: canonical, name: "" },
    globalThis: {},
    URL,
    location: {
      href,
      origin: u.origin,
      hostname: u.hostname,
      pathname: u.pathname,
      search: u.search,
      hash: u.hash
    },
    sessionStorage: {
      getItem: (k) => (k in store.session ? store.session[k] : null),
      setItem: (k, v) => {
        store.session[k] = String(v);
      },
      removeItem: (k) => {
        delete store.session[k];
      }
    },
    localStorage: {
      getItem: (k) => (k in store.local ? store.local[k] : null),
      setItem: (k, v) => {
        store.local[k] = String(v);
      },
      removeItem: (k) => {
        delete store.local[k];
      }
    }
  };
  sandbox.globalThis = sandbox;
  sandbox.window.location = sandbox.location;
  sandbox.window.sessionStorage = sandbox.sessionStorage;
  sandbox.window.localStorage = sandbox.localStorage;
  vm.runInNewContext(read("havkar-messenger-auth-bridge.js"), sandbox);
  return {
    auth: sandbox.window.HAVKAR_MESSENGER_AUTH,
    canonical,
    store,
    location: sandbox.location
  };
}

test("allowlist accepts owner-finance / finance only", () => {
  const api = loadCanonical();
  assert.equal(api.isAllowedOwnerFinanceNext("/owner-finance.html"), true);
  assert.equal(
    api.isAllowedOwnerFinanceNext("/owner-finance.html?havkar_db=staging"),
    true
  );
  assert.equal(api.isAllowedOwnerFinanceNext("/finance.html"), true);
  assert.equal(api.isAllowedOwnerFinanceNext("/chat.html"), false);
  assert.equal(api.isAllowedOwnerFinanceNext("/chat.html?havkar_db=staging"), false);
  assert.equal(api.isAllowedOwnerFinanceNext("/index.html"), false);
  assert.equal(api.isAllowedOwnerFinanceNext("/admin.html"), false);
});

test("safeNext + allowlist reject open redirects and encodings", () => {
  const api = loadCanonical();
  const evil = [
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "/owner-finance.html/../../evil",
    "/..%2f..%2fevil",
    "/%2f%2fevil.example",
    "owner-finance.html@evil",
    "/owner-finance.html:80",
    ""
  ];
  for (const raw of evil) {
    const cleaned = api.safeNextPath(raw);
    assert.equal(
      cleaned === "" || api.isAllowedOwnerFinanceNext(cleaned) === false,
      true,
      "must reject " + raw
    );
  }
  assert.equal(api.safeNextPath("/owner-finance.html/../chat.html"), "");
  assert.equal(api.safeNextPath("//havkar.online/owner-finance.html"), "");
});

test("persistPreviewOAuthOriginBeforeRedirect stashes preview origin for OAuth return", () => {
  const preview =
    "https://havkar-qan49j5et-havkarapp2026-4055s-projects.vercel.app";
  const { auth, store } = loadBridge(preview + "/login.html?havkar_db=staging");
  auth.persistPreviewOAuthOriginBeforeRedirect();
  assert.equal(store.session.havkar_preview_oauth_origin_v1, preview);
  assert.equal(auth.readStashedPreviewOAuthOrigin(), preview);
});

test("readStashedPreviewOAuthOrigin reads window.name on staging Site-URL fallback", () => {
  const preview =
    "https://havkar-qan49j5et-havkarapp2026-4055s-projects.vercel.app";
  const canonical = loadCanonical();
  const href = "https://staging.havkar.online/login.html#access_token=fake";
  const u = new URL(href);
  const store = { session: {}, local: {} };
  const sandbox = {
    window: {
      HAVKAR_CANONICAL: canonical,
      name: "havkar_preview_oauth:v1:" + encodeURIComponent(preview)
    },
    globalThis: {},
    URL,
    location: {
      href,
      origin: u.origin,
      hostname: u.hostname,
      pathname: u.pathname,
      search: u.search,
      hash: u.hash
    },
    sessionStorage: {
      getItem: (k) => (k in store.session ? store.session[k] : null),
      setItem: (k, v) => {
        store.session[k] = String(v);
      },
      removeItem: (k) => {
        delete store.session[k];
      }
    },
    localStorage: {
      getItem: (k) => (k in store.local ? store.local[k] : null),
      setItem: (k, v) => {
        store.local[k] = String(v);
      },
      removeItem: (k) => {
        delete store.local[k];
      }
    }
  };
  sandbox.globalThis = sandbox;
  sandbox.window.location = sandbox.location;
  sandbox.window.sessionStorage = sandbox.sessionStorage;
  sandbox.window.localStorage = sandbox.localStorage;
  vm.runInNewContext(read("havkar-messenger-auth-bridge.js"), sandbox);
  const auth = sandbox.window.HAVKAR_MESSENGER_AUTH;
  assert.equal(auth.readStashedPreviewOAuthOrigin(), preview);
});

test("previewLoginUrl() with no args keeps Messenger Production redirect", () => {
  const preview =
    "https://havkar-qan49j5et-havkarapp2026-4055s-projects.vercel.app";
  const { auth } = loadBridge(
    preview + "/login.html?havkar_db=staging&next=%2Fchat.html%3Fhavkar_db%3Dstaging"
  );
  const url = auth.previewLoginUrl();
  assert.equal(
    url.startsWith(preview + "/login.html?"),
    true,
    "Preview messenger login must stay on the Preview origin"
  );
  assert.doesNotMatch(url, /^https:\/\/havkar\.online\/login\.html\?/);
  assert.match(url, /next=%2Fchat\.html/);
  assert.match(url, /havkar_db%3Dstaging|havkar_db=staging/);
  assert.match(url, /hm_deliv=hm-wa-20261213x/);
  assert.doesNotMatch(url, /owner-finance/);

  const production = loadBridge("https://havkar.online/login.html");
  const productionUrl = production.auth.previewLoginUrl();
  assert.match(productionUrl, /^https:\/\/havkar\.online\/login\.html\?/);
  assert.match(productionUrl, /next=%2Fchat\.html/);
  assert.doesNotMatch(productionUrl, /owner-finance/);
});

test("previewLoginUrl(financeNext) stays same-origin and preserves next", () => {
  const preview =
    "https://havkar-qan49j5et-havkarapp2026-4055s-projects.vercel.app";
  const { auth } = loadBridge(preview + "/login.html?next=%2Fowner-finance.html");
  const url = auth.previewLoginUrl("/owner-finance.html?havkar_db=staging");
  assert.equal(
    url.startsWith(preview + "/login.html?"),
    true,
    "finance OAuth must return to Preview origin, not havkar.online"
  );
  assert.match(url, /next=%2Fowner-finance\.html/);
  assert.doesNotMatch(url, /next=%2Fchat\.html/);
  assert.doesNotMatch(url, /hm_deliv=/);
});

test("previewLoginUrl ignores evil nextOverride (falls back to messenger)", () => {
  const preview =
    "https://havkar-qan49j5et-havkarapp2026-4055s-projects.vercel.app";
  const { auth } = loadBridge(preview + "/login.html");
  const url = auth.previewLoginUrl("//evil.example/phish");
  assert.equal(
    url.startsWith(preview + "/login.html?"),
    true,
    "evil next must fall back to Preview messenger login, not an external host"
  );
  assert.doesNotMatch(url, /evil\.example/);
  assert.match(url, /next=%2Fchat\.html/);
  assert.match(url, /hm_deliv=hm-wa-20261213x/);
  assert.doesNotMatch(url, /owner-finance/);

  const production = loadBridge("https://havkar.online/login.html");
  const productionUrl = production.auth.previewLoginUrl("//evil.example/phish");
  assert.match(productionUrl, /^https:\/\/havkar\.online\/login\.html\?/);
  assert.match(productionUrl, /next=%2Fchat\.html/);
  assert.doesNotMatch(productionUrl, /evil\.example/);
});

test("login.html honours finance next before goMessengerAfterAuth", () => {
  const login = read("login.html");
  assert.match(login, /getAllowedOwnerFinanceNextFromUrl/);
  assert.match(login, /goAllowedOwnerFinanceNext/);
  assert.match(login, /isAllowedOwnerFinanceNext/);
  assert.match(login, /previewLoginUrl\(financeNext\)/);
  assert.match(login, /Owner Finance allowlisted next wins over Staging→Messenger hijack/);
  // Messenger Continue button path still present
  assert.match(login, /goMessengerAfterAuth\(\)/);
  assert.match(login, /accountContinueMessenger/);
});

test("messenger chat next regression: login still remembers messenger intent", () => {
  const login = read("login.html");
  assert.match(login, /chat\\.html\|messenger/i);
  assert.match(login, /rememberReturn\(messengerNext\)/);
  const bridge = read("havkar-messenger-auth-bridge.js");
  assert.match(bridge, /bounceOAuthReturnToPreviewIfNeeded/);
  assert.match(bridge, /persistPreviewOAuthOriginBeforeRedirect/);
  assert.match(bridge, /function goMessengerAfterAuth/);
  assert.match(bridge, /defaultMessengerPath/);
  assert.match(bridge, /BUILD_DELIVERY = "hm-wa-20261213x"/);
  assert.doesNotMatch(bridge, /BUILD_DELIVERY = "hm-wa-20261212g"/);
  assert.match(bridge, /messe-5d57ea-havkarapp2026/);
});

test("finance API still rejects unauthenticated and non-owner", () => {
  const api = read("lib/havkar-finance-api.cjs");
  assert.match(api, /missing_bearer_token/);
  assert.match(api, /httpStatus: 401/);
  assert.match(api, /owner_only/);
  assert.match(api, /authenticateBearer/);
  const ownerPage = read("owner-finance.html");
  assert.match(ownerPage, /login\.html\?next=/);
  assert.match(ownerPage, /owner_only|غیرمجاز|ownerChip/);
});

test("canonical-origin exports isAllowedOwnerFinanceNext", () => {
  const api = loadCanonical();
  assert.equal(typeof api.isAllowedOwnerFinanceNext, "function");
  assert.equal(api.safeNextPath("/owner-finance.html/../x"), "");
});

// Re-run existing finance API unit shape via require if available
test("owner_finance_dashboard action remains owner-gated in source", () => {
  const api = read("lib/havkar-finance-api.cjs");
  assert.match(api, /owner_finance_dashboard/);
  const idx = api.indexOf('action === "owner_finance_dashboard"');
  assert.ok(idx > 0);
  const slice = api.slice(Math.max(0, idx - 200), idx + 250);
  assert.match(slice, /owner_only|!owner/);
});
