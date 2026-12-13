/**
 * Final mandate lanes 8 + 10 — notify Android deep link + light theme polish.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Android push extras bridge FCM taps to chat hm_call_action", () => {
  const extras = read("android/app/src/main/java/online/havkar/app/HavkarPushExtras.kt");
  const main = read("android/app/src/main/java/online/havkar/app/MainActivity.kt");
  const fcm = read(
    "android/app/src/fcmEnabled/java/online/havkar/app/HavkarFirebaseMessagingService.kt"
  );
  assert.match(extras, /appendCallAction/);
  assert.match(extras, /hm_call_action/);
  assert.match(extras, /absolutizePushUrl/);
  assert.match(main, /HavkarPushExtras\.launchUrlFromIntent/);
  assert.match(fcm, /addAction/);
  assert.match(fcm, /ACTION_ANSWER/);
  assert.match(fcm, /HavkarPushExtras\.EXTRA_PUSH_URL/);
});

test("light messenger nav + chat header respect emerald light theme", () => {
  const css = read("havkar-messenger-theme.css");
  assert.match(css, /data-hm-theme="light"\][\s\S]*\.bottom-nav/);
  assert.match(css, /data-hm-theme="light"\][\s\S]*\.chat-screen-header/);
});

test("SW + chat still wire call clear and native FCM register", () => {
  const sw = read("sw.js");
  const chat = read("chat.html");
  assert.match(sw, /closeCallNotifyByTag/);
  assert.match(sw, /actions = \[/);
  assert.match(chat, /registerNativeFcmTokenIfPresent/);
  assert.match(chat, /havkar_clear_call_notify/);
});

test("settings build hint and SFU note stay admin-only in markup", () => {
  const chat = read("chat.html");
  assert.match(
    chat,
    /id="hmSettingsBuildHint"[^>]*class="[^"]*hm-admin-only[^"]*"[^>]*hidden/
  );
  assert.match(chat, /تماس گروهی چندنفره هنوز فعال نیست/);
  assert.match(chat, /<p class="hm-admin-only" hidden[^>]*>Admin: SFU \(LiveKit/);
});