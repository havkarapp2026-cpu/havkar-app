import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import {
  buildDashboard,
  buildAccountantPackFiles,
  paginateDashboardListedRows
} from "../lib/havkar-owner-finance-center.cjs";
import {
  sendFinanceDownload,
  sendFinanceJson,
  pageAccountantPackJson,
  FINANCE_RESPONSE_LIMIT_BYTES
} from "../lib/havkar-finance-api.cjs";

const SIZES_MB = [5, 25, 50];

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

function createFinanceDb(tables) {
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
              if (state.range) {
                rows = rows.slice(state.range.from, state.range.to + 1);
              }
              if (rows.length > 1000) rows = rows.slice(0, 1000);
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

function makeJournal(count) {
  const entries = [];
  const lines = [];
  let lineId = 1;
  for (let i = 1; i <= count; i += 1) {
    entries.push({
      id: i,
      entry_ref: "JE-SYN-" + String(i).padStart(6, "0"),
      occurred_at: "2026-12-10T12:00:00.000Z",
      currency: "EUR",
      memo: "Synthetic payment",
      source_system: "synthetic",
      source_object_id: "syn-" + i,
      reconciliation_status: "matched",
      event_kind: "payment_success",
      revenue_stream: "other",
      commercial_model: "direct",
      is_havkar_revenue: true,
      is_flow_through: false,
      original_amount_cents: 100,
      eur_amount_cents: 100,
      tax_status: "not_classified",
      metadata: {}
    });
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
  return { entries: entries, lines: lines };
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
      issue_date: "2026-12-10",
      sdi_status: "not_applicable",
      payment_reference: "syn-" + i,
      customer_email: null,
      sdi_ready: false,
      sdi_submitted: false,
      internal_pdf_not_sdi: true,
      metadata: {},
      line_items: [],
      seller_legal_name: "HAVKAR",
      seller_address: "n/a",
      seller_rea: "n/a",
      seller_partita_iva: null
    });
  }
  return rows;
}

function baseTables(journal, documents) {
  return {
    havkar_finance_documents: documents,
    havkar_finance_journal_entries: journal.entries,
    havkar_finance_journal_lines: journal.lines,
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
}

function listen(server) {
  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () {
      resolve(server.address().port);
    });
  });
}

function download(port) {
  return new Promise(function (resolve, reject) {
    http.get("http://127.0.0.1:" + port + "/export", function (res) {
      const chunks = [];
      res.on("data", function (chunk) {
        chunks.push(chunk);
      });
      res.on("end", function () {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks)
        });
      });
    }).on("error", reject);
  });
}

async function testStreamedSizes() {
  const results = [];
  for (const mb of SIZES_MB) {
    const bytes = mb * 1024 * 1024;
    const source = Buffer.alloc(bytes, 0);
    for (let i = 0; i < bytes; i += 1) source[i] = (i * 31 + mb) & 255;
    const expectedHash = crypto.createHash("sha256").update(source).digest("hex");
    const server = http.createServer(function (_req, res) {
      res.setHeader("Content-Type", "application/octet-stream");
      sendFinanceDownload(res, source);
    });
    const port = await listen(server);
    const started = Date.now();
    const got = await download(port);
    const elapsedMs = Date.now() - started;
    server.close();
    const actualHash = crypto.createHash("sha256").update(got.body).digest("hex");
    assert.equal(got.status, 200);
    assert.equal(got.headers["x-havkar-export-complete"], "true");
    assert.equal(Number(got.headers["x-havkar-export-bytes"]), bytes);
    assert.equal(got.body.length, bytes);
    assert.equal(got.headers["x-havkar-export-sha256"], expectedHash);
    assert.equal(actualHash, expectedHash);
    results.push({
      mb: mb,
      bytes: got.body.length,
      sha256: actualHash,
      elapsed_ms: elapsedMs
    });
  }

  const emptyServer = http.createServer(function (_req, res) {
    sendFinanceDownload(res, Buffer.alloc(0));
  });
  const emptyPort = await listen(emptyServer);
  const empty = await download(emptyPort);
  emptyServer.close();
  assert.equal(empty.status, 500);
  assert.equal(JSON.parse(empty.body.toString("utf8")).complete, false);

  const huge = { ok: true, blob: "x".repeat(FINANCE_RESPONSE_LIMIT_BYTES) };
  const jsonServer = http.createServer(function (_req, res) {
    sendFinanceJson(res, 200, huge);
  });
  const jsonPort = await listen(jsonServer);
  const refused = await download(jsonPort);
  jsonServer.close();
  const refusedBody = JSON.parse(refused.body.toString("utf8"));
  assert.equal(refused.status, 413);
  assert.equal(refusedBody.complete, false);
  assert.equal(refusedBody.error, "export_too_large_use_download");

  return results;
}

async function walkTransactionPages(db, snapshot) {
  const ids = [];
  let offset = 0;
  let pages = 0;
  while (true) {
    const dash = await buildDashboard(db, {
      period: "custom",
      from: "2026-12-01",
      to: "2026-12-31",
      tx_snapshot_max_id: snapshot && snapshot.tx_snapshot_max_id,
      doc_snapshot_max_id: snapshot && snapshot.doc_snapshot_max_id
    });
    assert.equal(dash.ok, true);
    const listed = paginateDashboardListedRows(dash, {
      tx_limit: 200,
      tx_offset: offset,
      limit: 200,
      offset: 0,
      tx_snapshot_max_id: snapshot && snapshot.tx_snapshot_max_id,
      doc_snapshot_max_id: snapshot && snapshot.doc_snapshot_max_id
    });
    (listed.period_entries || []).forEach(function (row) {
      ids.push(row.id);
    });
    pages += 1;
    if (!listed.transactions_page.has_more) {
      return {
        ids: ids,
        pages: pages,
        total: listed.transactions_page.total,
        snapshot: listed.snapshot
      };
    }
    offset = listed.transactions_page.next_offset;
  }
}

async function testConcurrentPagination() {
  const journal = makeJournal(501);
  const documents = makeDocuments(201);
  const tables = baseTables(journal, documents);
  const db = createFinanceDb(tables);

  const firstDash = await buildDashboard(db, {
    period: "custom",
    from: "2026-12-01",
    to: "2026-12-31"
  });
  assert.equal(firstDash.ok, true);
  const firstPage = paginateDashboardListedRows(firstDash, {
    tx_limit: 200,
    tx_offset: 0,
    limit: 50,
    offset: 0
  });
  const snapshot = firstPage.snapshot;
  assert.equal(snapshot.tx_snapshot_max_id, 501);
  assert.equal(snapshot.doc_snapshot_max_id, 201);
  const originalIds = (firstDash.period_entries || []).map(function (row) {
    return row.id;
  });
  assert.equal(originalIds.length, 501);

  for (let i = 502; i <= 521; i += 1) {
    journal.entries.push({
      id: i,
      entry_ref: "JE-SYN-" + String(i).padStart(6, "0"),
      occurred_at: "2026-12-20T12:00:00.000Z",
      currency: "EUR",
      memo: "Concurrent insert",
      source_system: "synthetic",
      source_object_id: "syn-" + i,
      reconciliation_status: "matched",
      event_kind: "payment_success",
      revenue_stream: "other",
      commercial_model: "direct",
      is_havkar_revenue: true,
      is_flow_through: false,
      original_amount_cents: 100,
      eur_amount_cents: 100,
      tax_status: "not_classified",
      metadata: {}
    });
    journal.lines.push({
      id: journal.lines.length + 1,
      entry_id: i,
      account_code: "1000",
      debit_cents: 100,
      credit_cents: 0
    });
    journal.lines.push({
      id: journal.lines.length + 1,
      entry_id: i,
      account_code: "4400",
      debit_cents: 0,
      credit_cents: 100
    });
  }
  for (let i = 202; i <= 211; i += 1) {
    documents.push(makeDocuments(i).slice(-1)[0]);
  }

  const unstableDash = await buildDashboard(db, {
    period: "custom",
    from: "2026-12-01",
    to: "2026-12-31"
  });
  const unstablePage = paginateDashboardListedRows(unstableDash, {
    tx_limit: 200,
    tx_offset: 200
  });
  const unstableIds = (unstablePage.period_entries || []).map(function (row) {
    return row.id;
  });
  const firstIds = new Set(
    (firstPage.period_entries || []).map(function (row) {
      return row.id;
    })
  );
  const unstableOverlap = unstableIds.filter(function (id) {
    return firstIds.has(id);
  });

  const stable = await walkTransactionPages(db, snapshot);
  const stableSet = new Set(stable.ids);
  assert.equal(stable.ids.length, 501);
  assert.equal(stableSet.size, 501);
  originalIds.forEach(function (id) {
    assert.equal(stableSet.has(id), true);
  });
  for (let i = 502; i <= 521; i += 1) {
    assert.equal(stableSet.has(i), false);
  }

  const docIds = [];
  let docOffset = 0;
  while (true) {
    const dash = await buildDashboard(db, {
      period: "custom",
      from: "2026-12-01",
      to: "2026-12-31",
      tx_snapshot_max_id: snapshot.tx_snapshot_max_id,
      doc_snapshot_max_id: snapshot.doc_snapshot_max_id
    });
    const listed = paginateDashboardListedRows(dash, {
      limit: 50,
      offset: docOffset,
      tx_limit: 200,
      tx_offset: 0,
      doc_snapshot_max_id: snapshot.doc_snapshot_max_id,
      tx_snapshot_max_id: snapshot.tx_snapshot_max_id
    });
    (listed.documents || []).forEach(function (row) {
      docIds.push(row.id);
    });
    if (!listed.documents_page.has_more) break;
    docOffset = listed.documents_page.next_offset;
  }
  const docSet = new Set(docIds);
  assert.equal(docIds.length, 201);
  assert.equal(docSet.size, 201);
  for (let i = 202; i <= 211; i += 1) {
    assert.equal(docSet.has(i), false);
  }

  return {
    original_transactions: 501,
    inserted_transactions: 20,
    stable_transactions: stable.ids.length,
    stable_unique: stableSet.size,
    stable_pages: stable.pages,
    unstable_second_page_overlap: unstableOverlap.length,
    original_documents: 201,
    inserted_documents: 10,
    stable_documents: docIds.length
  };
}

async function testPagedJsonReport() {
  const journal = makeJournal(1001);
  const documents = makeDocuments(201);
  const db = createFinanceDb(baseTables(journal, documents));
  const dash = await buildDashboard(db, {
    period: "custom",
    from: "2026-12-01",
    to: "2026-12-31"
  });
  assert.equal(dash.ok, true);
  const pack = buildAccountantPackFiles(dash);
  assert.equal(pack.ok, true);

  const txIds = [];
  let txOffset = 0;
  let txPages = 0;
  let snapshot = null;
  while (true) {
    const pageDash = await buildDashboard(db, {
      period: "custom",
      from: "2026-12-01",
      to: "2026-12-31",
      tx_snapshot_max_id: snapshot && snapshot.tx_snapshot_max_id
    });
    const listed = paginateDashboardListedRows(pageDash, {
      tx_limit: 200,
      tx_offset: txOffset,
      tx_snapshot_max_id: snapshot && snapshot.tx_snapshot_max_id
    });
    if (!snapshot) snapshot = listed.snapshot;
    const payload = {
      ok: true,
      period_entries: listed.period_entries,
      transactions_page: listed.transactions_page,
      snapshot: listed.snapshot,
      json_complete: !listed.transactions_page.has_more
    };
    const bytes = Buffer.byteLength(JSON.stringify(payload));
    assert.ok(bytes < FINANCE_RESPONSE_LIMIT_BYTES);
    (listed.period_entries || []).forEach(function (row) {
      txIds.push(row.id);
    });
    txPages += 1;
    if (!listed.transactions_page.has_more) break;
    txOffset = listed.transactions_page.next_offset;
  }
  assert.equal(txIds.length, 1001);
  assert.equal(new Set(txIds).size, 1001);

  const rebuilt = {};
  let file = "manifest.json";
  let offset = 0;
  let guard = 0;
  let first = pageAccountantPackJson(pack, dash, {
    json_limit: 200
  });
  while (guard < 10000) {
    guard += 1;
    const meta = first.files_page;
    assert.ok(meta);
    const bytes = Buffer.byteLength(JSON.stringify(first));
    assert.ok(bytes < FINANCE_RESPONSE_LIMIT_BYTES);
    rebuilt[meta.file] = rebuilt[meta.file]
      ? rebuilt[meta.file] + (meta.text ? "\n" : "") + meta.text
      : meta.text;
    if (!meta.has_more) break;
    file = meta.next_file;
    offset = meta.next_offset;
    first = pageAccountantPackJson(pack, dash, {
      json_file: file,
      json_offset: offset,
      json_limit: 200
    });
  }
  [
    "manifest.json",
    "financial-summary.json",
    "financial-summary.csv",
    "documents.csv",
    "transactions.csv",
    "refunds.csv",
    "adjustments-audit.csv"
  ].forEach(function (key) {
    assert.equal(rebuilt[key], String(pack.files[key] || ""));
  });
  const txLines = String(rebuilt["transactions.csv"] || "")
    .trim()
    .split("\n")
    .filter(Boolean);
  assert.equal(txLines.length - 1, 1001);

  return {
    transaction_pages: txPages,
    transactions: txIds.length,
    pack_files_rebuilt: Object.keys(rebuilt).length,
    pack_transactions: txLines.length - 1
  };
}

const stream = await testStreamedSizes();
const concurrent = await testConcurrentPagination();
const json = await testPagedJsonReport();
console.log(
  JSON.stringify(
    {
      stream: stream,
      concurrent: concurrent,
      json: json
    },
    null,
    2
  )
);
console.log("havkar-finance-stream-and-paging.test.mjs: ok");
