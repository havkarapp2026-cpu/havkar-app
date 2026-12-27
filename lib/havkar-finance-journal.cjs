"use strict";

/**
 * Page finance journal reads past PostgREST max-rows.
 * Stops only on an empty page, and continues when a page is shorter
 * than requested so a default row cap cannot drop the rest.
 */

const FINANCE_JOURNAL_PAGE_SIZE = 1000;

function rowKey(row, keyField) {
  const item = row || {};
  if (item[keyField] != null && item[keyField] !== "") {
    return String(item[keyField]);
  }
  return JSON.stringify(item);
}

async function fetchAllFinanceRows(db, options) {
  const opts = options || {};
  const table = opts.table;
  const select = opts.select || "*";
  const pageSize = Math.max(1, Number(opts.pageSize) || FINANCE_JOURNAL_PAGE_SIZE);
  const order = Array.isArray(opts.order) ? opts.order : [{ column: "id", ascending: true }];
  const keyField = opts.keyField || "id";
  const rows = [];
  let offset = 0;
  let previousFirstKey = null;
  const maxPages = Math.max(1, Number(opts.maxPages) || 1000000);

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    let query = db.from(table).select(select);
    if (typeof opts.apply === "function") {
      query = opts.apply(query) || query;
    }
    order.forEach(function (item) {
      query = query.order(item.column, { ascending: item.ascending !== false });
    });
    const result = await query.range(offset, offset + pageSize - 1);
    if (result && result.error) {
      return { data: null, error: result.error };
    }
    const page = result && Array.isArray(result.data) ? result.data : [];
    if (!page.length) {
      return { data: rows, error: null };
    }
    const firstKey = rowKey(page[0], keyField);
    if (previousFirstKey && firstKey === previousFirstKey) {
      return {
        data: null,
        error: { message: opts.stallError || "finance_pagination_stalled" }
      };
    }
    previousFirstKey = firstKey;
    for (let i = 0; i < page.length; i += 1) rows.push(page[i]);
    offset += page.length;
  }

  return {
    data: null,
    error: { message: opts.limitError || "finance_pagination_limit" }
  };
}

function applyEntryFilters(query, opts) {
  let next = query;
  if (opts.from) next = next.gte("occurred_at", opts.from);
  if (opts.to) next = next.lte("occurred_at", opts.to);
  if (opts.revenue_stream) next = next.eq("revenue_stream", opts.revenue_stream);
  if (opts.event_kind) next = next.eq("event_kind", opts.event_kind);
  if (opts.reconciliation_status) {
    next = next.eq("reconciliation_status", opts.reconciliation_status);
  }
  if (opts.currency) next = next.eq("currency", String(opts.currency).toUpperCase());
  if (opts.maxId != null && opts.maxId !== "") next = next.lte("id", opts.maxId);
  return next;
}

async function fetchFinanceJournalEntries(db, options) {
  const opts = options || {};
  return fetchAllFinanceRows(db, {
    table: "havkar_finance_journal_entries",
    select: opts.select,
    pageSize: opts.pageSize,
    keyField: "id",
    stallError: "journal_pagination_stalled",
    limitError: "journal_pagination_limit",
    order: [
      { column: "occurred_at", ascending: opts.ascending === true },
      { column: "id", ascending: opts.ascending === true }
    ],
    apply: function (query) {
      return applyEntryFilters(query, opts);
    }
  });
}

async function fetchFinanceJournalLines(db, options) {
  const opts = options || {};
  return fetchAllFinanceRows(db, {
    table: "havkar_finance_journal_lines",
    select: opts.select || "id,entry_id,account_code,debit_cents,credit_cents",
    pageSize: opts.pageSize,
    keyField: "id",
    stallError: "journal_line_pagination_stalled",
    limitError: "journal_line_pagination_limit",
    order: [{ column: "id", ascending: true }]
  });
}

module.exports = {
  FINANCE_JOURNAL_PAGE_SIZE,
  fetchAllFinanceRows,
  fetchFinanceJournalEntries,
  fetchFinanceJournalLines
};
