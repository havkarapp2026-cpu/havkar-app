import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(".");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("tip marker is hm-wa-20261214e on screens + chat BUILD_ID", () => {
  assert.match(read("havkar-messenger-screens.js"), /BUILD_ID = "hm-wa-20261214e"/);
  assert.match(read("chat.html"), /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214e/);
  assert.match(read("chat.html"), /havkar-messenger-screens\.js\?v=hm-wa-20261214e/);
});

test("session_create rate allows a 30-call bench", () => {
  const api = read("lib/havkar-messenger-calls-api.cjs");
  assert.match(api, /allowRate\(`session_create:\$\{auth\.user\.id\}`, 60_000, 60\)/);
});

test("adapter accepts client_call_id so ring can precede mint", () => {
  const adapter = read("lib/messenger-calls-adapter.cjs");
  assert.match(adapter, /client_call_id/);
});

test("openCallShell sends ringing before awaiting session_create", () => {
  const screens = read("havkar-messenger-screens.js");
  const open = screens.slice(
    screens.indexOf("async function openCallShell"),
    screens.indexOf("async function acceptIncomingCall")
  );
  assert.match(open, /before_session: true/);
  assert.match(open, /var ringOk = await sendCallSignal/);
  const ringAt = open.indexOf("var ringOk = await sendCallSignal");
  const joinAt = open.indexOf("var joinPromise = joinCallSessionChannel");
  const sessionAt = open.indexOf("var started = await sessionCreatePromise");
  assert.ok(ringAt > 0 && joinAt > ringAt && sessionAt > ringAt);
  assert.doesNotMatch(open, /listenerPromise/);
});

test("inbound user channel is reused when already joined", () => {
  const screens = read("havkar-messenger-screens.js");
  const fn = screens.slice(
    screens.indexOf("async function ensureIncomingListener"),
    screens.indexOf("function mergeIncomingPayload")
  );
  assert.match(fn, /existingState === "joined" \|\| existingState === "SUBSCRIBED"/);
});

test("accept waits for offer SDP and video upgrade stays visible", () => {
  const p = read("scripts/messenger-professional-controls-probe.mjs");
  const x = read("scripts/messenger-call-latency-30x-probe.mjs");
  assert.match(p, /ring_offer_sent/);
  assert.match(x, /ring_offer_sent/);
  assert.match(p, /upgrade_visible_on_video/);
  assert.match(read("havkar-messenger-theme.css"), /data-mode="video"\] #hmCallUpgrade:not\(\[hidden\]\)/);
  assert.match(read("havkar-messenger-screens.js"), /ring_ice_update/);
  assert.match(read("havkar-messenger-screens.js"), /Callee buffers ICE before Accept/);
});

test("latency probes do not await openCallShell before measuring ring", () => {
  const p = read("scripts/messenger-professional-controls-probe.mjs");
  const x = read("scripts/messenger-call-latency-30x-probe.mjs");
  assert.match(p, /void window\.HAVKAR_MESSENGER_SCREENS\.openCallShell/);
  assert.match(x, /void window\.HAVKAR_MESSENGER_SCREENS\.openCallShell/);
  assert.match(p, /waitForFunction/);
  assert.doesNotMatch(p, /waitForTimeout\(100\)/);
});
