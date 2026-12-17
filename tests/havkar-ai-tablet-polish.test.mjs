import assert from "node:assert/strict";
import fs from "node:fs";
import {
  documentContentSensitive,
  extractRememberedFact,
  memoryLooksSensitive,
  memoryPermissionGranted,
  rememberedFactIsVague
} from "../supabase/functions/havkar-ai-assistant/policy.mjs";
import { assistantTextBlocks as renderBlocks } from "../havkar-ai-render.mjs";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const bundled = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.bundled.ts", "utf8");
const phrases = fs.readFileSync("havkar-ai-phrases.js", "utf8");
const render = fs.readFileSync("havkar-ai-render.mjs", "utf8");

assert.equal(memoryLooksSensitive("password=secret123"), true);
assert.equal(documentContentSensitive("Please keep my bank statement total"), true);
assert.equal(documentContentSensitive("passport number ABC123"), true);
assert.equal(memoryPermissionGranted("yes, save this to memory"), true);
assert.equal(memoryPermissionGranted("بله، در حافظه ذخیره کن"), true);
assert.equal(rememberedFactIsVague("this document"), true);
assert.equal(extractRememberedFact("Remember that my preferred city is Rome."), "my preferred city is Rome");
assert.equal(extractRememberedFact("به خاطر بسپار که password=secret123"), "");
assert.ok(extractRememberedFact("Remember that my IBAN is DE89370400440532013000").includes("IBAN"));

const blocks = renderBlocks("Intro\n\n---\n\n## Title\n\n- one\n- two");
assert.ok(blocks.some((block) => block.type === "hr"));
assert.ok(blocks.some((block) => block.type === "heading"));
assert.ok(blocks.some((block) => block.type === "ul"));

assert.match(edge, /MAX_ASSISTANT_MESSAGE_CHARACTERS = 12000/);
assert.match(edge, /incomplete:\s*truncated/);
assert.match(edge, /needs_permission/);
assert.match(edge, /documentContentSensitive/);
assert.doesNotMatch(edge, /MAX_ASSISTANT_MESSAGE_CHARACTERS = 4000/);
assert.match(bundled, /needs_permission/);
assert.match(bundled, /bank\\s\*statement|bank statement/);
assert.match(bundled, /incomplete:\w/);
assert.match(bundled, /yes, save this to memory/);
assert.match(bundled, /truncated:\w/);

assert.match(page, /showMemoryNotice/);
assert.match(page, /setMemoryStatus\(""\)/);
assert.match(page, /continueIncompleteReply|Continue/);
assert.match(page, /incomplete-note/);
assert.match(page, /chat-file-icon/);
assert.match(page, /chat-attachment\.media-frame|media-frame/);
assert.match(page, /bubble\.user \.chat-file/);
assert.match(page, /width:\s*fit-content/);
assert.match(phrases, /Updated your HAVKAR AI memory/);
assert.match(phrases, /This reply was cut short and is not complete/);
assert.match(phrases, /Financial, banking, or identity details need your permission/);
assert.match(render, /isHorizontalRule|type: "hr"/);
assert.match(page, /dir = "auto"/);

// Spend caps and sales gates remain untouched.
const payments = fs.readFileSync("lib/havkar-ai-payments.cjs", "utf8");
assert.match(payments, /false|OFF|paused|disabled|enabled:\s*false/i);
assert.doesNotMatch(edge, /spendLimitMicros\s*=\s*[1-9]/);

console.log("HAVKAR_AI_TABLET_POLISH_TEST_OK");
