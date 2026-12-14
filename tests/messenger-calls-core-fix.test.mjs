/**
 * Messenger calls core fix — UI, history dedupe, tip, no decorative green ring.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const chat = fs.readFileSync("chat.html", "utf8");
const screens = fs.readFileSync("havkar-messenger-screens.js", "utf8");
const rich = fs.readFileSync("havkar-messenger-rich.js", "utf8");
const theme = fs.readFileSync("havkar-messenger-theme.css", "utf8");
const callsApi = fs.readFileSync("lib/havkar-messenger-calls-api.cjs", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");
const client = fs.readFileSync("havkar-messenger-calls.js", "utf8");

test("tip marker is hm-wa-20261214-msg-simple", () => {
  assert.match(chat, /hm-wa-20261214-msg-simple/);
  assert.match(sw, /havkar-sw-20261214-messages-simple/);
  assert.match(chat, /HAVKAR_MESSAGES_SIMPLE|havkar-messages-simple\.js/);
  assert.match(chat, /#actionVoice/);
  assert.doesNotMatch(chat, /hm-wa-20261211x/);
});

test("ICE restart answers remote offer and never exposes raw state errors", () => {
  assert.match(client, /answeredRemoteRestart/);
  assert.match(client, /negotiation_busy/);
  assert.match(screens, /ice_restart_ignored_impolite/);
  assert.match(screens, /reconnect_answered_remote/);
  assert.match(screens, /sanitizeUserFacingCallError/);
  assert.doesNotMatch(screens, /wrong_state_for_ice_restart:" \+/);
  assert.match(screens, /NEVER overwrite an explicitly chosen UI language/);
});

test("call shell has no decorative green-ring asset", () => {
  assert.doesNotMatch(chat, /hmCallGlowRing/);
  assert.doesNotMatch(chat, /hm-owner-green-ring\.webp/);
  assert.match(chat, /hm-call-avatar-disc|hmCallShellAvatar/);
  assert.match(theme, /hm-call-avatar-disc/);
  assert.match(theme, /display:none !important/);
});

test("call history helpers remain present (UI hidden in messages-simple)", () => {
  assert.match(chat, /isCallHistoryPayload|data-call-history/);
  assert.match(rich, /formatCallPreview|havkar-call/);
  assert.match(screens, /HAVKAR_MESSAGES_SIMPLE/);
});

test("call UI i18n packs for fa/it/en", () => {
  assert.match(screens, /HM_CALL_I18N/);
  assert.match(screens, /Chiamata vocale/);
  assert.match(screens, /Voice call/);
  assert.match(screens, /function applyCallShellI18n/);
  assert.match(client, /permission_denied[\s\S]*it:/);
});

test("accept buffers offer + preferRelay recovery + ring catchup", () => {
  assert.match(screens, /pendingOfferByCallId/);
  assert.match(screens, /accept_used_buffered_offer|accept_late_offer_applied/);
  assert.match(screens, /preferRelay:\s*hasTurn/);
  assert.match(screens, /relay_blocked_no_turn|no_turn_urls|sessionHasTurnUrls/);
  assert.match(screens, /ringCatchupTimer/);
});

test("ICE is buffered before callee PC and not flushed on accepted", () => {
  assert.match(screens, /pendingIceByCallId/);
  assert.match(screens, /accepted_defer_ice_flush/);
  assert.match(screens, /flushBufferedIncomingIce/);
  assert.match(client, /await_pc|await_remote_desc/);
  assert.match(client, /earlyIce/);
});

test("production metered selfcheck allows authenticated bearer", () => {
  assert.match(callsApi, /Production Metered selfcheck requires a signed-in bearer/);
  assert.doesNotMatch(
    callsApi,
    /Metered selfcheck is disabled outside Vercel Preview/
  );
});

test("WebRTC client still gates RTCPeerConnection and reports media stats", () => {
  assert.match(client, /RTCPeerConnection/);
  assert.match(client, /getMediaStatsSummary/);
  assert.match(client, /iceTransportPolicy/);
  assert.doesNotMatch(chat, /RTCPeerConnection/);
});
