import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pageI18n = require("../havkar-owner-finance-page-i18n.js");
const page = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");

const expectedLangs = [
  "en", "it", "sv", "de", "fr", "es", "pt", "nl", "pl", "id",
  "ckb", "kmr", "tr", "ar", "fa", "ur", "hi", "ru", "zh", "ja", "ko"
];

assert.deepEqual(pageI18n.languages.map((item) => item.code), expectedLangs);
assert.equal(page.includes("havkar-owner-finance-page-i18n.js"), true);
assert.equal(page.includes("preferred_language"), true);
assert.equal(page.includes("resolveAccountLang"), true);
assert.equal(page.includes("HAVKAR_I18N.setLanguage"), false);
assert.equal(page.includes("tx-ltr"), true);
assert.equal(page.includes("max-height:calc(100% - 18px)"), true);
assert.match(page, /padding:22px 8px 32px/);
assert.equal(page.includes('+ "\\u2069" +\n      " · " + uiT("report_fingerprint"'), true);
assert.equal(page.includes("data-hk-theme-slot"), true);
assert.equal(page.includes("owner_signed_in"), true);
assert.equal(page.includes("Math.abs(Number(item.revenue_cents"), false);
assert.equal(page.includes('id="ownerChip" data-i18n="session_wait"'), false);
assert.match(page, /ورود بدون ارسال مالک در ۲۳ دسامبر ۲۰۲۶ موفق بود/);
assert.match(page, /اجازه ارسال نامه یا فاکتور نیست/);
assert.match(page, /بررسی ورود بدون ارسال صندوق پست گواهی‌شده/);
assert.equal(pageI18n.strings.fa.page_sub.includes("FatturaPA"), false);
assert.equal(pageI18n.strings.fa.page_sub.includes("Giovanni"), false);
assert.equal(pageI18n.strings.sv.classic_ready.includes("ä"), true);

const requiredKeys = [
  "page_title", "tab_dashboard", "filters", "apply_filter", "auth_noop_btn",
  "legal_banner", "recon_note", "col_date", "ready", "owner_only"
];
const capabilityKeys = [
  "has126_fatturapa_xsd_issuance", "has132_auto_einvoice", "has133_aruba_pec_transport",
  "has72_ads_finance_bridge", "visura_aa9_legal_sync",
  "xsd_sample_numbering_conservazione_ready", "pipeline_ready_gates_off",
  "smtp_imap_ready_gates_off", "ledger_receipt_pending_fatturapa",
  "manual_owner_spid_secondary", "owner_declared_identity_aa9"
];
for (const code of expectedLangs) {
  pageI18n.setLang(code);
  const pack = pageI18n.strings[code];
  assert.equal(Object.keys(pack).length, 440, code);
  assert.equal(String(pack.doc_not_found || "").length > 3, true, code + " doc_not_found");
  assert.notEqual(pack.doc_not_found, "not_found", code + " raw not_found");
  assert.equal(String(pack.doc_test || "").length > 2, true, code + " doc_test");
  assert.equal(String(pack.doc_recorded || "").length > 2, true, code + " doc_recorded");
  assert.equal(String(pack.stat_test_receipts || "").length > 2, true, code + " stat_test_receipts");
  assert.equal(String(pack.ceiling_basis || "").length > 8, true, code + " ceiling_basis");
  assert.equal(pack.fattura_title.includes("HAS-78"), false, code + " raw HAS-78");
  assert.equal(/HAS-\d+/.test([pack.has78_btn, pack.has129_btn, pack.has59_btn, pack.has78_loaded, pack.has129_loaded, pack.schema_missing, pack.schema_present, pack.has59_done, pack.history_graceful, pack.pec_path_note, pack.forfettario_title].join(" ")), false, code + " raw HAS code");
  assert.equal(String(pack.xml_btn || "").length > 2, true, code + " xml_btn");
  if (code !== "en") assert.notEqual(pack.col_sdi, "SdI", code + " raw SdI");
  assert.equal(String(pack.load_failed || "").length > 8, true, code + " load_failed");
  assert.equal(String(pack.schema_load_failed || "").length > 8, true, code + " schema_load_failed");
  assert.equal(String(pack.date_basis_note || "").length > 8, true, code + " date_basis_note");
  assert.equal(String(pack.date_hint || "").length > 3, true, code + " date_hint");
  assert.equal(String(pack.FORMAT_ONLY_NOT_VIES || "").length > 3, true, code + " FORMAT_ONLY_NOT_VIES");
  assert.equal(String(pack.vies_waiting || "").length > 3, true, code + " vies_waiting");
  assert.equal(String(pack.vies_format_valid || "").length > 8, true, code + " vies_format_valid");
  assert.equal(String(pack.vies_not_confirmation || "").length > 8, true, code + " vies_not_confirmation");
  assert.equal(String(pack.action_waiting || "").length > 3, true, code + " action_waiting");
  assert.equal(String(pack.draft_note || "").length > 8, true, code + " draft_note");
  assert.equal(String(pack.status_note_owner || "").length > 8, true, code + " status_note_owner");
  assert.notEqual(pack.FORMAT_ONLY_NOT_VIES, "FORMAT_ONLY_NOT_VIES", code + " raw FORMAT_ONLY_NOT_VIES");
  assert.equal(String(pack.placeholder_method || "").length > 3, true, code + " placeholder_method");
  assert.equal(String(pack.placeholder_search || "").length > 3, true, code + " placeholder_search");
  if (code !== "fa" && code !== "ur") {
    assert.notEqual(pack.placeholder_search, pageI18n.strings.fa.placeholder_search, code + " persian search placeholder");
    assert.notEqual(pack.lang, "زبان", code + " persian language label");
  }
  if (code === "en") {
    assert.equal(pack.lang, "Language");
    assert.equal(pack.placeholder_method, "Stripe / Stellar / card");
    assert.equal(pack.placeholder_search, "Reference / note / stream");
    assert.equal(pack.auto_send, "Automatic send");
    assert.equal(pack.no, "No");
    assert.equal(pack.from, "From date");
    assert.equal(pack.to, "To date");
    assert.equal(pack.back, "Back");
  }
  if (code === "fa") {
    assert.equal(pack.no, "نه");
    assert.equal(pack.off, "خاموش");
    assert.equal(pack.from, "از تاریخ");
    assert.equal(pack.to, "تا تاریخ");
    assert.equal(pack.back, "بازگشت");
    assert.equal(pack.dir_in, "ورود");
    assert.equal(pack.dir_out, "خروج");
    assert.equal(pack.revenues_title.includes("HAVKAR"), false);
    assert.equal(pack.havkar_pays.includes("HAVKAR"), false);
    assert.equal(pack.vies_check, "بررسی قالب سامانه مالیات اروپا");
    assert.equal(pack.vies_not_confirmation.includes("تأیید مالیاتی"), true);
  }
  assert.notEqual(pack.no, "خبر", code + " no reads as news");
  assert.equal(String(pack.no || "").length > 0, true, code + " no");
  assert.equal(String(pack.off || "").length > 0, true, code + " off");
  if (code !== "en") assert.notEqual(pack.off, "Off", code + " raw Off");
  assert.equal(String(pack.not_applicable || "").length > 1, true, code + " not_applicable");
  assert.equal(String(pack.finance_api_failed || "").length > 1, true, code + " finance_api_failed");
  assert.equal(String(pack.receipt_language || "").length > 1, true, code + " receipt_language");
  assert.notEqual(pack.not_applicable, "not_applicable", code + " raw not_applicable");
  if (code !== "en") assert.notEqual(pack.finance_api_failed, "Finance API failed", code + " raw finance api");
  assert.equal(String(pack.owner_signed_in || "").length > 1, true, code + " owner_signed_in");
  assert.equal(String(pack.payment_receipt || "").length > 1, true, code + " payment_receipt");
  assert.equal(String(pack.not_submitted || "").length > 1, true, code + " not_submitted");
  assert.equal(String(pack.cap_waiting || "").length > 1, true, code + " cap_waiting");
  assert.equal(String(pack.unset || "").length > 1, true, code + " unset");
  assert.equal(String(pack.sdi_send_blocker || "").length > 8, true, code + " sdi_send_blocker");
  assert.equal(/\bOFF\b/.test(pack.forfettario_note + " " + pack.legal_banner + " " + pack.policy_loaded), false, code + " raw OFF");
  assert.equal(/\bunset\b/i.test(pack.forfettario_note + " " + pack.q_bollo_payer_owner_choice), false, code + " raw unset");
  assert.equal(/tax_invoicing|tax invoicing/.test(pack.legal_banner_live) && code !== "en", false, code + " raw tax_invoicing");
  if (code !== "en") assert.notEqual(pack.legal_badge, "LEGAL ISSUANCE DISABLED", code + " legal badge");
  assert.equal(String(pack.legal_badge || "").length > 3, true, code + " legal badge text");
  assert.equal(/all sections operational|همه بخش‌ها عملیاتی|tutte le sezioni operative/i.test(pack.ready), false, code + " ready");
  for (const key of requiredKeys) {
    assert.equal(String(pack[key] || "").length > 1, true, code + " " + key);
  }
  for (const key of capabilityKeys) {
    const value = String(pack[key] || "");
    assert.equal(value.length > 2, true, code + " " + key);
    assert.notEqual(value, key, code + " raw " + key);
    assert.equal(/_/.test(value), false, code + " technical " + key);
  }
  if (code !== "fa") {
    assert.notEqual(pack.page_title, pageI18n.strings.fa.page_title, code);
    assert.notEqual(pack.apply_filter, pageI18n.strings.fa.apply_filter, code);
  }
}

assert.equal(pageI18n.isRtl("fa"), true);
assert.equal(pageI18n.isRtl("ar"), true);
assert.equal(pageI18n.isRtl("ur"), true);
assert.equal(pageI18n.isRtl("ckb"), true);
assert.equal(pageI18n.isRtl("en"), false);
assert.equal(pageI18n.isRtl("kmr"), false);
assert.equal(
  pageI18n.resolveAccountLang({ user: { user_metadata: { preferred_language: "de" } } }, "fa"),
  "de"
);
assert.equal(
  pageI18n.resolveAccountLang({ user: { user_metadata: { preferred_language: "ckb" } } }, "en"),
  "ckb"
);
assert.equal(pageI18n.resolveAccountLang({ user: { user_metadata: {} } }, "it"), "it");

pageI18n.setLang("en");
assert.equal(pageI18n.t("page_title"), "Finance center and invoices");
pageI18n.setLang("fa");
assert.equal(pageI18n.t("page_title"), "مرکز مالی و فاکتورها");
assert.equal(pageI18n.languageLabel("it"), "ایتالیایی");
assert.equal(pageI18n.languageLabel("ckb"), "کوردی — سۆرانی");
assert.equal(pageI18n.languageLabel("kmr"), "Kurdî — Kurmancî");
assert.equal(pageI18n.languageLabel("ku"), "کوردی — سۆرانی");
assert.notEqual(pageI18n.languageLabel("ckb"), "ku");
assert.notEqual(pageI18n.languageLabel("kmr"), "ku");
assert.equal(pageI18n.isRtl("ckb"), true);
assert.equal(pageI18n.isRtl("kmr"), false);
assert.equal(pageI18n.t("date_hint"), "سال / ماه / روز");
assert.match(pageI18n.formatDateHint("2026-12-24"), /۱۴۰۵|دی/);
assert.equal(pageI18n.formatDateHint(""), "سال / ماه / روز");

console.log("OWNER_FINANCE_PAGE_I18N_TEST_OK");
