import assert from "node:assert/strict";
import fs from "node:fs";
import {
  assistantTextBlocks,
  listDirection,
  textDirection
} from "../havkar-ai-render.mjs";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const render = fs.readFileSync("havkar-ai-render.mjs", "utf8");
const phrases = fs.readFileSync("havkar-ai-phrases.js", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const payments = fs.readFileSync("lib/havkar-ai-payments.cjs", "utf8");

// 1) Photo frame independent of text bubble — no shared has-media green stretch.
assert.match(page, /chat-attachment\.media-frame/);
assert.match(page, /turn\.user\s*\{[^}]*flex-direction:\s*column/);
assert.match(page, /wrap\.classList\.add\("media-frame"\)/);
assert.match(page, /if \(turn\) turn\.appendChild\(wrap\)/);
assert.doesNotMatch(page, /\.bubble\.user\.has-media/);
assert.match(page, /Photo frame is independent of the text bubble/);

// 2) List direction / spacing / mixed Persian+Latin.
assert.equal(textDirection("سلام دنیا"), "rtl");
assert.equal(textDirection("Hello world"), "ltr");
assert.equal(textDirection("123 فقط"), "rtl");
assert.equal(listDirection(["یک", "دو", "سه"]), "rtl");
assert.equal(listDirection(["one", "two", "three"]), "ltr");
assert.equal(listDirection(["Hello", "سلام به همه", "عالم فارسی"]), "rtl");
assert.match(render, /export function listDirection/);
assert.match(render, /list\.dir = listDirection/);
assert.match(page, /unicode-bidi:\s*plaintext/);
assert.match(page, /list-style-position:\s*outside/);
assert.match(page, /\.bubble\.assistant li/);

const blocks = assistantTextBlocks("نکات:\n\n- اول\n- دوم با Latin\n\n1. one\n2. two");
assert.ok(blocks.some((block) => block.type === "ul" && block.items.length === 2));
assert.ok(blocks.some((block) => block.type === "ol" && block.items.length === 2));

// 3) Incomplete never presented as complete; Continue for safe older replies.
assert.match(page, /messageLooksIncomplete/);
assert.match(page, /canContinueIncomplete/);
assert.match(page, /incompleteHistoryIndex/);
assert.match(page, /buildContinuePayload|Do not repeat earlier content/);
assert.match(page, /Do not repeat earlier content/);
assert.match(page, /incompleteReply \? "incomplete" : "complete"/);
assert.match(phrases, /This incomplete reply can no longer be continued safely/);
assert.match(page, /addAssistantActions\([^)]*incompleteReply/);

// Spend caps / sales untouched.
assert.match(edge, /MAX_ASSISTANT_MESSAGE_CHARACTERS = 12000/);
assert.doesNotMatch(edge, /spendLimitMicros\s*=\s*[1-9]/);
assert.match(payments, /false|OFF|paused|disabled|enabled:\s*false/i);

console.log("HAVKAR_AI_PHOTO_LIST_CONTINUE_TEST_OK");
