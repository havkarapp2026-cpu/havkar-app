/**
 * Messenger jump / speed / translation / presence / receipt contracts.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const chat = fs.readFileSync("chat.html", "utf8");
const session = fs.readFileSync("havkar-messenger-session.js", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261225_messenger_presence_receipts_translation.sql",
  "utf8"
);
const rich = fs.readFileSync("havkar-messenger-rich.js", "utf8");
const smart = fs.readFileSync("havkar-smart-translate.js", "utf8");
const stale = fs.readFileSync("supabase/migrations/20261225_messenger_presence_stale_7s.sql", "utf8");

test("jump-to-latest arrow exists and respects near-bottom hide", () => {
  assert.match(chat, /id="hmJumpLatest"/);
  assert.match(chat, /hmJumpLatestCount/);
  assert.match(session, /function isNearBottom/);
  assert.match(session, /jumpUnread/);
  assert.match(session, /inset-inline-end|renderJump/);
  assert.match(chat, /livePaint && stick/);
  assert.match(chat, /sessionJump && !prepend/);
  assert.match(chat, /window\.appendMessage = function \(message, scroll, prepend\)/);
});

test("text send is optimistic, durable, and idempotent", () => {
  assert.match(chat, /hmShowLocalPending/);
  assert.match(chat, /havkar_chat_outbox_v2|upsertOutbox/);
  assert.match(chat, /p_client_message_id/);
  assert.match(chat, /_local_sending/);
  assert.match(session, /havkar_chat_outbox_v2/);
  assert.match(chat, /flushChatOutbox/);
  assert.doesNotMatch(
    chat.slice(chat.indexOf("async function sendMessage"), chat.indexOf("async function sendMessage") + 1800),
    /input\.disabled\s*=\s*true/
  );
});

test("translation is per conversation and independent of UI language", () => {
  assert.match(chat, /hmViewerTranslateLang/);
  assert.match(chat, /target\.value = state\.translationTarget \|\| hmUiLang\(\)/);
  assert.match(chat, /hmTranslateIncomingMessageNow\(message, bubble\)/);
  const appendFn = chat.slice(chat.indexOf("function appendMessage("), chat.indexOf("function appendMessage(") + 9000);
  assert.ok(appendFn.indexOf("bubble.appendChild") < appendFn.indexOf("hmTranslateIncomingMessageNow(message, bubble)"));
  assert.ok(appendFn.indexOf("box.appendChild(row)") < appendFn.indexOf("hmTranslateIncomingMessageNow(message, bubble)"));
  assert.match(chat, /hmPersistConversationTranslationPrefs/);
  assert.match(chat, /id="hmWriteLangSelect"/);
  assert.match(chat, /id="hmAutoDetectSource"/);
  assert.match(chat, /id="hmUseContactLangTarget"/);
  assert.match(chat, /code:"hi"/);
  assert.match(chat, /code:"zh"/);
  assert.match(chat, /code:"ko"/);
  assert.match(migration, /messenger_conversation_prefs/);
  assert.match(chat, /sourceLanguage: state.autoDetectSource === false/);
  assert.match(smart, /opts.sourceLanguage \|\| "auto"/);
  assert.match(smart, /translateQueue.unshift\(job\)/);
  assert.match(smart, /opts.priority === true/);
  assert.match(stale, /interval '7 seconds'/);
  assert.match(chat, /"havkar-chat-" \+\s*String\(\s*conversationId\s*\)/);
  assert.doesNotMatch(chat, /"havkar-chat-" \+[\s\S]{0,80}Date\.now\(\)/);
});

test("presence heartbeat cannot be forged for another user", () => {
  assert.match(migration, /havkar_presence_heartbeat/);
  assert.match(migration, /user_id = auth\.uid\(\)/);
  assert.match(migration, /havkar_get_peer_presence/);
  assert.match(migration, /havkar_users_are_blocked/);
  assert.match(chat, /formatLastSeen/);
  assert.match(session, /STALE_MS/);
  assert.match(session, /keepalive:\s*true/);
  assert.match(session, /\/api\/messenger-presence/);
  assert.match(fs.readFileSync("vercel.json", "utf8"), /\/api\/messenger-presence/);
  assert.match(chat, /\[0, 180, 420, 760, 1200\]/);
  assert.match(session, /p_seq: nextHeartbeatSeq\(\)/);
  assert.match(session, /presenceClosing/);
  assert.match(session, /pagehide/);
  assert.match(session, /peerLooksOnline/);
  assert.match(session, /PRESENCE_POLL_MS = 1000/);
  assert.match(session, /HEARTBEAT_MS = 3000/);
  assert.match(session, /STALE_MS = 7000/);
  assert.match(chat, /Online display stays on durable heartbeat/);
  assert.match(session, /refreshPeerPresence/);
  assert.match(session, /req < presenceApplied/);
  assert.match(session, /staleOnlineAfterOffline/);
  assert.match(chat, /saved-message/);
  assert.match(chat, /presence-signal/);
  assert.match(chat, /hmBroadcastPresenceSignal\(true\)/);
  assert.match(chat, /realtime\/v1\/api\/broadcast\//);
  assert.match(chat, /keepalive: true/);
  assert.match(chat, /realtimeChannel\.untrack/);
  assert.match(chat, /Keep the chat socket open through unload/);
  assert.match(chat, /allowWhileSending/);
  assert.match(chat, /hmStartOpenThreadCatchUp/);
  assert.match(chat, /limit\(12\)/);
  assert.match(chat, /_local_preview_url/);
  assert.match(session, /prefsSaveChain/);
  assert.match(smart, /rate_limited/);
  const i18n = fs.readFileSync("havkar-i18n.js", "utf8");
  assert.match(i18n, /mergedUiGlossary/);
  assert.match(i18n, /ui21PackCache/);
});

test("read receipts require a viewed message id", () => {
  assert.match(migration, /havkar_mark_viewed_messages_read/);
  assert.match(chat, /hmMarkVisibleMessagesRead/);
  assert.match(chat, /mergeReceipt/);
  assert.match(session, /function mergeReceipt/);
});

test("opening a conversation flushes a send cancelled by refresh", () => {
  const openAt = chat.indexOf("hmRestorePendingForConversation(conversation.id);");
  const flushAt = chat.indexOf("await flushChatOutbox(conversation.id);", openAt);
  const catchUpAt = chat.indexOf("hmStartOpenThreadCatchUp(conversation.id);", openAt);
  assert.ok(openAt >= 0);
  assert.ok(flushAt > openAt);
  assert.ok(catchUpAt > flushAt);
  assert.match(chat, /const openId = onlyConversationId \|\| state\.currentConversationId;/);
  assert.match(chat, /if\(!openId\)\{\s*return;/);
});

test("chat keeps the local session when getUser is cancelled during navigation", () => {
  assert.match(chat, /hmChatDocumentLeaving/);
  assert.match(chat, /hmGetUserFailureIsTransient/);
  assert.match(chat, /pagehide/);
  assert.match(chat, /signOut\(\{ scope: "local" \}\)/);
});

test("images compress and load lazily without dropping voice notes", () => {
  assert.match(session, /compressImageFile/);
  assert.match(chat, /compressImageFile/);
  assert.match(rich, /img\.loading = "lazy"/);
  assert.match(rich, /havkar-voice-note/);
});
