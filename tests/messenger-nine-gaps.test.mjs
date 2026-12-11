import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("nine-gaps marker tip j+ and no decorative group button", () => {
  const chat = read("chat.html");
  assert.match(chat, /hm-wa-20261211v/);
  assert.doesNotMatch(chat, /data-open-call-shell="group"/);
  assert.match(chat, /havkar-messenger-nine-gaps\.js/);
  assert.match(chat, /hm-owner-green-ring\.webp/);
});

test("nine-gaps client helpers expose select/pin/archive/lease", () => {
  const js = read("havkar-messenger-nine-gaps.js");
  assert.match(js, /HAVKAR_MESSENGER_NINE/);
  assert.match(js, /enterSelectMode/);
  assert.match(js, /havkar_pin_chat_message/);
  assert.match(js, /havkar_set_conversation_flags/);
  assert.match(js, /BroadcastChannel/);
  assert.match(js, /claimCallLease/);
});

test("screens: ring catch-up + ICE video + channel kind", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /catchUpOpenRingingCalls/);
  assert.match(screens, /havkar_expire_ringing_call/);
  assert.match(screens, /media_ice_auto_restart/);
  assert.match(screens, /kind:\s*"channel"/);
  assert.match(screens, /syncNotifyPrefsToServer/);
});

test("migration nine-gaps present with RLS RPCs", () => {
  const sql = read(
    "supabase/migrations/20261207_messenger_nine_gaps_pin_archive_pins.sql"
  );
  assert.match(sql, /pinned_at/);
  assert.match(sql, /muted_until/);
  assert.match(sql, /archived_at/);
  assert.match(sql, /messenger_message_pins/);
  assert.match(sql, /havkar_set_conversation_flags/);
  assert.match(sql, /havkar_pin_chat_message/);
  assert.match(sql, /havkar_list_open_ringing_calls/);
  assert.match(sql, /messenger_notify_prefs/);
  assert.match(sql, /conversations_kind_check/);
});

test("notify API respects prefs skips", () => {
  const api = read("lib/havkar-chat-notify-api.cjs");
  assert.match(api, /prefs_messages_off|prefs_calls_off|prefs_groups_off/);
  assert.match(api, /messenger_notify_prefs/);
});

test("theme: call shell dark emerald, select bar styles", () => {
  const css = read("havkar-messenger-theme.css");
  assert.match(css, /#hmCallShell/);
  assert.match(css, /hm-msg-select-bar/);
  assert.match(css, /hm-pinned-strip/);
  assert.match(css, /hm-chat-actions-menu/);
});
