/**
 * Messenger Round-3: UI-lang translate bar, ensure incoming translate, dense CSS, fa→fa guards.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const chat = fs.readFileSync("chat.html", "utf8");
const smart = fs.readFileSync("havkar-smart-translate.js", "utf8");
const theme = fs.readFileSync("havkar-messenger-theme.css", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");

function loadHelpers(viewer) {
  const start = chat.indexOf("function hmNormalizeLang(");
  const end = chat.indexOf("function hmStripBadTranslationDom(");
  assert.ok(start > 0 && end > start);
  const src =
    "var localStorage={getItem:function(){return '" +
    viewer +
    "';},setItem:function(){}};\n" +
    "var document={documentElement:{lang:'" +
    viewer +
    "'}};\n" +
    "function hmUiLang(){return '" +
    viewer +
    "';}\n" +
    chat.slice(start, end);
  const ctx = {};
  vm.runInNewContext(src, ctx);
  return ctx;
}

test("tip marker is hm-wa-20261213r", () => {
  assert.match(chat, /hm-wa-20261213r/);
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
  assert.match(chat, /havkar-smart-translate\.js\?v=hm-wa-20261213r/);
  assert.doesNotMatch(chat, /hm-wa-20261211w/);
});

test("smart-translate loads in head before boot", () => {
  const headEnd = chat.indexOf("</head>");
  const smartPos = chat.indexOf("havkar-smart-translate.js");
  assert.ok(smartPos > 0 && smartPos < headEnd);
});

test("translation prefs keep helper and independent conversation target", () => {
  assert.match(chat, /havkar_chat_translation_v3/);
  assert.match(chat, /function hmSyncTranslationTargetToUiLang/);
  assert.match(chat, /hmUiLangDisplayName/);
  assert.match(chat, /autoTranslateBarOn/);
  assert.match(chat, /Traduzione automatica →/);
  assert.match(chat, /hmPersistConversationTranslationPrefs/);
  assert.match(chat, /hmViewerTranslateLang/);
});

test("ensure incoming translations after load + retry", () => {
  assert.match(chat, /function hmEnsureIncomingTranslations/);
  assert.match(chat, /hmEnsureIncomingTranslations\(\)/);
  assert.match(chat, /hmStripBadTranslationDom/);
});

test("stored EN translation does not count as useful for IT viewer", () => {
  const h = loadHelpers("it");
  const msg = {
    message_text: "سلام اگاتا",
    translated_text: "Hello Agata",
    translation_target_lang: "en",
    translation_source_lang: "fa"
  };
  assert.equal(h.hmUsefulStoredTranslation(msg, "it"), null);
});

test("fa→fa paraphrase blocked for FA viewer", () => {
  const h = loadHelpers("fa");
  const msg = {
    message_text: "سلام اگاتا",
    translated_text: "درود اگاتا",
    translation_target_lang: null,
    translation_source_lang: null
  };
  assert.equal(h.hmUsefulStoredTranslation(msg, "fa"), null);
});

test("useful fa→it kept", () => {
  const h = loadHelpers("it");
  const msg = {
    message_text: "سلام اگاتا",
    translated_text: "Ciao Agata",
    translation_target_lang: "it",
    translation_source_lang: "fa"
  };
  const useful = h.hmUsefulStoredTranslation(msg, "it");
  assert.ok(useful);
  assert.equal(useful.text, "Ciao Agata");
});

test("WhatsApp-dense spacing at tablet breakpoints", () => {
  assert.match(chat, /margin:\s*0 0 1px 0\s*!important/);
  assert.match(chat, /@media \(min-width:1024px\)/);
  assert.match(chat, /@media \(min-width:1200px\)/);
  assert.match(theme, /WhatsApp-dense overrides/);
  assert.match(smart, /hk-chat-auto-translation/);
});
