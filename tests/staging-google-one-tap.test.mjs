import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createHash, webcrypto } from "node:crypto";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function storage(seed = {}) {
  const store = { ...seed };
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = String(value);
    },
    removeItem: (key) => {
      delete store[key];
    }
  };
}

function loadPage(href, { session = {}, local = {}, googleLoads = true } = {}) {
  const url = new URL(href);
  const redirects = [];
  const scripts = [];
  const google = { initialized: null, prompts: 0 };
  const sandbox = {
    URL,
    URLSearchParams,
    TextEncoder,
    Uint8Array,
    crypto: webcrypto,
    console: { error() {}, warn() {} },
    location: {
      href,
      origin: url.origin,
      hostname: url.hostname,
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
      replace: (next) => redirects.push(String(next))
    },
    sessionStorage: storage(session),
    localStorage: storage(local),
    document: {
      createElement: () => ({}),
      head: {
        appendChild(script) {
          scripts.push(script.src);
          if (!googleLoads) return queueMicrotask(script.onerror);
          sandbox.google = {
            accounts: {
              id: {
                initialize: (options) => {
                  google.initialized = options;
                },
                prompt: () => {
                  google.prompts += 1;
                }
              }
            }
          };
          queueMicrotask(script.onload);
        }
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const file of [
    "havkar-supabase-config.js",
    "havkar-canonical-origin.js",
    "havkar-messenger-auth-bridge.js",
    "havkar-google-one-tap.js"
  ]) {
    vm.runInContext(read(file), sandbox);
  }
  return { sandbox, redirects, scripts, google };
}

const STAGING = "https://staging.havkar.online";
const preview = "https://havkar-app-git-cursor-x-havkarapp2026-4055s-projects.vercel.app";

function options(reply = { error: null }) {
  const calls = { idToken: [], signedIn: 0, errors: 0 };
  return {
    calls,
    context: "signin",
    supabase: {
      auth: {
        signInWithIdToken: async (request) => {
          calls.idToken.push(request);
          return reply;
        }
      }
    },
    onSignedIn: () => {
      calls.signedIn += 1;
    },
    onError: () => {
      calls.errors += 1;
    }
  };
}

test("One Tap starts only on the Staging host", async () => {
  for (const href of [
    "https://havkar.online/login.html",
    "https://havkar.online/login.html?havkar_db=staging",
    "https://www.havkar.online/signup.html",
    "https://havkar-app.vercel.app/login.html",
    preview + "/login.html"
  ]) {
    const page = loadPage(href, { session: { havkar_db: "staging" } });
    assert.equal(await page.sandbox.HAVKAR_GOOGLE_ONE_TAP.start(options()), false, href);
    assert.deepEqual(page.scripts, [], href + " must not contact Google");
  }
  const staging = loadPage(STAGING + "/login.html");
  assert.equal(await staging.sandbox.HAVKAR_GOOGLE_ONE_TAP.start(options()), true);
  assert.deepEqual(staging.scripts, ["https://accounts.google.com/gsi/client"]);
  assert.equal(staging.google.prompts, 1);
});

test("Production config carries no Google client id", () => {
  const { sandbox } = loadPage("https://havkar.online/login.html");
  assert.equal(sandbox.HAVKAR_SUPABASE_CONFIG.googleClientId, undefined);
  const id = sandbox.HAVKAR_SUPABASE_STAGING_CONFIG.googleClientId || "";
  assert.equal(id.endsWith(".apps.googleusercontent.com"), true);
  assert.equal(id.includes("-"), true);
});

test("Google gets the hashed nonce and Supabase gets the raw one", async () => {
  const page = loadPage(STAGING + "/login.html");
  const opts = options();
  await page.sandbox.HAVKAR_GOOGLE_ONE_TAP.start(opts);
  assert.equal(page.google.initialized.auto_select, false);
  await page.google.initialized.callback({ credential: "header.payload.signature" });
  const [request] = opts.calls.idToken;
  assert.equal(request.provider, "google");
  assert.equal(request.token, "header.payload.signature");
  assert.equal(
    createHash("sha256").update(request.nonce).digest("hex"),
    page.google.initialized.nonce
  );
  assert.equal(opts.calls.signedIn, 1);
  assert.equal(opts.calls.errors, 0);
});

test("a rejected credential reports an error and does not continue", async () => {
  const page = loadPage(STAGING + "/login.html");
  const opts = options({ error: { code: "bad_id_token" } });
  await page.sandbox.HAVKAR_GOOGLE_ONE_TAP.start(opts);
  await page.google.initialized.callback({ credential: "bad" });
  assert.equal(opts.calls.signedIn, 0);
  assert.equal(opts.calls.errors, 1);
});

test("a blocked Google script leaves the page usable without an error", async () => {
  const page = loadPage(STAGING + "/login.html", { googleLoads: false });
  const opts = options();
  assert.equal(await page.sandbox.HAVKAR_GOOGLE_ONE_TAP.start(opts), false);
  assert.equal(opts.calls.errors, 0);
});

test("Staging sign-in returns to Staging and keeps the token hash there", () => {
  const page = loadPage(STAGING + "/login.html#access_token=fake&refresh_token=fake");
  const auth = page.sandbox.HAVKAR_MESSENGER_AUTH;
  assert.equal(auth.leaveStalePreviewIfNeeded(), false);
  assert.equal(auth.rescueHashToPreviewIfNeeded(), false);
  assert.deepEqual(page.redirects, []);
  assert.ok(
    auth.previewLoginUrl().startsWith(STAGING + "/login.html?havkar_db=staging&next=")
  );
  auth.goMessengerAfterAuth();
  assert.equal(page.redirects.length, 1);
  assert.ok(page.redirects[0].startsWith(STAGING + "/chat.html?havkar_db=staging"));
});

test("Staging Owner Finance login still returns to Production login", () => {
  const page = loadPage(STAGING + "/login.html?next=%2Fowner-finance.html");
  assert.equal(page.sandbox.HAVKAR_MESSENGER_AUTH.leaveStalePreviewIfNeeded(), true);
  assert.equal(page.redirects.length, 1);
  assert.match(page.redirects[0], /^https:\/\/havkar\.online\/login\.html\?/);
});

test("Production sign-in return is unchanged", () => {
  const page = loadPage("https://havkar.online/login.html");
  const auth = page.sandbox.HAVKAR_MESSENGER_AUTH;
  assert.equal(auth.previewLoginUrl(), "https://havkar.online/login.html?next=%2Fchat.html");
  auth.goMessengerAfterAuth();
  assert.ok(page.redirects[0].startsWith("https://havkar.online/chat.html"));
});

test("signup picks Staging only on the Staging host", () => {
  const source = read("signup.html").match(/const authConfig=(.+);/)[1];
  const project = (href) =>
    vm.runInContext(`(${source}).url`, loadPage(href).sandbox);
  const env = (href) =>
    vm.runInContext(`(${source}).env`, loadPage(href).sandbox);
  const production = "https://gispovnciifgikvgpzck.supabase.co";
  const staging = "https://keglioewbkgdabsizvys.supabase.co";
  assert.equal(project(STAGING + "/signup.html"), staging);
  assert.equal(env(STAGING + "/signup.html"), "staging");
  assert.equal(project("https://havkar.online/signup.html"), production);
  assert.equal(project(preview + "/signup.html"), production);
});

test("login and signup keep the Google button as the fallback", () => {
  for (const file of ["login.html", "signup.html"]) {
    const html = read(file);
    assert.match(html, /havkar-google-one-tap\.js/);
    assert.match(html, /id="googleBtn"/);
    assert.match(html, /signInWithOAuth\(\{\s*provider:\s*['"]google['"]/);
  }
});
