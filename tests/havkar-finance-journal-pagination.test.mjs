import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  fetchFinanceJournalEntries,
  fetchFinanceJournalLines,
  FINANCE_JOURNAL_PAGE_SIZE
} from "../lib/havkar-finance-journal.cjs";
import {
  buildDashboard,
  buildAccountantPackFiles,
  buildExcelSpreadsheetMl,
  paginateDashboardListedRows,
  DASHBOARD_TRANSACTION_PAGE_SIZE
} from "../lib/havkar-owner-finance-center.cjs";
import { buildOwnerSummary } from "../lib/havkar-finance-api.cjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SIZES = [501, 1001, 10000, 100000];
const RESPONSE_LIMIT_BYTES = Math.floor(4.5 * 1024 * 1024);
const FILTER_FROM = "2026-12-01";
const FILTER_TO = "2026-12-31";

function pad(value, width) {
  return String(value).padStart(width, "0");
}

function compareBound(left, right) {
  const leftNum = Number(left);
  const rightNum = Number(right);
  if (
    left !== "" &&
    left != null &&
    right !== "" &&
    right != null &&
    Number.isFinite(leftNum) &&
    Number.isFinite(rightNum)
  ) {
    return leftNum === rightNum ? 0 : leftNum > rightNum ? 1 : -1;
  }
  const leftText = String(left || "");
  const rightText = String(right || "");
  if (leftText === rightText) return 0;
  return leftText > rightText ? 1 : -1;
}

function isRefund(id) {
  return id % 10 === 0;
}

function occurredAt(id) {
  return id % 2 === 0 ? "2026-11-10T12:00:00.000Z" : "2026-12-10T12:00:00.000Z";
}

function makeJournal(count) {
  const entries = [];
  const lines = [];
  let lineId = 1;
  for (let i = 1; i <= count; i += 1) {
    const refund = isRefund(i);
    entries.push({
      id: i,
      entry_ref: "JE-SYN-" + pad(i, 6),
      occurred_at: occurredAt(i),
      currency: "EUR",
      memo: refund ? "Synthetic refund" : "Synthetic payment",
      source_system: "synthetic",
      source_object_id: "syn-" + i,
      reconciliation_status: "matched",
      event_kind: refund ? "refund" : "payment_success",
      revenue_stream: "other",
      commercial_model: "direct",
      is_havkar_revenue: !refund,
      is_flow_through: false,
      original_amount_cents: 100,
      eur_amount_cents: 100,
      tax_status: "not_classified",
      metadata: {}
    });
    if (refund) {
      lines.push({
        id: lineId,
        entry_id: i,
        account_code: "5100",
        debit_cents: 100,
        credit_cents: 0
      });
      lineId += 1;
      lines.push({
        id: lineId,
        entry_id: i,
        account_code: "1000",
        debit_cents: 0,
        credit_cents: 100
      });
      lineId += 1;
    } else {
      lines.push({
        id: lineId,
        entry_id: i,
        account_code: "1000",
        debit_cents: 100,
        credit_cents: 0
      });
      lineId += 1;
      lines.push({
        id: lineId,
        entry_id: i,
        account_code: "4400",
        debit_cents: 0,
        credit_cents: 100
      });
      lineId += 1;
    }
  }
  return { entries: entries, lines: lines };
}

function expectedCounts(count) {
  let refunds = 0;
  let payments = 0;
  let december = 0;
  let decemberPayments = 0;
  let decemberRefunds = 0;
  for (let i = 1; i <= count; i += 1) {
    const refund = isRefund(i);
    if (refund) refunds += 1;
    else payments += 1;
    if (i % 2 === 1) {
      december += 1;
      if (refund) decemberRefunds += 1;
      else decemberPayments += 1;
    }
  }
  return {
    entries: count,
    lines: count * 2,
    refunds: refunds,
    payments: payments,
    revenue_cents: payments * 100,
    refunds_cents: refunds * 100,
    december: december,
    december_revenue_cents: decemberPayments * 100,
    december_refunds_cents: decemberRefunds * 100
  };
}

function createFinanceDb(journal, options) {
  const opts = options || {};
  const tables = {
    havkar_finance_documents: [],
    havkar_finance_journal_entries: journal.entries,
    havkar_finance_journal_lines: journal.lines,
    havkar_finance_accounts: [
      { code: "1000", account_type: "asset", is_havkar_owned: true, name: "cash" },
      { code: "4400", account_type: "revenue", is_havkar_owned: true, name: "revenue" },
      { code: "5100", account_type: "expense", is_havkar_owned: true, name: "refunds" }
    ],
    havkar_finance_center_features: [],
    havkar_finance_issuance_gates: [
      {
        id: true,
        tax_invoicing_enabled: false,
        sdi_enabled: false,
        foreign_pdf_email_enabled: false
      }
    ],
    havkar_finance_webhook_recovery: []
  };

  return {
    from(name) {
      const state = {
        filters: [],
        orders: [],
        range: null,
        limit: null,
        single: false,
        head: false
      };
      const api = {
        select(_cols, selectOpts) {
          if (selectOpts && selectOpts.head) state.head = true;
          return api;
        },
        eq(col, value) {
          state.filters.push(function (row) {
            return row[col] === value;
          });
          return api;
        },
        gte(col, value) {
          state.filters.push(function (row) {
            return compareBound(row[col], value) >= 0;
          });
          return api;
        },
        lte(col, value) {
          state.filters.push(function (row) {
            return compareBound(row[col], value) <= 0;
          });
          return api;
        },
        lt(col, value) {
          state.filters.push(function (row) {
            return compareBound(row[col], value) < 0;
          });
          return api;
        },
        order(col, orderOpts) {
          state.orders.push({
            col: col,
            ascending: !(orderOpts && orderOpts.ascending === false)
          });
          return api;
        },
        range(from, to) {
          state.range = { from: from, to: to };
          return api;
        },
        limit(value) {
          state.limit = value;
          return api;
        },
        maybeSingle() {
          state.single = true;
          return api;
        },
        then(resolve, reject) {
          return Promise.resolve()
            .then(function () {
              let rows = tables[name] || [];
              state.filters.forEach(function (fn) {
                rows = rows.filter(fn);
              });
              rows = rows.slice();
              for (let i = state.orders.length - 1; i >= 0; i -= 1) {
                const order = state.orders[i];
                rows.sort(function (a, b) {
                  const av = a[order.col];
                  const bv = b[order.col];
                  if (av === bv) return 0;
                  if (av == null) return 1;
                  if (bv == null) return -1;
                  const cmp = av > bv ? 1 : -1;
                  return order.ascending ? cmp : -cmp;
                });
              }
              if (opts.ignoreRange !== true && state.range) {
                rows = rows.slice(state.range.from, state.range.to + 1);
              }
              const cap = opts.maxRows || 1000;
              if (rows.length > cap) rows = rows.slice(0, cap);
              else if (state.limit != null && !state.range) {
                rows = rows.slice(0, state.limit);
              }
              if (state.single) {
                return { data: rows[0] || null, error: null, count: rows.length };
              }
              if (state.head) {
                return { data: null, error: null, count: rows.length };
              }
              return { data: rows, error: null, count: rows.length };
            })
            .then(resolve, reject);
        }
      };
      return api;
    }
  };
}

function csvRowCount(csv) {
  return String(csv || "")
    .trim()
    .split("\n")
    .filter(Boolean).length - 1;
}

function excelEntryCount(body) {
  const text = Buffer.isBuffer(body) ? body.toString("utf8") : String(body || "");
  const found = new Set();
  const re = /JE-SYN-\d{6}/g;
  let match = re.exec(text);
  while (match) {
    found.add(match[0]);
    match = re.exec(text);
  }
  return found.size;
}

function heapMb() {
  return Math.round((process.memoryUsage().heapUsed / 1024 / 1024) * 10) / 10;
}

function rssMb() {
  return Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
}

const apiSource = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");
const centerSource = fs.readFileSync(
  path.join(root, "lib/havkar-owner-finance-center.cjs"),
  "utf8"
);
const reconSource = fs.readFileSync(
  path.join(root, "lib/havkar-finance-reconciliation.cjs"),
  "utf8"
);
const journalSource = fs.readFileSync(
  path.join(root, "lib/havkar-finance-journal.cjs"),
  "utf8"
);
assert.match(centerSource, /fetchFinanceJournalEntries/);
assert.match(centerSource, /fetchFinanceJournalLines/);
assert.match(apiSource, /fetchFinanceJournalEntries/);
assert.match(apiSource, /fetchFinanceJournalLines/);
assert.match(reconSource, /fetchFinanceJournalEntries/);
assert.match(apiSource, /sendFinanceDownload/);
assert.match(apiSource, /paginateDashboardListedRows/);
assert.doesNotMatch(centerSource, /\.limit\(500\)/);
assert.doesNotMatch(reconSource, /\.limit\(1000\)/);
assert.doesNotMatch(apiSource, /my_receipts[\s\S]{0,400}\.limit\(100\)/);
assert.doesNotMatch(journalSource, /\.limit\(/);
assert.equal(FINANCE_JOURNAL_PAGE_SIZE, 1000);

const stalledJournal = makeJournal(5);
const stalled = await fetchFinanceJournalEntries(
  createFinanceDb(stalledJournal, { ignoreRange: true, maxRows: 1000 }),
  { select: "id,entry_ref,occurred_at", pageSize: 2 }
);
assert.equal(stalled.data, null);
assert.equal(stalled.error && stalled.error.message, "journal_pagination_stalled");

const truncatedJournal = makeJournal(501);
const truncatedEntries = await fetchFinanceJournalEntries(
  createFinanceDb(truncatedJournal, { maxRows: 40 }),
  {
    select: "id,entry_ref,occurred_at",
    pageSize: 1000
  }
);
assert.equal(truncatedEntries.error, null);
assert.equal(truncatedEntries.data.length, 501);
const truncatedLines = await fetchFinanceJournalLines(
  createFinanceDb(truncatedJournal, { maxRows: 40 }),
  { pageSize: 1000 }
);
assert.equal(truncatedLines.error, null);
assert.equal(truncatedLines.data.length, 1002);

const measurements = [];

for (const size of SIZES) {
  console.error("journal size start", size, "rss_mb", rssMb());
  const expected = expectedCounts(size);
  const journal = makeJournal(size);
  const db = createFinanceDb(journal, { maxRows: 1000 });
  const beforeHeap = heapMb();
  const started = process.hrtime.bigint();

  const allEntries = await fetchFinanceJournalEntries(db, {
    select: "id,entry_ref,occurred_at,event_kind"
  });
  assert.equal(allEntries.error, null);
  assert.equal(allEntries.data.length, size);
  assert.equal(new Set(allEntries.data.map(function (row) { return row.id; })).size, size);

  const allLines = await fetchFinanceJournalLines(db, {});
  assert.equal(allLines.error, null);
  assert.equal(allLines.data.length, expected.lines);

  const dashboardAll = await buildDashboard(db, { period: "all", env: {} });
  assert.equal(dashboardAll.ok, true);
  assert.equal(dashboardAll.period_entries.length, size);
  assert.equal(dashboardAll.comparison.current_entry_count, size);
  assert.equal(dashboardAll.accounting.journal_entry_count, size);
  assert.equal(dashboardAll.accounting.ledger_revenue_credits_cents, expected.revenue_cents);
  assert.equal(dashboardAll.accounting.refunds_cents, expected.refunds_cents);
  assert.equal(dashboardAll.refund_count, expected.refunds);
  assert.equal(dashboardAll.sections.snapshot_counts.refunds, expected.refunds);
  assert.equal(dashboardAll.recent_refunds.length, expected.refunds);

  const listedIds = [];
  let offset = 0;
  let dashboardBytes = 0;
  let pageCount = 0;
  while (true) {
    const page = paginateDashboardListedRows(dashboardAll, {
      tx_limit: DASHBOARD_TRANSACTION_PAGE_SIZE,
      tx_offset: offset,
      limit: 200,
      offset: 0
    });
    const pageJson = JSON.stringify(page);
    dashboardBytes = Math.max(dashboardBytes, Buffer.byteLength(pageJson));
    assert.equal(page.comparison.current_entry_count, size);
    assert.equal(page.accounting.journal_entry_count, size);
    assert.equal(page.accounting.ledger_revenue_credits_cents, expected.revenue_cents);
    assert.equal(page.refund_count, expected.refunds);
    assert.equal(page.transactions_page.total, size);
    assert.ok(page.period_entries.length <= DASHBOARD_TRANSACTION_PAGE_SIZE);
    assert.ok(Buffer.byteLength(pageJson) < RESPONSE_LIMIT_BYTES);
    page.period_entries.forEach(function (row) {
      listedIds.push(row.id);
    });
    pageCount += 1;
    if (!page.transactions_page.has_more) break;
    offset = page.transactions_page.next_offset;
  }
  assert.equal(listedIds.length, size);
  assert.equal(new Set(listedIds).size, size);
  assert.equal(listedIds.includes(1), true);
  assert.equal(listedIds.includes(size), true);

  const refundIds = [];
  let refundOffset = 0;
  while (true) {
    const page = paginateDashboardListedRows(dashboardAll, {
      tx_limit: DASHBOARD_TRANSACTION_PAGE_SIZE,
      tx_offset: refundOffset
    });
    (page.sections.refunds || []).forEach(function (row) {
      refundIds.push(row.id);
    });
    if (!page.section_pages.refunds.has_more) break;
    refundOffset = page.section_pages.refunds.next_offset;
  }
  assert.equal(refundIds.length, expected.refunds);
  assert.equal(new Set(refundIds).size, expected.refunds);

  const dashboardFiltered = await buildDashboard(db, {
    period: "custom",
    from: FILTER_FROM,
    to: FILTER_TO,
    env: {}
  });
  assert.equal(dashboardFiltered.ok, true);
  assert.equal(dashboardFiltered.period_entries.length, expected.december);
  assert.equal(
    dashboardFiltered.accounting.ledger_revenue_credits_cents,
    expected.december_revenue_cents
  );
  assert.equal(
    dashboardFiltered.accounting.refunds_cents,
    expected.december_refunds_cents
  );

  const classicAll = await buildOwnerSummary(db, null, null);
  assert.equal(classicAll.error, undefined);
  assert.equal(classicAll.data.journal_entry_count, size);
  assert.equal(classicAll.data.ledger_revenue_credits_cents, expected.revenue_cents);
  assert.equal(classicAll.data.refunds_cents, expected.refunds_cents);
  assert.equal(
    classicAll.data.snapshot_fingerprint,
    dashboardAll.snapshot_fingerprint
  );

  const classicFiltered = await buildOwnerSummary(db, FILTER_FROM, FILTER_TO);
  assert.equal(classicFiltered.error, undefined);
  assert.equal(classicFiltered.data.journal_entry_count, expected.december);
  assert.equal(
    classicFiltered.data.ledger_revenue_credits_cents,
    expected.december_revenue_cents
  );

  const packStarted = process.hrtime.bigint();
  const pack = buildAccountantPackFiles(dashboardAll, dashboardAll.documents);
  const packMs = Number(process.hrtime.bigint() - packStarted) / 1e6;
  assert.equal(pack.ok, true);
  assert.equal(csvRowCount(pack.files["transactions.csv"]), size);
  assert.equal(csvRowCount(pack.files["refunds.csv"]), expected.refunds);
  assert.match(pack.files["transactions.csv"], /JE-SYN-000001/);
  assert.match(
    pack.files["transactions.csv"],
    new RegExp("JE-SYN-" + pad(size, 6))
  );
  assert.equal(
    pack.accounting.ledger_revenue_credits_cents,
    expected.revenue_cents
  );
  assert.equal(pack.snapshot_fingerprint, dashboardAll.snapshot_fingerprint);

  const excelStarted = process.hrtime.bigint();
  const excel = buildExcelSpreadsheetMl(dashboardAll);
  const excelMs = Number(process.hrtime.bigint() - excelStarted) / 1e6;
  assert.equal(excel.ok, true);
  assert.equal(excelEntryCount(excel.body), size);

  const packJsonBytes = Buffer.byteLength(
    JSON.stringify({
      ok: true,
      files: {
        "transactions.csv": pack.files["transactions.csv"],
        "refunds.csv": pack.files["refunds.csv"],
        "documents.csv": pack.files["documents.csv"],
        "financial-summary.csv": pack.files["financial-summary.csv"],
        "financial-summary.json": pack.files["financial-summary.json"],
        "manifest.json": pack.files["manifest.json"],
        "adjustments-audit.csv": pack.files["adjustments-audit.csv"]
      }
    })
  );

  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  measurements.push({
    journal_entries: size,
    journal_lines: expected.lines,
    payments: expected.payments,
    refunds: expected.refunds,
    revenue_cents: expected.revenue_cents,
    refunds_cents: expected.refunds_cents,
    december_entries: expected.december,
    dashboard_all: dashboardAll.accounting.journal_entry_count,
    dashboard_filtered: dashboardFiltered.accounting.journal_entry_count,
    classic_all: classicAll.data.journal_entry_count,
    classic_filtered: classicFiltered.data.journal_entry_count,
    listed_entries: listedIds.length,
    listed_refunds: refundIds.length,
    dashboard_pages: pageCount,
    dashboard_response_bytes: dashboardBytes,
    transactions_csv_rows: csvRowCount(pack.files["transactions.csv"]),
    refunds_csv_rows: csvRowCount(pack.files["refunds.csv"]),
    transactions_csv_bytes: Buffer.byteLength(pack.files["transactions.csv"]),
    excel_bytes: excel.body.length,
    pack_zip_bytes: pack.zip.length,
    pack_json_bytes: packJsonBytes,
    excel_over_response_limit: excel.body.length > RESPONSE_LIMIT_BYTES,
    pack_zip_over_response_limit: pack.zip.length > RESPONSE_LIMIT_BYTES,
    pack_json_over_response_limit: packJsonBytes > RESPONSE_LIMIT_BYTES,
    fingerprint: dashboardAll.snapshot_fingerprint,
    elapsed_ms: Math.round(elapsedMs),
    pack_ms: Math.round(packMs),
    excel_ms: Math.round(excelMs),
    heap_before_mb: beforeHeap,
    heap_after_mb: heapMb(),
    rss_after_mb: rssMb()
  });
  console.error("journal size done", size, "rss_mb", rssMb());
}

const ownerPageSource = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
assert.match(ownerPageSource, /transactions_page/);
assert.match(ownerPageSource, /tx_limit/);
assert.match(ownerPageSource, /collectTransactionMatches/);
assert.match(ownerPageSource, /refund_count/);

const outPath =
  process.env.HK_FINANCE_JOURNAL_METRICS ||
  "/tmp/havkar-finance-journal-pagination-metrics.json";
fs.writeFileSync(outPath, JSON.stringify(measurements, null, 2));
console.log(JSON.stringify(measurements, null, 2));
console.log("havkar-finance-journal-pagination.test.mjs ok");
