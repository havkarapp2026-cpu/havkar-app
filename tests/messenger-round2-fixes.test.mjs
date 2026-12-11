/**
 * Messenger Round-2: fa→it auto-translate, block fa→fa, dense spacing, i18n, tip marker.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const chat = fs.readFileSync("chat.html", "utf8");
const smart = fs.readFileSync("havkar-smart-translate.js", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");
const bridge = fs.readFileSync("havkar-messenger-auth-bridge.js", "utf8");

function loadChatHelpers(viewerLang) {
  const start = chat.indexOf("function hmNormalizeLang(");
  const end = chat.indexOf("function applyHmChatChromeI18n(");
  assert.ok(start > 0 && end > start);
  const lang = viewerLang || "it";
  const src =
    "var localStorage = { getItem: function(){ return '" +
    lang +
    "'; }, setItem: function(){} };\n" +
    "var document = { documentElement: { lang: '" +
    lang +
    "' } };\n" +
    "function hmUiLang(){ return '" +
    lang +
    "'; }\n" +
    chat.slice(start, end);
  const ctx = {};
  vm.runInNewContext(src, ctx);
  return ctx;
}

test("tip marker is hm-wa-20261211v", () => {
  assert.match(chat, /hm-wa-20261211v/);
  assert.match(bridge, /BUILD_DELIVERY = "hm-wa-20261211v"/);
  assert.match(sw, /havkar-sw-20261211v/);
  assert.doesNotMatch(chat, /hm-wa-20261211u/);
});

test("autoTranslate defaults ON for recipient device", () => {
  assert.match(chat, /autoTranslate:\s*true/);
  assert.match(chat, /havkar_chat_translation_v2/);
  assert.match(chat, /state\.autoTranslate !== false/);
});

test("personal message subtitle is localized not hard-coded Persian only", () => {
  assert.match(chat, /personalMessage:\s*"Messaggio personale"/);
  assert.match(chat, /hmUiText\(\s*"personalMessage"/);
  assert.doesNotMatch(
    chat,
    /subtitle\.textContent\s*=\s*[\s\S]{0,80}\? "پیام شخصی"/
  );
});

test("same-language and fa/fa stored translations blocked for all viewers", () => {
  const fa = loadChatHelpers("fa");
  const it = loadChatHelpers("it");
  const same = {
    message_text: "سلام اگاتا",
    translated_text: "سلام اگاتا",
    translation_target_lang: "fa",
    translation_source_lang: "fa"
  };
  const near = {
    message_text: "سلام اگاتا!",
    translated_text: "سلام اگاتا",
    translation_target_lang: "fa",
    translation_source_lang: "fa"
  };
  const paraphrasedFa = {
    message_text: "سلام اگاتا",
    translated_text: "درود اگاتا",
    translation_target_lang: null,
    translation_source_lang: null
  };
  assert.equal(fa.hmUsefulStoredTranslation(same, "fa"), null);
  assert.equal(it.hmUsefulStoredTranslation(same, "it"), null);
  assert.equal(fa.hmUsefulStoredTranslation(near, "fa"), null);
  assert.equal(fa.hmUsefulStoredTranslation(paraphrasedFa, "fa"), null);
});

test("useful fa→it stored translation kept for Italian viewer", () => {
  const h = loadChatHelpers("it");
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

test("smart-translate has compact auto path for chat", () => {
  assert.match(smart, /paintCompactChatTranslation/);
  assert.match(smart, /hk-chat-auto-translation/);
  assert.match(smart, /auto-pending/);
  assert.match(smart, /Vedi originale/);
  assert.match(smart, /Traduzione/);
});

test("WhatsApp-dense message spacing", () => {
  assert.match(chat, /\.message-row\{[\s\S]*?margin-bottom:\s*2px/);
  assert.match(chat, /\.chat-messages\{[\s\S]*?padding:\s*8px 10px 12px/);
  assert.match(chat, /\.reaction-bar\{[\s\S]*?display:\s*none/);
  assert.match(chat, /\.reaction-bar:not\(:empty\)\{[\s\S]*?display:\s*flex/);
});

test("bottom nav carries data-hm-i18n hooks", () => {
  assert.match(chat, /data-hm-i18n="chats"/);
  assert.match(chat, /data-hm-i18n="market"/);
  assert.match(chat, /data-hm-i18n="settings"/);
});
