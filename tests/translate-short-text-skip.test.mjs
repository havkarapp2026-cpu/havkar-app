import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const handler = require("../api/translate.js");

test("short meaningful words are not skipped server-side", () => {
  for (const word of [
    "hello",
    "yes",
    "no",
    "ok",
    "thanks",
    "سلام",
    "بله",
    "نه",
    "na",
    "erê"
  ]) {
    assert.equal(handler.shouldSkipTranslation(word).skip, false, word);
  }
});

test("emoji/url/structured still skipped", () => {
  assert.equal(handler.shouldSkipTranslation("😀").skip, true);
  assert.equal(handler.shouldSkipTranslation("https://x.test").skip, true);
  assert.equal(handler.shouldSkipTranslation("[havkar-call]{}").skip, true);
});

test("client skip helper matches short-word policy", () => {
  const src = fs.readFileSync("havkar-smart-translate.js", "utf8");
  assert.doesNotMatch(src, /too_short/);
  assert.match(src, /shouldSkipClientText/);
  assert.match(src, /Any lettered word is translatable/);
});
