/**
 * Mandate §8 — everything testable without real device tokens / e2e passwords.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const require = createRequire(import.meta.url);

const api = require("../lib/havkar-chat-notify-api.cjs");
const sw = read("sw.js");
const screens = read("havkar-messenger-screens.js");
const chat = read("chat.html");

test("preferNativeOverWeb skips plain web when android/ios fcm present", () => {
  const { preferNativeOverWeb } = api._test;
  const tokens = [
    { platform: "web", endpoint: "https://push.example/a", p256dh: "x", auth_secret: "y" },
    { platform: "android", fcm_token: "aaa", endpoint: "fcm:aaa" },
    { platform: "ios", fcm_token: "bbb", endpoint: "fcm:bbb" }
  ];
  const out = preferNativeOverWeb(tokens);
  assert.equal(out.skipped_web, 1);
  assert.equal(out.tokens.length, 2);
});

test("preferNativeOverWeb keeps web when no native tokens", () => {
  const out = api._test.preferNativeOverWeb([
    { platform: "web", endpoint: "https://push.example/a", p256dh: "x", auth_secret: "y" }
  ]);
  assert.equal(out.skipped_web, 0);
  assert.equal(out.tokens.length, 1);
});

test("fcmCollapseKey uses message_id and call tags", () => {
  assert.equal(
    api._test.fcmCollapseKey({ kind: "message", message_id: "m1" }),
    "havkar-msg-m1"
  );
  assert.equal(
    api._test.fcmCollapseKey({ kind: "call", call_id: "c9" }),
    "havkar-call-c9"
  );
});

test("SW clears call tray on call_clear and missed_call pre-close", () => {
  assert.match(sw, /kind === "call_clear"/);
  assert.match(sw, /closeCallNotifyByTag/);
  assert.match(sw, /kind === "missed_call"/);
  assert.match(sw, /appendCallAction/);
  assert.match(sw, /havkar_sw_call_action/);
});

test("client clears notification on accept/reject paths", () => {
  assert.match(chat, /havkar_clear_call_notify/);
  assert.match(chat, /hm_call_action/);
  assert.match(screens, /havkar_clear_call_notify/);
  assert.match(screens, /notify_call[\s\S]*clear|event.*clear/);
});

test("call history hides technical call id from public (owner-only details)", () => {
  assert.match(screens, /ownerCallDetail/);
  assert.match(screens, /hm-owner-call-history-detail/);
  assert.match(screens, /ownerCallDetail && idFull/);
});

test("dedupe RPC referenced for message and missed call notify", () => {
  const notify = read("lib/havkar-chat-notify-api.cjs");
  assert.match(notify, /havkar_messenger_push_dedupe_claim[\s\S]*msg:/);
  assert.match(notify, /havkar_messenger_push_dedupe_claim[\s\S]*missed:/);
});

test("Android deep link extras documented in main + fcm enabled", () => {
  assert.match(read("android/app/src/main/java/online/havkar/app/HavkarPushExtras.kt"), /hm_call_action/);
  assert.match(
    read("android/app/src/fcmEnabled/java/online/havkar/app/HavkarFirebaseMessagingService.kt"),
    /addAction/
  );
});

test("chatUrl follows notify auth project (no Production→Staging force)", () => {
  const prev = process.env.VERCEL_ENV;
  delete process.env.VERCEL_ENV;
  assert.match(
    api._test.chatUrl("conv-prod"),
    /havkar_db=production&conversation_id=conv-prod/
  );
  process.env.VERCEL_ENV = "preview";
  assert.match(
    api._test.chatUrl("conv-stg", "hm_incoming_call=1"),
    /havkar_db=staging&conversation_id=conv-stg&hm_incoming_call=1/
  );
  if (prev === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = prev;
});

test("call/missed FCM is Android data-only; clear is fully data-only", () => {
  assert.equal(api._test.fcmDataOnlyKind("call_clear"), true);
  assert.equal(api._test.fcmDataOnlyKind("call"), false);
  assert.equal(api._test.fcmAndroidDataOnlyKind("call"), true);
  assert.equal(api._test.fcmAndroidDataOnlyKind("missed_call"), true);
  assert.equal(api._test.fcmAndroidDataOnlyKind("message"), false);
  const src = read("lib/havkar-chat-notify-api.cjs");
  assert.match(src, /androidDataOnly/);
  assert.match(src, /fcmAndroidDataOnlyKind/);
});

test("SW defaults omit hardcoded staging db", () => {
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
  assert.doesNotMatch(sw, /url:\s*"\/chat\.html\?havkar_db=staging"/);
  assert.doesNotMatch(sw, /"\/chat\.html\?havkar_db=staging"/);
  assert.match(sw, /url:\s*"\/chat\.html"/);
  assert.match(chat, /hm-wa-20261214c-push-audit/);
});