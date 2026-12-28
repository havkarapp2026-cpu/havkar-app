/**
 * Password recovery: the emailed link must leave the new-password form open.
 *
 * Runs the real module script from login.html (and its real helper scripts)
 * against a small DOM stub. The fake Supabase client clears the URL hash as soon
 * as it is created, because the real one removes it before getSession() resolves.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const PRODUCTION = "https://havkar.online";
const PREVIEW = "https://havkar-app-git-test-havkarapp2026.vercel.app";
const RECOVERY_HASH =
  "#access_token=test&expires_in=3600&refresh_token=test&token_type=bearer&type=recovery";

function loginModule() {
  const html = read("login.html");
  const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  assert.ok(match, "login.html must contain its module script");
  const body = match[1].replace(
    /import\s*\{\s*createClient\s*\}\s*from\s*"[^"]+";/,
    ""
  );
  assert.ok(!/^\s*import\s/m.test(body), "unexpected import in login.html");
  return body;
}

function makeElement(hidden) {
  const classes = new Set(hidden ? ["hidden"] : []);
  const listeners = {};
  return {
    value: "",
    textContent: "",
    style: {},
    dataset: {},
    disabled: false,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name))
    },
    setAttribute() {},
    removeAttribute() {},
    focus() {},
    querySelector: () => null,
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
    fire: (type) => listeners[type]({ key: "" })
  };
}

function makeStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    }
  };
}

async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

async function openLogin(address, { signedIn = false } = {}) {
  const url = new URL(address);
  const redirects = [];
  const calls = [];
  const elements = new Map();
  const user = { id: "test-user", email: "test@example.invalid" };
  let session = signedIn || /access_token=/.test(url.hash) ? { user } : null;

  const location = {
    get href() { return url.href; },
    get origin() { return url.origin; },
    get hostname() { return url.hostname; },
    get pathname() { return url.pathname; },
    get search() { return url.search; },
    get hash() { return url.hash; },
    replace: (target) => redirects.push(String(target)),
    assign: (target) => redirects.push(String(target))
  };
  const document = {
    title: "",
    getElementById(id) {
      if (!elements.has(id)) {
        elements.set(id, makeElement(["forgotMode", "resetMode"].includes(id)));
      }
      return elements.get(id);
    },
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const createClient = () => {
    const recovery = /type=recovery/.test(url.hash);
    url.hash = "";
    return {
      auth: {
        onAuthStateChange(callback) {
          if (recovery) setImmediate(() => callback("PASSWORD_RECOVERY"));
          return { data: { subscription: { unsubscribe() {} } } };
        },
        getSession: async () => ({ data: { session }, error: null }),
        getUser: async () => ({ data: { user }, error: null }),
        updateUser: async (attributes) => {
          calls.push(["updateUser", attributes]);
          return { data: { user }, error: null };
        },
        signInWithPassword: async (credentials) => {
          calls.push(["signInWithPassword", credentials]);
          session = { user };
          return { data: { user, session }, error: null };
        },
        signOut: async () => {
          session = null;
          return { error: null };
        }
      }
    };
  };

  const context = {
    location,
    document,
    createClient,
    URL,
    URLSearchParams,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    history: { replaceState() {} },
    console: { log() {}, warn() {}, error() {} },
    setTimeout: (fn) => setImmediate(fn),
    clearTimeout() {}
  };
  context.window = context;
  vm.createContext(context);
  for (const file of [
    "havkar-supabase-config.js",
    "havkar-canonical-origin.js",
    "havkar-messenger-auth-bridge.js",
    "havkar-auth-ui.js"
  ]) {
    vm.runInContext(read(file), context, { filename: file });
  }
  vm.runInContext(`(() => {${loginModule()}\n})()`, context, {
    filename: "login.html"
  });
  await settle();

  return {
    redirects,
    calls,
    element: (id) => document.getElementById(id),
    visible: (id) => !document.getElementById(id).classList.contains("hidden")
  };
}

for (const [name, address] of [
  ["production host", `${PRODUCTION}/login.html${RECOVERY_HASH}`],
  ["preview host", `${PREVIEW}/login.html${RECOVERY_HASH}`],
  ["next in the address", `${PRODUCTION}/login.html?next=/health.html${RECOVERY_HASH}`],
  ["type not last in the hash", `${PRODUCTION}/login.html#type=recovery&access_token=test`]
]) {
  test(`recovery link keeps the new-password form open: ${name}`, async () => {
    const page = await openLogin(address);
    assert.deepEqual(page.redirects, []);
    assert.equal(page.visible("resetMode"), true);
    assert.equal(page.visible("loginMode"), false);
  });
}

test("the open form sets the new password and returns to login", async () => {
  const page = await openLogin(`${PRODUCTION}/login.html${RECOVERY_HASH}`);
  page.element("newPassword").value = "new-test-value";
  page.element("confirmPassword").value = "new-test-value";
  page.element("updatePasswordBtn").fire("click");
  await settle();

  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0][0], "updateUser");
  assert.equal(page.calls[0][1].password, "new-test-value");
  assert.equal(page.visible("resetMode"), false);
  assert.equal(page.visible("loginMode"), true);
  assert.deepEqual(page.redirects, []);
});

test("ordinary password login still signs in and leaves the page", async () => {
  const page = await openLogin(`${PRODUCTION}/login.html`);
  assert.equal(page.visible("loginMode"), true);
  assert.equal(page.visible("resetMode"), false);
  assert.deepEqual(page.redirects, []);

  page.element("email").value = "test@example.invalid";
  page.element("password").value = "test-value";
  page.element("loginBtn").fire("click");
  await settle();

  assert.equal(page.calls[0][0], "signInWithPassword");
  assert.deepEqual(page.redirects, [`${PRODUCTION}/index.html`]);
});

for (const [name, address, options] of [
  ["already signed in", `${PRODUCTION}/login.html`, { signedIn: true }],
  ["Google return", `${PRODUCTION}/login.html#access_token=test&token_type=bearer`],
  ["sign-up confirmation", `${PRODUCTION}/login.html#access_token=test&type=signup`]
]) {
  test(`other sessions still redirect: ${name}`, async () => {
    const page = await openLogin(address, options);
    assert.equal(page.redirects.length, 1);
    assert.equal(page.visible("resetMode"), false);
  });
}
