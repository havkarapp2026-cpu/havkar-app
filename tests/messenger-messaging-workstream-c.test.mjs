/**
 * Workstream C — messaging / receipts / search / settings surface checks
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("messaging module wired into chat.html", () => {
  const chat = read("chat.html");
  assert.match(chat, /havkar-messenger-messaging\.js\?v=hm-msg-20261212c/);
  assert.match(chat, /hmInChatSearchOpen/);
  assert.match(chat, /peerRecording/);
  assert.match(chat, /recording:\s*"در حال ضبط صدا…"/);
  assert.match(chat, /window\.pickAndSendMedia/);
  assert.match(chat, /hm-read-ring/);
  assert.match(chat, /hm-receipt-slot/);
});

test("messaging.js covers core section 5/14/15 helpers", () => {
  const js = read("havkar-messenger-messaging.js");
  assert.match(js, /havkar_hide_chat_message_for_me/);
  assert.match(js, /havkar_star_chat_message/);
  assert.match(js, /havkar_get_or_create_notes_to_self/);
  assert.match(js, /havkar_search_messenger_content/);
  assert.match(js, /playbackRate/);
  assert.match(js, /hm-voice-speed/);
  assert.match(js, /multiple/);
  assert.match(js, /hmStickerPanel/);
  assert.match(js, /GIF خارجی بدون کلید API/);
  assert.match(js, /havkar_chat_drafts_v1/);
  assert.match(js, /data-hm-text-size/);
  assert.match(js, /hm_panel=settings|hm-settings/);
});

test("screens: waveform + recording presence + expanded langs", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /startLiveWaveform/);
  assert.match(screens, /recording:\s*true/);
  assert.match(screens, /hmDirForLang/);
  assert.match(screens, /ckb:\s*1/);
  assert.match(screens, /kmr:\s*1/);
});

test("migration for hides/stars/notes/search present", () => {
  const sql = read(
    "supabase/migrations/20261212_messenger_messaging_hides_stars_notes_search.sql"
  );
  assert.match(sql, /messenger_message_hides/);
  assert.match(sql, /messenger_message_stars/);
  assert.match(sql, /havkar_get_or_create_notes_to_self/);
  assert.match(sql, /havkar_search_messenger_content/);
  assert.match(sql, /يكةؤإأآۀى/);
});

test("profile links to messenger settings", () => {
  const profile = read("profile.html");
  assert.match(profile, /chat\.html\?hm_panel=settings#hm-settings/);
  assert.match(profile, /Messenger settings/);
});

test("theme styles for messaging polish", () => {
  const css = read("havkar-messenger-theme.css");
  assert.match(css, /hm-voice-speed/);
  assert.match(css, /hm-inchat-search/);
  assert.match(css, /hm-adv-search-panel/);
  assert.match(css, /data-hm-chat-bg/);
});
