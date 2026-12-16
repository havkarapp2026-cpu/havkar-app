import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const chat = read("chat.html");
const screens = read("havkar-messenger-screens.js");
const i18n = read("havkar-i18n.js");
const sw = read("sw.js");

assert.match(chat, /id="inboxSectionTitle" data-i18n-ignore translate="no"/);
assert.doesNotMatch(chat, /id="inboxSectionTitle" data-i18n="conversations"/);
assert.match(chat, /گفت‌وگوهای شخصی/);
assert.match(chat, /گفت‌وگوهای بازار/);
assert.match(chat, /personalConversationsTitle: "Personal conversations"/);
assert.match(chat, /marketConversationsTitle: "Market conversations"/);
assert.match(chat, /personalConversationsTitle: "Conversazioni personali"/);
assert.match(chat, /marketConversationsTitle: "Conversazioni mercato"/);
assert.match(chat, /personalConversationsTitle: "Personliga konversationer"/);
assert.match(chat, /marketConversationsTitle: "Marknadskonversationer"/);
assert.match(chat, /personalConversationsTitle: "گفتوگۆ کەسییەکان"/);
assert.match(chat, /marketConversationsTitle: "گفتوگۆکانی بازاڕ"/);
assert.match(chat, /personalConversationsTitle: "Axaftinên kesane"/);
assert.match(chat, /marketConversationsTitle: "Axaftinên bazarê"/);
assert.match(chat, /function hmInboxSectionTitleText\(/);
assert.match(chat, /title\.textContent = hmInboxSectionTitleText\(\)/);
assert.doesNotMatch(chat, /hmUiText\("marketInbox", "Market inbox"\)/);
assert.doesNotMatch(chat, /hmUiText\("personalInbox", "Personal inbox"\)/);

assert.match(screens, /el\.id === "inboxSectionTitle"/);
assert.match(screens, /personalConversationsTitle: "گفت‌وگوهای شخصی"/);
assert.match(screens, /marketConversationsTitle: "گفت‌وگوهای بازار"/);
assert.match(screens, /chromeText: function \(key, lang\)/);
assert.match(screens, /personalConversationsTitle: "Personal conversations"/);
assert.match(screens, /marketConversationsTitle: "Market conversations"/);

assert.match(i18n, /el\.id === "inboxSectionTitle"/);

assert.match(chat, /hm-tick/);
assert.match(chat, /formatMessagePreviewText/);
assert.match(chat, /hmActionReasonKind/);
assert.match(chat, /data-hm-text-size/);
assert.match(chat, /data-hm-chat-bg/);
assert.match(sw, /havkar-sw-20261216-inbox-title-n/);
assert.match(chat, /hm-messages-inbox-title-dec16n/);

console.log("messages-inbox-title-fix.test.mjs ok");
