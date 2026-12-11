/**
 * Incident 2026-12-11: list showed last message + unread, but opening chat
 * crashed with "Unable to load messages" because appendMessage referenced
 * undeclared `shareRendered` on received rows.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const chat = fs.readFileSync("chat.html", "utf8");

test("appendMessage captures paintMessengerMessageText return as shareRendered", () => {
  const start = chat.indexOf("function appendMessage(");
  const end = chat.indexOf("function fillReactionPortal(", start);
  assert.ok(start > 0 && end > start, "appendMessage block found");
  const body = chat.slice(start, end);
  assert.match(
    body,
    /const shareRendered\s*=\s*\n\s*paintMessengerMessageText\s*\(/
  );
  assert.match(body, /if\s*\(\s*translated\s*&&\s*!shareRendered\s*\)/);
  assert.match(body, /!sent\s*&&\s*\n\s*!shareRendered\s*&&/);
});

test("send path does not throw away original when translation fails", () => {
  assert.match(chat, /Auto-translate must NEVER block saving the original/);
  assert.match(chat, /pendingClientMessageId/);
  assert.match(chat, /translationFailed[\s\S]{0,80}translatedText\s*=\s*\n?\s*null/);
});

test("composer CSS does not force fixed height on textarea for short phones", () => {
  const mobileBlock = chat.slice(
    chat.indexOf("@media(max-width:480px) and (max-height:700px)"),
    chat.indexOf("@media(prefers-reduced-motion:reduce)")
  );
  assert.match(mobileBlock, /\.message-input\s*\{[\s\S]*height:\s*auto/);
  assert.doesNotMatch(
    mobileBlock,
    /\.message-input,\s*\n\s*\.send-btn,\s*\n\s*\.translate-btn\s*\{\s*\n\s*height:\s*46px/
  );
});

test("incident marker and i18n helpers present", () => {
  assert.match(chat, /hm-wa-20261211t/);
  assert.match(chat, /function hmUiText\(/);
  assert.match(chat, /loadMessagesFailed/);
  assert.match(chat, /sendNotSavedRetry/);
});
