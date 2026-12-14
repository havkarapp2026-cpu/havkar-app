/**
 * Final2 non-call lane: kmr LTR (dir_kmr defect) + sessions / community / PDF hooks.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("kmr is LTR in messenger dir helpers and global filters", () => {
  const screens = read("havkar-messenger-screens.js");
  const filters = read("havkar-global-filters.js");
  const chat = read("chat.html");
  const audit = read("scripts/messenger-interior-design-audit.mjs");

  assert.match(screens, /function hmDirForLang\(code\)/);
  assert.doesNotMatch(
    screens.slice(screens.indexOf("function hmDirForLang"), screens.indexOf("function hmDirForLang") + 280),
    /kmr/
  );
  assert.match(filters, /Kurmanji \(kmr\/ku Latin\) is LTR/);
  assert.doesNotMatch(
    filters.slice(filters.indexOf("function isRtlLang"), filters.indexOf("function isRtlLang") + 450),
    /lang === "kmr"/
  );
  assert.match(chat, /lang === "kmr"/);
  assert.match(chat, /setAttribute\("dir", "ltr"\)/);
  assert.match(audit, /Kurmanji \(kmr\) is Latin LTR/);
  assert.match(audit, /expectDir/);
});

test("privacy UI lists connected sessions and revoke controls", () => {
  const chat = read("chat.html");
  const screens = read("havkar-messenger-screens.js");
  const mig = read("supabase/migrations/20261213_messenger_auth_sessions_devices.sql");
  assert.match(chat, /id="hmSessionsList"/);
  assert.match(chat, /id="hmRevokeOtherSessions"/);
  assert.match(screens, /havkar_list_my_auth_sessions/);
  assert.match(screens, /havkar_revoke_my_auth_session/);
  assert.match(screens, /havkar_revoke_my_other_auth_sessions/);
  assert.match(screens, /refreshSessionsDevices/);
  assert.match(mig, /havkar_list_my_auth_sessions/);
  assert.match(mig, /cannot_revoke_current/);
});

test("community admin has member search and ownership pick", () => {
  const admin = read("havkar-messenger-community-admin.js");
  assert.match(admin, /hmCaMemberSearch/);
  assert.match(admin, /searchMembers/);
  assert.match(admin, /data-ca-pick-owner/);
  assert.match(admin, /from\("profiles"\)/);
  assert.match(admin, /havkar_transfer_community_ownership/);
});

test("PDF preview iframe and GIF pack path are wired", () => {
  const rich = read("havkar-messenger-rich.js");
  const messaging = read("havkar-messenger-messaging.js");
  const pack = read("assets/messenger-animated/pack.json");
  assert.match(rich, /data-hm-pdf-preview/);
  assert.match(messaging, /messenger-animated\/pack\.json/);
  assert.match(messaging, /hmGifUploadBtn/);
  assert.match(pack, /CC0-1\.0/);
  assert.match(pack, /pulse-leaf/);
});

test("tip marker is hm-wa-20261214e on screens + chat build id", () => {
  const screens = read("havkar-messenger-screens.js");
  const chat = read("chat.html");
  assert.match(screens, /CACHE_BUST = "hm-wa-20261214e"/);
  assert.match(chat, /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214e/);
});

test("story panel wires havkar_set_close_friend toggles", () => {
  const social = read("havkar-messenger-social.js");
  assert.match(social, /hmStoryManageClose/);
  assert.match(social, /havkar_set_close_friend/);
  assert.match(social, /is_close_friend/);
});
