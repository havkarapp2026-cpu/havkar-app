import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  buildAccountingSnapshot,
  periodBounds
} from "../lib/havkar-owner-finance-center.cjs";
import {
  enrichTransactionRow,
  moneyDirectionForEntry
} from "../lib/havkar-finance-reconciliation.cjs";
import { buildReceiptPdf } from "../lib/havkar-finance-pdf.cjs";
import { translatePaymentDescription } from "../lib/havkar-finance-pdf-i18n.cjs";
import { extractPdfText } from "./helpers/extract-pdf-text.mjs";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const accounts = [
  { code: "1000", account_type: "asset", is_havkar_owned: true },
  { code: "1050", account_type: "asset", is_havkar_owned: true },
  { code: "2000", account_type: "liability", is_havkar_owned: false },
  { code: "4000", account_type: "revenue", is_havkar_owned: true },
  { code: "4200", account_type: "revenue", is_havkar_owned: true },
  { code: "4300", account_type: "revenue", is_havkar_owned: true },
  { code: "4400", account_type: "revenue", is_havkar_owned: true },
  { code: "4500", account_type: "revenue", is_havkar_owned: true },
  { code: "5000", account_type: "expense", is_havkar_owned: true },
  { code: "5100", account_type: "expense", is_havkar_owned: true }
];

const allEntries = [
  { id: 1, entry_ref: "JE-1", occurred_at: "2026-11-12T19:49:39.000Z", event_kind: "payment_success", revenue_stream: "other", memo: "Owner EUR 1.00 live card path verification", metadata: {}, reconciliation_status: "matched" },
  { id: 2, entry_ref: "JE-2", occurred_at: "2026-11-10T03:59:59.000Z", event_kind: "payment_success", revenue_stream: "other", memo: "Owner EUR 1.00 live card path verification", metadata: {}, reconciliation_status: "matched" },
  { id: 3, entry_ref: "JE-3", occurred_at: "2026-11-09T18:29:12.000Z", event_kind: "payment_success", revenue_stream: "other", memo: "Stellar marketplace settlement", metadata: { seller_gmv_not_havkar_revenue: true }, reconciliation_status: "matched" },
  { id: 4, entry_ref: "JE-4", occurred_at: "2026-11-22T08:07:43.461Z", event_kind: "payment_success", revenue_stream: "other", memo: "Stellar platform settlement", metadata: {}, reconciliation_status: "matched" },
  { id: 5, entry_ref: "JE-5", occurred_at: "2026-11-23T04:22:45.000Z", event_kind: "payment_success", revenue_stream: "other", memo: "Owner EUR micro-test / platform verification payment", metadata: {}, reconciliation_status: "matched" },
  { id: 6, entry_ref: "JE-6", occurred_at: "2026-11-23T04:22:44.000Z", event_kind: "payment_success", revenue_stream: "other", memo: "Owner EUR micro-test PaymentIntent", metadata: { accounting_duplicate_superseded: true }, reconciliation_status: "exception" },
  { id: 7, entry_ref: "JE-7", occurred_at: "2026-11-23T05:27:48.000Z", event_kind: "payment_success", revenue_stream: "other", memo: "Owner EUR micro-test / platform verification payment", metadata: {}, reconciliation_status: "matched" },
  { id: 8, entry_ref: "JE-8", occurred_at: "2026-11-23T05:27:48.000Z", event_kind: "payment_success", revenue_stream: "other", memo: "Owner EUR micro-test PaymentIntent", metadata: { accounting_duplicate_superseded: true }, reconciliation_status: "exception" },
  { id: 9, entry_ref: "JE-HAS59-PAY", occurred_at: "2026-12-01T10:00:00.000Z", event_kind: "payment_success", revenue_stream: "ads", memo: "HAS-59 Ads Italy BASIC live verify payment", metadata: { has59_backfill: true, ads_live_verify: true }, original_amount_cents: 499, eur_amount_cents: 499, reconciliation_status: "matched" },
  { id: 10, entry_ref: "JE-HAS59-REF", occurred_at: "2026-12-01T11:00:00.000Z", event_kind: "refund", revenue_stream: "ads", memo: "HAS-59 full refund €4.99", metadata: { has59_backfill: true }, original_amount_cents: 499, eur_amount_cents: 499, reconciliation_status: "matched" },
  { id: 15, entry_ref: "JE-HAS64-REV-6", occurred_at: "2026-12-01T20:19:20.311Z", event_kind: "correction", revenue_stream: "other", memo: "HAS-64 reverse duplicate PI revenue", metadata: { owner_test: true, adjusting_entry: true }, original_amount_cents: 102, reconciliation_status: "matched" },
  { id: 16, entry_ref: "JE-HAS64-REV-8", occurred_at: "2026-12-01T20:19:20.311Z", event_kind: "correction", revenue_stream: "other", memo: "HAS-64 reverse duplicate PI revenue", metadata: { owner_test: true, adjusting_entry: true }, original_amount_cents: 100, reconciliation_status: "matched" },
  { id: 17, entry_ref: "JE-17", occurred_at: "2026-11-22T07:05:34.000Z", event_kind: "payment_success", revenue_stream: "jobs", memo: "Owner Jobs EUR 1.00 micro-test PaymentIntent", metadata: { owner_test: true }, original_amount_cents: 100, reconciliation_status: "matched" },
  { id: 18, entry_ref: "JE-18", occurred_at: "2026-09-27T06:36:00.000Z", event_kind: "payment_success", revenue_stream: "events", memo: "Event ticket live Stripe payment", metadata: { owner_test: false, has64_backfill: true }, original_amount_cents: 100, reconciliation_status: "matched" }
];

const allLines = [
  { entry_id: 1, account_code: "4300", debit_cents: 0, credit_cents: 100 },
  { entry_id: 2, account_code: "4300", debit_cents: 0, credit_cents: 100 },
  { entry_id: 3, account_code: "2000", debit_cents: 0, credit_cents: 97 },
  { entry_id: 3, account_code: "4000", debit_cents: 0, credit_cents: 5 },
  { entry_id: 4, account_code: "4300", debit_cents: 0, credit_cents: 100 },
  { entry_id: 5, account_code: "4300", debit_cents: 0, credit_cents: 102 },
  { entry_id: 6, account_code: "4300", debit_cents: 0, credit_cents: 102 },
  { entry_id: 7, account_code: "4300", debit_cents: 0, credit_cents: 100 },
  { entry_id: 8, account_code: "4300", debit_cents: 0, credit_cents: 100 },
  { entry_id: 9, account_code: "5000", debit_cents: 32, credit_cents: 0 },
  { entry_id: 9, account_code: "4400", debit_cents: 0, credit_cents: 499 },
  { entry_id: 10, account_code: "5100", debit_cents: 499, credit_cents: 0 },
  { entry_id: 15, account_code: "4300", debit_cents: 102, credit_cents: 0 },
  { entry_id: 16, account_code: "4300", debit_cents: 100, credit_cents: 0 },
  { entry_id: 17, account_code: "4500", debit_cents: 0, credit_cents: 100 },
  { entry_id: 18, account_code: "4200", debit_cents: 0, credit_cents: 100 }
];

const documents = [
  { id: 1, document_number: "RC-2026-000001", document_kind: "payment_receipt", issue_date: "2026-11-10", amount_cents: 100 }
];

const allSnap = buildAccountingSnapshot({
  entries: allEntries,
  lines: allLines,
  accounts,
  documents,
  period: { period: "all", from: null, to: null },
  requested: { period: "all", from: null, to: null },
  generated_at: "2026-12-24T08:00:00.000Z"
});

assert.equal(allSnap.gross_revenue_credits_cents, 1408);
assert.equal(allSnap.revenue_reversal_debits_cents, 202);
assert.equal(allSnap.ledger_revenue_credits_cents, 1206);
assert.equal(allSnap.commercial_revenue_cents, 205);
assert.equal(allSnap.owner_test_revenue_cents, 1001);
assert.equal(allSnap.processor_fees_cents, 32);
assert.equal(allSnap.refunds_cents, 499);
assert.equal(allSnap.seller_payables_credit_cents, 97);
assert.equal(allSnap.fingerprint_kind, "report");

const monthBounds = periodBounds("month", null, null, Date.parse("2026-12-24T08:00:00.000Z"));
assert.equal(monthBounds.from.slice(0, 10), "2026-11-24");
const monthEntries = allEntries.filter((entry) => entry.occurred_at >= monthBounds.from && entry.occurred_at <= monthBounds.to);
assert.deepEqual(monthEntries.map((entry) => entry.id), [9, 10, 15, 16]);
const monthSnap = buildAccountingSnapshot({
  entries: monthEntries,
  lines: allLines,
  accounts,
  documents,
  period: monthBounds,
  requested: { period: "month", from: null, to: null },
  generated_at: "2026-12-24T08:00:00.000Z"
});
assert.equal(monthSnap.ledger_revenue_credits_cents, 297);
assert.equal(monthSnap.commercial_revenue_cents, 0);
assert.equal(monthSnap.owner_test_revenue_cents, 297);
assert.equal(monthSnap.seller_payables_credit_cents, 0);

const laterMonthSnap = buildAccountingSnapshot({
  entries: monthEntries,
  lines: allLines,
  accounts,
  documents,
  period: periodBounds("month", null, null, Date.parse("2026-12-24T09:15:00.000Z")),
  requested: { period: "month", from: null, to: null },
  generated_at: "2026-12-24T09:15:00.000Z"
});
assert.equal(laterMonthSnap.snapshot_fingerprint, monthSnap.snapshot_fingerprint);

const changedRange = buildAccountingSnapshot({
  entries: allEntries,
  lines: allLines,
  accounts,
  documents,
  period: { period: "all", from: null, to: null },
  requested: { period: "all", from: null, to: null },
  generated_at: "2026-12-24T10:00:00.000Z"
});
assert.notEqual(changedRange.snapshot_fingerprint, monthSnap.snapshot_fingerprint);

const pay = enrichTransactionRow(allEntries.find((row) => row.id === 9), { "9": allLines.filter((line) => line.entry_id === 9) });
const refund = enrichTransactionRow(allEntries.find((row) => row.id === 10), { "10": allLines.filter((line) => line.entry_id === 10) });
assert.equal(pay.amount_cents, 499);
assert.equal(pay.operation_type, "payment_success");
assert.equal(pay.money_direction, "in");
assert.equal(refund.amount_cents, 499);
assert.equal(refund.operation_type, "refund");
assert.equal(refund.money_direction, "out");
assert.equal(moneyDirectionForEntry({ event_kind: "correction" }), "out");

assert.equal(
  translatePaymentDescription("Owner EUR 1.00 live card path verification", "fa"),
  "راستی‌آزمایی مسیر کارت زنده مالک ۱٫۰۰ یورو"
);
const receiptSource = {
  document_kind: "payment_receipt",
  document_number: "RC-2026-000001",
  issue_date: "2026-11-10",
  amount_cents: 100,
  currency: "EUR",
  status: "issued",
  payment_reference: "cs_live_example",
  seller_partita_iva: "04086440791",
  line_items: [{ description: "Owner EUR 1.00 live card path verification", amount_cents: 100 }],
  metadata: { not_a_tax_invoice: true }
};
const receiptFa = buildReceiptPdf(receiptSource, { lang: "fa" });
const receiptFaText = extractPdfText(receiptFa);
assert.match(receiptFaText, /ﮏﻟﺎﻣ/);
assert.match(receiptFaText, /ﺕﺭﺎﮐ/);
assert.match(receiptFaText, /ﺶﻘﻧ/);
assert.doesNotMatch(receiptFaText, /Owner EUR 1.00 live card path verification/);
const receiptEn = buildReceiptPdf(receiptSource, { lang: "en" });
assert.match(extractPdfText(receiptEn), /Owner EUR 1.00 live card path verification/);
assert.equal(receiptSource.line_items[0].description, "Owner EUR 1.00 live card path verification");

const ownerPage = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
const classicPage = fs.readFileSync(path.join(root, "finance.html"), "utf8");
assert.match(ownerPage, /id="financeBackBar"/);
assert.match(ownerPage, /data-i18n="from">از تاریخ/);
assert.match(ownerPage, /data-i18n="to">تا تاریخ/);
assert.match(ownerPage, /receipt-lang-select/);
assert.match(ownerPage, />ایتالیایی</);
assert.match(ownerPage, /سال \/ ماه \/ روز/);
assert.match(classicPage, /سال \/ ماه \/ روز/);
assert.match(ownerPage, /languageLabel/);
assert.match(ownerPage, /col_operation/);
assert.match(ownerPage, /money_direction/);
assert.match(ownerPage, /sessionStorage.setItem\("havkar_owner_finance_ui"/);
assert.match(classicPage, /id="classicBackBtn"/);
assert.match(classicPage, /id="fromDateLabel"/);
assert.match(classicPage, /id="toDateLabel"/);
assert.match(classicPage, /از تاریخ/);
assert.match(classicPage, /تا تاریخ/);
assert.match(classicPage, />فارسی</);
assert.match(classicPage, /حسابداری مالی مالک/);
assert.match(ownerPage, /flex-wrap:wrap/);
assert.doesNotMatch(ownerPage, /\.tabs\{[^}]*overflow-x:auto/);
assert.match(ownerPage, /id="selectedRangeText"/);
assert.match(ownerPage, />فارسی</);
assert.match(classicPage, /href="\/admin.html"/);
assert.match(classicPage, /href="\/profile.html"/);
assert.match(classicPage, /href="\/owner-finance.html"/);
const apiSource = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");
assert.match(apiSource, /id,document_number,document_kind,status,amount_cents,currency,issue_date/);

console.log("HAVKAR_FINANCE_FINAL_CORRECTIONS_TEST_OK");
