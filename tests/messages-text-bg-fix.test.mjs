import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const chat = read("chat.html");
const css = read("havkar-messenger-theme.css");
const js = read("havkar-messenger-messaging.js");
const sw = read("sw.js");

assert.match(css, /#chatMessages\{[\s\S]{0,220}!important/);
assert.match(css, /html\[data-hm-chat-bg="mint"\] #chatMessages/);
assert.match(css, /html\[data-hm-chat-bg="soft"\] #chatMessages/);
assert.match(css, /html\[data-hm-theme="light"\]\[data-hm-chat-bg="mint"\] #chatMessages/);
assert.match(css, /html\[data-hm-theme="light"\]\[data-hm-chat-bg="soft"\] #chatMessages/);
assert.match(css, /data-hm-chat-bg="mint"[\s\S]{0,280}!important/);
assert.match(css, /data-hm-chat-bg="soft"[\s\S]{0,280}!important/);
assert.match(css, /html\[data-hm-text-size="sm"\] #chatMessages \.message-text/);
assert.match(css, /html\[data-hm-text-size="lg"\] #chatMessages \.message,/);
assert.match(css, /font-size:18\.88px !important/);
assert.match(css, /font-size:var\(--hm-chat-font-size, 16px\) !important/);
assert.match(css, /#57d48d/);
assert.match(css, /#e2d3bb/);
assert.match(css, /#1f9a5c/);
assert.match(css, /#2b3344/);
assert.match(css, /text-size-adjust:100%/);

assert.match(js, /applySavedChatAppearance/);
assert.match(js, /document\.body\.setAttribute\("data-hm-chat-bg"/);
assert.match(js, /paintChatBackground/);
assert.match(js, /paintChatTextSize/);
assert.match(js, /button\[data-hm-text-size\]/);
assert.match(chat, /havkar_messenger_settings_v1/);
assert.match(chat, /data-hm-text-size/);
assert.match(chat, /data-hm-chat-bg/);
assert.match(chat, /--hm-chat-font-size/);
assert.match(chat, /گفت‌وگوهای شخصی/);
assert.match(chat, /گفت‌وگوهای بازار/);

assert.match(chat, /hm-tick/);
assert.match(chat, /hmActionReasonKind/);
assert.match(chat, /formatMessagePreviewText/);
assert.match(sw, /havkar-sw-20261216-text-bg-o/);
assert.match(chat, /hm-messages-text-bg-live-dec16o/);

console.log("messages-text-bg-fix.test.mjs ok");
