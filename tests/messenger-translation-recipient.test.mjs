/**
 * Translation must use RECIPIENT viewer language, never show same-lang blocks,
 * and ignore sender-stored translations aimed at the wrong target.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const chat = fs.readFileSync("chat.html", "utf8");
const smart = fs.readFileSync("havkar-smart-translate.js", "utf8");
const api = fs.readFileSync("api/translate.js", "utf8");

function loadChatHelpers() {
  const start = chat.indexOf("function hmNormalizeLang(");
  const end = chat.indexOf("function applyHmChatChromeI18n(");
  assert.ok(start > 0 && end > start);
  const src =
    "var localStorage = { getItem: function(){ return 'it'; }, setItem: function(){} };\n" +
    "var document = { documentElement: { lang: 'it' } };\n" +
    "function hmUiLang(){ return 'it'; }\n" +
    chat.slice(start, end);
  const ctx = {};
  vm.runInNewContext(src, ctx);
  return ctx;
}

test("send path no longer stores sender auto-translation fields", () => {
  assert.match(chat, /Target language belongs to the RECIPIENT/);
  assert.doesNotMatch(
    chat,
    /rpcPayload\.p_translated_text\s*=\s*\n?\s*translatedText/
  );
});

test("same-language stored translation is not useful for viewer", () => {
  const h = loadChatHelpers();
  const msg = {
    message_text: "سلام اگاتا",
    translated_text: "سلام اگاتا",
    translation_target_lang: "fa",
    translation_source_lang: "fa"
  };
  assert.equal(h.hmUsefulStoredTranslation(msg, "it"), null);
  assert.equal(h.hmUsefulStoredTranslation(msg, "fa"), null);
});

test("wrong-target stored translation ignored for Italian viewer", () => {
  const h = loadChatHelpers();
  const msg = {
    message_text: "Hello Agata",
    translated_text: "سلام اگاتا",
    translation_target_lang: "fa",
    translation_source_lang: "en"
  };
  assert.equal(h.hmUsefulStoredTranslation(msg, "it"), null);
});

test("useful IT translation kept for Italian viewer", () => {
  const h = loadChatHelpers();
  const msg = {
    message_text: "سلام اگاتا",
    translated_text: "Ciao Agata",
    translation_target_lang: "it",
    translation_source_lang: "fa"
  };
  const useful = h.hmUsefulStoredTranslation(msg, "it");
  assert.ok(useful);
  assert.equal(useful.text, "Ciao Agata");
  assert.equal(useful.target, "it");
});

test("smart-translate skips same language and uses viewer target", () => {
  assert.match(smart, /Never translate into the same language/);
  assert.match(smart, /options\.targetLanguage/);
  assert.match(smart, /same-language-skip/);
  assert.match(smart, /autoTranslate/);
});

test("translate API short-circuits source===target", () => {
  assert.match(api, /sameLanguage:\s*true/);
  assert.match(api, /sourceLanguage === targetLanguage|sameLanguage/);
});

test("composer width and message spacing tightened", () => {
  assert.match(chat, /margin:\s*0 0 1px 0\s*!important/);
  /* Phone composer: input flexes; do not force vw min-width that shrinks the field. */
  assert.match(chat, /#messageInput\{[\s\S]*?min-width:\s*0/);
  assert.match(chat, /\.reaction-bar\{[\s\S]*?min-height:\s*0/);
});

test("Italian chrome strings present", () => {
  assert.match(chat, /Scrivi un messaggio…/);
  assert.match(chat, /Traduzione/);
  assert.match(chat, /Notifica nuovo messaggio/);
});
