/**
 * Tickets map clock follows the selected HAVKAR language.
 * Persian uses 24-hour time with no AM/PM, even if the device locale is English.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const toolbar = read("havkar-map-pro-toolbar.js");
const trip = read("havkar-trip-planner.js");
const tickets = read("tickets.html");
const delivery = read("delivery.html");

assert.match(toolbar, /function formatPublicClock/);
assert.match(toolbar, /HAVKAR_MAP_CLOCK/);
assert.match(toolbar, /hourCycle = "h23"/);
assert.match(toolbar, /fa-IR/);
assert.match(toolbar, /refreshTrafficBadge\(\)/);
assert.doesNotMatch(toolbar, /toLocaleTimeString\(undefined/);
assert.match(trip, /HAVKAR_MAP_CLOCK/);
assert.doesNotMatch(trip, /toLocaleTimeString\(undefined/);
assert.match(tickets, /HAVKAR_MAP_CLOCK/);
assert.match(tickets, /havkar-map-pro-toolbar\.js/);
assert.match(delivery, /panel-taxi-airport/);
assert.doesNotMatch(delivery, /havkar-map-pro-toolbar/);

const SAMPLE = "2026-12-17T10:14:00.000Z";
const AMPM = /\b(AM|PM|am|pm)\b|قبل از ظهر|بعد از ظهر|ق\.ظ|ب\.ظ|صبح|عصر/;

function loadClock(lang) {
  const sandbox = {
    console,
    Date,
    Intl,
    localStorage: {
      getItem(key) {
        if (key === "havkar_language" || key === "selectedLanguage") return lang;
        return null;
      }
    }
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.HAVKAR_MAP_I18N = {
    lang() {
      return lang;
    },
    dir() {
      return lang === "fa" || lang === "ar" || lang === "ckb" || lang === "ur" ? "rtl" : "ltr";
    },
    t(key) {
      return key;
    }
  };
  vm.runInNewContext(toolbar, sandbox);
  assert.equal(typeof sandbox.HAVKAR_MAP_CLOCK.format, "function");
  return sandbox.HAVKAR_MAP_CLOCK;
}

const faClock = loadClock("fa");
assert.equal(faClock.lang(), "fa");
assert.equal(faClock.locale(), "fa-IR");
const faText = faClock.format(SAMPLE);
assert.ok(faText, "Persian clock must format a real timestamp");
assert.doesNotMatch(faText, AMPM);
assert.match(faText, /[0-9۰-۹]/);
const faHour = Number(
  String(faText)
    .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/[^\d:]/g, "")
    .split(":")[0]
);
assert.equal(Number.isFinite(faHour), true);
assert.ok(faHour >= 0 && faHour <= 23, "Persian clock must stay on a 24-hour face");

const enClock = loadClock("en");
assert.equal(enClock.locale(), "en-GB");
const enText = enClock.format(SAMPLE);
assert.ok(enText);
assert.doesNotMatch(enText, AMPM);

const deClock = loadClock("de");
assert.equal(deClock.locale(), "de-DE");
assert.ok(deClock.format(SAMPLE));

const jaClock = loadClock("ja");
assert.equal(jaClock.locale(), "ja-JP");
assert.ok(jaClock.format(SAMPLE));

assert.equal(faClock.format(""), "");
assert.equal(faClock.format("not-a-date"), "");

console.log("TICKETS_MAP_CLOCK_LOCALE_TEST_OK");
console.log(JSON.stringify({ fa: faText, en: enText, de: deClock.format(SAMPLE), ja: jaClock.format(SAMPLE) }));
