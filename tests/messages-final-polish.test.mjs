import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const screens = read("havkar-messenger-screens.js");
const chat = read("chat.html");
const auth = read("havkar-messenger-auth-bridge.js");
const index = read("index.html");
const theme = read("havkar-messenger-theme.css");
const welcome = read("messenger-welcome.html");
const ownerEntry = read("messenger-owner-entry.html");
const previewLogin = read("messenger-preview-login.html");
const sw = read("sw.js");
const calls = read("calls.html");
const migration = read("supabase/migrations/20261216_messages_block_confirm_rpc.sql");
const profile = read("profile.html");

assert.match(index, /\.tile-unread\{[\s\S]*background:#8A4B08/);
assert.match(index, /\.tile-unread\{[\s\S]*color:#FFFFFF/);
assert.doesNotMatch(index, /\.tile-unread\{[\s\S]*#f0c14a/);
assert.doesNotMatch(index, /\.tile-unread\{[\s\S]*background:linear-gradient\(180deg,#f0c14a,#c9a227\)/);
assert.match(theme, /\.inbox-tab \.count\{[\s\S]*#8A4B08/);
assert.match(theme, /\.hm-cat-unread\{[\s\S]*#8A4B08/);
assert.match(chat, /\.unread\{[\s\S]*#8A4B08/);
assert.match(chat, /\.unread\{[\s\S]*color:#FFFFFF/);
assert.doesNotMatch(chat, /\.unread\{[\s\S]*#f0c14a/);
assert.match(chat, /hm-read-ring/);
assert.match(chat, /#12b832/);

assert.match(screens, /restoreSettingsScroll/);
assert.match(screens, /hmPrivacyScreen/);
assert.match(screens, /saveSettingsScroll/);
assert.match(chat, /hmMessagesStepBack/);

assert.match(welcome, /hasStoredMessengerSession/);
assert.match(welcome, /https:\/\/havkar\.online\/chat\.html/);
assert.match(welcome, /https:\/\/havkar\.online\/login\.html/);
assert.match(welcome, /havkar_db=staging/);
assert.doesNotMatch(welcome, /signOut/);
assert.match(auth, /hasStoredMessengerSession/);
assert.match(auth, /officialMessengerChatUrl/);
assert.match(ownerEntry, /hasStoredMessengerSession/);
assert.match(ownerEntry, /officialMessengerChatUrl/);
assert.match(previewLogin, /hasStoredMessengerSession/);
assert.match(previewLogin, /officialMessengerChatUrl/);
assert.match(auth, /bouncePublicPreviewPagesIfNeeded\(\)/);

assert.match(screens, /localizeNotificationBody/);
assert.match(screens, /Booking \{n\} is now \{status\}/);
assert.match(screens, /رزرو \{n\} اکنون \{status\} است/);
assert.match(screens, /बुकिंग \{n\} अब \{status\} है/);

assert.match(chat, /hmActionModal/);
assert.match(chat, /chatHeaderMenuButton/);
assert.ok(chat.indexOf('id="hmActionModal"') > chat.indexOf('id="conversationList"'));
assert.match(chat, /chatBlockUserButton/);
assert.match(theme, /z-index:12000/);
assert.match(chat, /havkar_block_user/);
assert.match(chat, /closeChat\(\)/);
assert.match(chat, /گزارش گفت‌وگو/);
assert.match(chat, /این فرد مسدود شود؟/);
assert.doesNotMatch(chat, /گزارش این گفت‌وگو به پشتیبانی هاوکار/);
assert.match(chat, /BLOCK OWNER:/);
assert.match(migration, /block_confirm_required/);
assert.match(migration, /BLOCK OWNER:/);
assert.match(profile, /havkar_block_user/);

assert.match(screens, /hmSetVibrate: s\.vibrate !== false/);
assert.match(screens, /loadPrivacyPrefsFromServer/);
assert.match(chat, /notesToSelf/);
assert.match(chat, /tickSvg|hm-tick/);
assert.match(chat, /autoTranslateToggle/);
assert.match(chat, /ensureMarketBanner/);
assert.match(calls, /chat\.html"/);
assert.doesNotMatch(calls, /panel=calls/);
assert.match(index, /href="wallet.html"/);
assert.match(index, /href="delivery.html"/);
assert.match(index, /data-havkar-tile="messenger"/);
assert.equal((index.match(/class="menu-item"/g) || []).length, 12);

assert.match(sw, /havkar-sw-20261217-text-s/);
assert.match(chat, /hm-chat-text-sizes-dec17s/);
assert.match(screens, /notifVibrate: "Notification vibration"/);

console.log("messages-final-polish.test.mjs ok");
