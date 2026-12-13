import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const sql = fs.readFileSync(
  "supabase/migrations/20261213_messenger_community_close_story_final.sql",
  "utf8"
);
const chat = fs.readFileSync("chat.html", "utf8");
const social = fs.readFileSync("havkar-messenger-social.js", "utf8");

test("community + story final RPCs exist in migration", () => {
  assert.match(sql, /havkar_remove_community_member/);
  assert.match(sql, /havkar_transfer_community_ownership/);
  assert.match(sql, /havkar_delete_community/);
  assert.match(sql, /havkar_request_community_join/);
  assert.match(sql, /havkar_delete_messenger_story/);
  assert.match(sql, /havkar_react_messenger_story/);
  assert.match(sql, /is_close_friend/);
});

test("community admin script wired", () => {
  assert.match(chat, /havkar-messenger-community-admin\.js/);
  assert.match(social, /data-hm-community-admin/);
  assert.match(social, /havkar_react_messenger_story/);
});

test("tip marker hm-wa-20261213t", () => {
  assert.match(chat, /hm-wa-20261213t/);
});