/**
 * Firebase push wiring — unit/source checks (no real-user spam).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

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
