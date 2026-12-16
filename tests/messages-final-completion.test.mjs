import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const chat = read("chat.html");
const login = read("login.html");
const i18n = read("havkar-i18n.js");
const screens = read("havkar-messenger-screens.js");
const sw = read("sw.js");
const notify = read("lib/havkar-chat-notify-api.cjs");
const index = read("index.html");
const translate = read("api/translate.js");

assert.match(chat, /hm-messages-final-complete-dec16q/);
assert.match(sw, /havkar-sw-20261216-final-q/);
assert.match(index, /owner-logo-final-20261215\.png/);
assert.match(chat, /owner-logo-final-20261215\.png/);
assert.equal(fs.existsSync(path.join(root, "assets/messages/owner-logo-final-20261215.png")), true);

assert.match(chat, /id="chatPerson"[^>]*data-i18n-ignore/);
assert.match(chat, /name.className =\s*"name notranslate"/);
assert.match(i18n, /\.chat-item \.name/);
assert.match(i18n, /#chatPerson/);
assert.match(screens, /hm-person-meta"><strong class="notranslate"/);
assert.match(chat, /id="hmActionPeerName"[^>]*data-i18n-ignore/);

assert.match(chat, /hk-chat-auto-body/);
assert.match(chat, /hmChatAppearanceCritical/);
assert.match(chat, /HAVKAR_APPLY_CHAT_APPEARANCE/);

assert.doesNotMatch(login, /Home \(not Messenger\)/);
assert.match(login, /accountContinueMessenger[^>]*hidden/);
assert.match(login, /signedInPublicDestination/);
assert.match(login, /index\.html/);

assert.match(chat, /hmPushDisableBtn/);
assert.match(chat, /disableHavkarPushThisDevice/);
assert.match(chat, /subscription\.unsubscribe/);
assert.match(chat, /action=unregister/);
assert.match(chat, /probeHavkarPushState/);
assert.match(notify, /device_registered/);
assert.match(notify, /action === "unregister"/);

assert.match(chat, /hm-group-channel-notif/);
assert.match(chat, /label:has\(#hmSetGroupNotif\)/);
assert.match(screens, /showTestSessions/);
assert.match(sw, /persistVibratePref/);
assert.match(sw, /readVibratePref/);
assert.match(sw, /silent = true/);

assert.match(translate, /authProject \|\| ""\) === "staging"/);
assert.match(translate, /mayCallGoogle/);
assert.match(chat, /گفت‌وگوهای شخصی/);
assert.match(chat, /گفت‌وگوهای بازار/);
assert.match(chat, /hm-tick/);
assert.doesNotMatch(chat, /id="hmMicButton"[^>]*style="display:\s*inline/);

console.log("messages-final-completion.test.mjs ok");
