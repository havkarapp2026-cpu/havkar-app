import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  buildAccountingSnapshot,
  periodBounds,
  buildAccountantPackFiles,
  buildCopySummaryText,
  buildIncomeSplitSummary,
  isTestFinanceDocument,
  taxCeilingIncomeCents,
  annotateAndFilterDocuments,
  publicFinanceDocument
} from "../lib/havkar-owner-finance-center.cjs";
import { documentsToCsv } from "../lib/havkar-finance-documents.cjs";
import {
  enrichTransactionRow,
  moneyDirectionForEntry
} from "../lib/havkar-finance-reconciliation.cjs";
import { buildReceiptPdf, buildOwnerReportPdf } from "../lib/havkar-finance-pdf.cjs";
import { translatePaymentDescription } from "../lib/havkar-finance-pdf-i18n.cjs";
import { extractPdfText } from "./helpers/extract-pdf-text.mjs";
import {
  filterDocumentsByIssueDate,
  normalizeCsvIssueDateBound,
  issueDateCalendarBounds,
  inclusiveOccurredAtBound
} from "../lib/havkar-finance-documents.cjs";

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
assert.equal(allSnap.owner_test_refunds_cents, 499);
assert.equal(allSnap.commercial_refunds_cents, 0);
assert.equal(allSnap.commercial_net_cents, 205);
assert.equal(allSnap.seller_payables_credit_cents, 97);
assert.equal(allSnap.fingerprint_kind, "report");
assert.equal(allSnap.tax_ceiling_income_cents, 205);
assert.equal(taxCeilingIncomeCents(allSnap), 205);
assert.equal(buildIncomeSplitSummary(allSnap).forfettario_ceiling.ytd_havkar_income_cents, 205);
assert.equal(allSnap.tax_ceiling_income_cents === allSnap.ledger_revenue_credits_cents, false);
assert.equal(isTestFinanceDocument({
  document_number: "HAS164-TEST-DOC-001",
  payment_reference: "HAS164-TEST-ADS-DAY",
  metadata: { owner_test: true, has164_test: true, facsimile_only: true }
}), true);
assert.equal(isTestFinanceDocument({
  document_number: "RC-2026-000001",
  payment_reference: "pi_real",
  metadata: {}
}), false);
const classifiedDocs = annotateAndFilterDocuments(
  [
    {
      id: 6,
      document_number: "HAS164-TEST-DOC-001",
      document_kind: "payment_receipt",
      payment_reference: "HAS164-TEST-ADS-DAY",
      issue_date: "2026-12-12",
      amount_cents: 12000,
      currency: "EUR",
      metadata: { owner_test: true, has164_test: true, facsimile_only: true }
    },
    {
      id: 1,
      document_number: "RC-2026-000001",
      document_kind: "payment_receipt",
      payment_reference: "pi_real",
      issue_date: "2026-11-10",
      amount_cents: 100,
      currency: "EUR",
      metadata: {}
    }
  ],
  [{ id: 1, entry_ref: "HAS164-TEST-ADS-DAY", revenue_stream: "ads" }],
  {}
);
assert.equal(classifiedDocs[0].document_class, "test");
assert.equal(classifiedDocs[0].revenue_stream, "ads");
assert.equal(classifiedDocs[1].document_class, "recorded");
assert.equal(publicFinanceDocument(classifiedDocs[0]).metadata, undefined);
assert.match(documentsToCsv(classifiedDocs), /document_class/);
assert.match(documentsToCsv(classifiedDocs), /HAS164-TEST-DOC-001[\s\S]*test/);
assert.equal(
  annotateAndFilterDocuments(classifiedDocs, [], { accounting_role: "owner_test" }).length,
  1
);
assert.equal(
  annotateAndFilterDocuments(classifiedDocs, [], { q: "HAS164-TEST-DOC-001" }).length,
  1
);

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
assert.match(ownerPage, /scrollIntoView/);
assert.match(ownerPage, /scrollMarginTop/);
assert.match(ownerPage, /document_count/);
assert.match(ownerPage, /stat_test_receipts/);
assert.match(ownerPage, /doc_test/);
assert.match(ownerPage, /reconBusy/);
assert.match(ownerPage, /backfill_stellar_settlements", \{\}, "POST"/);
assert.match(ownerPage, /effectiveRangeDays/);
assert.doesNotMatch(ownerPage, /item\.entries \|\| 0/);
assert.match(classicPage, /normalizeLang/);
assert.match(ownerPage, />فارسی</);
assert.match(classicPage, /href="\/admin.html"/);
assert.match(classicPage, /href="\/profile.html"/);
assert.match(classicPage, /href="\/owner-finance.html"/);
const apiSource = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");
assert.match(apiSource, /id,document_number,document_kind,status,amount_cents,currency,issue_date/);
assert.match(apiSource, /backfill_stellar_settlements[\s\S]*POST required/);
assert.match(classicPage, /classicCsvExportUrl/);
assert.match(classicPage, /qs.set\("from", from\)/);
assert.match(classicPage, /qs.set\("to", to\)/);
assert.match(apiSource, /normalizeCsvIssueDateBound/);
assert.match(apiSource, /filterDocumentsByIssueDate/);
assert.match(apiSource, /fetchFinanceDocuments/);
assert.match(apiSource, /paginateDashboardListedDocuments/);
const documentsSource = fs.readFileSync(
  path.join(root, "lib/havkar-finance-documents.cjs"),
  "utf8"
);
assert.match(documentsSource, /gte\("issue_date"/);
assert.match(documentsSource, /lte\("issue_date"/);
assert.match(documentsSource, /\.range\(/);

assert.deepEqual(normalizeCsvIssueDateBound(""), { ok: true, date: null });
assert.deepEqual(normalizeCsvIssueDateBound("2026-11-22"), { ok: true, date: "2026-11-22" });
assert.equal(normalizeCsvIssueDateBound("22/11/2026").ok, false);
assert.equal(normalizeCsvIssueDateBound("2026-02-31").ok, false);

const productionReceipts = [
  { document_number: "RC-2026-000003", issue_date: "2026-11-09", amount_cents: 102 },
  { document_number: "RC-2026-000001", issue_date: "2026-11-10", amount_cents: 100 },
  { document_number: "RC-2026-000002", issue_date: "2026-11-12", amount_cents: 100 },
  { document_number: "RC-2026-000004", issue_date: "2026-11-22", amount_cents: 100 },
  { document_number: "RC-2026-000005", issue_date: "2026-11-23", amount_cents: 102 },
  { document_number: "RC-2026-000006", issue_date: "2026-11-23", amount_cents: 100 }
];
assert.equal(filterDocumentsByIssueDate(productionReceipts).length, 6);
assert.deepEqual(
  filterDocumentsByIssueDate(productionReceipts, "2026-11-22", "2026-11-23").map((row) => row.document_number),
  ["RC-2026-000004", "RC-2026-000005", "RC-2026-000006"]
);
assert.equal(filterDocumentsByIssueDate(productionReceipts, "2026-12-01", "2026-12-24").length, 0);
assert.equal(filterDocumentsByIssueDate(productionReceipts, "2026-11-10", null).length, 5);
assert.equal(filterDocumentsByIssueDate(productionReceipts, null, "2026-11-10").length, 2);

const customDayBounds = periodBounds(
  "custom",
  "2026-11-22",
  "2026-11-23",
  Date.parse("2026-12-24T08:00:00.000Z")
);
assert.equal(customDayBounds.from, "2026-11-22T00:00:00.000Z");
assert.equal(customDayBounds.to, "2026-11-23T23:59:59.999Z");
assert.equal(inclusiveOccurredAtBound("2026-11-23", "to"), "2026-11-23T23:59:59.999Z");
assert.equal(inclusiveOccurredAtBound("2026-11-22", "from"), "2026-11-22T00:00:00.000Z");
assert.equal(
  inclusiveOccurredAtBound("2026-11-23T04:22:45.000Z", "to"),
  "2026-11-23T04:22:45.000Z"
);
const isoBounds = periodBounds(
  "custom",
  "2026-11-22T08:00:00.000Z",
  "2026-11-23T04:22:45.000Z"
);
assert.equal(isoBounds.from, "2026-11-22T08:00:00.000Z");
assert.equal(isoBounds.to, "2026-11-23T04:22:45.000Z");

const monthCalendar = issueDateCalendarBounds(monthBounds.from, monthBounds.to);
assert.equal(monthCalendar.from, "2026-11-24");
assert.equal(
  filterDocumentsByIssueDate(
    productionReceipts,
    monthCalendar.from,
    monthCalendar.to
  ).length,
  0
);
const allBounds = periodBounds("all", null, null, Date.parse("2026-12-24T08:00:00.000Z"));
const allCalendar = issueDateCalendarBounds(allBounds.from, allBounds.to);
assert.equal(
  filterDocumentsByIssueDate(
    productionReceipts,
    allCalendar.from,
    allCalendar.to
  ).length,
  6
);
const customCalendar = issueDateCalendarBounds(customDayBounds.from, customDayBounds.to);
const customReceipts = filterDocumentsByIssueDate(
  productionReceipts,
  customCalendar.from,
  customCalendar.to
);
assert.deepEqual(
  customReceipts.map((row) => row.document_number),
  ["RC-2026-000004", "RC-2026-000005", "RC-2026-000006"]
);
const customEntries = allEntries.filter(
  (entry) =>
    entry.occurred_at >= customDayBounds.from &&
    entry.occurred_at <= customDayBounds.to
);
assert.deepEqual(
  customEntries.map((entry) => entry.id),
  [4, 5, 6, 7, 8, 17]
);
const customSnap = buildAccountingSnapshot({
  entries: customEntries,
  lines: allLines,
  accounts,
  documents: customReceipts,
  period: customDayBounds,
  requested: { period: "custom", from: "2026-11-22", to: "2026-11-23" },
  generated_at: "2026-12-24T08:00:00.000Z"
});
assert.equal(customSnap.documents.total, customReceipts.length);
assert.equal(customSnap.ledger_revenue_credits_cents, 604);
assert.equal(customSnap.seller_payables_credit_cents, 0);
assert.equal(customSnap.journal_entry_count, customEntries.length);

const monthDocs = filterDocumentsByIssueDate(
  productionReceipts,
  monthCalendar.from,
  monthCalendar.to
);
const alignedMonthSnap = buildAccountingSnapshot({
  entries: monthEntries,
  lines: allLines,
  accounts,
  documents: monthDocs,
  period: monthBounds,
  requested: { period: "month", from: null, to: null },
  generated_at: "2026-12-24T08:00:00.000Z"
});
assert.equal(alignedMonthSnap.documents.total, 0);
assert.equal(alignedMonthSnap.ledger_revenue_credits_cents, 297);
assert.equal(alignedMonthSnap.commercial_revenue_cents, 0);

assert.match(ownerPage, /downloadUrlFor\("export_csv"\)/);
assert.match(ownerPage, /date_basis_note/);
assert.match(ownerPage, /تراکنش‌ها بر اساس زمان وقوع · اسناد بر اساس تاریخ صدور/);
assert.match(ownerPage, /showDashboardLoadError/);
assert.match(ownerPage, /schema_load_failed/);
assert.match(classicPage, /date_basis_note/);
assert.match(classicPage, /تراکنش‌ها بر اساس زمان وقوع · اسناد بر اساس تاریخ صدور/);
assert.doesNotMatch(ownerPage, /تراکنش‌ها: occurred_at · اسناد و سی‌اس‌وی: issue_date/);
assert.doesNotMatch(classicPage, /تراکنش‌ها: occurred_at · اسناد و سی‌اس‌وی: issue_date/);
assert.match(apiSource, /receipt_code,lifecycle_status,created_at/);
assert.doesNotMatch(apiSource, /esito_code,lifecycle,recorded_at/);
assert.match(apiSource, /inclusiveOccurredAtBound/);
assert.match(apiSource, /issueDateCalendarBounds/);
assert.match(apiSource, /filters\.period/);
assert.match(apiSource, /pdfDocs/);
assert.match(apiSource, /packDocs/);
const centerSource = fs.readFileSync(
  path.join(root, "lib/havkar-owner-finance-center.cjs"),
  "utf8"
);
assert.match(centerSource, /filterDocumentsByIssueDate/);
assert.match(centerSource, /Transaction date basis: occurred_at/);
assert.match(centerSource, /Document date basis: issue_date/);
const pdfSource = fs.readFileSync(path.join(root, "lib/havkar-finance-pdf.cjs"), "utf8");
assert.match(pdfSource, /Base date registrazioni: occurred_at/);
assert.match(pdfSource, /Base date documenti: issue_date/);

const alignedCopy = buildCopySummaryText({
  period: customDayBounds,
  snapshot_fingerprint: customSnap.snapshot_fingerprint,
  documents_summary: customSnap.documents,
  nets: {
    havkar_revenue_credits_cents: customSnap.ledger_revenue_credits_cents,
    commercial_revenue_cents: customSnap.commercial_revenue_cents,
    owner_test_revenue_cents: customSnap.owner_test_revenue_cents,
    processor_fees_cents: customSnap.processor_fees_cents,
    refunds_cents: customSnap.refunds_cents,
    flow_through_liability_cents: customSnap.flow_through_liability_cents,
    commercial_net_cents: customSnap.commercial_net_cents
  },
  comparison: { current_entry_count: customSnap.journal_entry_count },
  reconciliation: {
    matched_count: customSnap.matched_count,
    duplicate_exception_count: customSnap.duplicate_exception_count,
    unreconciled_count: customSnap.unreconciled_count
  }
});
assert.match(alignedCopy, /Transaction date basis: occurred_at/);
assert.match(alignedCopy, /Document date basis: issue_date/);
assert.match(alignedCopy, /Documents in range: 3/);
const alignedPdf = extractPdfText(buildOwnerReportPdf(customSnap, customReceipts));
assert.match(alignedPdf, /occurred_at/);
assert.match(alignedPdf, /issue_date/);
assert.match(alignedPdf, /RC-2026-000004/);
assert.doesNotMatch(alignedPdf, /RC-2026-000001/);
const alignedPack = buildAccountantPackFiles(
  {
    accounting: customSnap,
    snapshot_fingerprint: customSnap.snapshot_fingerprint,
    documents_summary: customSnap.documents,
    date_basis: {
      transactions: "occurred_at",
      documents: "issue_date"
    },
    nets: {
      havkar_revenue_credits_cents: customSnap.ledger_revenue_credits_cents,
      commercial_revenue_cents: customSnap.commercial_revenue_cents
    },
    period_entries: [],
    recent_transactions: [],
    lines_by_entry_id: {}
  },
  customReceipts
);
assert.equal(alignedPack.ok, true);
assert.equal(
  JSON.parse(alignedPack.files["financial-summary.json"]).documents.total,
  3
);
assert.equal(
  alignedPack.files["documents.csv"].trim().split("\n").length - 1,
  3
);
assert.match(alignedPack.files["documents.csv"], /RC-2026-000004/);
assert.doesNotMatch(alignedPack.files["documents.csv"], /RC-2026-000001/);

function fingerprintOutputs(snapshot, requested) {
  const dashboard = {
    ok: true,
    period: snapshot.period,
    accounting: snapshot,
    snapshot_fingerprint: snapshot.snapshot_fingerprint,
    nets: {
      havkar_revenue_credits_cents: snapshot.ledger_revenue_credits_cents,
      commercial_revenue_cents: snapshot.commercial_revenue_cents,
      owner_test_revenue_cents: snapshot.owner_test_revenue_cents,
      processor_fees_cents: snapshot.processor_fees_cents,
      refunds_cents: snapshot.refunds_cents,
      flow_through_liability_cents: snapshot.flow_through_liability_cents,
      commercial_net_cents: snapshot.commercial_net_cents
    },
    comparison: { current_entry_count: snapshot.journal_entry_count },
    reconciliation: {
      matched_count: snapshot.matched_count,
      duplicate_exception_count: snapshot.duplicate_exception_count,
      unreconciled_count: snapshot.unreconciled_count
    },
    recent_transactions: [],
    period_entries: [],
    lines_by_entry_id: {},
    requested
  };
  const copy = buildCopySummaryText(dashboard);
  const pdfText = extractPdfText(buildOwnerReportPdf(snapshot, documents));
  const pack = buildAccountantPackFiles(dashboard, documents);
  const manifest = JSON.parse(pack.files["manifest.json"]);
  const summaryJson = JSON.parse(pack.files["financial-summary.json"]);
  return {
    dashboard: dashboard.snapshot_fingerprint,
    json: snapshot.snapshot_fingerprint,
    copy,
    pdfText,
    zip: pack.snapshot_fingerprint,
    manifest: manifest.snapshot_fingerprint,
    summaryJson: summaryJson.snapshot_fingerprint,
    packOk: pack.ok
  };
}

const allOutputs = fingerprintOutputs(allSnap, { period: "all", from: null, to: null });
const monthOutputs = fingerprintOutputs(monthSnap, { period: "month", from: null, to: null });
assert.equal(allOutputs.packOk, true);
assert.equal(allOutputs.dashboard, allSnap.snapshot_fingerprint);
assert.equal(allOutputs.json, allSnap.snapshot_fingerprint);
assert.equal(allOutputs.zip, allSnap.snapshot_fingerprint);
assert.equal(allOutputs.manifest, allSnap.snapshot_fingerprint);
assert.equal(allOutputs.summaryJson, allSnap.snapshot_fingerprint);
assert.match(allOutputs.copy, new RegExp("Report fingerprint: " + allSnap.snapshot_fingerprint));
assert.match(allOutputs.pdfText, new RegExp(allSnap.snapshot_fingerprint));
assert.equal(monthOutputs.zip, monthSnap.snapshot_fingerprint);
assert.equal(monthOutputs.manifest, monthSnap.snapshot_fingerprint);
assert.match(monthOutputs.copy, new RegExp("Report fingerprint: " + monthSnap.snapshot_fingerprint));
assert.match(monthOutputs.pdfText, new RegExp(monthSnap.snapshot_fingerprint));
assert.notEqual(allSnap.snapshot_fingerprint, monthSnap.snapshot_fingerprint);

console.log("HAVKAR_FINANCE_FINAL_CORRECTIONS_TEST_OK");
