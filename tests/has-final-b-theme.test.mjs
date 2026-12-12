/**
 * HAS final-B: global day/night — deep emerald night, shared toggle, account sync hooks.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const themeBoot = fs.readFileSync("havkar-theme-boot.js", "utf8");
const themeJs = fs.readFileSync("havkar-theme.js", "utf8");
const themeCss = fs.readFileSync("havkar-theme.css", "utf8");
const messengerCss = fs.readFileSync("havkar-messenger-theme.css", "utf8");
const messengerJs = fs.readFileSync("havkar-messenger-screens.js", "utf8");
const chat = fs.readFileSync("chat.html", "utf8");
const calls = fs.readFileSync("calls.html", "utf8");
const profile = fs.readFileSync("profile.html", "utf8");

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
  "language.html",
  "market.html",
  "alerts.html",
  "login.html",
  "calls.html"
];

test("night tokens are deep emerald, never pure black", () => {
  assert.match(themeCss, /--hk-bg:\s*#0d3b2e/);
  assert.match(themeBoot, /dark:\s*"#0d3b2e"/);
  assert.doesNotMatch(themeCss, /--hk-bg:\s*#000\b/);
  assert.doesNotMatch(themeCss, /--hk-bg:\s*#0b1610/);
  assert.doesNotMatch(messengerCss, /--hm-bg:#050d08/);
  assert.doesNotMatch(messengerCss, /#020605/);
  assert.match(messengerCss, /--hm-bg:#0d3b2e/);
});

test("shared theme API exposes toggle + account persist", () => {
  assert.match(themeJs, /toggleDayNight/);
  assert.match(themeJs, /mountHeaderToggle/);
  assert.match(themeJs, /persistToAccount/);
  assert.match(themeJs, /hydrateFromAccount/);
  assert.match(themeJs, /user_metadata/);
  assert.match(themeJs, /syncSupported:\s*true/);
  assert.match(themeCss, /\.hk-theme-toggle/);
});

test("messenger and calls follow global appearance", () => {
  assert.match(chat, /havkar_appearance/);
  assert.match(chat, /data-hm-theme/);
  assert.match(messengerJs, /HAVKAR_THEME/);
  assert.match(messengerJs, /skipGlobal/);
  assert.match(calls, /havkar-theme-boot\.js/);
  assert.match(calls, /havkar-theme\.js/);
  assert.match(calls, /--hk-bg/);
});

test("profile appearance still offers light/dark/system", () => {
  assert.match(profile, /data-hk-appearance="light"/);
  assert.match(profile, /data-hk-appearance="dark"/);
  assert.match(profile, /data-hk-appearance="system"/);
  assert.match(profile, /survives logout\/login/);
});

test("home tiles and hubs include theme boot + css + runtime", () => {
  for (const file of TILE_PAGES) {
    const html = fs.readFileSync(file, "utf8");
    assert.match(html, /havkar-theme-boot\.js/, file);
    assert.match(html, /havkar-theme\.css/, file);
    assert.match(html, /havkar-theme\.js/, file);
  }
});
