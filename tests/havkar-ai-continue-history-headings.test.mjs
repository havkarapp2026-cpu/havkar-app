import assert from "node:assert/strict";
import fs from "node:fs";
import { assistantTextBlocks } from "../havkar-ai-render.mjs";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const render = fs.readFileSync("havkar-ai-render.mjs", "utf8");
const phrases = fs.readFileSync("havkar-ai-phrases.js", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const payments = fs.readFileSync("lib/havkar-ai-payments.cjs", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261217230000_ai_messages_incomplete_status.sql",
  "utf8"
);

// Continue must pass original request, incomplete text, stop point, owned attachment.
assert.match(page, /function buildContinuePayload/);
assert.match(page, /Original user request/);
assert.match(page, /Resume after this stop point only/);
assert.match(page, /ownedAttachmentPath/);
assert.match(page, /silentContinue:\s*true/);
assert.match(page, /reuse\.attachmentPath/);
assert.match(page, /Do not re-ask for the original request or the attached document/);
assert.match(page, /Keep the end \(stop point\)/);
assert.doesNotMatch(page, /const CONTINUE_PROMPT/);
assert.match(page, /reuse && reuse\.silentContinue/);

// Server history status mapping — incomplete must not hit CHECK as raw "incomplete" only path.
assert.match(page, /function statusForDatabase/);
assert.match(page, /function statusFromDatabase/);
assert.match(page, /status === "incomplete"\) return "interrupted"/);
assert.match(page, /statusForDatabase\(message\.status\)/);
assert.match(page, /statusFromDatabase\(item\.status\)/);
assert.match(migration, /'incomplete'/);

// Continue button label follows selected language.
assert.match(page, /labeledAction\("Continue"\)/);
assert.match(page, /data-action-label/);
assert.match(phrases, /"Continue"\s*:\s*\{/);
assert.match(phrases, /fa:\s*"ادامه"/);
assert.match(phrases, /ckb:\s*"بەردەوامبە"/);
assert.match(phrases, /zh:\s*"继续"/);
assert.match(page, /data-i18n-label", "This reply was cut short and is not complete\./);

// Heading markers #### must not remain visible.
assert.match(render, /#\{1,6\}/);
const headings = assistantTextBlocks("#### Section Title\n\nBody text\n\n##### Deeper");
assert.ok(headings.some((block) => block.type === "heading" && block.text === "Section Title" && block.level === 4));
assert.ok(headings.some((block) => block.type === "heading" && block.text === "Deeper" && block.level === 5));
assert.ok(!headings.some((block) => block.type === "p" && /####/.test(block.text)));
assert.match(page, /\.bubble\.assistant h6/);

// Prior healthy constraints untouched.
assert.match(edge, /MAX_ASSISTANT_MESSAGE_CHARACTERS = 12000/);
assert.doesNotMatch(edge, /spendLimitMicros\s*=\s*[1-9]/);
assert.match(payments, /false|OFF|paused|disabled|enabled:\s*false/i);

console.log("HAVKAR_AI_CONTINUE_HISTORY_HEADINGS_TEST_OK");
