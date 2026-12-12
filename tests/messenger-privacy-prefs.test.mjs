/**
 * Static guards for server-side messenger privacy prefs migration + UI hooks.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migration = fs.readFileSync(
  path.join(
    root,
    "supabase/migrations/20261212_messenger_privacy_prefs_server.sql"
  ),
  "utf8"
);
const screens = fs.readFileSync(
  path.join(root, "havkar-messenger-screens.js"),
  "utf8"
);
const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");

test("migration adds privacy columns", () => {
  assert.match(migration, /last_seen_visible boolean NOT NULL DEFAULT true/);
  assert.match(migration, /photo_visible boolean NOT NULL DEFAULT true/);
  assert.match(migration, /read_receipts_enabled boolean NOT NULL DEFAULT true/);
});

test("peer resolve redacts avatar and exposes last_seen_visible", () => {
  assert.match(migration, /last_seen_visible boolean/);
  assert.match(migration, /WHEN COALESCE\(np\.photo_visible, true\) THEN p\.avatar_url/);
});

test("mark-read skips peer aggregate when receipts disabled", () => {
  assert.match(migration, /read_receipts_disabled/);
  assert.match(migration, /receipts_on IS NOT TRUE/);
  const unreadFix = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261212_messenger_unread_clear_vs_receipts.sql"
    ),
    "utf8"
  );
  assert.match(unreadFix, /inbox_cleared/);
  assert.match(unreadFix, /havkar_conversation_unread_count/);
  assert.match(unreadFix, /scope', 'inbox_only'/);
  assert.match(chat, /havkar_conversation_unread_count/);
  assert.doesNotMatch(
    chat.slice(
      chat.indexOf("async function markMessagesRead"),
      chat.indexOf("async function prepareChatRealtimeAuth")
    ),
    /if\(!readReceiptsEnabledForMe\(\)\)\{\s*return;/
  );
});

test("UI syncs privacy to messenger_notify_prefs", () => {
  assert.match(screens, /HAVKAR_MESSENGER_PRIVACY/);
  assert.match(screens, /syncPrivacyPrefsToServer/);
  assert.match(screens, /hmPrivReadReceipts/);
  assert.match(chat, /hmPrivReadReceipts/);
  assert.match(chat, /peer_last_seen_visible/);
});
