/**
 * Chat auto-translate recent-N + skip structured payloads (source inspection).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("chat limits auto-translate to recent incoming messages", () => {
  const chat = fs.readFileSync("chat.html", "utf8");
  assert.match(chat, /AUTO_RECENT_LIMIT|recentLimit/);
  assert.match(chat, /bubbles\.length - recentLimit/);
  assert.match(chat, /autoTranslate:\s*allowAuto/);
  assert.match(chat, /HAVKAR_GET_TRANSLATE_TOKEN/);
  assert.match(chat, /getAccessToken:\s*hmTranslateAccessToken/);
  // Must not clear stored translation fields on mount anymore.
  assert.doesNotMatch(
    chat,
    /translated_text:\s*""\s*,\s*\n\s*translation_target_lang:\s*null/
  );
});

test("smart translate skips structured payloads and supports batch/in-flight", () => {
  const src = fs.readFileSync("havkar-smart-translate.js", "utf8");
  assert.match(src, /shouldSkipClientText/);
  assert.match(src, /\[havkar-call\]/);
  assert.match(src, /\[havkar-media\]/);
  assert.match(src, /inFlight/);
  assert.match(src, /translateTextsBatch/);
  assert.match(src, /Authorization/);
  assert.match(src, /AUTO_RECENT_LIMIT/);
});
