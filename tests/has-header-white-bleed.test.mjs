/**
 * HAS header white bleed: logo-section full-width solid white; img contain only.
 * Owner header PNG (e21f4eec…) must stay byte-identical; tiles untouched.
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

const OWNER_FINAL_HEADER_MD5 = "e21f4eecdb42fb00a407ced06dafccb6";

/** Twelve home menu tiles from index.html (paths only; do not rewrite art). */
const HOME_TILES = [
  "assets/home/buy-sell.png",
  "assets/home/jobs.png",
  "assets/home/services.png",
  "assets/home/wallet.png",
  "assets/home/tickets.png",
  "assets/home/accommodation.png",
  "assets/home/ads.png",
  "assets/home/delivery.png",
  "assets/home/events.png",
  "assets/home/chat.png",
  "assets/home/havkar-ai.png",
  "assets/home/doctors-pharmacies.png",
];
const WALLET_TILE_MD5 = "91533c28dd8c12290e6e4939f95f6d21";

test("header PNG Owner MD5 unchanged (no logo stretch/crop)", () => {
  assert.equal(md5("assets/home/header.png"), OWNER_FINAL_HEADER_MD5);
});

test("logo-section full-bleed white + home-header contain", () => {
  const index = read("index.html");
  assert.match(index, /\.logo-section\s*\{[^}]*background:\s*#ffffff/s);
  assert.match(index, /\.logo-section\s*\{[^}]*width:\s*calc\(100% \+ 12px\)/s);
  assert.match(
    index,
    /\.home-header\s*\{[^}]*object-fit:\s*contain[^}]*background:\s*#ffffff/s
  );
  assert.match(
    index,
    /html\[data-theme="dark"\] \.logo-section,\s*html\[data-theme="dark"\] \.home-header\s*\{[^}]*background:\s*#ffffff\s*!important/s
  );
  assert.doesNotMatch(
    index,
    /\.home-header\s*\{[^}]*object-fit:\s*(cover|fill)/s
  );
});

test("theme dark header rescue excludes .logo-section", () => {
  const theme = read("havkar-theme.css");
  assert.match(
    theme,
    /html\[data-theme="dark"\]\s+header:not\(\.logo-section\)/
  );
  assert.doesNotMatch(
    theme,
    /html\[data-theme="dark"\]\s+header\s*,/
  );
});

test("twelve home tile PNGs present and wallet MD5 stable", () => {
  assert.equal(HOME_TILES.length, 12);
  for (const rel of HOME_TILES) {
    assert.ok(fs.existsSync(path.join(root, rel)), rel);
  }
  assert.equal(md5("assets/home/wallet.png"), WALLET_TILE_MD5);
});
