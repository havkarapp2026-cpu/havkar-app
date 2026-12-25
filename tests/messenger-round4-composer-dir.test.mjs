/**
 * Messenger Round-4: composer send/mic visibility + per-text direction.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const chat = fs.readFileSync("chat.html", "utf8");
const theme = fs.readFileSync("havkar-messenger-theme.css", "utf8");
const smart = fs.readFileSync("havkar-smart-translate.js", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");

test("tip marker is hm-wa-20261213s", () => {
  assert.match(chat, /hm-wa-20261213s/);
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
  assert.doesNotMatch(chat, /hm-wa-20261211w/);
});

test("composer keeps translation and hides share by real ids; no vw min-width trap", () => {
  assert.match(chat, /#translateSettingsButton/);
  assert.match(chat, /#shareContentButton/);
  assert.match(chat, /#translateSettingsButton,\s*#translationSettingsButton\{\s*display:inline-flex !important;/);
  assert.doesNotMatch(chat, /min-width:\s*42vw/);
  assert.doesNotMatch(chat, /min-width:\s*48vw/);
  assert.match(chat, /min-width:\s*0\s*!important/);
  assert.match(theme, /#translateSettingsButton/);
  assert.match(theme, /flex-shrink:\s*0\s*!important/);
});

test("body.messenger-theme does not force RTL for all languages", () => {
  assert.doesNotMatch(
    theme,
    /html\[lang="fa"\] body\.messenger-theme,\s*body\.messenger-theme\{\s*direction:rtl/
  );
  assert.match(theme, /html\[dir="ltr"\] body\.messenger-theme/);
  assert.match(theme, /direction:ltr/);
});

test("composer textarea has dir=auto and viewport binder", () => {
  assert.match(chat, /id="messageInput"[\s\S]*?dir="auto"/);
  assert.match(chat, /function hmBindComposerViewport/);
  assert.match(chat, /visualViewport/);
  assert.match(chat, /--hm-app-height/);
});

test("hmTextDir / hmUiChromeDir cover fa ar it en ku", () => {
  const start = chat.indexOf("function hmUiChromeDir(");
  const end = chat.indexOf("function hmApplyTextDir(");
  assert.ok(start > 0 && end > start);
  const src =
    "function hmNormalizeLang(code){var r=String(code||'').toLowerCase();" +
    "if(r.indexOf('fa')===0)return 'fa';if(r.indexOf('it')===0)return 'it';" +
    "if(r.indexOf('en')===0)return 'en';if(r.indexOf('ar')===0)return 'ar';" +
    "if(r.indexOf('ckb')===0)return 'ckb';if(r==='ku'||r.indexOf('kmr')===0)return 'ku';" +
    "return r.slice(0,2);}\n" +
    chat.slice(start, end);
  const ctx = {};
  vm.runInNewContext(src, ctx);
  assert.equal(ctx.hmUiChromeDir("it"), "ltr");
  assert.equal(ctx.hmUiChromeDir("en"), "ltr");
  assert.equal(ctx.hmUiChromeDir("fa"), "rtl");
  assert.equal(ctx.hmUiChromeDir("ar"), "rtl");
  assert.equal(ctx.hmTextDir("it", "Come stai?"), "ltr");
  assert.equal(ctx.hmTextDir("fa", "سلام؟"), "rtl");
  assert.equal(ctx.hmTextDir("ku", "Silav"), "ltr");
  assert.equal(ctx.hmTextDir("", "سلێمانی"), "rtl");
});

test("smart-translate compact block sets dir on body", () => {
  assert.match(smart, /body\.setAttribute\("dir"/);
  assert.match(smart, /hmTextDir/);
});

test("round-3 translate ensure path still present", () => {
  assert.match(chat, /hmEnsureIncomingTranslations/);
  assert.match(chat, /hmSyncTranslationTargetToUiLang/);
  assert.match(chat, /havkar_chat_translation_v3/);
  assert.match(chat, /hmViewerTranslateLang/);
});
