/**
 * tip-o A/V reliability + unpaid Android/SW background path guards.
 * Preserves tip-l receipts, tip-m hangup/history, tip-n call preview sanitize.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("auth bridge pins tip-o Preview alias 5d57ea", () => {
  const bridge = read("havkar-messenger-auth-bridge.js");
  assert.match(bridge, /messe-5d57ea-havkarapp2026/);
  assert.doesNotMatch(bridge, /PREVIEW_ALIAS =\s*\n\s*"https:\/\/havkar-app-git-cursor-messe-fec6f7/);
});

test("tip marker is hm-wa-20261214d", () => {
  const chat = read("chat.html");
  const entry = read("messenger-owner-entry.html");
  const bridge = read("havkar-messenger-auth-bridge.js");
  const screens = read("havkar-messenger-screens.js");
  const sw = read("sw.js");
  const swReg = read("havkar-sw-register.js");
  assert.match(chat, /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214d/);
  assert.match(entry, /hm-wa-20261213x/);
  assert.match(bridge, /BUILD_DELIVERY = "hm-wa-20261213x"/);
  assert.match(screens, /BUILD_ID = "hm-wa-20261214d"/);
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
  assert.match(swReg, /hm-wa-20261214c-push-audit/);
  assert.doesNotMatch(chat, /hm-wa-20261207n/);
});

test("auth bridge is Production-safe (no Prod→Preview bounce)", () => {
  const bridge = read("havkar-messenger-auth-bridge.js");
  assert.match(bridge, /function isProductionHost/);
  assert.match(bridge, /PRODUCTION_ORIGIN = "https:\/\/havkar\.online"/);
  assert.match(bridge, /BUILD_DELIVERY = "hm-wa-20261213x"/);
  assert.match(bridge, /if \(isProductionHost\(host\)\) return false;/);
});

test("ICE recovery is budgeted and connectionstate triggers it", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /MEDIA_ICE_RESTART_MAX\s*=\s*4/);
  assert.match(screens, /function scheduleMediaIceRecovery/);
  assert.match(screens, /scheduleMediaIceRecovery\("pc_state"/);
  assert.match(screens, /scheduleMediaIceRecovery\("ice_state"/);
  assert.match(screens, /media_stall_detected/);
  assert.match(screens, /preferRelay:\s*hasTurn/);
});

test("online path signals peer via reconnectActiveCall (no bare restartIce)", () => {
  const screens = read("havkar-messenger-screens.js");
  const onlineBlock = screens.slice(
    screens.indexOf('window.addEventListener("online"'),
    screens.indexOf('window.addEventListener("offline"')
  );
  assert.match(onlineBlock, /reconnectActiveCall\(\)/);
  assert.doesNotMatch(onlineBlock, /restartIce\(\)\.catch/);
});

test("accept signals accepted in parallel with getUserMedia", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /acceptedSignalPromise/);
  assert.match(screens, /accept_getUserMedia/);
  const acceptFn = screens.slice(
    screens.indexOf("async function acceptIncomingCall"),
    screens.indexOf("async function reconnectActiveCall")
  );
  assert.ok(
    acceptFn.indexOf("acceptedSignalPromise") <
      acceptFn.indexOf("accept_getUserMedia") ||
      acceptFn.indexOf("acceptedPayload") < acceptFn.indexOf("acquireLocalMedia"),
    "accepted signal should be started before/alongside media acquire"
  );
});

test("session_end includes party ids for durable touch", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(
    screens,
    /action:\s*"messenger_calls_session_end"[\s\S]*conversation_id:\s*callActive\.conversationId/
  );
  assert.match(screens, /peer_id:\s*callActive\.peerId/);
});

test("calls.js exposes mute/unmute handlers and stats deltas", () => {
  const calls = read("havkar-messenger-calls.js");
  assert.match(calls, /onRemoteTrackMute/);
  assert.match(calls, /inboundAudioDelta/);
  assert.match(calls, /mediaStalled/);
  assert.match(calls, /state\.pendingIce\s*=\s*\[\]/);
  assert.match(calls, /Keep remoteDescriptionSet true/);
});

test("SW has Answer/Decline actions and clear path", () => {
  const sw = read("sw.js");
  assert.match(sw, /action:\s*"answer"/);
  assert.match(sw, /action:\s*"decline"/);
  assert.match(sw, /havkar_sw_call_action/);
  assert.match(sw, /havkar_clear_call_notify/);
  assert.match(sw, /havkar_open_incoming_call/);
});

test("tip-n call preview sanitize preserved", () => {
  const rich = read("havkar-messenger-rich.js");
  assert.match(rich, /formatCallPreview/);
  assert.match(rich, /تماس صوتی|Inbound voice|Chiamata vocale/);
  const lib = read("lib/havkar-messenger-call-preview.cjs");
  assert.match(lib, /formatCallPreview|havkar-call/);
});

test("tip-m hangup snapshot touch preserved", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /MUST pass snapshot/);
  assert.match(screens, /normalizeTerminalCallStatus/);
  assert.match(screens, /close_shell_hidden/);
});

test("Android unpaid shell: CAMERA launcher + Preview VIEW hosts", () => {
  const main = read("android/app/src/main/java/online/havkar/app/MainActivity.kt");
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  const links = read("android/app/src/main/java/online/havkar/app/HavkarLinks.kt");
  assert.match(main, /cameraPermission/);
  assert.match(main, /Manifest\.permission\.CAMERA/);
  assert.match(main, /Still NOT Core-Telecom/);
  assert.match(manifest, /fec6f7-havkarapp2026/);
  assert.match(manifest, /623e35-havkarapp2026/);
  assert.match(links, /havkarapp2026/);
  assert.doesNotMatch(main, /FirebaseMessaging/);
  assert.doesNotMatch(manifest, /USE_FULL_SCREEN_INTENT/);
  assert.doesNotMatch(manifest, /FOREGROUND_SERVICE_PHONE_CALL/);
});
