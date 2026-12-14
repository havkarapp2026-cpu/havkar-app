import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(".");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("tip marker is hm-wa-20261214d on screens + chat BUILD_ID", () => {
  assert.match(read("havkar-messenger-screens.js"), /BUILD_ID = "hm-wa-20261214d"/);
  assert.match(read("chat.html"), /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214d/);
  assert.match(read("chat.html"), /havkar-messenger-screens\.js\?v=hm-wa-20261214d/);
});

test("answer Realtime is not blocked on durable persist", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /function scheduleDurableSignalPersist/);
  assert.doesNotMatch(screens, /persistAnswerForCatchup/);
  const sendAnswer = screens.slice(
    screens.indexOf("async function sendAnswerSignal"),
    screens.indexOf("async function handleSessionSignal")
  );
  assert.match(sendAnswer, /skipDurable:\s*true/);
  assert.match(sendAnswer, /answer_realtime_sent/);
  assert.match(sendAnswer, /persistCallSignalDurable\(payload\)/);
  assert.match(sendAnswer, /answer_durable_state/);
  // User channel is sent before optional session mirror.
  const userSendAt = sendAnswer.indexOf('kind: "user"');
  const sessionSendAt = sendAnswer.indexOf('sendCallSignal("session"');
  assert.ok(userSendAt > 0 && sessionSendAt > userSendAt);
  const sendCall = screens.slice(
    screens.indexOf("async function sendCallSignal"),
    screens.indexOf("function buildPeerHandlers")
  );
  assert.match(sendCall, /if \(!skipDurable\) scheduleDurableSignalPersist/);
  const sessBroadcast = sendCall.indexOf("await callSessionChannel.send");
  const durableAfter = sendCall.indexOf("scheduleDurableSignalPersist", sessBroadcast);
  assert.ok(sessBroadcast > 0 && durableAfter > sessBroadcast);
});

test("accepted re-arms dense answer catch-up; single-flight fast poll after offer", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /ACTIVE_SIGNAL_POLL_MS = 1200/);
  assert.match(screens, /function accelerateAnswerPolling/);
  assert.match(screens, /FAST_ANSWER_POLL_MS = 180/);
  assert.match(screens, /function pollLatestAnswerOrAccepted/);
  assert.match(screens, /function kickAnswerCatchupPolls/);
  assert.match(screens, /accelerateAnswerPolling\(callActive\.sessionId/);
  assert.match(screens, /answerPollInFlight/);
  assert.match(screens, /pollLatestAnswerOrAccepted\(callId\)/);
  assert.match(screens, /function fetchLatestAnswerRowsRest/);
  assert.match(screens, /_rest_first:\s*true/);
});

test("answer durable starts before user-channel send completes", () => {
  const screens = read("havkar-messenger-screens.js");
  const sendAnswer = screens.slice(
    screens.indexOf("async function sendAnswerSignal"),
    screens.indexOf("async function handleSessionSignal")
  );
  const durableAt = sendAnswer.indexOf("persistCallSignalDurable(payload)");
  const userAwaitAt = sendAnswer.indexOf("await sendCallSignal");
  assert.ok(durableAt > 0 && userAwaitAt > durableAt);
  assert.match(sendAnswer, /durableStarted/);
  assert.match(sendAnswer, /lastLocalAnswerPayload = payload/);
});

test("accepted uses warm user channel; session join does not block answer", () => {
  const screens = read("havkar-messenger-screens.js");
  const accept = screens.slice(
    screens.indexOf("async function acceptIncomingCallBody"),
    screens.indexOf("async function requestCallModalityUpgrade")
  );
  const durableAt = accept.indexOf("scheduleDurableSignalPersist(acceptedPayload)");
  assert.ok(durableAt > 0);
  assert.match(accept, /var joinSessionPromise/);
  assert.match(accept, /never block answer on it/);
  const answerAt = accept.indexOf("await sendAnswerSignal");
  assert.ok(answerAt > 0);
  assert.match(accept, /accept_session_joined/);
  assert.match(accept, /if \(payload\.sdp\) return;/);
  // Answer must not await joinSessionPromise.
  const between = accept.slice(0, answerAt);
  assert.doesNotMatch(between, /await joinSessionPromise/);
});

test("incoming session clear requires ended_at and not failed/missed alone", () => {
  const screens = read("havkar-messenger-screens.js");
  // Locate the hangup poll body without depending on the next helper name.
  const start = screens.indexOf("async function pollPendingIncomingHangupOnce");
  const end = screens.indexOf("async function pollLatestAnswerOrAccepted", start);
  const poll = screens.slice(start, end > start ? end : start + 4000);
  assert.match(poll, /select\("status,ended_at"\)/);
  assert.match(poll, /endedAt/);
  assert.match(poll, /\^\(ended\|rejected\|cancelled\)\$/);
  assert.doesNotMatch(poll, /failed\|cancelled\|missed/);
});

test("session_create fetch aborts after 12s", () => {
  const screens = read("havkar-messenger-screens.js");
  const create = screens.slice(
    screens.indexOf("async function tryCreateCallSession"),
    screens.indexOf("async function postCallHistoryCard")
  );
  assert.match(create, /AbortController/);
  assert.match(create, /12000/);
});

test("caller starts session join after ring send, parallel with session_create", () => {
  const screens = read("havkar-messenger-screens.js");
  const open = screens.slice(
    screens.indexOf("async function openCallShell"),
    screens.indexOf("async function acceptIncomingCall")
  );
  const ringDone = open.indexOf('markDialPhase("ring_send_done"');
  const retry = open.indexOf("[120, 350, 800]", ringDone);
  const joinAt = open.indexOf("joinCallSessionChannel(clientCallId", ringDone);
  const sessionAwait = open.indexOf("var started = await sessionCreatePromise", ringDone);
  assert.ok(ringDone > 0 && retry > ringDone);
  assert.ok(joinAt > retry && sessionAwait > joinAt);
});

test("caller retries early ringing without awaiting session_create", () => {
  const screens = read("havkar-messenger-screens.js");
  const open = screens.slice(
    screens.indexOf("async function openCallShell"),
    screens.indexOf("async function acceptIncomingCall")
  );
  const ringDone = open.indexOf('markDialPhase("ring_send_done"');
  const retry = open.indexOf("[120, 350, 800]", ringDone);
  const sessionAwait = open.indexOf("var started = await sessionCreatePromise", ringDone);
  assert.ok(ringDone > 0 && retry > ringDone && sessionAwait > retry);
});

test("early ringing touch is raced so durable catch-up can ring", () => {
  const screens = read("havkar-messenger-screens.js");
  const open = screens.slice(
    screens.indexOf("async function openCallShell"),
    screens.indexOf("async function acceptIncomingCall")
  );
  assert.match(open, /ring_touch_early/);
  assert.match(open, /touch_timeout/);
  const ringDone = open.indexOf('markDialPhase("ring_send_done"');
  const touch = open.indexOf("ring_touch_early", ringDone);
  const sessionAwait = open.indexOf("var started = await sessionCreatePromise", ringDone);
  assert.ok(ringDone > 0 && touch > ringDone && sessionAwait > touch);
});

test("realtime auth is cached to avoid setAuth storms", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /function ensureRealtimeAuth/);
  assert.match(screens, /REALTIME_AUTH_TTL_MS = 60000/);
  assert.match(screens, /realtimeAuthAtMs/);
});

test("caller ICE is not gated on session join; offer prefers user channel", () => {
  const screens = read("havkar-messenger-screens.js");
  const handlers = screens.slice(
    screens.indexOf("function buildPeerHandlers"),
    screens.indexOf("async function ensureIncomingListener")
  );
  assert.doesNotMatch(
    handlers,
    /if \(callActive\.role === "caller" && !callPeerSessionReady\)/
  );
  assert.match(handlers, /emitIceCandidate\(json, user\)/);
  const open = screens.slice(
    screens.indexOf("async function openCallShell"),
    screens.indexOf("async function acceptIncomingCall")
  );
  assert.match(open, /User channel first \(warm\)\. Session mirror only if already joined/);
});
