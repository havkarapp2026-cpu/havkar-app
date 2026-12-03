/**
 * HAS-106: Wallet Persian «پ» visibility + header logo integrity gates.
 * Wallet: i18n already «کیف پول» (U+067E); Vazirmatn scoped to wallet tile only.
 * Logo: Owner-approved final header (01-header-ready.png) — full HAVKAR + slogan; not soft-cut crop.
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
const OWNER_FINAL_HEADER_MD5 = "e21f4eecdb42fb00a407ced06dafccb6";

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

test("HAS-106 ships Owner-approved final header; rejects soft-cut crop", () => {
  const headerMd5 = md5("assets/home/header.png");
  assert.notEqual(
    headerMd5,
    SOFTCUT_CROPPED_MD5,
    "soft-cut f6b80fb crops HAVKAR letter feet inside PNG pixels"
  );
  assert.equal(headerMd5, OWNER_FINAL_HEADER_MD5);
  assert.match(
    read("index.html"),
    /src="assets\/home\/header\.png\?v=has-header-final-e21f4ee"/
  );
});
