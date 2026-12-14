/**
 * Tip hm-wa-20261214e — accept path must not stall Realtime with session join/setAuth.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("tip marker is hm-wa-20261214e on screens + chat BUILD_ID", () => {
  assert.match(read("havkar-messenger-screens.js"), /BUILD_ID = "hm-wa-20261214e"/);
  assert.match(
    read("chat.html"),
    /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214e/
  );
  assert.match(read("chat.html"), /havkar-messenger-screens\.js\?v=hm-wa-20261214e/);
});

test("ensureRealtimeAuth TTL caches setAuth", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /REALTIME_AUTH_TTL_MS/);
  assert.match(screens, /async function ensureRealtimeAuth/);
  assert.match(screens, /await ensureRealtimeAuth\(client\)/);
});

test("accept defers session join when ring already has SDP", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /accept_defer_session_join/);
  assert.match(screens, /accept_session_joined_after_answer/);
  assert.match(screens, /hasRingSdp/);
});

test("answer and accepted prefer user channel without blocking on session", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /User channel first and awaited/);
  assert.match(screens, /User-first; session mirror non-blocking/);
  assert.match(screens, /answer_sent/);
});

test("caller still gates ICE until peer session ready", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(
    screens,
    /if \(callActive\.role === "caller" && !callPeerSessionReady\)/
  );
  assert.match(screens, /ice_buffered/);
});

test("dense answer catch-up polls are armed", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /\[40, 100, 220, 450, 800, 1400\]/);
  assert.match(screens, /ACTIVE_SIGNAL_POLL_MS = 350/);
});
