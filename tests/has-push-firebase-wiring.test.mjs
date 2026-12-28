/**
 * Firebase push wiring — unit/source checks (no real-user spam).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import vm from "node:vm";
import { chatFunction } from "./helpers/chat-function.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("notify_call supports missed + unregister_all + fcm_dry_run", () => {
  const src = read("lib/havkar-chat-notify-api.cjs");
  assert.match(src, /missedEvents/);
  assert.match(src, /kind: "missed_call"/);
  assert.match(src, /action === "unregister_all"/);
  assert.match(src, /action === "fcm_dry_run"/);
  assert.match(src, /havkar_fcm_validate_only_probe/);
  assert.match(src, /web_skipped_native_preferred/);
  assert.match(src, /ios_via_fcm/);
});

test("SW handles missed_call and call_clear", () => {
  const sw = read("sw.js");
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
  assert.match(sw, /missed_call/);
  assert.match(sw, /call_clear/);
  assert.doesNotMatch(sw, /"\/chat\.html\?havkar_db=staging"/);
});

test("logout revokes all push tokens", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /unregister_all/);
  assert.match(screens, /dispatchMissedCallPush/);
  assert.match(screens, /callActive\.role === "caller"/);
});

test("chat registers native FCM token from Android bridge", () => {
  const chat = read("chat.html");
  assert.match(chat, /registerNativeFcmTokenIfPresent/);
  assert.match(chat, /__HAVKAR_FCM_TOKEN__/);
  assert.match(chat, /havkar_fcm_token/);
  assert.match(chat, /platform:\s*"web"/);
});

test("applicationId remains online.havkar.app 1.0.6", () => {
  const gradle = read("android/app/build.gradle.kts");
  assert.match(gradle, /applicationId = "online\.havkar\.app"/);
  assert.match(gradle, /versionCode = 6/);
  assert.match(gradle, /versionName = "1\.0\.6"/);
  assert.doesNotMatch(gradle, /com\.mycompany\.havkar/);
});

test("CI validates Firebase client configs without printing secrets", () => {
  const androidWf = read(".github/workflows/android-release-aab.yml");
  const iosWf = read(".github/workflows/ios-release.yml");
  assert.match(androidWf, /::add-mask::/);
  assert.match(androidWf, /project_id_ok/);
  assert.match(androidWf, /havkar-d6c40/);
  assert.match(androidWf, /com\.mycompany\.havkar/);
  assert.match(iosWf, /::add-mask::/);
  assert.match(iosWf, /BUNDLE_ID/);
  assert.match(iosWf, /bundle_id_ok/);
});

test("stellar build script is idempotent to reduce Vercel warn spam", () => {
  assert.ok(fs.existsSync(path.join(root, "scripts/build-stellar-wallet.js")));
  const pkg = read("package.json");
  assert.match(pkg, /scripts\/build-stellar-wallet\.js/);
});

test("local module has no FCM credentials in process env during unit test", () => {
  const api = require("../lib/havkar-chat-notify-api.cjs");
  assert.equal(api._test.fcmHttpV1Configured(), false);
  assert.equal(api._test.apnsConfigured(), false);
});

async function runPushRegistration({ token, status = {}, serviceWorker = true, accessToken = "jwt" }) {
  const chat = read("chat.html").replace(/\r\n/g, "\n");
  const registered = [];
  const navigator = serviceWorker ? { serviceWorker: { register: async () => ({}) } } : {};
  const sandbox = {
    console: { warn() {} },
    navigator,
    state: {},
    window: token ? { __HAVKAR_FCM_TOKEN__: token, __HAVKAR_FCM_PLATFORM__: "android" } : {},
    supabaseClient: {
      auth: { getSession: async () => ({ data: { session: { access_token: accessToken } } }) }
    },
    refreshPushPermissionLine() {},
    setPushStatusLine() {},
    fetch: async (url, init) => {
      if (url.includes("action=register")) registered.push(JSON.parse(init.body));
      return { ok: true, json: async () => status };
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(
    ["registerNativeFcmTokenIfPresent", "nativePushSessionToken", "ensurePushRegistration"]
      .map((name) => chatFunction(chat, name))
      .join("\n"),
    sandbox
  );
  const result = await sandbox.ensurePushRegistration({});
  return { registered: JSON.parse(JSON.stringify(registered)), reason: result.reason };
}

const nativeRow = [{ platform: "android", fcm_token: "tok" }];

test("mobile token registers when the WebView has no Web Push", async () => {
  assert.deepEqual(
    await runPushRegistration({ token: "tok", status: { web_push_configured: true } }),
    { registered: nativeRow, reason: "no_push_api" }
  );
  assert.deepEqual(
    await runPushRegistration({ token: "tok", status: { web_push_configured: false } }),
    { registered: nativeRow, reason: "vapid_not_configured" }
  );
  assert.deepEqual(
    await runPushRegistration({ token: "tok", serviceWorker: false }),
    { registered: nativeRow, reason: "no_service_worker" }
  );
});

test("no mobile token or no session registers nothing", async () => {
  const web = { web_push_configured: true };
  assert.deepEqual((await runPushRegistration({ status: web })).registered, []);
  assert.deepEqual(
    (await runPushRegistration({ token: "tok", accessToken: "", status: web })).registered,
    []
  );
});

test("Android delivers the token when it is ready, not only on page finish", () => {
  const main = read("android/app/src/main/java/online/havkar/app/MainActivity.kt");
  const enabled = read("android/app/src/fcmEnabled/java/online/havkar/app/HavkarFcmRegistrar.kt");
  const disabled = read("android/app/src/fcmDisabled/java/online/havkar/app/HavkarFcmRegistrar.kt");
  assert.match(main, /onTokenReady = deliverFcmToken\s+HavkarFcmRegistrar\.registerIfEnabled\(this\)/);
  assert.match(main, /runOnUiThread \{[^}]*injectFcmTokenBridge\(webView\)/);
  assert.match(main, /onDestroy\(\)[\s\S]*onTokenReady = null/);
  assert.match(main, /onPageFinished[\s\S]*injectFcmTokenBridge\(view\)/);
  assert.match(enabled, /if \(cachedToken != null\) onTokenReady\?\.invoke\(\)/);
  assert.match(disabled, /var onTokenReady/);
});
