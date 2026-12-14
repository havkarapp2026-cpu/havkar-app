/**
 * Per-user UI language must not collapse to Persian, and message translation
 * target must not rewrite havkar_language.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");
const screens = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");

test("hmUiLang keeps sv, kmr and ckb instead of forcing fa", () => {
  const fn = chat.slice(chat.indexOf("function hmUiLang()"), chat.indexOf("function hmUiChromeDir"));
  assert.match(fn, /indexOf\("sv"\) === 0\) return "sv"/);
  assert.match(fn, /indexOf\("kmr"\) === 0\) return "kmr"/);
  assert.match(fn, /indexOf\("ckb"\) === 0\) return "ckb"/);
  assert.match(fn, /return "en"/);
  assert.doesNotMatch(fn, /indexOf\("kmr"\) === 0\) return "ku"/);
});

test("translation target does not rewrite UI language", () => {
  const start = chat.indexOf("function changeTranslationTarget");
  const fn = chat.slice(start, start + 900);
  assert.match(fn, /havkar_translate_target/);
  assert.doesNotMatch(fn, /setItem\("havkar_language"/);
  assert.match(fn, /independent of UI language/);
});

test("dates follow hmDateLocale not any RTL dir", () => {
  assert.match(chat, /function hmDateLocale\(/);
  assert.match(chat, /sv: "sv-SE"/);
  assert.match(chat, /ckb: "ckb"/);
  assert.doesNotMatch(chat, /getAttribute\("dir"\) === "rtl"/);
});

test("call and chrome language use the signed-in user code", () => {
  assert.match(screens, /function callUiLang\(\) \{[\s\S]{0,220}return currentUiLang\(\)/);
  assert.match(screens, /sv: 1/);
  assert.match(screens, /Never replace the signed-in user's language with Persian/);
  assert.match(screens, /hmDirForLang\(callUiLang\(\)\)/);
  assert.match(screens, /data-hm-lang="sv"|Svenska/);
  assert.match(chat, /data-hm-lang="sv"/);
  assert.match(chat, /data-hm-lang="ckb"/);
  assert.match(chat, /data-hm-lang="kmr"/);
});
