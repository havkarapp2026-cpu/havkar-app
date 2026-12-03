/**
 * Messenger phase one — proven access-control regressions.
 * Does not claim voice/video is live.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const migration = read(
  "supabase/migrations/20261203_messenger_phase_one_access_control.sql"
);
const chat = read("chat.html");
const calls = read("calls.html");

test("migration enforces membership + blocks + abuse report RPC", () => {
  assert.match(migration, /havkar_report_messenger_conversation/);
  assert.match(migration, /messenger_abuse_reports/);
  assert.match(migration, /blocked_by_user/);
  assert.match(migration, /havkar_is_conversation_member\(p_conversation_id\)/);
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.havkar_is_conversation_member\(uuid\) TO anon, authenticated, service_role/
  );
  assert.match(
    migration,
    /REVOKE INSERT, DELETE ON TABLE public\.messages FROM PUBLIC, anon, authenticated/
  );
  assert.match(migration, /marketplace_media_select_chat/);
  assert.match(migration, /marketplace_media_insert_own/);
  assert.match(
    migration,
    /havkar_is_conversation_member\(\(\(storage\.foldername\(name\)\)\[3\]\)::uuid\)/
  );
  assert.doesNotMatch(migration, /HAVKAR_TURN_/);
  assert.doesNotMatch(migration, /turn_configured\s*=\s*true/);
});

test("chat uses abuse RPC and conversation-scoped media path", () => {
  assert.match(chat, /havkar_report_messenger_conversation/);
  assert.doesNotMatch(
    chat,
    /type:\s*["']moderation_report["']/
  );
  assert.match(
    chat,
    /"\/chat\/"\s*\+\s*String\(state\.currentConversationId\)/
  );
  assert.match(chat, /blocked_by_user/);
  assert.match(chat, /openMessengerCallGate/);
  assert.match(chat, /HAVKAR_TURN_/);
  const script =
    chat.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/)?.[1] || "";
  assert.doesNotThrow(() => new Function(script));
});

test("calls page stays honest / blocked without TURN fiction", () => {
  assert.match(calls, /BLOCKED/);
  assert.match(calls, /infrastructure not armed|awaiting Owner authorization/);
  assert.match(calls, /disabled/);
  assert.doesNotMatch(calls, /RTCPeerConnection/);
});
