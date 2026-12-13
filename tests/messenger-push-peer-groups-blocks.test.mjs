/**
 * Push peer discovery: groups/channels + block/mute filters + call gate.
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

const migration = read(
  "supabase/migrations/20261213_messenger_push_peer_tokens_groups_blocks.sql"
);
const notify = read("lib/havkar-chat-notify-api.cjs");
const e2ee = read("havkar-messenger-e2ee.js");
const callsAdapter = read("lib/messenger-calls-adapter.cjs");

test("migration expands peer tokens for groups and filters block/mute", () => {
  assert.doesNotMatch(migration, /^\s*DROP\s+TABLE\b/im);
  assert.match(migration, /user_id uuid/);
  assert.match(migration, /conversation_participants/);
  assert.match(migration, /user_blocks/);
  assert.match(migration, /muted_until/);
  assert.match(migration, /LIMIT 100/);
});

test("notify API fans out to peer_ids and skips group call rings", () => {
  assert.match(notify, /loadPeerTokensAdmin/);
  assert.match(notify, /filterTokensByPeerPrefs/);
  assert.match(notify, /peer_ids/);
  assert.match(notify, /group_calls_deferred/);
  assert.match(notify, /no_eligible_peers/);
  assert.match(notify, /prefs_or_no_tokens/);
  assert.match(notify, /blocked/);
  assert.match(notify, /muted_until/);
});

test("exported helpers classify groupish and prefer native over web", () => {
  const api = require("../lib/havkar-chat-notify-api.cjs");
  assert.equal(api._test.conversationIsGroupish({ is_group: true }), true);
  assert.equal(api._test.conversationIsGroupish({ kind: "channel" }), true);
  assert.equal(api._test.conversationIsGroupish({ kind: "community_announce" }), true);
  assert.equal(api._test.conversationIsGroupish({ kind: "dm" }), false);
  assert.deepEqual(api._test.uniqueUuidList(["a", "a", "", "b"]), ["a", "b"]);
  const preferred = api._test.preferNativeOverWeb([
    { platform: "web", endpoint: "https://x", p256dh: "1", auth_secret: "2" },
    { platform: "android", fcm_token: "tok" }
  ]);
  assert.equal(preferred.skipped_web, 1);
  assert.equal(preferred.tokens.length, 1);
});

test("E2EE and group calls stay gated off (no public enable)", () => {
  assert.match(e2ee, /PUBLIC_ENABLED\s*=\s*false/);
  assert.match(callsAdapter, /group_calls_deferred/);
  assert.match(notify, /e2ee_public_enabled:\s*false/);
  assert.match(notify, /callkit_pushkit_ready:\s*false/);
});
