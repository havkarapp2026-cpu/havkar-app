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
  assert.match(sw, /havkar-sw-20261212-push-firebase/);
  assert.match(sw, /missed_call/);
  assert.match(sw, /call_clear/);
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

test("applicationId remains online.havkar.app 1.0.5", () => {
  const gradle = read("android/app/build.gradle.kts");
  assert.match(gradle, /applicationId = "online\.havkar\.app"/);
  assert.match(gradle, /versionCode = 5/);
  assert.match(gradle, /versionName = "1\.0\.5"/);
  assert.doesNotMatch(gradle, /com\.mycompany\.havkar/);
});

test("local module has no FCM credentials in process env during unit test", () => {
  const api = require("../lib/havkar-chat-notify-api.cjs");
  assert.equal(api._test.fcmHttpV1Configured(), false);
  assert.equal(api._test.apnsConfigured(), false);
});
