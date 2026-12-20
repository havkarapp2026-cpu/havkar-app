import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const i18nSrc = fs.readFileSync(path.join(root, "havkar-health-i18n.js"), "utf8");
const uiSrc = fs.readFileSync(path.join(root, "havkar-health-ui.js"), "utf8");
const healthHtml = fs.readFileSync(path.join(root, "health.html"), "utf8");
const providerHtml = fs.readFileSync(path.join(root, "health-provider.html"), "utf8");

const LANGS21 = [
  "en", "it", "de", "fr", "es", "pt", "nl", "sv", "pl", "id",
  "zh", "ja", "ko", "hi", "ru", "ckb", "kmr", "tr", "ar", "fa", "ur"
];

const sandbox = {
  localStorage: {
    store: { havkar_language: "fa" },
    getItem(k) { return this.store[k] || null; },
    setItem(k, v) { this.store[k] = String(v); }
  },
  document: {
    readyState: "complete",
    documentElement: { lang: "fa", dir: "rtl", setAttribute() {} },
    body: null,
    querySelector() { return null; },
    addEventListener() {}
  },
  Intl,
  globalThis: null
};
sandbox.globalThis = sandbox;
vm.runInNewContext(i18nSrc, sandbox);
vm.runInNewContext(uiSrc, sandbox);

const i18n = sandbox.HAVKAR_HEALTH_I18N;
const ui = sandbox.HAVKAR_HEALTH_UI;
assert.ok(i18n && ui);

const required = [
  "health.specialties_label",
  "health.self_reported",
  "health.modality_in_person",
  "health.modality_message",
  "health.nearby_count"
];
for (const code of LANGS21) {
  sandbox.localStorage.store.havkar_language = code;
  for (const key of required) {
    const text = i18n.t(key, { n: 10 });
    assert.ok(text && text !== key, code + " missing " + key);
  }
  for (const langCode of i18n.selectable) {
    const name = i18n.t("lang." + langCode);
    assert.ok(name && name !== "lang." + langCode, code + " missing lang." + langCode);
  }
}

sandbox.localStorage.store.havkar_language = "fa";
assert.equal(i18n.t("health.specialties_label"), "تخصص‌ها");
assert.equal(ui.specialtyList(["general practice"]), "پزشکان عمومی");
assert.equal(ui.languageList(["fa", "it", "IT", "SE"]), "فارسی, ایتالیایی");
assert.equal(ui.languageList(["fa", "It"]), "فارسی, ایتالیایی");
assert.doesNotMatch(ui.languageList(["fa", "it", "IT", "SE"]), /\bIT\b|\bSE\b/);
assert.equal(ui.modalityLabel("in_person"), "حضوری");
assert.equal(
  ui.selfReportedLabel(),
  "هر آمار خوداظهاری را ارائه‌دهنده اعلام کرده و HAVKAR آن را به‌طور مستقل تأیید نکرده است."
);

const slot = ui.formatSlotRange("2026-12-22T09:00:00.000Z", "2026-12-22T09:30:00.000Z");
assert.ok(slot);
assert.doesNotMatch(slot, /T\d{2}:\d{2}/);
assert.doesNotMatch(slot, /\+00:00|Z$/);
assert.doesNotMatch(slot, /2026-12-22T/);
sandbox.localStorage.store.havkar_language = "ar";
const arSlot = ui.formatSlotRange("2026-12-22T09:00:00.000Z", "2026-12-22T09:30:00.000Z");
assert.ok(arSlot);
assert.doesNotMatch(arSlot, /T\d{2}:\d{2}|\+00:00/);
assert.match(arSlot, /09:00/);
assert.match(arSlot, /09:30/);
assert.equal((arSlot.match(/2026|۲۰۲۶/g) || []).length <= 1, true);
sandbox.localStorage.store.havkar_language = "fa";

sandbox.localStorage.store.havkar_language = "en";
assert.equal(ui.specialtyList(["general practice"]), "General practitioners");
assert.equal(ui.languageList(["fa", "it"]), "Persian, Italian");
assert.match(ui.formatSlotRange("2026-12-22T09:00:00.000Z", "2026-12-22T09:30:00.000Z"), /2026/);

sandbox.localStorage.store.havkar_language = "fa";
assert.equal(i18n.nearbyPlaceLabel({ name: "Ipermercato CONAD", tomtom_categories: ["supermarket"] }), "سوپرمارکت");
assert.equal(i18n.nearbyPlaceLabel({ name: "Ipermercato CONAD" }), "سوپرمارکت");
assert.equal(i18n.nearbyPlaceLabel({ name: "Pardo Anna" }), "مکان نقشه عمومی");
assert.equal(i18n.nearbyPlaceLabel({ name: "Pardo Anna", tomtom_categories: ["pharmacy"], tomtom_category_codes: ["PHARMACY"] }), "مکان نقشه عمومی");
assert.equal(i18n.nearbyPlaceLabel({ name: "Ipermercato CONAD", tomtom_categories: ["pharmacy"], tomtom_category_codes: ["PHARMACY"] }), "سوپرمارکت");
assert.equal(i18n.nearbyPlaceLabel({ name: "Afg Farma SRL", tomtom_categories: ["pharmacy"] }), "داروخانه‌ها");
assert.doesNotMatch(i18n.nearbyPlaceLabel({ name: "Pardo Anna", tomtom_categories: ["pharmacy"] }), /داروخانه/);
sandbox.localStorage.store.havkar_language = "en";
assert.equal(i18n.nearbyPlaceLabel({ name: "Pardo Anna" }), "Public map place");
assert.equal(i18n.nearbyPlaceLabel({ name: "Ipermercato CONAD", tomtom_category_codes: ["SUPERMARKET"] }), "Supermarket");
sandbox.localStorage.store.havkar_language = "ar";
assert.equal(i18n.nearbyPlaceLabel({ name: "Pardo Anna" }), "مكان على الخريطة العامة");
assert.equal(i18n.nearbyPlaceLabel({ name: "Ipermercato CONAD" }), "سوبرماركت");
const arParts = ui.formatSlotParts("2026-12-22T09:00:00.000Z", "2026-12-22T09:30:00.000Z");
assert.ok(arParts.date);
assert.equal(arParts.time, "09:00 – 09:30");
assert.match(arParts.date, /22|٢٢/);
assert.doesNotMatch(arParts.date, /09:00|09:30/);
sandbox.localStorage.store.havkar_language = "fa";

assert.match(healthHtml, /health\.nearby_count/);
assert.match(healthHtml, /nearbyPlaceLabel/);
assert.match(healthHtml, /health\.distance_from_you/);
assert.match(healthHtml, /health\.distance_from_place/);
assert.match(healthHtml, /health\.need_city_or_gps/);
assert.equal(ui.nearbyKind({ name: "Carabinieri Sezione Polizia Giudiziaria", tomtom_categories: ["hospital"] }, "hospital"), "");
assert.equal(ui.nearbyKind({ name: "Margherita L'Erboristeria", tomtom_categories: ["pharmacy"] }, "pharmacy"), "");
assert.equal(ui.nearbyKind({ name: "Farmacia Centrale", tomtom_categories: ["pharmacy"] }, "pharmacy"), "pharmacy");
assert.equal(ui.nearbyKind({ name: "Ospedale San Giovanni", tomtom_categories: ["hospital"] }, "hospital"), "hospital");
assert.equal(ui.dedupeNearbyPlaces([
  { name: "Farmacia Uno", address: "Piazza Pitagora 1" },
  { name: "Farmacia Uno Duplicate", address: "Piazza Pitagora 1" }
]).length, 1);
assert.equal(ui.dedupeNearbyPlaces([
  { name: "Hospital San Giovanni di Dio", address: "Via Bologna 2, 88900 Crotone" },
  { name: "Ospedale Civile San Giovanni di Dio", address: "Via Bologna, 88900 Crotone" },
  { name: "Marrelli Hospital", address: "Via Gioacchino da Fiore 5, 88900 Crotone" }
]).map(function (row) { return row.name; }).join("|"), "Ospedale Civile San Giovanni di Dio|Marrelli Hospital");
assert.equal(ui.dedupeNearbyPlaces([
  { name: "Farmacia Morrone Dr. Francesco", address: "Via Silvio Messinetti 18, 88900 Crotone" },
  { name: "Farmacia De Vennera", address: "Via Silvio Messinetti 5, 88900 Crotone" }
]).length, 2);
assert.match(ui.loginHref("health-dashboard.html"), /login\.html\?next=health-dashboard\.html/);
assert.doesNotMatch(healthHtml, /I18N\.categoryLabel\(g\.id/);
assert.doesNotMatch(healthHtml, /card\.innerHTML = "<h2><\/h2><p><\/p><p class=\\"notice\\"/);
assert.doesNotMatch(healthHtml, /ht\("health\.nearby_note"\) \+\s*" · " \+ count/);
assert.doesNotMatch(healthHtml, /ht\("health\.nearby_note"\) \+/);
assert.match(healthHtml, /id="healthNearPanel"[\s\S]*data-i18n="health\.nearby_note"/);
assert.match(providerHtml, /health\.specialties_label/);
assert.match(providerHtml, /languageList/);
assert.match(providerHtml, /selfReportedLabel/);
assert.match(providerHtml, /formatSlotParts/);
assert.match(providerHtml, /health-slot-date/);
assert.match(providerHtml, /health-slot-time/);
assert.doesNotMatch(providerHtml, /s\.modality \+ " · " \+ s\.starts_at/);
assert.doesNotMatch(providerHtml, /res\.json\.self_reported_label/);

console.log("HEALTH_DISPLAY_TEST_OK");
