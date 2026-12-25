import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  fetchFinanceDocuments,
  filterDocumentsByIssueDate,
  documentsToCsv,
  FINANCE_DOCUMENT_PAGE_SIZE
} from "../lib/havkar-finance-documents.cjs";
import {
  buildDashboard,
  buildAccountantPackFiles,
  buildExcelSpreadsheetMl,
  paginateDashboardListedDocuments,
  DASHBOARD_DOCUMENT_PAGE_SIZE
} from "../lib/havkar-owner-finance-center.cjs";
import { buildOwnerSummary } from "../lib/havkar-finance-api.cjs";
import { buildOwnerReportPdf } from "../lib/havkar-finance-pdf.cjs";
import { extractPdfText } from "./helpers/extract-pdf-text.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SIZES = [201, 1000, 10000];
const RESPONSE_LIMIT_BYTES = Math.floor(4.5 * 1024 * 1024);
const FILTER_FROM = "2026-12-01";
const FILTER_TO = "2026-12-31";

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

function makeDocuments(count) {
  const rows = [];
  for (let i = 1; i <= count; i += 1) {
    rows.push({
      id: i,
      document_number: "RC-SYN-" + String(i).padStart(5, "0"),
      document_kind: "payment_receipt",
      status: "issued",
      invoice_status: "ISSUED",
      amount_cents: 100,
      tax_cents: 0,
      currency: "EUR",
      issue_date: i % 2 === 0 ? "2026-11-10" : "2026-12-10",
      sdi_status: "not_applicable",
      payment_reference: "syn-" + i,
      customer_email: null,
      sdi_ready: false,
      sdi_submitted: false,
      internal_pdf_not_sdi: true,
      metadata: {},
      line_items: [{ description: "Synthetic receipt", amount_cents: 100 }],
      seller_legal_name: "HAVKAR",
      seller_address: "n/a",
      seller_rea: "n/a",
      seller_partita_iva: null
    });
  }
  return rows;
}

function expectedDecemberCount(count) {
  return Math.ceil(count / 2);
}

function createFinanceDb(documents, options) {
  const opts = options || {};
  const tables = {
    havkar_finance_documents: documents,
    havkar_finance_journal_entries: [],
    havkar_finance_journal_lines: [],
    havkar_finance_accounts: [
      { code: "1000", account_type: "asset", is_havkar_owned: true, name: "cash" },
      { code: "4400", account_type: "revenue", is_havkar_owned: true, name: "revenue" }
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
              let rows = (tables[name] || []).map(function (row) {
                return Object.assign({}, row);
              });
              state.filters.forEach(function (fn) {
                rows = rows.filter(fn);
              });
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
              if (opts.maxRows && rows.length > opts.maxRows) {
                rows = rows.slice(0, opts.maxRows);
              } else if (state.limit != null && !state.range) {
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
const pdfSource = fs.readFileSync(path.join(root, "lib/havkar-finance-pdf.cjs"), "utf8");
assert.match(apiSource, /fetchFinanceDocuments/);
assert.match(centerSource, /fetchFinanceDocuments/);
assert.doesNotMatch(centerSource, /\.limit\(200\)/);
assert.doesNotMatch(apiSource, /\.limit\(5000\)/);
assert.doesNotMatch(pdfSource, /docs\.slice\(0,\s*18\)/);
assert.doesNotMatch(centerSource, /docs\.slice\(0,\s*100\)/);
assert.equal(FINANCE_DOCUMENT_PAGE_SIZE, 1000);

const stalled = await fetchFinanceDocuments(
  createFinanceDb(makeDocuments(5), { ignoreRange: true }),
  { select: "id,document_number,issue_date", pageSize: 2 }
);
assert.equal(stalled.data, null);
assert.equal(stalled.error && stalled.error.message, "document_pagination_stalled");

const truncated = await fetchFinanceDocuments(
  createFinanceDb(makeDocuments(201), { maxRows: 40 }),
  { select: "id,document_number,issue_date,amount_cents", pageSize: 1000 }
);
assert.equal(truncated.error, null);
assert.equal(truncated.data.length, 201);

const measurements = [];

for (const size of SIZES) {
  const documents = makeDocuments(size);
  const db = createFinanceDb(documents);
  const decemberExpected = expectedDecemberCount(size);
  const beforeHeap = heapMb();
  const started = process.hrtime.bigint();

  const allFetch = await fetchFinanceDocuments(db, {
    select:
      "id,document_number,document_kind,status,issue_date,currency,amount_cents,tax_cents,payment_reference,sdi_status,customer_email"
  });
  assert.equal(allFetch.error, null);
  assert.equal(allFetch.data.length, size);
  assert.equal(
    allFetch.data.reduce(function (sum, row) {
      return sum + Number(row.amount_cents || 0);
    }, 0),
    size * 100
  );

  const filteredFetch = await fetchFinanceDocuments(db, {
    select: "id,document_number,issue_date,amount_cents",
    fromDate: FILTER_FROM,
    toDate: FILTER_TO
  });
  assert.equal(filteredFetch.error, null);
  assert.equal(filteredFetch.data.length, decemberExpected);
  const filteredAgain = filterDocumentsByIssueDate(
    filteredFetch.data,
    FILTER_FROM,
    FILTER_TO
  );
  assert.equal(filteredAgain.length, decemberExpected);

  const dashboardAll = await buildDashboard(db, { period: "all", env: {} });
  assert.equal(dashboardAll.ok, true);
  assert.equal(dashboardAll.documents.length, size);
  assert.equal(dashboardAll.documents_summary.total, size);
  assert.equal(dashboardAll.documents_summary.receipts, size);

  const listedNumbers = [];
  let offset = 0;
  let dashboardBytes = 0;
  let pageCount = 0;
  while (true) {
    const page = paginateDashboardListedDocuments(dashboardAll, {
      limit: DASHBOARD_DOCUMENT_PAGE_SIZE,
      offset: offset
    });
    const pageJson = JSON.stringify(page);
    dashboardBytes = Math.max(dashboardBytes, Buffer.byteLength(pageJson));
    assert.equal(page.documents_summary.total, size);
    assert.equal(page.accounting.documents.total, size);
    assert.equal(page.sections.snapshot_counts.invoices, size);
    assert.equal(page.documents.length, page.documents_page.returned);
    assert.equal(page.sections.invoices.length, page.documents.length);
    assert.equal(page.sections.archive.length, page.documents.length);
    assert.ok(page.documents.length <= DASHBOARD_DOCUMENT_PAGE_SIZE);
    assert.ok(Buffer.byteLength(pageJson) < RESPONSE_LIMIT_BYTES);
    page.documents.forEach(function (doc) {
      listedNumbers.push(doc.document_number);
    });
    pageCount += 1;
    if (!page.documents_page.has_more) break;
    offset = page.documents_page.next_offset;
  }
  assert.equal(listedNumbers.length, size);
  assert.equal(new Set(listedNumbers).size, size);
  assert.equal(listedNumbers.includes("RC-SYN-00001"), true);
  assert.equal(listedNumbers.includes("RC-SYN-" + String(size).padStart(5, "0")), true);
  assert.ok(pageCount >= Math.ceil(size / DASHBOARD_DOCUMENT_PAGE_SIZE));

  const dashboardFiltered = await buildDashboard(db, {
    period: "custom",
    from: FILTER_FROM,
    to: FILTER_TO,
    env: {}
  });
  assert.equal(dashboardFiltered.ok, true);
  assert.equal(dashboardFiltered.documents.length, decemberExpected);
  assert.equal(dashboardFiltered.documents_summary.total, decemberExpected);
  const filteredPage = paginateDashboardListedDocuments(dashboardFiltered, {
    limit: DASHBOARD_DOCUMENT_PAGE_SIZE,
    offset: 0
  });
  assert.equal(filteredPage.documents_summary.total, decemberExpected);
  assert.ok(filteredPage.documents.length <= DASHBOARD_DOCUMENT_PAGE_SIZE);
  assert.ok(Buffer.byteLength(JSON.stringify(filteredPage)) < RESPONSE_LIMIT_BYTES);

  const classicAll = await buildOwnerSummary(db, null, null);
  assert.equal(classicAll.error, undefined);
  assert.equal(classicAll.data.documents.total, size);

  const classicFiltered = await buildOwnerSummary(db, FILTER_FROM, FILTER_TO);
  assert.equal(classicFiltered.error, undefined);
  assert.equal(classicFiltered.data.documents.total, decemberExpected);

  const csvAll = documentsToCsv(allFetch.data);
  assert.equal(csvRowCount(csvAll), size);
  assert.match(csvAll, /RC-SYN-00001/);
  assert.match(csvAll, new RegExp("RC-SYN-" + String(size).padStart(5, "0")));

  const csvFiltered = documentsToCsv(filteredAgain);
  assert.equal(csvRowCount(csvFiltered), decemberExpected);
  assert.doesNotMatch(csvFiltered, /2026-11-10/);

  const pdfStarted = process.hrtime.bigint();
  const pdf = buildOwnerReportPdf(dashboardAll.accounting, dashboardAll.documents);
  const pdfMs = Number(process.hrtime.bigint() - pdfStarted) / 1e6;
  const pdfText = extractPdfText(pdf);
  assert.match(pdfText, /RC-SYN-00001/);
  assert.match(pdfText, new RegExp("RC-SYN-" + String(size).padStart(5, "0")));
  assert.match(pdf.toString("latin1"), /\/Count [0-9]+/);

  const packStarted = process.hrtime.bigint();
  const pack = buildAccountantPackFiles(dashboardAll, dashboardAll.documents);
  const packMs = Number(process.hrtime.bigint() - packStarted) / 1e6;
  assert.equal(pack.ok, true);
  assert.equal(csvRowCount(pack.files["documents.csv"]), size);
  assert.match(pack.files["documents.csv"], /RC-SYN-00001/);
  assert.match(
    pack.files["documents.csv"],
    new RegExp("RC-SYN-" + String(size).padStart(5, "0"))
  );
  const packPdfText = extractPdfText(pack.files["owner-report.pdf"]);
  assert.match(packPdfText, /RC-SYN-00001/);
  assert.match(packPdfText, new RegExp("RC-SYN-" + String(size).padStart(5, "0")));

  const jsonListed = [];
  let jsonOffset = 0;
  let jsonBytes = 0;
  while (true) {
    const listed = paginateDashboardListedDocuments(dashboardAll, {
      limit: DASHBOARD_DOCUMENT_PAGE_SIZE,
      offset: jsonOffset
    });
    const jsonExport = {
      ok: true,
      snapshot_fingerprint: dashboardAll.snapshot_fingerprint,
      period: dashboardAll.period,
      filters_applied: dashboardAll.filters_applied,
      accounting: dashboardAll.accounting,
      nets: dashboardAll.nets,
      reconciliation: dashboardAll.reconciliation,
      by_stream: dashboardAll.by_stream,
      sections: dashboardAll.sections && dashboardAll.sections.snapshot_counts,
      documents_summary: dashboardAll.documents_summary,
      documents: listed.documents,
      documents_page: listed.documents_page,
      date_basis: dashboardAll.date_basis,
      copy_summary: dashboardAll.copy_summary
    };
    const jsonText = JSON.stringify(jsonExport);
    jsonBytes = Math.max(jsonBytes, Buffer.byteLength(jsonText));
    assert.equal(jsonExport.documents_summary.total, size);
    assert.ok(Buffer.byteLength(jsonText) < RESPONSE_LIMIT_BYTES);
    listed.documents.forEach(function (doc) {
      jsonListed.push(doc.document_number);
    });
    if (!listed.documents_page.has_more) break;
    jsonOffset = listed.documents_page.next_offset;
  }
  assert.equal(jsonListed.length, size);
  assert.equal(jsonListed.includes("RC-SYN-00001"), true);
  assert.equal(jsonListed.includes("RC-SYN-" + String(size).padStart(5, "0")), true);

  const excel = buildExcelSpreadsheetMl(dashboardAll);
  assert.equal(excel.ok, true);
  const packJsonBytes = Buffer.byteLength(
    JSON.stringify({
      ok: true,
      files: {
        "documents.csv": pack.files["documents.csv"],
        "transactions.csv": pack.files["transactions.csv"],
        "refunds.csv": pack.files["refunds.csv"],
        "financial-summary.csv": pack.files["financial-summary.csv"],
        "financial-summary.json": pack.files["financial-summary.json"],
        "manifest.json": pack.files["manifest.json"],
        "adjustments-audit.csv": pack.files["adjustments-audit.csv"]
      }
    })
  );
  assert.ok(Buffer.byteLength(csvAll) < RESPONSE_LIMIT_BYTES);
  assert.ok(pdf.length < RESPONSE_LIMIT_BYTES);
  assert.ok(pack.zip.length < RESPONSE_LIMIT_BYTES);
  assert.ok(excel.body.length < RESPONSE_LIMIT_BYTES);
  assert.ok(packJsonBytes < RESPONSE_LIMIT_BYTES);

  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  measurements.push({
    documents: size,
    december_documents: decemberExpected,
    all_amount_cents: size * 100,
    dashboard_all: dashboardAll.documents_summary.total,
    dashboard_filtered: dashboardFiltered.documents_summary.total,
    classic_all: classicAll.data.documents.total,
    classic_filtered: classicFiltered.data.documents.total,
    csv_all: csvRowCount(csvAll),
    csv_filtered: csvRowCount(csvFiltered),
    pack_csv: csvRowCount(pack.files["documents.csv"]),
    listed_documents: listedNumbers.length,
    dashboard_pages: pageCount,
    dashboard_response_bytes: dashboardBytes,
    json_export_response_bytes: jsonBytes,
    csv_bytes: Buffer.byteLength(csvAll),
    excel_bytes: excel.body.length,
    pack_json_bytes: packJsonBytes,
    elapsed_ms: Math.round(elapsedMs),
    pdf_ms: Math.round(pdfMs),
    pack_ms: Math.round(packMs),
    heap_before_mb: beforeHeap,
    heap_after_mb: heapMb(),
    rss_after_mb: rssMb(),
    pdf_bytes: pdf.length,
    pack_zip_bytes: pack.zip.length
  });
}

assert.match(apiSource, /paginateDashboardListedRows\(dash, filters\)/);
const ownerPageSource = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
assert.match(ownerPageSource, /documents_page/);
assert.match(ownerPageSource, /exportAllJsonDocuments/);
assert.match(ownerPageSource, /collectArchiveMatches/);

const outPath =
  process.env.HK_FINANCE_PAGINATION_METRICS ||
  "/tmp/havkar-finance-document-pagination-metrics.json";
fs.writeFileSync(outPath, JSON.stringify(measurements, null, 2));
console.log(JSON.stringify(measurements, null, 2));
console.log("havkar-finance-document-pagination.test.mjs ok");
