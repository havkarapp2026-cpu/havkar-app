import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const status = require("../havkar-owner-finance-status.js");
const sdi = require("../lib/havkar-sdi-submission-ops.cjs");
const has78 = require("../lib/havkar-has78-fatturapa-sdi-pec.cjs");
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const page = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");

assert.equal(page.includes('id="giovanniApprovalOut"'), true);
assert.equal(page.includes("havkar-owner-finance-status.js"), true);
assert.equal(page.includes('id="financeLang"'), true);
assert.equal(page.includes("JSON.stringify(body.tax"), false);
assert.equal(page.includes("JSON.stringify({\n            marks: body.marks"), false);
assert.match(page, /ورود بدون ارسال مالک در ۲۳ دسامبر ۲۰۲۶ موفق بود/);
assert.match(page, /اجازه ارسال نامه یا فاکتور نیست/);
assert.doesNotMatch(page, /<pre class="out"/);

status.setLang("fa");
assert.equal(status.t("no"), "نه");
assert.equal(status.yn(false), "نه");
const waiting = status.giovanniItems({
  regime_fiscale_confirmed: false,
  natura_policy_confirmed: false,
  bollo_policy_confirmed: false,
  bollo_payer_mode: "unset"
});
assert.equal(waiting.some((item) => item.id === "rf19" && item.waiting), true);
assert.equal(waiting.some((item) => item.id === "natura" && item.waiting), true);
assert.equal(waiting.some((item) => item.id === "bollo" && item.waiting), true);
assert.equal(waiting.some((item) => item.id === "footer" && item.waiting), true);

status.setLang("en");
assert.equal(status.t("pec_send_blocked").includes("not permission"), true);
status.setLang("it");
assert.equal(status.t("giovanni_title").includes("Giovanni Fazio"), true);

const expectedLangs = [
  "en", "it", "sv", "de", "fr", "es", "pt", "nl", "pl", "id",
  "ckb", "kmr", "tr", "ar", "fa", "ur", "hi", "ru", "zh", "ja", "ko"
];
assert.deepEqual(status.languages.map((item) => item.code), expectedLangs);
for (const code of expectedLangs) {
  status.setLang(code);
  assert.equal(status.t("pec_send_blocked").length > 8, true, code);
  if (code === "fa") assert.equal(status.t("giovanni_title").includes("جووانی فازیو"), true, code);
  else assert.equal(status.t("giovanni_title").includes("Giovanni Fazio"), true, code);
  assert.equal(status.strings[code].pec_auth_ok.length > 8, true, code);
}
assert.equal(status.isRtl("fa"), true);
assert.equal(status.isRtl("ar"), true);
assert.equal(status.isRtl("ur"), true);
assert.equal(status.isRtl("ckb"), true);
assert.equal(status.isRtl("en"), false);
assert.equal(status.normalizeLang("zh-CN"), "zh");
assert.equal(page.includes('id="financeLang"'), true);
assert.equal(page.includes("fillFinanceLangSelect"), true);

const report = has78.buildHas78ActivationReport({ gates: {}, env: {} });
assert.equal(report.answers.real_sdi_send_possible, false);
assert.match(report.answers.real_sdi_send_blocker, /AUTH\/NOOP/);
assert.doesNotMatch(report.answers.real_sdi_send_blocker, /No PEC mailbox API credentials/);
assert.match(sdi.PEC_SDI_SEND.reason_auto_off, /not permission to send/);
const prepared = sdi.prepareSdiSendPackage(
  { document_number: "TEST-ONLY", xml_body: "<x/>" },
  { ok: true },
  {
    tax_invoicing_enabled: true,
    regime_fiscale_confirmed: true,
    natura_policy_confirmed: true,
    xml: "<x/>",
    env: {}
  }
);
assert.equal(prepared.transmitted, false);
assert.equal(prepared.auto_channel.available, false);
assert.doesNotMatch(prepared.auto_channel.note, /No transmitter\/PEC API credentials/);
assert.match(prepared.auto_channel.note, /not permission to send/);
assert.match(String(prepared.sole_auth_blocker_when_xml_ready || ""), /not permission to send/);

const first = sdi.registerOwnerPecSend({ owner_confirmed_send: true });
assert.equal(first.ok, true);
const dup = sdi.registerOwnerPecSend({
  owner_confirmed_send: true,
  existing_document: { sdi_submitted: true, sdi_status: "sent" }
});
assert.equal(dup.ok, false);
assert.equal(dup.error, "duplicate_pec_send_registration");

const receipt = sdi.registerSdiReceipt({ receipt_code: "RC" });
assert.equal(receipt.ok, true);
const receiptDup = sdi.registerSdiReceipt({
  receipt_code: "RC",
  existing_receipts: [{ receipt_code: "RC" }]
});
assert.equal(receiptDup.ok, false);
assert.equal(receiptDup.error, "duplicate_receipt_registration");
const receiptDupEvidence = sdi.registerSdiReceipt({
  receipt_code: "RC",
  evidence_ref: "second-evidence",
  existing_receipts: [{ receipt_code: "RC", evidence_ref: "first-evidence" }]
});
assert.equal(receiptDupEvidence.ok, false);
assert.equal(receiptDupEvidence.error, "duplicate_receipt_registration");
const laterReceipt = sdi.registerSdiReceipt({
  receipt_code: "NS",
  existing_receipts: [{ receipt_code: "MC" }]
});
assert.equal(laterReceipt.ok, true);

assert.equal((vercel.crons || []).length, 2);
assert.equal(vercel.crons[0].path, "/api/jobs-xlm-auto-settle");
assert.equal(vercel.crons[1].path, "/api/travel-life?action=dispatch_reminders");

console.log("OWNER_FINANCE_STATUS_UI_TEST_OK");
