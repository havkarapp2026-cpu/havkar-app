/**
 * Password recovery: the emailed link must open the new-password form and leave it open.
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
const STAGING = "https://staging.havkar.online";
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
    history: {
      replaceState: (_state, _title, target) => {
        url.href = new URL(target, url.href).href;
      }
    },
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
    address: () => url.href,
    element: (id) => document.getElementById(id),
    visible: (id) => !document.getElementById(id).classList.contains("hidden")
  };
}

for (const [name, address] of [
  ["production host", `${PRODUCTION}/login.html${RECOVERY_HASH}`],
  ["preview host", `${PREVIEW}/login.html${RECOVERY_HASH}`],
  ["staging host", `${STAGING}/login.html${RECOVERY_HASH}`],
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

for (const origin of [PRODUCTION, PREVIEW, STAGING]) {
  test(`reloading keeps the form open until the password is changed: ${origin}`, async () => {
    const page = await openLogin(`${origin}/login.html?next=/health.html${RECOVERY_HASH}`);
    assert.ok(!/access_token|refresh_token/.test(page.address()));

    const reloaded = await openLogin(page.address(), { signedIn: true });
    assert.deepEqual(reloaded.redirects, []);
    assert.equal(reloaded.visible("resetMode"), true);
    assert.equal(bridge(page.address()).leaves(), false);

    reloaded.element("newPassword").value = "new-test-value";
    reloaded.element("confirmPassword").value = "new-test-value";
    reloaded.element("updatePasswordBtn").fire("click");
    await settle();
    assert.equal(reloaded.visible("loginMode"), true);
    assert.equal(new URL(reloaded.address()).searchParams.get("type"), null);
    assert.equal(new URL(reloaded.address()).searchParams.get("next"), "/health.html");
  });
}

function bridge(address) {
  const url = new URL(address);
  const redirects = [];
  const context = {
    URL,
    URLSearchParams,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    location: {
      href: url.href,
      origin: url.origin,
      hostname: url.hostname,
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
      replace: (target) => redirects.push(String(target))
    }
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read("havkar-canonical-origin.js"), context);
  vm.runInContext(read("havkar-messenger-auth-bridge.js"), context);
  return {
    redirects,
    leaves: () =>
      context.HAVKAR_MESSENGER_AUTH.leaveStalePreviewIfNeeded() ||
      context.HAVKAR_MESSENGER_AUTH.rescueHashToPreviewIfNeeded()
  };
}

test("a recovery link stays on the staging login page", () => {
  const page = bridge(`${STAGING}/login.html${RECOVERY_HASH}`);
  assert.equal(page.leaves(), false);
  assert.deepEqual(page.redirects, []);
});

for (const [name, address] of [
  ["plain login page", `${STAGING}/login.html`],
  ["Google return", `${STAGING}/login.html#access_token=test&token_type=bearer`],
  ["sign-up confirmation", `${STAGING}/login.html#access_token=test&type=signup`],
  ["chat", `${STAGING}/chat.html`],
  ["chat with a recovery hash", `${STAGING}/chat.html${RECOVERY_HASH}`]
]) {
  test(`staging messenger sign-in stays on Staging: ${name}`, () => {
    const page = bridge(address);
    assert.equal(page.leaves(), false);
    assert.deepEqual(page.redirects, []);
  });
}

test("a Staging Owner Finance recovery link stays on the Staging login page", () => {
  const page = bridge(`${STAGING}/login.html?next=%2Fowner-finance.html${RECOVERY_HASH}`);
  assert.equal(page.leaves(), false);
  assert.deepEqual(page.redirects, []);
});

function openHome(address) {
  const url = new URL(address);
  const redirects = [];
  const attributes = new Set(["data-havkar-entry"]);
  const script = [...read("index.html").matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .find((body) => body.includes("type=recovery"));
  assert.ok(script, "index.html must handle a recovery link");
  vm.runInNewContext(script, {
    location: {
      hostname: url.hostname,
      hash: url.hash,
      replace: (target) => redirects.push(String(target))
    },
    document: {
      documentElement: { removeAttribute: (name) => attributes.delete(name) }
    }
  });
  return { redirects, entry: attributes.has("data-havkar-entry") };
}

test("the staging home page passes a recovery link to the login page", () => {
  const home = openHome(`${STAGING}/${RECOVERY_HASH}`);
  assert.deepEqual(home.redirects, [`/login.html${RECOVERY_HASH}`]);
  assert.equal(home.entry, false, "the first-visit language redirect must not win");
});

for (const [name, address] of [
  ["production recovery", `${PRODUCTION}/${RECOVERY_HASH}`],
  ["ordinary staging visit", `${STAGING}/`],
  ["staging Google return", `${STAGING}/#access_token=test&token_type=bearer`]
]) {
  test(`the home page is otherwise unchanged: ${name}`, () => {
    const home = openHome(address);
    assert.deepEqual(home.redirects, []);
    assert.equal(home.entry, true);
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
