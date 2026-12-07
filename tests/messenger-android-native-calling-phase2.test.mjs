/**
 * Phase-2 Android native calling guards (tip-o A/V preserved).
 * Does NOT claim physical lock-screen / OS-kill PASS without two real devices.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("tip-o A/V marker still present (base preserved)", () => {
  const screens = read("havkar-messenger-screens.js");
  const chat = read("chat.html");
  assert.match(screens, /hm-wa-20261207o/);
  assert.match(chat, /hm-wa-20261207o/);
  assert.match(screens, /MEDIA_ICE_RESTART_MAX\s*=\s*3/);
});

test("Android CallStyle bridge wired in screens", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /HAVKAR_ANDROID_CALL/);
  assert.match(screens, /function notifyNativeIncoming/);
  assert.match(screens, /function notifyNativeCallEnded/);
  assert.match(screens, /havkar_android_call_action/);
  assert.match(screens, /unregister_all/);
});

test("notify API supports FCM data-only calls + unregister_all", () => {
  const api = read("lib/havkar-chat-notify-api.cjs");
  assert.match(api, /fcm_data_call|fcm_not_configured/);
  assert.match(api, /action === "unregister_all"/);
  assert.match(api, /priority:\s*"high"/);
  assert.match(api, /caller_name/);
  assert.match(api, /FCM_SERVER_KEY/);
  assert.match(api, /HAVKAR_VAPID_PRIVATE_KEY/);
});

test("Phase2 Android shell: CallStyle + FSI + FGS + separate applicationId", () => {
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  const gradle = read("android/app/build.gradle.kts");
  const bridge = read(
    "android/app/src/main/java/online/havkar/app/HavkarCallBridge.kt"
  );
  const helper = read(
    "android/app/src/main/java/online/havkar/app/CallNotificationHelper.kt"
  );
  assert.match(manifest, /USE_FULL_SCREEN_INTENT/);
  assert.match(manifest, /FOREGROUND_SERVICE_PHONE_CALL/);
  assert.match(manifest, /CallForegroundService/);
  assert.match(manifest, /IncomingCallActivity/);
  assert.match(gradle, /online\.havkar\.app\.phase2/);
  assert.match(gradle, /1\.0\.8-phase2-exp/);
  assert.match(gradle, /FCM_CLIENT_ENABLED/);
  assert.match(bridge, /HAVKAR_ANDROID_CALL|class HavkarCallBridge/);
  assert.match(helper, /CallStyle\.forIncomingCall/);
  assert.doesNotMatch(gradle, /applicationId = "online\.havkar\.app"/);
});

test("Phase2 does not embed Firebase/google-services by default", () => {
  assert.equal(fs.existsSync(path.join(root, "android/app/google-services.json")), false);
  const gradle = read("android/app/build.gradle.kts");
  assert.doesNotMatch(gradle, /com\.google\.gms\.google-services/);
  assert.doesNotMatch(gradle, /firebase-messaging/);
});

test("Phase2 workflow builds assemblePhase2", () => {
  const wf = read(".github/workflows/android-debug-apk.yml");
  assert.match(wf, /assemblePhase2/);
  assert.match(wf, /phase2-exp/);
  assert.doesNotMatch(wf, /HAVKAR_UPLOAD_STORE/);
});
