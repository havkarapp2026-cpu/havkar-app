import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function loadBridge(href) {
  const canonicalSrc = read("havkar-canonical-origin.js");
  const bridgeSrc = read("havkar-messenger-auth-bridge.js");
  const url = new URL(href);
  const redirects = [];
  const location = {
    href,
    origin: url.origin,
    hostname: url.hostname,
    pathname: url.pathname,
    search: url.search,
    hash: "",
    replace(next) {
      redirects.push(String(next));
    }
  };
  const store = { session: {}, local: {} };
  const sandbox = {
    window: {},
    URL,
    URLSearchParams,
    location,
    sessionStorage: {
      getItem: (key) => (key in store.session ? store.session[key] : null),
      setItem: (key, value) => {
        store.session[key] = String(value);
      },
      removeItem: (key) => {
        delete store.session[key];
      }
    },
    localStorage: {
      getItem: (key) => (key in store.local ? store.local[key] : null),
      setItem: (key, value) => {
        store.local[key] = String(value);
      },
      removeItem: (key) => {
        delete store.local[key];
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.location = location;
  vm.runInNewContext(canonicalSrc, sandbox);
  vm.runInNewContext(bridgeSrc, sandbox);
  return { auth: sandbox.HAVKAR_MESSENGER_AUTH, canonical: sandbox.HAVKAR_CANONICAL, redirects };
}

test("staging receipt next is allowlisted and open redirects are rejected", () => {
  const { canonical } = loadBridge("https://staging.havkar.online/login.html");
  assert.equal(canonical.isAllowedStagingReceiptTestNext("/owner-staging-receipt-test.html"), true);
  assert.equal(canonical.isAllowedStagingReceiptTestNext("/owner-finance.html"), false);
  assert.equal(canonical.isAllowedStagingReceiptTestNext("/chat.html"), false);
  assert.equal(canonical.isAllowedStagingReceiptTestNext("/owner-staging-receipt-test.html?x=1"), false);
  assert.equal(canonical.isAllowedStagingReceiptTestNext("https://evil.example/owner-staging-receipt-test.html"), false);
  assert.equal(canonical.isAllowedStagingReceiptTestNext("/owner-staging-receipt-test.html/../index.html"), false);
});

test("staging login with receipt next stays on staging and does not bounce to Production messenger login", () => {
  const receipt = loadBridge(
    "https://staging.havkar.online/login.html?next=%2Fowner-staging-receipt-test.html"
  );
  assert.equal(receipt.auth.leaveStalePreviewIfNeeded(), false);
  assert.deepEqual(receipt.redirects, []);

  const chat = loadBridge(
    "https://staging.havkar.online/login.html?next=%2Fchat.html"
  );
  assert.equal(chat.auth.leaveStalePreviewIfNeeded(), true);
  assert.equal(chat.redirects.length, 1);
  assert.match(chat.redirects[0], /^https:\/\/havkar\.online\/login\.html\?/);
  assert.match(chat.redirects[0], /next=%2Fchat\.html/);
});

test("login returns an allowlisted receipt next before the staging messenger redirect", () => {
  const login = read("login.html");
  assert.match(login, /getAllowedStagingReceiptTestNextFromUrl/);
  assert.match(login, /goAllowedStagingReceiptTestNext/);
  assert.match(login, /Staging receipt test must return to the same receipt form/);
  const receiptReturn = login.indexOf("if (goAllowedStagingReceiptTestNext())");
  const messengerReturn = login.indexOf("HAVKAR_MESSENGER_AUTH.goMessengerAfterAuth()");
  assert.ok(receiptReturn > 0);
  assert.ok(messengerReturn > receiptReturn);
  assert.match(login, /receiptNext/);
  assert.match(login, /havkar_staging_receipt_return_v1/);
  assert.match(login, /rememberedStagingReceiptTestNext/);
  assert.match(read("havkar-messenger-auth-bridge.js"), /havkar_staging_receipt_return_v1/);
  assert.match(read("owner-staging-receipt-test.html"), /documentId !== 9/);
  assert.match(read("lib/havkar-page-gate.cjs"), /owner-staging-receipt-test\.html": \["owner"\]/);
});

test("staging login does not bounce to Production when the receipt return was remembered and next is missing", () => {
  const canonicalSrc = read("havkar-canonical-origin.js");
  const bridgeSrc = read("havkar-messenger-auth-bridge.js");
  const href = "https://staging.havkar.online/login.html";
  const url = new URL(href);
  const redirects = [];
  const location = {
    href,
    origin: url.origin,
    hostname: url.hostname,
    pathname: url.pathname,
    search: "",
    hash: "",
    replace(next) {
      redirects.push(String(next));
    }
  };
  const store = { session: { havkar_staging_receipt_return_v1: "/owner-staging-receipt-test.html" }, local: {} };
  const sandbox = {
    window: {},
    URL,
    URLSearchParams,
    location,
    sessionStorage: {
      getItem: (key) => (key in store.session ? store.session[key] : null),
      setItem: (key, value) => {
        store.session[key] = String(value);
      },
      removeItem: (key) => {
        delete store.session[key];
      }
    },
    localStorage: {
      getItem: (key) => (key in store.local ? store.local[key] : null),
      setItem: (key, value) => {
        store.local[key] = String(value);
      },
      removeItem: (key) => {
        delete store.local[key];
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.location = location;
  vm.runInNewContext(canonicalSrc, sandbox);
  vm.runInNewContext(bridgeSrc, sandbox);
  assert.equal(sandbox.HAVKAR_MESSENGER_AUTH.leaveStalePreviewIfNeeded(), false);
  assert.deepEqual(redirects, []);
});
