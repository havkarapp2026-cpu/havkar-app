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

assert.match(chat, /hmChatAppearanceCritical/);
assert.match(chat, /HAVKAR_APPLY_CHAT_APPEARANCE/);
assert.match(chat, /font-size:14px !important/);
assert.match(chat, /font-size:18px !important/);
assert.match(chat, /font-size:24px !important/);
assert.match(chat, /font-size:30px !important/);
assert.match(chat, /"14px"/);
assert.match(chat, /"18px"/);
assert.match(chat, /"24px"/);
assert.match(chat, /"30px"/);
assert.match(chat, /hm-text-size-preview-bubble/);
assert.match(chat, /line-height:1\.35 !important/);
assert.doesNotMatch(chat, /14\.08px|18\.88px|21\.76px/);

assert.match(css, /html\[data-hm-text-size="sm"\] #chatMessages \.message-text/);
assert.match(css, /font-size:14px !important/);
assert.match(css, /font-size:18px !important/);
assert.match(css, /font-size:24px !important/);
assert.match(css, /font-size:30px !important/);
assert.match(css, /font-size:var\(--hm-chat-font-size, 18px\) !important/);
assert.match(css, /\.hm-text-size-preview-bubble/);
assert.doesNotMatch(css, /14\.08px|18\.88px|21\.76px/);

assert.match(js, /TEXT_SIZE_PX = \{ sm: "14px", md: "18px", lg: "24px", xl: "30px" \}/);
assert.match(js, /hm-text-size-preview-bubble/);

assert.match(sw, /havkar-sw-20261217-text-s/);
assert.match(chat, /hm-chat-text-sizes-dec17s/);

console.log("messages-chat-text-sizes.test.mjs ok");
