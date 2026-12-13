import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");
const group = fs.readFileSync(path.join(root, "havkar-messenger-group-admin.js"), "utf8");
const sql = fs.readFileSync(
  path.join(root, "supabase/migrations/20261213_messenger_group_admin_remove_rename.sql"),
  "utf8"
);

test("progressive older-message loading exists", () => {
  assert.match(chat, /MESSAGE_PAGE_SIZE\s*=\s*80/);
  assert.match(chat, /function loadOlderMessages/);
  assert.match(chat, /messageOldestAt/);
  assert.match(chat, /hmLoadOlderBar/);
  assert.match(chat, /\.lt\(\s*"created_at"/);
  assert.match(chat, /prepend\s*=\s*false/);
  assert.match(chat, /insertBefore\(row,\s*box\.firstChild\)/);
  assert.match(chat, /edited_at,deleted_at/);
});

test("group admin UI and RPCs are real", () => {
  assert.match(chat, /havkar-messenger-group-admin\.js/);
  assert.match(group, /havkar_remove_conversation_member/);
  assert.match(group, /havkar_rename_conversation/);
  assert.match(group, /havkar_invite_conversation_member/);
  assert.match(group, /havkar_set_participant_role/);
  assert.match(group, /havkar_leave_conversation/);
  assert.match(group, /openGroupAdmin/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.havkar_remove_conversation_member/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.havkar_rename_conversation/);
});
