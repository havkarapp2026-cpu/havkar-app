import assert from "node:assert/strict";
import fs from "node:fs";
import {
  extractRememberedFact,
  extractForgetRequest,
  memoryLooksSensitive,
  validateAttachment,
  inspectTxtBytes,
  inspectPdfBytes,
  assistantInstruction
} from "../supabase/functions/havkar-ai-assistant/policy.mjs";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const phrases = fs.readFileSync("havkar-ai-phrases.js", "utf8");
const migration = fs.readFileSync("supabase/migrations/20261217190000_ai_attachment_documents.sql", "utf8");
const bundled = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.bundled.ts", "utf8");

assert.equal(extractRememberedFact("به خاطر بسپار که من فارسی را ترجیح می‌دهم."), "من فارسی را ترجیح می‌دهم");
assert.equal(extractRememberedFact("Please remember that I prefer Persian replies."), "I prefer Persian replies");
assert.equal(extractRememberedFact("به خاطر بسپار که password=secret123"), "");
assert.equal(memoryLooksSensitive("my api key is sk-test-1234567890"), true);
assert.equal(extractForgetRequest("فراموش کن که من فارسی را ترجیح می‌دهم.").kind, "match");
assert.equal(extractForgetRequest("Please forget everything.").kind, "all");

const userId = "11111111-1111-1111-1111-111111111111";
const okPdf = validateAttachment({ path: userId + "/22222222-2222-2222-2222-222222222222.pdf" }, userId);
assert.equal(okPdf.ok, true);
const badOwner = validateAttachment({ path: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/22222222-2222-2222-2222-222222222222.pdf" }, userId);
assert.equal(badOwner.ok, false);

const txt = inspectTxtBytes(new TextEncoder().encode("HAVKAR FILE CODE 42"));
assert.equal(txt.ok, true);
assert.match(txt.text, /HAVKAR FILE CODE 42/);

const pdf = inspectPdfBytes(new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj\n"));
assert.equal(pdf.ok, true);

const instruction = assistantInstruction("English", "general");
assert.match(instruction, /do not have live web search/i);
assert.match(instruction, /general, business, translation, coding/i);
assert.doesNotMatch(instruction, /I searched the web/);

assert.match(page, /id="attachPanel"/);
assert.match(page, /\.attach-panel\[hidden\]\s*\{\s*display:\s*none\s*!important/);
assert.match(page, /id="pickPhoto"/);
assert.match(page, /id="pickPdf"/);
assert.match(page, /id="pickWord"/);
assert.match(page, /showUserAttachment/);
assert.match(page, /imageLightbox/);
assert.match(page, /Create two design options/);
assert.match(page, /min-height: 44px/);
assert.match(page, /attachmentMeta/);
assert.doesNotMatch(page, /id="pickImage"/);
assert.doesNotMatch(page, /id="openTools"/);

assert.match(edge, /applyChatMemory/);
assert.match(edge, /inspectAttachmentBytes/);
assert.match(edge, /memory_notice/);
assert.match(edge, /Saved to your HAVKAR AI memory/);
assert.match(edge, /Updated your HAVKAR AI memory/);
assert.match(edge, /blocked_sensitive/);
assert.match(edge, /memoriesConflict|action: "replaced"/);

assert.match(phrases, /Create two design options/);
assert.match(phrases, /PDF document/);
assert.match(phrases, /Word document/);
assert.match(migration, /application\/pdf/);
assert.match(migration, /text\/plain/);
assert.match(migration, /ai_attachments_insert_own/);
assert.match(migration, /jpg\|jpeg\|png\|webp\|pdf\|docx\|txt/);
const insertPolicyFix = fs.readFileSync(
  "supabase/migrations/20261217201000_ai_attachment_documents_insert_policy.sql",
  "utf8"
);
assert.match(insertPolicyFix, /ai_attachments_insert_own/);
assert.match(insertPolicyFix, /pdf\|docx\|txt/);
assert.match(migration, /record_ai_attachment_inspection/);
const inspectionFix = fs.readFileSync(
  "supabase/migrations/20261217202000_ai_attachment_inspection_docs.sql",
  "utf8"
);
assert.match(inspectionFix, /record_ai_attachment_inspection/);
assert.match(inspectionFix, /pdf\|docx\|txt/);
assert.match(bundled, /به خاطر بسپار/);
assert.match(bundled, /inspectAttachmentBytes|inspectDocxBytes|application\/pdf/);

console.log("HAVKAR_AI_FINAL_COMPLETE_TEST_OK");
