/**
 * HAS-106: Wallet Persian «پ» visibility + header logo integrity gates.
 * Wallet: i18n already «کیف پول» (U+067E); Vazirmatn scoped to wallet tile only.
 * Logo: do NOT ship Owner soft-cut f6b80fb (MD5 67dd211c…) — letter feet cropped in-file.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const md5 = (rel) =>
  createHash("md5").update(fs.readFileSync(path.join(root, rel))).digest("hex");

const SOFTCUT_CROPPED_MD5 = "67dd211cbba25d574932bc26d459fc74";
const CURRENT_HEALTHY_MD5 = "bf37642e7dcc5869fd06fd88c59dd2cc";

test("HAS-106 wallet i18n uses exact پول with peh U+067E", () => {
  const i18n = read("havkar-ui-i18n21.js");
  const generated = read("havkar-ui-i18n21-generated.js");
  assert.match(i18n, /"Wallet":"کیف پول"/);
  assert.match(generated, /"wallet":"کیف پول"/);
  const peh = "پ";
  assert.equal(peh.codePointAt(0), 0x067e);
  assert.equal("پول"[0], peh);
  assert.notEqual("پول"[0], "ی");
});

test("HAS-106 wallet tile gets scoped Vazirmatn peh rule; image untouched", () => {
  const index = read("index.html");
  assert.match(
    index,
    /data-havkar-tile="wallet"[\s\S]{0,220}?wallet\.png[^>]*width="252" height="236"/
  );
  assert.match(
    index,
    /html\[lang="fa"\] \.menu-item\[data-havkar-tile="wallet"\] \.tile-label/
  );
  assert.match(index, /"Vazirmatn"/);
  assert.equal(md5("assets/home/wallet.png"), "91533c28dd8c12290e6e4939f95f6d21");
});

test("HAS-106 does not ship soft-cut header with baked letter crop", () => {
  const headerMd5 = md5("assets/home/header.png");
  assert.notEqual(
    headerMd5,
    SOFTCUT_CROPPED_MD5,
    "soft-cut f6b80fb crops HAVKAR letter feet inside PNG pixels"
  );
  // Until Owner provides a full-letter Owner-composition header asset, keep healthy letters.
  assert.equal(headerMd5, CURRENT_HEALTHY_MD5);
});
