/**
 * Core rebuild guards — tip hm-wa-20261213r
 * Owner physical fail 9b85c544 (accepted, media_live null) root causes.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("tip marker is hm-wa-20261214d and SW bumped", () => {
  const screens = read("havkar-messenger-screens.js");
  const chat = read("chat.html");
  const sw = read("sw.js");
  assert.match(screens, /BUILD_ID = "hm-wa-20261214d"/);
  assert.match(chat, /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214d/);
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
});

test("renegotiation offers are not blocked by already_answered_stable", () => {
  const calls = read("havkar-messenger-calls.js");
  assert.doesNotMatch(calls, /reason:\s*"already_answered_stable"/);
  assert.match(calls, /never block ICE-restart/);
  assert.match(calls, /rebuildPeerKeepingTracks/);
  assert.match(calls, /preferRelay rebuilds the PC/);
  assert.match(calls, /enrichIceServers/);
  assert.match(calls, /turns:" \+ host \+ ":443\?transport=tcp"/);
});

test("single ICE-restart owner is caller; follower answers only", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /Single ICE-restart owner/);
  assert.match(screens, /callActive\.role !== "caller"/);
  assert.match(screens, /media_ice_follower_skip/);
  assert.match(screens, /answer MUST be sent/);
  assert.match(screens, /sendAnswerSignal\(user, offer\)/);
});

test("durable signaling + ring prewarm + owner diagnostics exist", () => {
  const screens = read("havkar-messenger-screens.js");
  const chat = read("chat.html");
  const css = read("havkar-messenger-theme.css");
  const sql = read(
    "supabase/migrations/20261212_messenger_call_signals_restart_kinds.sql"
  );
  assert.match(screens, /persistCallSignalDurable/);
  assert.match(screens, /replayDurableCallSignals/);
  assert.match(screens, /prewarmIncomingCallIce/);
  assert.match(screens, /hmOwnerCallDiag/);
  assert.match(screens, /refreshOwnerCallDiagnostics/);
  assert.match(chat, /id="hmOwnerCallDiag"/);
  assert.match(css, /\.hm-owner-call-diag/);
  assert.match(sql, /ice_restart/);
  assert.match(sql, /accepted/);
});

test("connect timer gated on media bytes; connectMs recorded", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /callConnectMs = Math\.max\(0, callMediaLiveAtMs - callAcceptAtMs\)/);
  assert.match(screens, /startCallTimer\(mode\)/);
  assert.match(screens, /touchCallSessionServer\("media_live"/);
});
