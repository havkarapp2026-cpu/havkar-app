import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const screens = read("havkar-messenger-screens.js");
const chat = read("chat.html");
const theme = read("havkar-messenger-theme.css");
const profile = read("profile.html");
const sw = read("sw.js");
const index = read("index.html");

assert.match(chat, /hm-tick/);
assert.match(chat, /hm-tick-pair/);
assert.match(chat, /hm-read-ring/);
assert.match(chat, /classList.add\("sent"\)/);
assert.match(chat, /receipt === "delivered"/);
assert.match(chat, /message\.read_at/);
assert.match(chat, /message\.delivered_at/);

assert.match(theme, /-webkit-line-clamp:3/);
assert.match(theme, /min-width:96px/);
assert.match(chat, /paintPeerAvatar/);
assert.match(chat, /overflow-wrap:break-word/);

assert.match(screens, /Application update/);
assert.match(screens, /New job application/);
assert.match(screens, /Welcome to HAVKAR!/);
assert.match(screens, /به‌روزرسانی درخواست کار/);
assert.match(screens, /درخواست کار جدید/);
assert.match(screens, /به HAVKAR خوش آمدید!/);
assert.match(screens, /localizeNotificationTitle: localizeNotificationTitle/);
assert.match(screens, /localizeNotificationBody: localizeNotificationBody/);
assert.match(screens, /Follow-up fixture unread body/);
assert.match(screens, /متن آزمایشی پیگیری خوانده‌نشده/);
assert.match(screens, /Follow-up fixture read body/);
assert.match(screens, /متن آزمایشی پیگیری خوانده‌شده/);
assert.match(screens, /Your application for job/);
assert.match(screens, /A candidate applied to job/);
assert.doesNotMatch(screens, /googleapis\.com\/language\/translate/);

assert.match(theme, /font-size:11px/);
assert.doesNotMatch(theme, /\.bottom-nav \.hm-nav-item span\{ font-size:9px; \}/);
assert.match(chat, /گفت‌وگو/);

assert.match(chat, /id="hmActionPeer"/);
assert.match(chat, /id="hmActionPeerName"/);
assert.match(chat, /id="hmActionPeerAvatar"/);
assert.match(chat, /peerName: reportPeerName/);
assert.match(chat, /peerName: peerLabel/);
assert.match(theme, /\.hm-action-peer/);

assert.match(chat, /data-hm-count-live="loading"/);
assert.match(chat, /در حال بارگذاری…/);
assert.doesNotMatch(chat, /id="messageCount"[\s\S]{0,80}data-i18n="zeroChats"/);
assert.match(chat, /setConversationCountLabel/);
assert.match(chat, /conversationsLoadedOnce/);
assert.match(chat, /!state.currentUser/);
assert.match(chat, /id="personalInboxCount" hidden/);
assert.match(chat, /id="marketInboxCount" hidden/);
assert.match(screens, /el\.id === "messageCount"/);
assert.match(index, /\.tile-unread\[hidden\]/);
assert.match(index, /\.tile-unread\{[\s\S]*background:#8A4B08/);
assert.match(index, /\.tile-unread\{[\s\S]*color:#FFFFFF/);
assert.doesNotMatch(index, /\.tile-unread\{[\s\S]*#f0c14a/);

assert.match(chat, /hmPushStatusCopy/);
assert.match(chat, /Inactive — not enabled yet/);
assert.match(profile, /Confirmation required/);
assert.doesNotMatch(profile, /const confirmToken =\s*target === ownerId/);

assert.match(sw, /havkar-sw-20261217-text-s/);
assert.match(chat, /hm-chat-text-sizes-dec17s/);
assert.equal((index.match(/class="menu-item"/g) || []).length, 12);
assert.match(chat, /notesToSelf/);
assert.match(index, /href="wallet.html"/);
assert.match(index, /href="delivery.html"/);

console.log("messages-polish-gaps.test.mjs ok");
