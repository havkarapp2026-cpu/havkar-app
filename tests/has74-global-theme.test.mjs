/**
 * HAS-74: global appearance theme + Events UI honesty/empty-state.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const themeBoot = fs.readFileSync("havkar-theme-boot.js", "utf8");
const themeJs = fs.readFileSync("havkar-theme.js", "utf8");
const themeCss = fs.readFileSync("havkar-theme.css", "utf8");
const profile = fs.readFileSync("profile.html", "utf8");
const events = fs.readFileSync("events.html", "utf8");
const index = fs.readFileSync("index.html", "utf8");
const legal = fs.readFileSync("havkar-legal-footer.js", "utf8");

const TILE_PAGES = [
  "index.html",
  "buy-sell.html",
  "jobs.html",
  "services.html",
  "wallet.html",
  "tickets.html",
  "accommodation.html",
  "ads.html",
  "delivery.html",
  "events.html",
  "chat.html",
  "havkar-ai.html",
  "health.html",
  "profile.html",
  "admin.html",
  "staff.html",
  "login.html",
  "market.html",
  "alerts.html"
];

test("theme boot supports light/dark/system and FOUC data-theme", () => {
  assert.match(themeBoot, /havkar_appearance/);
  assert.match(themeBoot, /system/);
  assert.match(themeBoot, /data-theme/);
  assert.match(themeBoot, /prefers-color-scheme/);
  assert.match(themeJs, /syncSupported:\s*true/);
  assert.match(themeJs, /toggleDayNight/);
  assert.match(themeJs, /persistToAccount/);
  assert.match(themeJs, /mountHeaderToggle/);
  assert.match(themeCss, /html\[data-theme="dark"\]/);
  assert.match(themeCss, /--hk-bg/);
  assert.match(themeCss, /#0d3b2e/);
  assert.doesNotMatch(themeCss, /--hk-bg:\s*#0b1610/);
  assert.doesNotMatch(themeCss, /--hk-bg:\s*#000/);
});

test("profile exposes Appearance section with three choices", () => {
  assert.match(profile, /hkAppearanceGroup/);
  assert.match(profile, /data-hk-appearance="light"/);
  assert.match(profile, /data-hk-appearance="dark"/);
  assert.match(profile, /data-hk-appearance="system"/);
  assert.match(profile, /data-i18n="appearance"/);
  assert.doesNotMatch(profile, /id="darkModeToggle"/);
});

test("home tiles and key hubs include theme boot + css + runtime", () => {
  for (const file of TILE_PAGES) {
    const html = fs.readFileSync(file, "utf8");
    assert.match(html, /havkar-theme-boot\.js/, file);
    assert.match(html, /havkar-theme\.css/, file);
    assert.match(html, /havkar-theme\.js/, file);
  }
});

test("events UI hides developer payment strings and has empty-state CTA", () => {
  assert.doesNotMatch(events, /Price-probe/);
  assert.doesNotMatch(events, /live pay not armed/i);
  assert.doesNotMatch(events, /Display: 133 fiat/);
  assert.doesNotMatch(events, /133 ≠ chargeable/);
  assert.match(events, /No events registered yet/);
  assert.match(events, /emptyCreateEventBtn/);
  assert.match(events, /Card checkout stays unavailable|Card checkout for Events is not live yet/);
  assert.match(events, /html\[data-theme="dark"\]/);
  assert.match(events, /--events-banner-bg/);
});

test("home and legal footer are theme-aware", () => {
  assert.match(index, /html\[data-theme="dark"\] body/);
  assert.match(legal, /--hk-legal-fg/);
  assert.match(legal, /data-theme='dark'/);
});
