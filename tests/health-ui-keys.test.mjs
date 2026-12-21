import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const health = require(path.join(root, "lib/havkar-health.cjs"));
const healthApi = require(path.join(root, "lib/havkar-health-api.cjs"));
const i18nSrc = fs.readFileSync(path.join(root, "havkar-health-i18n.js"), "utf8");
const globalI18n = fs.readFileSync(path.join(root, "havkar-i18n.js"), "utf8");
const generated = fs.readFileSync(path.join(root, "havkar-ui-i18n21-generated.js"), "utf8");

const LANGS21 = [
  "en", "it", "de", "fr", "es", "pt", "nl", "sv", "pl", "id",
  "zh", "ja", "ko", "hi", "ru", "ckb", "kmr", "tr", "ar", "fa", "ur"
];

const htmlFiles = fs.readdirSync(root).filter((name) => /^health.*\.html$/.test(name));
assert.ok(htmlFiles.length >= 10, "health html pages");

const keys = new Set();
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), "utf8");
  for (const match of html.matchAll(/data-i18n(?:-placeholder|-aria)?="(health\.[^"]+)"/g)) {
    keys.add(match[1]);
  }
  assert.doesNotMatch(html, /calls\.html/);
  assert.doesNotMatch(html, /accommodation\.html/);
  assert.doesNotMatch(html, /tickets\.html/);
  if (file !== "health-telehealth.html" && file !== "health-owner-review.html") {
    assert.doesNotMatch(html, /health-telehealth\.html/);
    assert.doesNotMatch(html, /health-owner-review\.html/);
  }
}

assert.ok(keys.has("health.q_label"));
assert.ok(keys.has("health.q_placeholder"));
assert.ok(keys.has("health.any_language"));
assert.ok(keys.has("health.verified_only"));
assert.ok(keys.has("health.nav_directory"));
assert.ok(keys.has("health.nav_medicines"));
assert.ok(keys.has("health.link_register"));
assert.ok(keys.has("health.link_dashboard"));
assert.ok(keys.has("health.link_reviews"));
assert.ok(keys.has("health.title"));

const sandbox = {
  localStorage: {
    store: { havkar_language: "en" },
    getItem(k) { return this.store[k] || null; },
    setItem(k, v) { this.store[k] = String(v); }
  },
  document: {
    readyState: "complete",
    documentElement: { lang: "en", dir: "ltr", setAttribute() {} },
    body: null,
    querySelector() { return null; },
    addEventListener() {}
  },
  NodeFilter: { SHOW_TEXT: 4 },
  globalThis: null
};
sandbox.globalThis = sandbox;
vm.runInNewContext(i18nSrc, sandbox);
const api = sandbox.HAVKAR_HEALTH_I18N;
assert.ok(api);

for (const code of LANGS21) {
  sandbox.localStorage.store.havkar_language = code;
  assert.equal(api.lang(), code);
  for (const key of keys) {
    const text = api.t(key);
    assert.ok(text && text !== key, code + " missing " + key);
    assert.doesNotMatch(text, /^health\./);
  }
  assert.equal(api.t("health.title"), code === "fa" ? "پزشکان و داروخانه‌ها" : api.t("health.title"));
  if (code === "fa") {
    assert.equal(api.t("health.title"), "پزشکان و داروخانه‌ها");
    assert.notEqual(api.t("health.q_label"), "برچسب سلامت.q_label");
  }
}

assert.match(globalI18n, /rawKey\.indexOf\("health\."\) === 0/);
assert.match(globalI18n, /indexOf\("health\."\) !== 0/);
assert.match(generated, /health\.title|HAVKAR_UI_I18N21/);

assert.equal(health.healthLiveBillingEnabled({}), false);
assert.ok(health.subscriptionCatalog({}).plans.every((p) => p.charge_allowed_now === false));
assert.equal(health.HEALTH_CATEGORIES.length, 27);

const noLicense = healthApi.normalizeProviderInsert(
  { category_id: "pharmacy", display_name: "Test Pharmacy" },
  "user"
);
assert.equal(noLicense.ok, false);
assert.equal(noLicense.error, "license_number_and_jurisdiction_required");

const shop = healthApi.normalizeProviderInsert(
  { category_id: "herbal_shop", display_name: "Herb Shop" },
  "user"
);
assert.equal(shop.ok, true);
assert.equal(shop.row.license_status, "pending");
assert.equal(shop.row.regulated, false);

assert.equal(
  healthApi.isHealthOpenNow(
    { hours_timezone: "UTC", opening_hours: { weekly: { mon: [["09:00", "17:00"]] } } },
    new Date("2026-12-21T10:00:00Z")
  ),
  true
);
assert.equal(
  healthApi.isHealthOpenNow({ opening_hours: { note: "call for hours" } }, new Date()),
  false
);

const uiSrc = fs.readFileSync(path.join(root, "havkar-health-ui.js"), "utf8");
assert.match(uiSrc, /function ensureChromeRow/);
assert.match(fs.readFileSync(path.join(root, "havkar-health.css"), "utf8"), /health-chrome-row/);
assert.match(uiSrc, /function setLiveText/);
assert.match(uiSrc, /removeAttribute\("data-i18n"\)/);
for (const file of [
  "health.html",
  "health-category.html",
  "health-provider.html",
  "health-dashboard.html",
  "health-owner-review.html"
]) {
  const html = fs.readFileSync(path.join(root, file), "utf8");
  assert.match(html, /setLiveText|setLive\(|setAuthText|setApptStatus|setGeoLabel/);
}
assert.match(fs.readFileSync(path.join(root, "health-provider.html"), "utf8"), /health\.missing_provider/);
assert.match(fs.readFileSync(path.join(root, "health-provider.html"), "utf8"), /errorText/);
assert.match(fs.readFileSync(path.join(root, "havkar-health-ui.js"), "utf8"), /function errorText/);
assert.match(fs.readFileSync(path.join(root, "health.html"), "utf8"), /health\.billing_flag_charge_off/);
assert.doesNotMatch(fs.readFileSync(path.join(root, "health.html"), "utf8"), /flag ON · charge still OFF/);
assert.match(fs.readFileSync(path.join(root, "health.html"), "utf8"), /setApptStatus/);
assert.match(fs.readFileSync(path.join(root, "health-provider.html"), "utf8"), /health\.specialties_label/);
assert.match(fs.readFileSync(path.join(root, "health.html"), "utf8"), /health\.nearby_count/);
for (const code of LANGS21) {
  sandbox.localStorage.store.havkar_language = code;
  for (const key of ["health.specialties_label", "health.self_reported", "health.modality_in_person", "health.nearby_count", "health.provider_not_found", "health.provider_not_available", "health.appointment_not_found", "health.forbidden", "health.telehealth_voice_blocked", "health.billing_flag_charge_off"]) {
    const text = api.t(key, { n: 3 });
    assert.ok(text && text !== key, code + " missing " + key);
  }
}

console.log("HEALTH_UI_KEYS_TEST_OK", keys.size);
