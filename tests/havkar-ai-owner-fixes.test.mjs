import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { assistantTextBlocks, markdownInlineParts, renderAssistant } from "../havkar-ai-render.mjs";

const page = fs.readFileSync("havkar-ai.html", "utf8");
const phrases = fs.readFileSync("havkar-ai-phrases.js", "utf8");
const render = fs.readFileSync("havkar-ai-render.mjs", "utf8");
const edge = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.ts", "utf8");
const bundled = fs.readFileSync("supabase/functions/havkar-ai-assistant/index.bundled.ts", "utf8");

assert.match(page, /avatar\.src = "\/assets\/home\/header-ai-footer\.png\?v=ai-reply-logo-1"/);
assert.doesNotMatch(page, /avatar\.src = "\/assets\/icons\/havkar-icon-1024-20261022-v3\.png"/);
assert.match(page, /object-fit: contain/);
assert.match(page, /\.avatar img \{[\s\S]*object-fit: contain/);
assert.doesNotMatch(page, /\.avatar img \{ width: 80px; height: 80px; top: -20px; \}/);
assert.match(page, /header-ai-footer\.png\?v=ai-footer-clear-2/);
assert.match(page, /history-menu\[open\] \.history-list/);
assert.match(page, /max-width: calc\(100vw - 16px\)/);
assert.match(page, /function fitHistoryPanel\(/);
assert.match(page, /document\.body\.appendChild\(list\)/);
assert.match(page, /id="historyList" class="history-list" hidden/);
assert.match(page, /\.history-list\[hidden\] \{ display: none !important; \}/);
assert.match(page, /retry_after/);
assert.match(page, /Next request is allowed at \{time\}/);
assert.match(page, /optimisticUser/);
assert.match(page, /question\.value = draft/);
assert.match(page, /fa: "fa-IR"/);
assert.doesNotMatch(page, /speechSynthesis|webkitSpeechSynthesis|read aloud|text-to-speech/i);
assert.match(page, /SpeechRecognition \|\| window\.webkitSpeechRecognition/);

assert.match(render, /"h3"/);
assert.match(render, /createElement\("table"\)/);
assert.match(render, /textContent = part\.text/);
assert.doesNotMatch(render, /innerHTML/);

assert.match(edge, /retry_after: Number\(retryAfter\) \|\| 60/);
assert.match(edge, /Access-Control-Expose-Headers/);
assert.match(bundled, /retry_after:Number\(\w\)\|\|60/);
assert.match(bundled, /Access-Control-Expose-Headers/);

const blocks = assistantTextBlocks("# Title\n\n- one\n- two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nHello **world**");
assert.equal(blocks[0].type, "heading");
assert.equal(blocks[1].type, "ul");
assert.equal(blocks[2].type, "table");
assert.equal(blocks[3].type, "p");
assert.deepEqual(markdownInlineParts("Use `code` and **bold**"), [
  { type: "text", text: "Use " },
  { type: "code", text: "code" },
  { type: "text", text: " and " },
  { type: "strong", text: "bold" }
]);

class FakeNode {
  constructor(name) {
    this.nodeName = name;
    this.children = [];
    this.textContent = "";
    this.className = "";
  }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren() { this.children = []; }
  querySelector() { return null; }
}
globalThis.document = {
  createElement(name) { return new FakeNode(name); },
  createTextNode(text) { return { nodeName: "#text", textContent: String(text) }; }
};
const box = new FakeNode("div");
renderAssistant(box, "<script>alert(1)</script>\n\n# Safe\n\n- item");
const dumped = JSON.stringify(box);
assert.match(dumped, /<script>alert\(1\)<\/script>/);
assert.doesNotMatch(dumped, /"nodeName":"script"/);
assert.match(dumped, /"nodeName":"h3"/);

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(phrases, ctx);
const dictionary = ctx.window.HAVKAR_UI_DICTIONARY;
const speechKeys = [
  "Start voice input",
  "Stop voice input",
  "Voice input needs a secure HTTPS page.",
  "This browser does not support speech recognition.",
  "This browser cannot transcribe the selected language.",
  "Listening. Select the microphone to keep the text, or press Escape to cancel.",
  "Microphone permission was denied.",
  "No microphone was found.",
  "No speech was heard.",
  "Speech recognition stopped.",
  "Voice input cancelled.",
  "Speech recognition could not start.",
  "Stop voice input before sending.",
  "The assistant limit has been reached. Next request is allowed at {time}."
];
for (const code of ["fa", "it", "sv", "de", "ar", "ckb", "kmr"]) {
  for (const key of speechKeys) {
    assert.equal(typeof dictionary[code][key], "string", code + " " + key);
    assert.notEqual(dictionary[code][key], key);
  }
}
assert.match(dictionary.fa["Microphone permission was denied."], /میکروفون/);
assert.match(dictionary.fa["The assistant limit has been reached. Next request is allowed at {time}."], /\{time\}/);
assert.equal(dictionary.fa["Voice input is not available for this language."], "ورود صوتی برای این زبان در دسترس نیست.");

console.log("HAVKAR_AI_OWNER_FIXES_TEST_OK");
