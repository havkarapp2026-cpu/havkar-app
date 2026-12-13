import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(".");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("tip marker is hm-wa-20261213r", () => {
  assert.match(read("chat.html"), /hm-wa-20261213r/);
  assert.match(read("havkar-messenger-screens.js"), /hm-wa-20261213r/);
  assert.match(read("havkar-messenger-auth-bridge.js"), /BUILD_DELIVERY = "hm-wa-20261213r"/);
});

test("session create overlaps membership with ICE mint and does not await ringing touch", () => {
  const api = read("lib/havkar-messenger-calls-api.cjs");
  assert.match(api, /Promise\.all\(\[/);
  assert.match(api, /issueEphemeralIceServers/);
  assert.match(api, /prefetched_ice/);
  assert.match(api, /Promise\.resolve\(\s*userDb\.client\.rpc\("havkar_messenger_call_touch"/);
  assert.doesNotMatch(
    api.slice(api.indexOf("messenger_calls_session_create"), api.indexOf("messenger_calls_session_end")),
    /await userDb\.client\.rpc\("havkar_messenger_call_touch"/
  );
});

test("adapter accepts prefetched_ice to skip second Metered mint", () => {
  const adapter = read("lib/messenger-calls-adapter.cjs");
  assert.match(adapter, /prefetched_ice/);
  assert.match(adapter, /Prefetched ICE/);
});

test("client warms TURN, parallel GUM, modality voice↔video with consent", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /function warmTurnCredentialOnce/);
  assert.match(screens, /earlyLocalStreamPromise/);
  assert.match(screens, /joinAndStashPromise/);
  assert.match(screens, /data-modality-target/);
  assert.match(screens, /downgradeToAudio/);
  assert.match(screens, /audioConsentPrompt/);
  assert.match(screens, /Do NOT await acceptedSignalPromise before startPeer|acceptedSignalPromise\.catch/);
});

test("outbound Realtime user channels are reused (dial→ring)", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /function acquireOutboundUserChannel/);
  assert.match(screens, /outbound_user_ch_reuse/);
  assert.match(screens, /prewarmOutboundUserChannel/);
  assert.doesNotMatch(
    screens.slice(screens.indexOf("async function sendCallSignal"), screens.indexOf("function buildPeerHandlers")),
    /removeChannel\(userCh\)/
  );
});

test("openCallShell overlaps gate, listener, session and rings before session join completes", () => {
  const screens = read("havkar-messenger-screens.js");
  const open = screens.slice(
    screens.indexOf("async function openCallShell"),
    screens.indexOf("async function acceptIncomingCall")
  );
  assert.match(open, /Promise\.all\(\[[\s\S]*gatePromise[\s\S]*listenerPromise[\s\S]*sessionCreatePromise/);
  assert.match(open, /var joinPromise = joinCallSessionChannel/);
  assert.match(open, /var ringOk = await sendCallSignal/);
  assert.match(open, /await joinPromise/);
});
