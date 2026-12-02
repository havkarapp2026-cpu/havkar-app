/**
 * HAS-74 contrast polish: dark-mode readability tokens + nav/hint overrides.
 * Does not rebuild theme architecture — asserts token/override patches only.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const themeCss = fs.readFileSync("havkar-theme.css", "utf8");
const themeBoot = fs.readFileSync("havkar-theme-boot.js", "utf8");
const filtersCss = fs.readFileSync("havkar-global-filters.css", "utf8");

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lin(c) {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const L1 = relativeLuminance(fg);
  const L2 = relativeLuminance(bg);
  const hi = Math.max(L1, L2);
  const lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}

function darkBlock(css) {
  const m = css.match(/html\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/);
  assert.ok(m, "dark theme block missing");
  return m[1];
}

function token(block, name) {
  const m = block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,8})`));
  assert.ok(m, `token --${name} missing`);
  return m[1];
}

test("dark text tokens meet WCAG AA on bg and surface", () => {
  const block = darkBlock(themeCss);
  const bg = token(block, "hk-bg");
  const surface = token(block, "hk-surface");
  const text = token(block, "hk-text");
  const secondary = token(block, "hk-text-secondary");
  const muted = token(block, "hk-text-muted");
  const navFg = token(block, "hk-nav-fg");
  const navActive = token(block, "hk-nav-fg-active");
  const link = token(block, "hk-link");
  const legalMuted = token(block, "hk-legal-muted");

  const pairs = [
    ["text/bg", text, bg],
    ["secondary/bg", secondary, bg],
    ["muted/bg", muted, bg],
    ["muted/surface", muted, surface],
    ["nav/bg", navFg, bg],
    ["nav-active/bg", navActive, bg],
    ["link/bg", link, bg],
    ["link/surface", link, surface],
    ["legal-muted/bg", legalMuted, bg],
    ["legal-muted/surface", legalMuted, surface]
  ];

  for (const [label, fg, bgHex] of pairs) {
    const ratio = contrastRatio(fg, bgHex);
    assert.ok(
      ratio >= 4.5,
      `${label} ${fg} on ${bgHex} = ${ratio.toFixed(2)} (need ≥ 4.5)`
    );
  }

  // Muted must be clearly brighter than the pre-polish faint gray.
  assert.ok(
    relativeLuminance(muted) > relativeLuminance("#8fa398"),
    "muted token should be brighter than pre-polish #8fa398"
  );
  assert.ok(
    relativeLuminance(muted) >= relativeLuminance("#bccfbf"),
    "muted token should stay at least as bright as #bccfbf"
  );
});

test("light mode text tokens remain unchanged", () => {
  const light = themeCss.match(
    /:root,\s*html\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/
  );
  assert.ok(light, "light theme block missing");
  const block = light[1];
  assert.match(block, /--hk-text:\s*#14251a/);
  assert.match(block, /--hk-text-secondary:\s*#3d5345/);
  assert.match(block, /--hk-text-muted:\s*#5f7266/);
  assert.match(block, /--hk-bg:\s*#eef8ec/);
  assert.doesNotMatch(block, /--hk-nav-fg:/);
});

test("dark overrides cover bottom-nav, hints, placeholders, links", () => {
  assert.match(themeCss, /html\[data-theme="dark"\] \.bottom-nav \.nav-item/);
  assert.match(themeCss, /--hk-nav-fg/);
  assert.match(themeCss, /--hk-nav-fg-active/);
  assert.match(themeCss, /\.setting-description/);
  assert.match(themeCss, /\.action-subtitle/);
  assert.match(themeCss, /\.hk-appearance-hint/);
  assert.match(themeCss, /::placeholder/);
  assert.match(themeCss, /\.btn-secondary/);
  assert.match(themeBoot, /DOMContentLoaded/);
  assert.match(filtersCss, /--hk-filter-muted:\s*#c5d6ca/);
  assert.match(themeCss, /\.info-title/);
  assert.match(themeCss, /\.info-text/);
});

test("theme architecture files still present (no rebuild)", () => {
  assert.ok(fs.existsSync("havkar-theme-boot.js"));
  assert.ok(fs.existsSync("havkar-theme.js"));
  assert.ok(fs.existsSync("havkar-theme.css"));
  assert.match(themeBoot, /havkar_appearance/);
  assert.match(fs.readFileSync("havkar-theme.js", "utf8"), /syncSupported:\s*false/);
});
