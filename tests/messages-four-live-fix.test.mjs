import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const chat = read("chat.html");
const js = read("havkar-messenger-messaging.js");
const api = read("api/translate.js");
const sw = read("sw.js");
const index = read("index.html");

assert.match(chat, /hmChatAppearanceCritical/);
assert.match(chat, /HAVKAR_APPLY_CHAT_APPEARANCE/);
assert.match(chat, /conversation\.kind === "notes"/);
assert.match(chat, /data-inbox-kind/);
assert.match(chat, /After the first successful load, inbox tab switches/);
assert.doesNotMatch(
  chat,
  /state\.conversationsEnrichPending \|\|\s*state\.loadingConversations \|\|\s*!state\.conversationsLoadedOnce/
);
assert.match(chat, /hasStableListShell|conversationsLoadedOnce[\s\S]*\.empty-state/);
assert.match(js, /applySavedChatAppearance: applySavedChatAppearance/);
assert.match(js, /sizeSel\.addEventListener\("input"/);
assert.match(api, /authProject \|\| ""\) === "staging"/);
assert.match(api, /keglioewbkgdabsizvys\.supabase\.co/);
assert.match(sw, /havkar-sw-20261217-text-s/);
assert.match(chat, /hm-chat-text-sizes-dec17s/);
assert.match(index, /chat\.html\?v=hm-chat-text-sizes-dec17s/);
assert.match(chat, /گفت‌وگوهای شخصی/);
assert.match(chat, /گفت‌وگوهای بازار/);

console.log("messages-four-live-fix.test.mjs ok");
