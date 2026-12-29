import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("social migration defines contacts/groups/stories/location with RLS helpers", () => {
  const sql = read(
    "supabase/migrations/20261212_messenger_social_contacts_groups_stories_location.sql"
  );
  assert.match(sql, /messenger_user_phones/);
  assert.match(sql, /messenger_contacts/);
  assert.match(sql, /messenger_invite_tokens/);
  assert.match(sql, /messenger_communities/);
  assert.match(sql, /messenger_polls/);
  assert.match(sql, /messenger_stories/);
  assert.match(sql, /messenger_story_archive/);
  assert.match(sql, /messenger_live_locations/);
  assert.match(sql, /havkar_create_group_chat/);
  assert.match(sql, /havkar_create_invite_token/);
  assert.match(sql, /havkar_revoke_invite_token/);
  assert.match(sql, /havkar_publish_story/);
  assert.match(sql, /havkar_stop_live_location/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /messenger-social/);
  assert.doesNotMatch(sql, /DROP TABLE/i);
});

test("pgcrypto path fix + archive insert migrations exist", () => {
  assert.match(
    read(
      "supabase/migrations/20261212_messenger_social_invite_pgcrypto_path_fix.sql"
    ),
    /search_path TO 'public', 'extensions'/
  );
  assert.match(
    read(
      "supabase/migrations/20261212_messenger_social_archive_owner_insert.sql"
    ),
    /messenger_story_archive_owner_insert/
  );
});

test("social client + i18n cover New Group/Contact/Community in all langs", () => {
  const i18n = read("havkar-messenger-social-i18n.js");
  const js = read("havkar-messenger-social.js");
  for (const lang of [
    "en",
    "fa",
    "it",
    "ar",
    "ckb",
    "kmr",
    "de",
    "fr",
    "es",
    "pt",
    "nl",
    "pl",
    "sv",
    "id",
    "zh",
    "ja",
    "ko",
    "hi",
    "ru",
    "tr",
    "ur"
  ]) {
    assert.match(i18n, new RegExp(lang + "\\s*:\\s*\\{"));
  }
  assert.match(i18n, /newGroup:/);
  assert.match(i18n, /newContact:/);
  assert.match(i18n, /newCommunity:/);
  assert.match(js, /HAVKAR_MESSENGER_SOCIAL/);
  assert.match(js, /openNewGroup/);
  assert.match(js, /openNewCommunity/);
  assert.match(js, /havkar_create_invite_token|createInvite/);
  assert.match(js, /havkar_stop_live_location|stopLiveLocationSession/);
  assert.match(js, /openStoriesPanel/);
  assert.doesNotMatch(js, /data-open-call-shell=\"group\"/);
});

test("chat.html loads social modules without rewriting tip marker wholesale", () => {
  const chat = read("chat.html");
  assert.match(chat, /havkar-messenger-social-i18n\.js/);
  assert.match(chat, /havkar-messenger-social\.js/);
  assert.match(chat, /hm-wa-20261213r/);
});

test("messenger-social Production publishable default matches the Production key", () => {
  const api = read("lib/havkar-messenger-social-api.cjs");
  const calls = read("lib/havkar-messenger-calls-api.cjs");
  function productionDefault(source) {
    const from = source.indexOf("gispovnciifgikvgpzck");
    assert.notEqual(from, -1);
    const match = source.slice(from).match(/sb_publishable_[A-Za-z0-9_]+/);
    return match ? match[0] : "";
  }
  assert.equal(Boolean(productionDefault(api)), true);
  assert.equal(productionDefault(api) === productionDefault(calls), true);
  assert.equal(api.includes("MyjevwYg"), false);
});

test("API route + vercel rewrite for messenger-social", () => {
  const api = read("lib/havkar-messenger-social-api.cjs");
  const vercel = read("vercel.json");
  const checkout = read("api/create-event-checkout.js");
  assert.match(api, /handleMessengerSocial|handler/);
  assert.match(api, /expire_stories|messenger_social_expire_stories/);
  assert.match(api, /auth_or_cron_required|cronAuthorized/);
  assert.match(api, /requireAuthUser/);
  assert.match(vercel, /\/api\/messenger-social/);
  assert.match(checkout, /isMessengerSocialRequest/);
  assert.match(checkout, /havkar-messenger-social-api/);
});

test("client expire_stories sends Authorization bearer", () => {
  const js = read("havkar-messenger-social.js");
  assert.match(js, /messenger_social_expire_stories/);
  assert.match(js, /Authorization:\s*["']Bearer\s*["']\s*\+\s*tok/);
});

test("story publish sends the chosen audience and saves lifetime prefs", () => {
  const js = read("havkar-messenger-social.js");
  const i18n = read("havkar-messenger-social-i18n.js");
  assert.match(js, /data-aud="close"/);
  assert.match(js, /p_audience: audience/);
  assert.match(js, /messenger_story_prefs/);
  assert.doesNotMatch(js, /p_audience: "contacts"/);
  assert.match(i18n, /storyAudienceContacts/);
  assert.match(i18n, /storyAudienceClose/);
  assert.match(i18n, /Bara kontakter/);
  assert.match(i18n, /فقط مخاطبان/);
});
