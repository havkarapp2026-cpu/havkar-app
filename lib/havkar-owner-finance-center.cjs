"use strict";

/**
 * HAS-62 Owner Finance Center — dashboard, reports, stream inventory,
 * accountant pack, HAS-59 secure backfill orchestration.
 * Owner-only. No fake revenue. Ads public checkout stays OFF.
 */

const {
  buildHas59BackfillEntries,
  postJournalEntry,
  classifyRevenueStream
} = require("./havkar-finance-ledger.cjs");
const {
  buildReceiptFromPayment,
  nextDocumentNumber,
  documentsToCsv,
  evaluateIssuanceGates,
  OPERATOR_DEFAULTS,
  filterDocumentsByIssueDate,
  issueDateCalendarBounds,
  fetchFinanceDocuments
} = require("./havkar-finance-documents.cjs");
const {
  fetchFinanceJournalEntries,
  fetchFinanceJournalLines,
  fetchAllFinanceRows
} = require("./havkar-finance-journal.cjs");
const { buildOwnerReportPdf, buildReceiptPdf } = require("./havkar-finance-pdf.cjs");
const {
  classifyTransactionTax,
  featureTaxHonestyFlags,
  OFFICIAL_SOURCES
} = require("./havkar-finance-tax-engine.cjs");
const {
  formatOnlyCheck,
  liveViesCheck,
  assertNeverLabelFormatAsLive
} = require("./havkar-finance-vies.cjs");
const {
  evaluateSdiPath,
  buildFatturaPaXmlDraft,
  validateFatturaPaXml,
  shouldApplyBollo,
  BOLLO_THRESHOLD_CENTS
} = require("./havkar-finance-einvoice.cjs");
const { HAS59_LIVE_EVIDENCE } = require("./havkar-ads-payment-blockers.cjs");
const { readGates } = require("./havkar-ads-billing.cjs");
const {
  enrichTransactionRow,
  classifyEntryAuditClass,
  runOwnerFinanceReconciliation
} = require("./havkar-finance-reconciliation.cjs");
const { buildZipBuffer } = require("./havkar-finance-zip.cjs");
const crypto = require("crypto");

const INVOICE_STATUSES = Object.freeze([
  "DRAFT",
  "ISSUED",
  "SENT",
  "PAID",
  "OVERDUE",
  "CANCELLED_OR_CORRECTED"
]);

/** HAS-78 Owner Finance SdI lifecycle — real statuses only (not commercial invoice). */
const SDI_LIFECYCLE_STATUSES = Object.freeze([
  "ready",
  "pending_send",
  "sent",
  "accepted",
  "rejected",
  "needs_correction"
]);

const REVENUE_STREAMS = Object.freeze([
  "ads",
  "buysell",
  "jobs",
  "services",
  "hotels",
  "transport",
  "delivery",
  "health",
  "events",
  "ai_subscriptions",
  "stellar",
  "other"
]);

const DEFAULT_FEATURES = Object.freeze({
  dashboard: { enabled: true, status_label: "live" },
  ledger: { enabled: true, status_label: "live" },
  revenues: { enabled: true, status_label: "live" },
  expenses: { enabled: true, status_label: "live" },
  fees: { enabled: true, status_label: "live" },
  refunds: { enabled: true, status_label: "live" },
  settlements: { enabled: true, status_label: "live" },
  invoices: { enabled: true, status_label: "live" },
  reports: { enabled: true, status_label: "live" },
  accountant_pack: { enabled: true, status_label: "live" },
  document_archive: { enabled: true, status_label: "live" },
  reconciliation: { enabled: true, status_label: "live" },
  exports: { enabled: true, status_label: "live" },
  invoices_internal: { enabled: true, status_label: "live" },
  fatturapa_xml_draft: {
    enabled: true,
    status_label: "xml_generate_on_gates",
    reason: "XML generate+download when Partita+gates allow; SdI submit OFF"
  },
  legal_invoicing_readiness: {
    enabled: true,
    status_label: "inventory_only",
    reason: "HAS-71 Owner-only readiness inventory; does not arm tax/SdI/Ads"
  },
  sdi_live_submit: {
    enabled: false,
    status_label: "disabled",
    reason: "No valid SdI transmitter"
  },
  sdi_auto_accept: {
    enabled: false,
    status_label: "disabled",
    reason: "Never fake SdI acceptance"
  },
  vies_live: {
    enabled: false,
    status_label: "disabled_format_only",
    reason: "Format-only available; live VIES optional"
  },
  accountant_portal: {
    enabled: false,
    status_label: "disabled",
    reason: "Owner download only — no Giovanni / accountant access"
  },
  ads_public_checkout: {
    enabled: true,
    status_label: "partial_it_eu_b2b_eu_b2c_threshold_us",
    reason:
      "HAS-73: IT B2C/B2B + EU B2B + EU B2C(≤€10k origin) + US Stripe Live Checkout; other non-EU/XLM OFF; tax/SdI gated by exact legal preconditions"
  },
  has73_international_sales: {
    enabled: true,
    status_label: "eu_b2c_threshold_us_partial",
    reason: "HAS-73 international sales activation inventory + SdI AdE/PEC ops"
  },
  sdi_ade_portale_ops: {
    enabled: true,
    status_label: "manual_owner_spid",
    reason: "Free AdE Portale prepare/register path — no auto-submit without SPID"
  },
  sdi_pec_ops: {
    enabled: true,
    status_label: "manual_owner_pec_priority",
    reason:
      "HAS-78: free official PEC path Owner " +
      "amirjalilnia@pec.it → sdi01@pec.fatturapa.it; auto-submit OFF; no fake accept"
  },
  has78_fatturapa_sdi_pec: {
    enabled: true,
    status_label: "pec_path_ready_tax_gated",
    reason:
      "HAS-78 FatturaPA ops + official PEC SdI readiness; tax/RF19/live submit remain OFF until Owner preconditions"
  },
  auto_email_accountant: {
    enabled: false,
    status_label: "disabled",
    reason: "No auto-send without Owner OK"
  },
  giovanni_forfettario_policy: {
    enabled: true,
    status_label: "policy_recorded_issuing_off",
    reason:
      "HAS-164 Giovanni 2026-12-12 policy encoded; tax_invoicing/SdI remain OFF until Owner arms"
  },
  forfettario_ceiling_warnings: {
    enabled: true,
    status_label: "85000_eur",
    reason: "Warn at 70/80/90/100% of €85.000; 100k/2027 inactive"
  },
  foreign_pdf_email: {
    enabled: false,
    status_label: "disabled_until_official_activation",
    reason: "Automatic PDF email to foreign customers stays OFF"
  },
  giovanni_sample_generator: {
    enabled: true,
    status_label: "facsimile_offline",
    reason: "FAC-SIMILE samples only — no real numbering / ledger / SdI"
  }
});

const FINANCE_SECTIONS = Object.freeze([
  "dashboard",
  "ledger",
  "revenues",
  "expenses",
  "fees",
  "refunds",
  "settlements",
  "invoices",
  "reports",
  "accountant",
  "archive",
  "reconciliation"
]);

function parseBoundDate(value, edge) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw || raw === "null" || raw === "undefined") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsedDay = new Date(
      edge === "to" ? raw + "T23:59:59.999Z" : raw + "T00:00:00.000Z"
    );
    if (Number.isNaN(parsedDay.getTime())) return null;
    return parsedDay;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function periodBounds(period, fromIso, toIso, nowMs) {
  const now = new Date(nowMs || Date.now());
  const parsedTo = parseBoundDate(toIso, "to");
  const end = parsedTo || now;
  let start;
  const parsedFrom = parseBoundDate(fromIso, "from");
  if (parsedFrom) {
    start = parsedFrom;
  } else {
    start = new Date(end);
    const p = String(period || "month").toLowerCase();
    if (p === "day") start.setUTCDate(start.getUTCDate() - 1);
    else if (p === "week") start.setUTCDate(start.getUTCDate() - 7);
    else if (p === "quarter") start.setUTCMonth(start.getUTCMonth() - 3);
    else if (p === "year") start.setUTCFullYear(start.getUTCFullYear() - 1);
    else if (p === "custom" || p === "all") start = new Date(0);
    else start.setUTCMonth(start.getUTCMonth() - 1);
  }
  return { from: start.toISOString(), to: end.toISOString(), period: period || "month" };
}

/**
 * Owner-test / live-verify payments must NOT count as commercial revenue.
 * Classification is report-time (ledger remains immutable).
 */
function isOwnerTestOrVerifyEntry(entry) {
  const e = entry || {};
  const meta = e.metadata || {};
  if (
    meta.ads_live_verify === true ||
    meta.ads_live_verify === "true" ||
    meta.has59_backfill === true ||
    meta.owner_test === true ||
    meta.owner_verify === true ||
    meta.live_verify === true ||
    meta.havkar_owner_micro_test === true ||
    meta.havkar_owner_jobs_micro_test === true
  ) {
    return true;
  }
  // HAS-64 backfill alone is NOT owner-test (e.g. commercial Events ticket).
  if (meta.has64_backfill === true && meta.owner_test === false) {
    return false;
  }
  if (meta.has64_backfill === true && meta.owner_test === true) {
    return true;
  }
  const memo = String(e.memo || "");
  if (
    /HAS-59|ads_live_verify|micro-test|live verify|verification payment|card path verification|Owner EUR|Owner Jobs|HAS-64 reverse duplicate/i.test(
      memo
    )
  ) {
    return true;
  }
  const ref = String(e.entry_ref || "");
  if (/JE-HAS59-/i.test(ref)) return true;
  if (/JE-HAS64-BF-/i.test(ref) && meta.owner_test === true) return true;
  if (/JE-HAS64-REV-/i.test(ref)) return true;
  if (/HAS164-TEST/i.test(ref)) return true;
  return false;
}

function isTestFinanceDocument(doc) {
  const d = doc || {};
  const meta = d.metadata || {};
  if (
    meta.owner_test === true ||
    meta.owner_test === "true" ||
    meta.has164_test === true ||
    meta.has164_test === "true" ||
    meta.facsimile_only === true ||
    meta.facsimile_only === "true" ||
    meta.ads_live_verify === true ||
    meta.has59_backfill === true ||
    meta.accounting_role === "owner_test"
  ) {
    return true;
  }
  const number = String(d.document_number || "");
  const ref = String(d.payment_reference || "");
  if (/HAS164-TEST|HAS-59|TEST-DOC/i.test(number)) return true;
  if (/HAS164-TEST|HAS-59|live verify|micro-test/i.test(ref)) return true;
  return false;
}

function documentRevenueStream(doc, entries) {
  const d = doc || {};
  const meta = d.metadata || {};
  if (d.revenue_stream) return String(d.revenue_stream);
  if (meta.revenue_stream) return String(meta.revenue_stream);
  const list = Array.isArray(entries) ? entries : [];
  if (d.journal_entry_id != null) {
    for (let i = 0; i < list.length; i += 1) {
      if (String(list[i].id) === String(d.journal_entry_id) && list[i].revenue_stream) {
        return String(list[i].revenue_stream);
      }
    }
  }
  const ref = String(d.payment_reference || "");
  if (ref) {
    for (let j = 0; j < list.length; j += 1) {
      if (String(list[j].entry_ref || "") === ref && list[j].revenue_stream) {
        return String(list[j].revenue_stream);
      }
    }
  }
  return "other";
}

function annotateFinanceDocument(doc, entries) {
  const next = Object.assign({}, doc || {});
  next.document_class = isTestFinanceDocument(next) ? "test" : "recorded";
  next.revenue_stream = documentRevenueStream(next, entries);
  return next;
}

function documentMatchesClientFilters(doc, opts) {
  const d = doc || {};
  const filters = opts || {};
  if (
    filters.revenue_stream &&
    String(d.revenue_stream || "") !== String(filters.revenue_stream)
  ) {
    return false;
  }
  if (filters.accounting_role === "owner_test" && d.document_class !== "test") {
    return false;
  }
  if (filters.accounting_role === "commercial" && d.document_class === "test") {
    return false;
  }
  if (filters.currency) {
    const cur = String(d.currency || "").toUpperCase();
    if (cur !== String(filters.currency).toUpperCase()) return false;
  }
  if (filters.country) {
    const meta = d.metadata || {};
    const country = String(
      meta.customer_country || meta.country || meta.billing_country || ""
    ).toUpperCase();
    if (country !== String(filters.country).toUpperCase()) return false;
  }
  if (filters.payment_method) {
    const meta = d.metadata || {};
    const method = String(
      meta.payment_method ||
        meta.payment_method_types ||
        meta.havkar_payment_method ||
        ""
    ).toLowerCase();
    if (method.indexOf(String(filters.payment_method).toLowerCase()) < 0) {
      return false;
    }
  }
  if (filters.status) {
    const st = String(d.invoice_status || d.status || "").toLowerCase();
    if (st !== String(filters.status).toLowerCase()) return false;
  }
  if (filters.q) {
    const hay = [
      d.document_number,
      d.payment_reference,
      d.document_kind,
      d.status,
      d.invoice_status,
      d.issue_date,
      d.revenue_stream,
      d.document_class
    ]
      .join(" ")
      .toLowerCase();
    if (hay.indexOf(String(filters.q).toLowerCase()) < 0) return false;
  }
  return true;
}

function annotateAndFilterDocuments(docs, entries, opts) {
  return (docs || [])
    .map(function (doc) {
      return annotateFinanceDocument(doc, entries);
    })
    .filter(function (doc) {
      return documentMatchesClientFilters(doc, opts || {});
    });
}

function publicFinanceDocument(doc) {
  const d = doc || {};
  return {
    id: d.id,
    document_number: d.document_number,
    document_kind: d.document_kind,
    status: d.status,
    invoice_status: d.invoice_status,
    amount_cents: d.amount_cents,
    currency: d.currency,
    issue_date: d.issue_date,
    sdi_status: d.sdi_status,
    payment_reference: d.payment_reference,
    sdi_ready: d.sdi_ready,
    sdi_submitted: d.sdi_submitted,
    internal_pdf_not_sdi: d.internal_pdf_not_sdi,
    journal_entry_id: d.journal_entry_id || null,
    revenue_stream: d.revenue_stream || "other",
    document_class: d.document_class === "test" ? "test" : "recorded"
  };
}

function taxCeilingIncomeCents(snapshot) {
  const commercial = Number(
    (snapshot && snapshot.commercial_revenue_cents) || 0
  );
  return commercial > 0 ? commercial : 0;
}

function csvEscape(value) {
  const s = String(value == null ? "" : value);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function rowsToCsv(header, rows) {
  const lines = [header.join(",")];
  (rows || []).forEach(function (row) {
    lines.push(row.map(csvEscape).join(","));
  });
  return lines.join("\n") + "\n";
}

function stableFingerprintText(value) {
  return value == null ? "" : String(value);
}

/**
 * Report fingerprint for one dataset and one requested time range.
 * generated_at and rolling wall-clock bounds are excluded so the same
 * dataset and same requested range stay reproducible.
 * Archive file hashes are a different identifier and are not used here.
 */
function buildReportFingerprint(input) {
  const opts = input || {};
  const period = opts.period || {};
  const requested = opts.requested || {};
  const entries = (opts.entries || []).slice().sort(function (a, b) {
    return String(a.entry_ref || a.id || "").localeCompare(
      String(b.entry_ref || b.id || "")
    );
  });
  const entryIds = {};
  entries.forEach(function (entry) {
    entryIds[String(entry.id)] = true;
  });
  const lines = (opts.lines || [])
    .filter(function (line) {
      return entryIds[String(line.entry_id)];
    })
    .slice()
    .sort(function (a, b) {
      const entryCmp = String(a.entry_id).localeCompare(String(b.entry_id));
      if (entryCmp) return entryCmp;
      return String(a.account_code || "").localeCompare(String(b.account_code || ""));
    });
  const documents = (opts.documents || []).slice().sort(function (a, b) {
    return String(a.document_number || a.id || "").localeCompare(
      String(b.document_number || b.id || "")
    );
  });
  const payload = {
    kind: "report",
    period: stableFingerprintText(requested.period || period.period),
    from: stableFingerprintText(requested.from),
    to: stableFingerprintText(requested.to),
    entries: entries.map(function (entry) {
      return [
        stableFingerprintText(entry.entry_ref || entry.id),
        stableFingerprintText(entry.occurred_at),
        stableFingerprintText(entry.event_kind),
        stableFingerprintText(entry.revenue_stream),
        Number(entry.original_amount_cents || 0),
        Number(entry.eur_amount_cents || 0)
      ];
    }),
    lines: lines.map(function (line) {
      return [
        stableFingerprintText(line.entry_id),
        stableFingerprintText(line.account_code),
        Number(line.debit_cents || 0),
        Number(line.credit_cents || 0)
      ];
    }),
    documents: documents.map(function (doc) {
      return [
        stableFingerprintText(doc.document_number || doc.id),
        stableFingerprintText(doc.document_kind),
        stableFingerprintText(doc.issue_date),
        Number(doc.amount_cents || 0)
      ];
    }),
    totals: opts.totals || {}
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 16);
}

/**
 * Single source of truth for dashboard + PDF + CSV + JSON pack figures.
 */
function buildAccountingSnapshot(input) {
  const opts = input || {};
  const entries = opts.entries || [];
  const lines = opts.lines || [];
  const accounts = opts.accounts || [];
  const documents = opts.documents || [];
  const period = opts.period || null;
  const sdiPath = opts.sdi_path || null;
  const generatedAt = opts.generated_at || new Date().toISOString();

  const accountMap = {};
  accounts.forEach(function (a) {
    accountMap[a.code] = a;
  });

  const entryById = {};
  entries.forEach(function (e) {
    entryById[String(e.id)] = e;
  });
  const entryIds = new Set(entries.map(function (e) {
    return String(e.id);
  }));

  let ledgerRevenue = 0;
  let grossRevenueCredits = 0;
  let revenueReversalDebits = 0;
  let commercialRevenue = 0;
  let ownerTestRevenue = 0;
  let expenseCents = 0;
  let feeCents = 0;
  let refundCents = 0;
  let commercialFees = 0;
  let ownerTestFees = 0;
  let commercialRefunds = 0;
  let ownerTestRefunds = 0;
  let flowThroughCents = 0;
  const byStream = {};
  REVENUE_STREAMS.forEach(function (s) {
    byStream[s] = {
      revenue_cents: 0,
      commercial_revenue_cents: 0,
      owner_test_revenue_cents: 0,
      entries: 0,
      document_count: 0
    };
  });

  entries.forEach(function (e) {
    const stream =
      e.revenue_stream ||
      (e.metadata && e.metadata.revenue_stream) ||
      "other";
    if (!byStream[stream]) {
      byStream[stream] = {
        revenue_cents: 0,
        commercial_revenue_cents: 0,
        owner_test_revenue_cents: 0,
        entries: 0,
        document_count: 0
      };
    }
    byStream[stream].entries += 1;
  });

  documents.forEach(function (doc) {
    const stream = doc.revenue_stream || "other";
    if (!byStream[stream]) {
      byStream[stream] = {
        revenue_cents: 0,
        commercial_revenue_cents: 0,
        owner_test_revenue_cents: 0,
        entries: 0,
        document_count: 0
      };
    }
    byStream[stream].document_count += 1;
  });

  lines.forEach(function (line) {
    const lineEntryId = String(line.entry_id);
    if (!entryIds.has(lineEntryId)) return;
    const entry = entryById[lineEntryId] || {};
    const ownerTest = isOwnerTestOrVerifyEntry(entry);
    const acct = accountMap[line.account_code] || {};
    const stream =
      entry.revenue_stream ||
      (entry.metadata && entry.metadata.revenue_stream) ||
      "other";
    if (!byStream[stream]) {
      byStream[stream] = {
        revenue_cents: 0,
        commercial_revenue_cents: 0,
        owner_test_revenue_cents: 0,
        entries: 0,
        document_count: 0
      };
    }

    if (acct.account_type === "revenue" && acct.is_havkar_owned) {
      // Net revenue (credits − debits) so reversing corrections reduce totals.
      const credit = Number(line.credit_cents || 0);
      const debit = Number(line.debit_cents || 0);
      grossRevenueCredits += credit;
      revenueReversalDebits += debit;
      const net = credit - debit;
      ledgerRevenue += net;
      byStream[stream].revenue_cents += net;
      if (ownerTest) {
        ownerTestRevenue += net;
        byStream[stream].owner_test_revenue_cents += net;
      } else {
        commercialRevenue += net;
        byStream[stream].commercial_revenue_cents += net;
      }
    }
    if (acct.account_type === "expense") {
      const debit = Number(line.debit_cents || 0);
      expenseCents += debit;
      if (line.account_code === "5000") {
        feeCents += debit;
        if (ownerTest) ownerTestFees += debit;
        else commercialFees += debit;
      }
      if (line.account_code === "5100") {
        refundCents += debit;
        if (ownerTest) ownerTestRefunds += debit;
        else commercialRefunds += debit;
      }
    }
    if (line.account_code === "2000" || line.account_code === "2100") {
      flowThroughCents += Number(line.credit_cents || 0);
    }
  });

  const receiptDocs = documents.filter(function (d) {
    return d.document_kind === "payment_receipt";
  });
  const taxInvoiceDocs = documents.filter(function (d) {
    return d.document_kind === "tax_invoice";
  });
  const ownerTestReceipts = receiptDocs.filter(function (d) {
    return d.document_class === "test" || isTestFinanceDocument(d);
  }).length;
  const recordedDocumentCount = documents.filter(function (d) {
    return !(d.document_class === "test" || isTestFinanceDocument(d));
  }).length;
  const testDocumentCount = documents.length - recordedDocumentCount;

  const commercialNet =
    commercialRevenue - commercialFees - commercialRefunds;
  const ownerTestNet = ownerTestRevenue - ownerTestFees - ownerTestRefunds;
  const ledgerNet = ledgerRevenue - expenseCents;

  const unreconciledCount = entries.filter(function (e) {
    return e.reconciliation_status === "unreconciled";
  }).length;
  const matchedCount = entries.filter(function (e) {
    return e.reconciliation_status === "matched";
  }).length;
  const exceptionCount = entries.filter(function (e) {
    return e.reconciliation_status === "exception";
  }).length;
  const adjustingCount = entries.filter(function (e) {
    return classifyEntryAuditClass(e) === "adjusting_reversal";
  }).length;
  const duplicateExceptionCount = entries.filter(function (e) {
    return classifyEntryAuditClass(e) === "duplicate_exception_retained";
  }).length;

  const sdiLive =
    sdiPath && sdiPath.sdi_live_submit_available === true ? true : false;

  const snapshotFingerprint = buildReportFingerprint({
    period: period,
    requested: opts.requested || null,
    entries: entries,
    lines: lines,
    documents: documents,
    totals: {
      ledgerRevenue: ledgerRevenue,
      grossRevenueCredits: grossRevenueCredits,
      revenueReversalDebits: revenueReversalDebits,
      commercialRevenue: commercialRevenue,
      ownerTestRevenue: ownerTestRevenue,
      expenseCents: expenseCents,
      feeCents: feeCents,
      refundCents: refundCents,
      flowThroughCents: flowThroughCents,
      matchedCount: matchedCount,
      exceptionCount: exceptionCount,
      adjustingCount: adjustingCount
    }
  });

  return {
    generated_at: generatedAt,
    period: period,
    currency: "EUR",
    snapshot_fingerprint: snapshotFingerprint,
    report_fingerprint: snapshotFingerprint,
    fingerprint_kind: "report",
    source_of_truth: "buildAccountingSnapshot",
    journal_entry_count: entries.length,
    journal_entries: entries.length,
    receipt_count: receiptDocs.length,
    tax_invoice_count: taxInvoiceDocs.length,
    owner_test_receipt_count: ownerTestReceipts,
    test_document_count: testDocumentCount,
    recorded_document_count: recordedDocumentCount,
    tax_ceiling_income_cents: commercialRevenue > 0 ? commercialRevenue : 0,
    sales_invoice_count: taxInvoiceDocs.length,
    unreconciled_count: unreconciledCount,
    matched_count: matchedCount,
    exception_count: exceptionCount,
    adjusting_reversal_count: adjustingCount,
    duplicate_exception_count: duplicateExceptionCount,
    // Ledger revenue = owned revenue credits − revenue debits (reversals reduce totals).
    ledger_revenue_credits_cents: ledgerRevenue,
    havkar_revenue_credits_cents: ledgerRevenue,
    revenue_credits_cents: ledgerRevenue,
    gross_revenue_credits_cents: grossRevenueCredits,
    revenue_reversal_debits_cents: revenueReversalDebits,
    // Commercial headline used by PDF/CSV/JSON commercial fields
    commercial_revenue_cents: commercialRevenue,
    revenue_credit_cents: commercialRevenue,
    owner_test_revenue_cents: ownerTestRevenue,
    expenses_debits_cents: expenseCents,
    expense_debits_cents: expenseCents,
    expense_debit_cents: expenseCents,
    processor_fees_cents: feeCents,
    commercial_fees_cents: commercialFees,
    owner_test_fees_cents: ownerTestFees,
    refunds_cents: refundCents,
    commercial_refunds_cents: commercialRefunds,
    owner_test_refunds_cents: ownerTestRefunds,
    flow_through_liability_cents: flowThroughCents,
    seller_liability_credit_cents: flowThroughCents,
    seller_payables_credit_cents: flowThroughCents,
    commercial_net_cents: commercialNet,
    owner_test_net_cents: ownerTestNet,
    ledger_net_cents: ledgerNet,
    net_cents: commercialNet,
    sdi_live_submit: sdiLive,
    sdi_path: sdiPath,
    by_stream: byStream,
    documents: {
      total: documents.length,
      receipts: receiptDocs.length,
      tax_invoices: taxInvoiceDocs.length,
      owner_test_receipts: ownerTestReceipts,
      test_documents: testDocumentCount,
      recorded_documents: recordedDocumentCount,
      sales_invoices: taxInvoiceDocs.length
    },
    note:
      "Commercial revenue excludes owner-test/live-verify (e.g. HAS-59). Ledger revenue nets reversing adjustments. SdI submit remains OFF unless gates prove otherwise.",
    real_data_only: true
  };
}

function streamLivePaymentTruth(env) {
  const e = env || process.env || {};
  const adsGates = readGates(e);
  return {
    ads: {
      live_payments_observed: true,
      public_checkout: false,
      evidence: "HAS-59 pi_3UhmkFECWiUpELSP0WgC9OGf refunded",
      fake_revenue_allowed: false
    },
    buysell: {
      live_payments_observed: true,
      note: "Owner micro-tests + Connect path; seller GMV is flow-through"
    },
    jobs: {
      live_payments_observed: true,
      note: "Owner jobs micro-test observed; no invented volume"
    },
    services: {
      live_payments_observed: true,
      note: "Owner services micro-test observed"
    },
    hotels: {
      live_payments_observed: false,
      note: "No live hotel charge proven — empty state, no fake revenue"
    },
    transport: {
      live_payments_observed: false,
      note: "No live transport charge proven — empty state"
    },
    delivery: {
      live_payments_observed: false,
      note: "Delivery fees path may exist; no fake ledger revenue without paid event"
    },
    health: {
      live_payments_observed: false,
      note: "Health live billing gated — empty until real txs"
    },
    events: {
      live_payments_observed: true,
      note: "Event ticket live path observed historically"
    },
    ai_subscriptions: {
      live_payments_observed: false,
      note: "No new paid subscriptions under HAS-62 freeze"
    },
    stellar: {
      live_payments_observed: true,
      note: "XLM settlements separate from EUR bank; no new XLM transfers in HAS-62"
    },
    ads_public_checkout_off: adsGates.armed !== true
  };
}

async function loadFeatures(db) {
  try {
    const { data, error } = await fetchAllFinanceRows(db, {
      table: "havkar_finance_center_features",
      select: "feature_key,enabled,status_label,reason,ship_without_blocking_center",
      keyField: "feature_key",
      order: [{ column: "feature_key", ascending: true }]
    });
    if (error || !data || !data.length) {
      return { ok: true, features: DEFAULT_FEATURES, source: "defaults" };
    }
    const features = {};
    data.forEach(function (row) {
      features[row.feature_key] = {
        enabled: row.enabled === true,
        status_label: row.status_label,
        reason: row.reason,
        ship_without_blocking_center: row.ship_without_blocking_center !== false
      };
    });
    Object.keys(DEFAULT_FEATURES).forEach(function (key) {
      if (!features[key]) features[key] = DEFAULT_FEATURES[key];
    });
    return { ok: true, features: features, source: "db" };
  } catch (_err) {
    return { ok: true, features: DEFAULT_FEATURES, source: "defaults_error" };
  }
}

function entryMatchesClientFilters(entry, opts) {
  const e = entry || {};
  const meta = e.metadata || {};
  if (opts.event_kind && String(e.event_kind || "") !== String(opts.event_kind)) {
    return false;
  }
  if (
    opts.reconciliation_status &&
    String(e.reconciliation_status || "") !== String(opts.reconciliation_status)
  ) {
    return false;
  }
  if (opts.currency) {
    const cur = String(e.currency || e.original_currency || "").toUpperCase();
    if (cur !== String(opts.currency).toUpperCase()) return false;
  }
  if (opts.payment_method) {
    const method = String(
      meta.payment_method ||
        meta.payment_method_types ||
        meta.havkar_payment_method ||
        e.source_system ||
        ""
    ).toLowerCase();
    if (method.indexOf(String(opts.payment_method).toLowerCase()) < 0) {
      return false;
    }
  }
  if (opts.country) {
    const country = String(
      meta.customer_country || meta.country || meta.billing_country || ""
    ).toUpperCase();
    if (country !== String(opts.country).toUpperCase()) return false;
  }
  if (opts.status) {
    const st = String(
      e.tax_status || e.reconciliation_status || meta.status || ""
    ).toLowerCase();
    if (st !== String(opts.status).toLowerCase()) return false;
  }
  if (opts.accounting_role === "commercial" && isOwnerTestOrVerifyEntry(e)) {
    return false;
  }
  if (opts.accounting_role === "owner_test" && !isOwnerTestOrVerifyEntry(e)) {
    return false;
  }
  if (opts.q) {
    const hay = [
      e.entry_ref,
      e.memo,
      e.source_object_id,
      e.revenue_stream,
      e.event_kind,
      JSON.stringify(meta)
    ]
      .join(" ")
      .toLowerCase();
    if (hay.indexOf(String(opts.q).toLowerCase()) < 0) return false;
  }
  return true;
}

function partitionSectionRows(enrichedEntries, documents, snapshot) {
  const rows = enrichedEntries || [];
  const docs = documents || [];
  const revenues = rows.filter(function (r) {
    return (
      r.is_havkar_revenue !== false &&
      (r.event_kind === "payment_success" ||
        r.event_kind === "revenue" ||
        r.event_kind === "commission" ||
        /revenue|payment|commission/i.test(String(r.accounting_role || "")))
    );
  });
  const expenses = rows.filter(function (r) {
    return (
      r.event_kind === "tax" ||
      Number(r.expenses_hint || 0) > 0 ||
      /expense/i.test(String(r.memo || ""))
    );
  });
  const fees = rows.filter(function (r) {
    return (
      r.event_kind === "processor_fee" ||
      Number(r.processor_fee_cents || 0) > 0 ||
      /fee|stripe processing/i.test(String(r.memo || "")) ||
      (r.lines &&
        r.lines.some(function (l) {
          return String(l.account_code) === "5000";
        }))
    );
  });
  const refunds = rows.filter(function (r) {
    return (
      r.event_kind === "refund" ||
      r.event_kind === "cancel" ||
      r.event_kind === "dispute" ||
      /refund|cancel/i.test(String(r.memo || ""))
    );
  });
  const settlements = rows.filter(function (r) {
    return (
      r.event_kind === "settlement" ||
      String(r.source_system || "").indexOf("stellar") === 0
    );
  });
  return {
    ledger: rows,
    revenues: revenues,
    expenses: expenses.length ? expenses : [],
    fees: fees,
    refunds: refunds,
    settlements: settlements,
    invoices: docs,
    archive: docs,
    reconciliation: rows.filter(function (r) {
      return (
        r.reconciliation_status === "unreconciled" ||
        r.reconciliation_status === "exception" ||
        r.entry_class === "adjusting_reversal" ||
        r.entry_class === "duplicate_exception_retained"
      );
    }),
    snapshot_counts: {
      ledger: rows.length,
      revenues: revenues.length,
      expenses: expenses.length,
      fees: fees.length,
      refunds: refunds.length,
      settlements: settlements.length,
      invoices: docs.length,
      reconciliation_flags: (snapshot && snapshot.unreconciled_count) || 0
    }
  };
}

function buildCopySummaryText(dashboard) {
  const d = dashboard || {};
  const n = d.nets || {};
  const a = d.accounting || {};
  const p = d.period || {};
  const lines = [
    "HAVKAR Owner Finance — خلاصه حسابداری",
    "Period: " + (p.period || "month") + " · " +
      ((d.date_basis && d.date_basis.document_from) || (p.from ? String(p.from).slice(0, 10) : "")) +
      " → " +
      ((d.date_basis && d.date_basis.document_to) || (p.to ? String(p.to).slice(0, 10) : "")),
    "Transaction date basis: occurred_at",
    "Document date basis: issue_date",
    "Report fingerprint: " + (d.snapshot_fingerprint || a.snapshot_fingerprint || "n/a"),
    "Documents in range: " +
      ((d.documents_summary && d.documents_summary.total) ||
        (d.documents || []).length ||
        0),
    "Test receipts: " +
      ((d.documents_summary && d.documents_summary.owner_test_receipts) ||
        (a.owner_test_receipt_count) ||
        0),
    "Tax ceiling income: €" +
      ((Number(
        a.tax_ceiling_income_cents != null
          ? a.tax_ceiling_income_cents
          : n.commercial_revenue_cents || 0
      ) / 100).toFixed(2)),
    "Ledger revenue (after reverses): €" +
      ((Number(n.havkar_revenue_credits_cents || 0) / 100).toFixed(2)),
    "Commercial: €" + ((Number(n.commercial_revenue_cents || 0) / 100).toFixed(2)),
    "Owner-test: €" + ((Number(n.owner_test_revenue_cents || 0) / 100).toFixed(2)),
    "Processor fees: €" + ((Number(n.processor_fees_cents || 0) / 100).toFixed(2)),
    "Refunds: €" + ((Number(n.refunds_cents || 0) / 100).toFixed(2)),
    "Flow-through: €" +
      ((Number(n.flow_through_liability_cents || 0) / 100).toFixed(2)),
    "Commercial net: €" +
      ((Number(
        n.commercial_net_cents != null ? n.commercial_net_cents : n.net_cents || 0
      ) / 100).toFixed(2)),
    "Entries: " +
      ((d.comparison && d.comparison.current_entry_count) ||
        a.journal_entry_count ||
        0),
    "Matched: " + ((d.reconciliation && d.reconciliation.matched_count) || 0),
    "Exception/duplicate retained: " +
      ((d.reconciliation && d.reconciliation.duplicate_exception_count) || 0),
    "Unreconciled: " +
      ((d.reconciliation && d.reconciliation.unreconciled_count) || 0),
    "SdI live submit: OFF · Ads PUBLIC CHECKOUT: OFF",
    "Giovanni/accountant: Owner download only — no auto-send"
  ];
  return lines.join("\n");
}

function xmlCell(value) {
  const s = String(value == null ? "" : value);
  return (
    '<Cell><Data ss:Type="' +
    (typeof value === "number" || /^-?\d+(\.\d+)?$/.test(s) ? "Number" : "String") +
    '">' +
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;") +
    "</Data></Cell>"
  );
}

function buildExcelSpreadsheetMl(dashboard) {
  const d = dashboard || {};
  const rows = d.period_entries || d.recent_transactions || [];
  const n = d.nets || {};
  const header =
    '<?xml version="1.0"?>\n' +
    '<?mso-application progid="Excel.Sheet"?>\n' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
    'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
  const summarySheet =
    '<Worksheet ss:Name="Summary"><Table>\n' +
    "<Row>" +
    xmlCell("metric") +
    xmlCell("value") +
    "</Row>\n" +
    "<Row>" +
    xmlCell("snapshot_fingerprint") +
    xmlCell(d.snapshot_fingerprint || "") +
    "</Row>\n" +
    "<Row>" +
    xmlCell("ledger_revenue_eur") +
    xmlCell(Number(n.havkar_revenue_credits_cents || 0) / 100) +
    "</Row>\n" +
    "<Row>" +
    xmlCell("commercial_eur") +
    xmlCell(Number(n.commercial_revenue_cents || 0) / 100) +
    "</Row>\n" +
    "<Row>" +
    xmlCell("owner_test_eur") +
    xmlCell(Number(n.owner_test_revenue_cents || 0) / 100) +
    "</Row>\n" +
    "<Row>" +
    xmlCell("fees_eur") +
    xmlCell(Number(n.processor_fees_cents || 0) / 100) +
    "</Row>\n" +
    "<Row>" +
    xmlCell("refunds_eur") +
    xmlCell(Number(n.refunds_cents || 0) / 100) +
    "</Row>\n" +
    "<Row>" +
    xmlCell("transaction_date_basis") +
    xmlCell("occurred_at") +
    "</Row>\n" +
    "<Row>" +
    xmlCell("document_date_basis") +
    xmlCell("issue_date") +
    "</Row>\n" +
    "<Row>" +
    xmlCell("documents_in_range") +
    xmlCell((d.documents_summary && d.documents_summary.total) || (d.documents || []).length || 0) +
    "</Row>\n" +
    "<Row>" +
    xmlCell("test_receipts") +
    xmlCell((d.documents_summary && d.documents_summary.owner_test_receipts) || 0) +
    "</Row>\n" +
    "<Row>" +
    xmlCell("tax_ceiling_income_eur") +
    xmlCell(Number((d.accounting && d.accounting.tax_ceiling_income_cents) || n.commercial_revenue_cents || 0) / 100) +
    "</Row>\n" +
    "</Table></Worksheet>\n";
  let txRows =
    "<Row>" +
    [
      "entry_ref",
      "class",
      "recon",
      "date",
      "amount_cents",
      "stream",
      "kind",
      "source",
      "memo"
    ]
      .map(xmlCell)
      .join("") +
    "</Row>\n";
  rows.forEach(function (r) {
    txRows +=
      "<Row>" +
      [
        r.entry_ref,
        r.entry_class,
        r.reconciliation_status,
        r.occurred_at,
        r.amount_cents != null ? Number(r.amount_cents) : "",
        r.revenue_stream,
        r.event_kind,
        r.source || r.source_system,
        r.memo
      ]
        .map(xmlCell)
        .join("") +
      "</Row>\n";
  });
  const txSheet =
    '<Worksheet ss:Name="Transactions"><Table>\n' + txRows + "</Table></Worksheet>\n";
  const xml = header + summarySheet + txSheet + "</Workbook>\n";
  return {
    ok: true,
    filename: "havkar-owner-finance.xls",
    content_type: "application/vnd.ms-excel",
    body: Buffer.from(xml, "utf8"),
    snapshot_fingerprint: d.snapshot_fingerprint || null,
    empty: !rows.length && !Number(n.havkar_revenue_credits_cents || 0)
  };
}

async function buildDashboard(db, options) {
  const opts = options || {};
  const bounds = periodBounds(opts.period, opts.from, opts.to, opts.nowMs);
  const features = await loadFeatures(db);
  const streamsTruth = streamLivePaymentTruth(opts.env);

  let entriesRes = await fetchFinanceJournalEntries(db, {
    select:
      "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,event_kind,revenue_stream,commercial_model,is_havkar_revenue,is_flow_through,original_amount_cents,eur_amount_cents,tax_status,metadata",
    from: bounds.from,
    to: bounds.to,
    revenue_stream: opts.revenue_stream,
    event_kind: opts.event_kind,
    reconciliation_status: opts.reconciliation_status,
    currency: opts.currency,
    maxId: opts.tx_snapshot_max_id
  });
  if (entriesRes.error) {
    // Pre-migration column fallback
    const fallback = await fetchFinanceJournalEntries(db, {
      select:
        "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,metadata",
      from: bounds.from,
      to: bounds.to,
      maxId: opts.tx_snapshot_max_id
    });
    if (fallback.error) return { ok: false, error: fallback.error.message };
    entriesRes = fallback;
  }

  const linesRes = await fetchFinanceJournalLines(db, {
    select: "id,entry_id,account_code,debit_cents,credit_cents"
  });
  if (linesRes.error) return { ok: false, error: linesRes.error.message };

  const accountsRes = await fetchAllFinanceRows(db, {
    table: "havkar_finance_accounts",
    select: "code,account_type,is_havkar_owned,name",
    keyField: "code",
    order: [{ column: "code", ascending: true }]
  });
  if (accountsRes.error) return { ok: false, error: accountsRes.error.message };

  const issueBounds = issueDateCalendarBounds(bounds.from, bounds.to);
  const docsRes = await fetchFinanceDocuments(db, {
    select:
      "id,document_number,document_kind,status,invoice_status,amount_cents,currency,issue_date,sdi_status,payment_reference,sdi_ready,sdi_submitted,internal_pdf_not_sdi,journal_entry_id,metadata",
    fromDate: issueBounds.from,
    toDate: issueBounds.to,
    maxId: opts.doc_snapshot_max_id
  });
  if (docsRes.error) return { ok: false, error: docsRes.error.message };

  const gatesRes = await db
    .from("havkar_finance_issuance_gates")
    .select("*")
    .eq("id", true)
    .maybeSingle();

  const recoveryRes = await fetchAllFinanceRows(db, {
    table: "havkar_finance_webhook_recovery",
    select: "id,status,mismatch_alert,external_object_id,event_type,first_seen_at",
    keyField: "id",
    order: [
      { column: "first_seen_at", ascending: false },
      { column: "id", ascending: false }
    ]
  });

  const linesByEntryId = {};
  (linesRes.data || []).forEach(function (l) {
    const key = String(l.entry_id);
    if (!linesByEntryId[key]) linesByEntryId[key] = [];
    linesByEntryId[key].push(l);
  });

  const filteredEntries = (entriesRes.data || []).filter(function (e) {
    return entryMatchesClientFilters(e, opts);
  });
  const docs = annotateAndFilterDocuments(
    filterDocumentsByIssueDate(
      docsRes.data || [],
      issueBounds.from,
      issueBounds.to
    ),
    filteredEntries,
    opts
  ).map(publicFinanceDocument);
  const overdue = docs.filter(function (d) {
    const st = String(d.invoice_status || d.status || "").toUpperCase();
    return st === "OVERDUE";
  });
  const refundDocs = filteredEntries.filter(function (e) {
    return (
      e.event_kind === "refund" || /refund/i.test(String(e.memo || ""))
    );
  });

  const mismatches = (recoveryRes.error ? [] : recoveryRes.data || []).filter(
    function (r) {
      return r.mismatch_alert === true || r.status === "needs_review";
    }
  );

  const gates = gatesRes.data || null;
  const sdi = evaluateSdiPath(gates);
  const snapshot = buildAccountingSnapshot({
    entries: filteredEntries,
    lines: linesRes.data || [],
    accounts: accountsRes.data || [],
    documents: docs,
    period: bounds,
    requested: {
      period: opts.period || bounds.period || "month",
      from: opts.from || null,
      to: opts.to || null
    },
    sdi_path: sdi,
    generated_at: new Date().toISOString()
  });

  const previousBounds = periodBounds(
    opts.period,
    null,
    bounds.from,
    new Date(bounds.from).getTime() - 1
  );
  // Comparison uses count of entries in prior window (honest; may be zero).
  let prevCount = 0;
  try {
    const prev = await db
      .from("havkar_finance_journal_entries")
      .select("id", { count: "exact", head: true })
      .gte("occurred_at", previousBounds.from)
      .lt("occurred_at", bounds.from);
    prevCount = Number(prev.count || 0);
  } catch (_e) {
    prevCount = 0;
  }

  const enrichedAll = filteredEntries
    .map(function (e) {
      const enriched = enrichTransactionRow(e, linesByEntryId);
      const lines = linesByEntryId[String(e.id)] || [];
      const feeCents = lines.reduce(function (sum, l) {
        return String(l.account_code) === "5000"
          ? sum + Number(l.debit_cents || 0)
          : sum;
      }, 0);
      const expenseCents = lines.reduce(function (sum, l) {
        const code = String(l.account_code || "");
        return code.charAt(0) === "5"
          ? sum + Number(l.debit_cents || 0)
          : sum;
      }, 0);
      return Object.assign({}, enriched, {
        lines: lines,
        processor_fee_cents: feeCents,
        expenses_hint: expenseCents
      });
    })
    .filter(function (e) {
      return entryMatchesClientFilters(e, opts);
    });
  const recentTx = enrichedAll.slice(0, 80);
  const sections = partitionSectionRows(enrichedAll, docs, snapshot);
  const copySummary = buildCopySummaryText({
    period: bounds,
    nets: {
      havkar_revenue_credits_cents: snapshot.ledger_revenue_credits_cents,
      commercial_revenue_cents: snapshot.commercial_revenue_cents,
      owner_test_revenue_cents: snapshot.owner_test_revenue_cents,
      processor_fees_cents: snapshot.processor_fees_cents,
      refunds_cents: snapshot.refunds_cents,
      flow_through_liability_cents: snapshot.flow_through_liability_cents,
      commercial_net_cents: snapshot.commercial_net_cents
    },
    accounting: snapshot,
    snapshot_fingerprint: snapshot.snapshot_fingerprint,
    comparison: {
      current_entry_count: enrichedAll.length
    },
    reconciliation: {
      matched_count: snapshot.matched_count,
      duplicate_exception_count: snapshot.duplicate_exception_count,
      unreconciled_count: snapshot.unreconciled_count
    },
    documents_summary: snapshot.documents,
    date_basis: {
      document_from: issueBounds.from,
      document_to: issueBounds.to
    }
  });

  return {
    ok: true,
    period: bounds,
    filters_applied: {
      period: bounds.period,
      revenue_stream: opts.revenue_stream || null,
      event_kind: opts.event_kind || null,
      reconciliation_status: opts.reconciliation_status || null,
      currency: opts.currency || null,
      country: opts.country || null,
      payment_method: opts.payment_method || null,
      status: opts.status || null,
      accounting_role: opts.accounting_role || null,
      q: opts.q || null
    },
    features: features.features,
    features_source: features.source,
    streams_truth: streamsTruth,
    accounting: snapshot,
    snapshot_fingerprint: snapshot.snapshot_fingerprint,
    lines_by_entry_id: linesByEntryId,
    sections: sections,
    section_keys: FINANCE_SECTIONS,
    copy_summary: copySummary,
    nets: {
      havkar_revenue_credits_cents: snapshot.ledger_revenue_credits_cents,
      gross_revenue_credits_cents: snapshot.gross_revenue_credits_cents,
      revenue_reversal_debits_cents: snapshot.revenue_reversal_debits_cents,
      commercial_revenue_cents: snapshot.commercial_revenue_cents,
      owner_test_revenue_cents: snapshot.owner_test_revenue_cents,
      expenses_debits_cents: snapshot.expenses_debits_cents,
      processor_fees_cents: snapshot.processor_fees_cents,
      refunds_cents: snapshot.refunds_cents,
      flow_through_liability_cents: snapshot.flow_through_liability_cents,
      commercial_net_cents: snapshot.commercial_net_cents,
      owner_test_net_cents: snapshot.owner_test_net_cents,
      ledger_net_cents: snapshot.ledger_net_cents,
      net_cents: snapshot.commercial_net_cents,
      unreconciled_count: snapshot.unreconciled_count,
      snapshot_fingerprint: snapshot.snapshot_fingerprint,
      currency: "EUR",
      note:
        "Commercial net excludes owner-test/live-verify (e.g. HAS-59). Ledger revenue nets reversing corrections. Same snapshot feeds ZIP/PDF/CSV/JSON/Excel."
    },
    reconciliation: {
      unreconciled_count: snapshot.unreconciled_count,
      matched_count: snapshot.matched_count,
      exception_count: snapshot.exception_count,
      adjusting_reversal_count: snapshot.adjusting_reversal_count,
      duplicate_exception_count: snapshot.duplicate_exception_count
    },
    comparison: {
      current_entry_count: enrichedAll.length,
      previous_entry_count: prevCount,
      previous_period: previousBounds
    },
    by_stream: snapshot.by_stream,
    period_entries: enrichedAll,
    recent_transactions: recentTx,
    settlements: sections.settlements,
    mismatch_alerts: mismatches,
    overdue_invoices: overdue,
    recent_refunds: sections.refunds,
    refund_count: sections.refunds.length,
    settlement_count: sections.settlements.length,
    documents: docs,
    documents_summary: snapshot.documents,
    date_basis: {
      transactions: "occurred_at",
      documents: "issue_date",
      transaction_from: bounds.from,
      transaction_to: bounds.to,
      document_from: issueBounds.from,
      document_to: issueBounds.to
    },
    snapshot: {
      tx_snapshot_max_id: maxRowId(enrichedAll),
      doc_snapshot_max_id: maxRowId(docs),
      frozen: Boolean(opts.tx_snapshot_max_id || opts.doc_snapshot_max_id)
    },
    issuance_gates: gates,
    sdi_path: sdi,
    tax_honesty: featureTaxHonestyFlags(),
    official_tax_sources: OFFICIAL_SOURCES,
    invoice_statuses: INVOICE_STATUSES,
    sdi_lifecycle_statuses: SDI_LIFECYCLE_STATUSES,
    empty_states: {
      no_entries: !enrichedAll.length,
      no_overdue: !overdue.length,
      no_mismatches: !mismatches.length,
      honest: true
    },
    operator: {
      legal_name: OPERATOR_DEFAULTS.legalEntityName,
      owner_name: OPERATOR_DEFAULTS.ownerName,
      legal_form: OPERATOR_DEFAULTS.legalForm,
      impresa_status: OPERATOR_DEFAULTS.impresaStatus,
      address: OPERATOR_DEFAULTS.registeredAddress,
      rea: OPERATOR_DEFAULTS.reaNumber,
      partita_iva_published: Boolean(
        gates && String(gates.partita_iva_published || "").trim()
      ),
      /* Presence only — never echo CF/PEC values into Owner UI payloads. */
      codice_fiscale_published: Boolean(
        (gates && String(gates.codice_fiscale_published || "").trim()) ||
          OPERATOR_DEFAULTS.codiceFiscale
      ),
      pec_published: Boolean(
        (gates && String(gates.pec_published || "").trim()) ||
          OPERATOR_DEFAULTS.pecEmail
      ),
      ateco_primary_present: Boolean(
        (gates && String(gates.ateco_primary || "").trim()) ||
          OPERATOR_DEFAULTS.atecoPrimary
      ),
      ateco_secondary_count: Array.isArray(
        (gates && gates.ateco_secondary) || OPERATOR_DEFAULTS.atecoSecondary
      )
        ? ((gates && gates.ateco_secondary) || OPERATOR_DEFAULTS.atecoSecondary)
            .length
        : 0,
      aa9_12_owner_declared:
        Boolean(OPERATOR_DEFAULTS.aa912Declaration) &&
        OPERATOR_DEFAULTS.aa912Declaration.status ===
          "owner_declared_not_accountant_confirmed",
      aa9_12_option: OPERATOR_DEFAULTS.aa912Declaration
        ? OPERATOR_DEFAULTS.aa912Declaration.option
        : null,
      regime_fiscale_confirmed: Boolean(
        gates && gates.regime_fiscale_confirmed === true
      )
    },
    ads_public_checkout: false,
    currencies_supported_presentment: 133,
    xlm_accounting: true,
    giovanni_auto_send: false,
    giovanni_portal: false,
    forfettario: (function () {
      const policy = require("./havkar-giovanni-forfettario-policy.cjs");
      const ytd = taxCeilingIncomeCents(snapshot);
      return {
        policy_id: policy.GIOVANNI_REPLY_ID,
        reply_date: policy.GIOVANNI_REPLY_DATE,
        ceiling: policy.evaluateForfettarioCeiling({
          ytd_havkar_income_cents: ytd
        }),
        bollo_payer_mode:
          (gates && gates.bollo_payer_mode) || policy.BOLLO.default_payer_mode,
        legal_footer_text:
          (gates && gates.legal_footer_text) || policy.LEGAL_PHRASE_BASE,
        fiscal_connection: policy.FISCAL_CONNECTION_STATUS,
        tax_fx_conversion: policy.proposedTaxFxConversionMethod(),
        open_questions: policy.listOpenQuestionsForAccountant(),
        official_issuing_off: true,
        ceiling_2027_100k_activated: false,
        income_split: buildIncomeSplitSummary(snapshot)
      };
    })()
  };
}

async function buildReport(db, options) {
  const dash = await buildDashboard(db, options);
  if (!dash.ok) return dash;
  return {
    ok: true,
    report_kind: "owner_finance_period",
    generated_at: new Date().toISOString(),
    period: dash.period,
    accounting: dash.accounting,
    nets: dash.nets,
    comparison: dash.comparison,
    by_stream: dash.by_stream,
    recent_transactions: dash.recent_transactions,
    documents_summary: dash.documents_summary,
    date_basis: dash.date_basis || {
      transactions: "occurred_at",
      documents: "issue_date"
    },
    real_data_only: true
  };
}

async function secureHas59Backfill(db, actorUserId) {
  const evidence = Object.assign({}, HAS59_LIVE_EVIDENCE, {
    amount_cents: 499,
    stripe_fee_cents: 32,
    currency: "EUR",
    charge: "ch_3UhmkFECWiUpELSP0qv0BCft",
    paid_at: "2026-12-01T10:00:00.000Z",
    refunded_at: "2026-12-01T11:00:00.000Z"
  });
  const built = buildHas59BackfillEntries(evidence);
  const results = [];

  for (const key of ["payment", "refund"]) {
    const item = built[key];
    const posted = await postJournalEntry(db, item);
    results.push({
      kind: key,
      ok: Boolean(posted.ok),
      posted: Boolean(posted.posted),
      duplicate: Boolean(posted.duplicate),
      entry_ref: posted.entry_ref || (item.entry && item.entry.entry_ref),
      entry_id: posted.entry_id || null,
      error: posted.error || null
    });
    if (posted.posted && key === "payment") {
      const countRes = await db
        .from("havkar_finance_documents")
        .select("id", { count: "exact", head: true })
        .eq("document_kind", "payment_receipt");
      const receipt = buildReceiptFromPayment({
        document_number: nextDocumentNumber(
          "payment_receipt",
          Number(countRes.count || 0) + 1
        ),
        amount_cents: 499,
        currency: "EUR",
        payment_reference: evidence.payment_intent,
        source_object_id: evidence.payment_intent,
        journal_entry_id: posted.entry_id,
        description:
          "HAS-59 Ads Italy BASIC live verify (gross €4.99; later fully refunded)",
        metadata: {
          has59_backfill: true,
          stripe_fee_cents: 32,
          refund_id: evidence.refund,
          not_net_income: true
        }
      });
      if (receipt.ok) {
        await db.from("havkar_finance_documents").insert(receipt.document);
      }
    }
  }

  try {
    await db.from("havkar_finance_audit_events").insert({
      actor_user_id: actorUserId || null,
      action: "has59_secure_backfill",
      entity_type: "journal",
      entity_id: evidence.payment_intent,
      detail: {
        results: results,
        no_new_charge: true,
        no_new_refund: true,
        gross_not_net: true,
        stripe_fee_separate_cents: 32
      }
    });
  } catch (_auditErr) {
    /* non-blocking */
  }

  return {
    ok: true,
    no_new_charge: true,
    no_new_refund: true,
    evidence: {
      payment_intent: evidence.payment_intent,
      refund: evidence.refund,
      amount_cents: 499,
      stripe_fee_cents: 32,
      net_income_recorded: false,
      note: "Recorded as payment + full refund + separate fee — not €4.99 net income"
    },
    results: results
  };
}

function formatAmountForCsv(row) {
  if (row && row.amount_cents != null && row.amount_cents !== "") {
    return Number(row.amount_cents);
  }
  return "AMOUNT_UNKNOWN";
}

function buildTransactionsCsv(entries, linesByEntryId) {
  return rowsToCsv(
    [
      "entry_ref",
      "entry_class",
      "reconciliation_status",
      "payment_reference",
      "occurred_at",
      "amount_cents",
      "amount_basis",
      "amount_explanation",
      "is_adjusting_entry",
      "is_duplicate_exception",
      "linked_entry_ref",
      "source",
      "event_kind",
      "revenue_stream",
      "accounting_role",
      "is_havkar_revenue",
      "currency",
      "memo",
      "source_system",
      "source_object_id"
    ],
    (entries || []).map(function (e) {
      const row = enrichTransactionRow(e, linesByEntryId || null);
      return [
        row.entry_ref,
        row.entry_class,
        row.reconciliation_status,
        row.payment_reference,
        row.occurred_at,
        formatAmountForCsv(row),
        row.amount_basis,
        row.amount_explanation,
        row.is_adjusting_entry === true,
        row.is_duplicate_exception === true,
        row.linked_entry_ref || "",
        row.source,
        row.event_kind,
        row.revenue_stream,
        row.accounting_role,
        row.is_havkar_revenue,
        row.currency,
        row.memo,
        row.source_system,
        row.source_object_id
      ];
    })
  );
}

function buildRefundsCsv(entries, linesByEntryId) {
  const refunds = (entries || []).filter(function (e) {
    return (
      e.event_kind === "refund" || /refund/i.test(String(e.memo || ""))
    );
  });
  return rowsToCsv(
    [
      "entry_ref",
      "entry_class",
      "occurred_at",
      "accounting_role",
      "currency",
      "amount_cents",
      "amount_basis",
      "amount_explanation",
      "memo",
      "source_object_id"
    ],
    refunds.map(function (e) {
      const row = enrichTransactionRow(e, linesByEntryId || null);
      return [
        row.entry_ref,
        row.entry_class,
        row.occurred_at,
        row.accounting_role,
        row.currency,
        formatAmountForCsv(row),
        row.amount_basis,
        row.amount_explanation,
        row.memo,
        row.source_object_id
      ];
    })
  );
}

function buildAdjustmentsAuditCsv(entries, linesByEntryId) {
  const rows = (entries || []).filter(function (e) {
    const cls = classifyEntryAuditClass(e);
    return (
      cls === "adjusting_reversal" || cls === "duplicate_exception_retained"
    );
  });
  return rowsToCsv(
    [
      "entry_ref",
      "entry_class",
      "reconciliation_status",
      "linked_entry_ref",
      "occurred_at",
      "amount_cents",
      "amount_basis",
      "amount_explanation",
      "accounting_role",
      "memo",
      "source_object_id"
    ],
    rows.map(function (e) {
      const row = enrichTransactionRow(e, linesByEntryId || null);
      return [
        row.entry_ref,
        row.entry_class,
        row.reconciliation_status,
        row.linked_entry_ref || "",
        row.occurred_at,
        formatAmountForCsv(row),
        row.amount_basis,
        row.amount_explanation,
        row.accounting_role,
        row.memo,
        row.source_object_id
      ];
    })
  );
}

function buildAccountantPackFiles(dashboard, documents) {
  // Pack MUST reuse the dashboard accounting snapshot — never recompute from a
  // truncated recent_transactions list without journal lines.
  const snap = dashboard && dashboard.accounting ? dashboard.accounting : null;
  if (!snap) {
    return {
      ok: false,
      error: "missing_dashboard_accounting_snapshot",
      files: {},
      zip: null,
      formats: ["ZIP", "PDF", "CSV", "JSON"],
      auto_send: false,
      accounting: null
    };
  }

  const accounting = Object.assign({}, snap, {
    ledger_revenue_credits_cents:
      snap.ledger_revenue_credits_cents != null
        ? snap.ledger_revenue_credits_cents
        : dashboard.nets && dashboard.nets.havkar_revenue_credits_cents,
    commercial_revenue_cents:
      snap.commercial_revenue_cents != null
        ? snap.commercial_revenue_cents
        : dashboard.nets && dashboard.nets.commercial_revenue_cents,
    owner_test_revenue_cents:
      snap.owner_test_revenue_cents != null
        ? snap.owner_test_revenue_cents
        : dashboard.nets && dashboard.nets.owner_test_revenue_cents,
    expenses_debits_cents:
      snap.expenses_debits_cents != null
        ? snap.expenses_debits_cents
        : dashboard.nets && dashboard.nets.expenses_debits_cents,
    processor_fees_cents:
      snap.processor_fees_cents != null
        ? snap.processor_fees_cents
        : dashboard.nets && dashboard.nets.processor_fees_cents,
    refunds_cents:
      snap.refunds_cents != null
        ? snap.refunds_cents
        : dashboard.nets && dashboard.nets.refunds_cents,
    commercial_net_cents:
      snap.commercial_net_cents != null
        ? snap.commercial_net_cents
        : dashboard.nets &&
          (dashboard.nets.commercial_net_cents != null
            ? dashboard.nets.commercial_net_cents
            : dashboard.nets.net_cents),
    journal_entry_count:
      snap.journal_entry_count ||
      (dashboard.comparison && dashboard.comparison.current_entry_count) ||
      0,
    documents: snap.documents || dashboard.documents_summary || {},
    snapshot_fingerprint:
      snap.snapshot_fingerprint ||
      (dashboard && dashboard.snapshot_fingerprint) ||
      null,
    source_of_truth: "dashboard.accounting"
  });

  const docs = (documents || []).map(function (d) {
    const meta = d.metadata || {};
    const role =
      meta.accounting_role ||
      (meta.ads_live_verify || meta.has59_backfill || meta.owner_test
        ? "owner_test"
        : d.document_kind === "tax_invoice"
          ? "sales_invoice"
          : "payment_receipt");
    return Object.assign({}, d, {
      accounting_role: role,
      sdi_status: d.sdi_status || "not_applicable"
    });
  });

  const summaryCsv = documentsToCsv(docs);
  const periodEntries =
    (dashboard &&
      (dashboard.period_entries || dashboard.recent_transactions)) ||
    [];
  const linesByEntryId = (dashboard && dashboard.lines_by_entry_id) || null;
  const txCsv = buildTransactionsCsv(periodEntries, linesByEntryId);
  const refundsCsv = buildRefundsCsv(periodEntries, linesByEntryId);
  const adjustmentsCsv = buildAdjustmentsAuditCsv(periodEntries, linesByEntryId);
  const financialSummary = {
    generated_at: accounting.generated_at || new Date().toISOString(),
    period: accounting.period || (dashboard && dashboard.period) || null,
    currency: "EUR",
    snapshot_fingerprint: accounting.snapshot_fingerprint,
    source_of_truth: accounting.source_of_truth,
    ledger_revenue_credits_cents: accounting.ledger_revenue_credits_cents || 0,
    commercial_revenue_cents: accounting.commercial_revenue_cents || 0,
    owner_test_revenue_cents: accounting.owner_test_revenue_cents || 0,
    expenses_debits_cents: accounting.expenses_debits_cents || 0,
    processor_fees_cents: accounting.processor_fees_cents || 0,
    refunds_cents: accounting.refunds_cents || 0,
    commercial_net_cents: accounting.commercial_net_cents || 0,
    owner_test_net_cents: accounting.owner_test_net_cents || 0,
    flow_through_liability_cents: accounting.flow_through_liability_cents || 0,
    journal_entry_count: accounting.journal_entry_count || 0,
    matched_count: accounting.matched_count || 0,
    exception_count: accounting.exception_count || 0,
    adjusting_reversal_count: accounting.adjusting_reversal_count || 0,
    duplicate_exception_count: accounting.duplicate_exception_count || 0,
    unreconciled_count: accounting.unreconciled_count || 0,
    documents: accounting.documents || {},
    date_basis: (dashboard && dashboard.date_basis) || {
      transactions: "occurred_at",
      documents: "issue_date"
    },
    sdi_live_submit: false,
    note: accounting.note
  };
  const financialSummaryCsv = rowsToCsv(
    ["metric", "value_cents_or_count"],
    [
      ["snapshot_fingerprint", financialSummary.snapshot_fingerprint || ""],
      ["ledger_revenue_credits_cents", financialSummary.ledger_revenue_credits_cents],
      ["commercial_revenue_cents", financialSummary.commercial_revenue_cents],
      ["owner_test_revenue_cents", financialSummary.owner_test_revenue_cents],
      ["expenses_debits_cents", financialSummary.expenses_debits_cents],
      ["processor_fees_cents", financialSummary.processor_fees_cents],
      ["refunds_cents", financialSummary.refunds_cents],
      ["commercial_net_cents", financialSummary.commercial_net_cents],
      ["owner_test_net_cents", financialSummary.owner_test_net_cents],
      ["journal_entry_count", financialSummary.journal_entry_count],
      ["matched_count", financialSummary.matched_count],
      ["exception_count", financialSummary.exception_count],
      ["adjusting_reversal_count", financialSummary.adjusting_reversal_count],
      ["duplicate_exception_count", financialSummary.duplicate_exception_count],
      ["unreconciled_count", financialSummary.unreconciled_count]
    ]
  );

  const manifest = {
    generated_at: financialSummary.generated_at,
    pack: "havkar_owner_accountant_pack",
    auto_emailed: false,
    accountant_portal: false,
    owner_download_only: true,
    format: "zip",
    snapshot_fingerprint: financialSummary.snapshot_fingerprint,
    source_of_truth: "dashboard.accounting",
    same_as_dashboard: true,
    files: [
      "owner-report.pdf",
      "transactions.csv",
      "refunds.csv",
      "adjustments-audit.csv",
      "financial-summary.csv",
      "financial-summary.json",
      "documents.csv",
      "manifest.json"
    ],
    accounting: financialSummary,
    sdi_live_submit: false,
    official_tax_sources: OFFICIAL_SOURCES,
    note:
      "Owner must manually deliver to accountant — no auto-send. ZIP/PDF/CSV/JSON share dashboard.accounting snapshot_fingerprint."
  };

  const reportPdf = buildOwnerReportPdf(
    Object.assign({}, accounting, {
      period_entries: periodEntries
    }),
    docs
  );
  const files = {
    "manifest.json": JSON.stringify(manifest, null, 2),
    "financial-summary.json": JSON.stringify(financialSummary, null, 2),
    "financial-summary.csv": financialSummaryCsv,
    "documents.csv": summaryCsv,
    "transactions.csv": txCsv,
    "refunds.csv": refundsCsv,
    "adjustments-audit.csv": adjustmentsCsv,
    "owner-report.pdf": reportPdf
  };
  const zip = buildZipBuffer(files);
  return {
    ok: true,
    files: files,
    zip: zip,
    formats: ["ZIP", "PDF", "CSV", "JSON", "Excel"],
    auto_send: false,
    giovanni_auto_send: false,
    accounting: accounting,
    snapshot_fingerprint: financialSummary.snapshot_fingerprint,
    copy_summary: buildCopySummaryText({
      period: accounting.period || (dashboard && dashboard.period),
      nets: {
        havkar_revenue_credits_cents: accounting.ledger_revenue_credits_cents,
        commercial_revenue_cents: accounting.commercial_revenue_cents,
        owner_test_revenue_cents: accounting.owner_test_revenue_cents,
        processor_fees_cents: accounting.processor_fees_cents,
        refunds_cents: accounting.refunds_cents,
        flow_through_liability_cents: accounting.flow_through_liability_cents,
        commercial_net_cents: accounting.commercial_net_cents
      },
      accounting: accounting,
      snapshot_fingerprint: financialSummary.snapshot_fingerprint,
      comparison: { current_entry_count: accounting.journal_entry_count },
      reconciliation: {
        matched_count: accounting.matched_count,
        duplicate_exception_count: accounting.duplicate_exception_count,
        unreconciled_count: accounting.unreconciled_count
      }
    })
  };
}

function classifyStreamFromMeta(meta) {
  return classifyRevenueStream(meta || {});
}

/**
 * Income / cost split for Owner Finance Center (HAS-164).
 * Uses accounting snapshot fields already computed from real ledger rows.
 */
function buildIncomeSplitSummary(snapshot, options) {
  const s = snapshot || {};
  const policy = require("./havkar-giovanni-forfettario-policy.cjs");
  const byStream = s.by_stream || {};
  const commissions = ["ads", "services", "jobs", "buysell", "events", "delivery"]
    .reduce(function (sum, key) {
      const row = byStream[key] || {};
      return sum + Number(row.havkar_revenue_cents || row.revenue_cents || 0);
    }, 0);
  const subscriptions = Number(
    (byStream.ai_subscriptions &&
      (byStream.ai_subscriptions.havkar_revenue_cents ||
        byStream.ai_subscriptions.revenue_cents)) ||
      0
  );
  const ytd = taxCeilingIncomeCents(s);
  return {
    havkar_real_income_cents: ytd,
    income_by_section: byStream,
    total_commissions_cents: commissions,
    subscription_income_cents: subscriptions,
    customer_supplier_owned_received_cents: Number(
      s.flow_through_liability_cents || 0
    ),
    payment_processing_costs_cents: Number(s.processor_fees_cents || 0),
    refunds_cents: Number(s.refunds_cents || 0),
    stamp_costs_note:
      "Stamp costs tracked when bollo_payer_mode=havkar_pays on issued invoices (issuing currently OFF)",
    forfettario_ceiling: policy.evaluateForfettarioCeiling({
      ytd_havkar_income_cents: ytd
    }),
    period: s.period || null,
    exports_available: ["PDF", "XML", "CSV", "JSON", "ZIP"],
    accountant_ready: true,
    fx_fields_expected: [
      "original_amount_cents",
      "transaction_currency",
      "exchange_rate",
      "rate_source",
      "conversion_date",
      "eur_equivalent_cents"
    ],
    note: options && options.note ? options.note : undefined
  };
}

/**
 * Build day / month / year report shells from the same dashboard builder.
 */
async function buildMultiPeriodReports(db, options) {
  const opts = options || {};
  const periods = ["day", "month", "year"];
  const out = {};
  for (let i = 0; i < periods.length; i += 1) {
    const p = periods[i];
    const dash = await buildDashboard(
      db,
      Object.assign({}, opts, { period: p })
    );
    if (!dash.ok) {
      out[p] = { ok: false, error: dash.error || "dashboard_failed" };
      continue;
    }
    out[p] = {
      ok: true,
      period: dash.period,
      nets: dash.nets,
      income_split: buildIncomeSplitSummary(dash.accounting),
      documents_summary: dash.documents_summary,
      snapshot_fingerprint: dash.snapshot_fingerprint
    };
  }
  return {
    ok: true,
    periods: out,
    official_issuing_off: true,
    sdi_off: true
  };
}

const DASHBOARD_DOCUMENT_PAGE_SIZE = 200;
const DASHBOARD_DOCUMENT_PAGE_MAX = 500;

function readDashboardDocumentPage(opts) {
  const rawLimit = opts && (opts.limit != null ? opts.limit : opts.doc_limit);
  const rawOffset = opts && (opts.offset != null ? opts.offset : opts.doc_offset);
  let limit = Number(rawLimit);
  if (!Number.isFinite(limit) || limit <= 0) limit = DASHBOARD_DOCUMENT_PAGE_SIZE;
  limit = Math.min(Math.floor(limit), DASHBOARD_DOCUMENT_PAGE_MAX);
  let offset = Number(rawOffset);
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  offset = Math.floor(offset);
  return { limit: limit, offset: offset };
}

const DASHBOARD_TRANSACTION_PAGE_SIZE = 200;
const DASHBOARD_TRANSACTION_PAGE_MAX = 500;
const DASHBOARD_SECTION_LIST_KEYS = [
  "ledger",
  "revenues",
  "expenses",
  "fees",
  "refunds",
  "settlements",
  "reconciliation"
];

function readDashboardTransactionPage(opts) {
  const rawLimit = opts && (opts.tx_limit != null ? opts.tx_limit : opts.transaction_limit);
  const rawOffset = opts && (opts.tx_offset != null ? opts.tx_offset : opts.transaction_offset);
  let limit = Number(rawLimit);
  if (!Number.isFinite(limit) || limit <= 0) limit = DASHBOARD_TRANSACTION_PAGE_SIZE;
  limit = Math.min(Math.floor(limit), DASHBOARD_TRANSACTION_PAGE_MAX);
  let offset = Number(rawOffset);
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  offset = Math.floor(offset);
  return { limit: limit, offset: offset };
}

function pageMeta(total, limit, offset, returned) {
  const nextOffset = offset + returned;
  return {
    total: total,
    limit: limit,
    offset: offset,
    returned: returned,
    has_more: nextOffset < total,
    next_offset: nextOffset < total ? nextOffset : null
  };
}

function paginateDashboardListedTransactions(dash, opts) {
  const source = dash || {};
  const page = readDashboardTransactionPage(opts || {});
  const allEntries = Array.isArray(source.period_entries) ? source.period_entries : [];
  const pageEntries = allEntries.slice(page.offset, page.offset + page.limit);
  const sections = Object.assign({}, source.sections || {});
  const sectionPages = {};
  DASHBOARD_SECTION_LIST_KEYS.forEach(function (key) {
    const allRows = Array.isArray(sections[key]) ? sections[key] : [];
    const pageRows = allRows.slice(page.offset, page.offset + page.limit);
    sections[key] = pageRows;
    sectionPages[key] = pageMeta(allRows.length, page.limit, page.offset, pageRows.length);
  });
  if (sections.snapshot_counts) {
    sections.snapshot_counts = Object.assign({}, sections.snapshot_counts);
  }
  const listedIds = {};
  pageEntries.forEach(function (row) {
    if (row && row.id != null) listedIds[String(row.id)] = true;
  });
  DASHBOARD_SECTION_LIST_KEYS.forEach(function (key) {
    (sections[key] || []).forEach(function (row) {
      if (row && row.id != null) listedIds[String(row.id)] = true;
    });
  });
  const fullLines = source.lines_by_entry_id || {};
  const pageLines = {};
  Object.keys(listedIds).forEach(function (id) {
    if (fullLines[id]) pageLines[id] = fullLines[id];
  });
  const refundsAll = Array.isArray(source.recent_refunds) ? source.recent_refunds : [];
  const settlementsAll = Array.isArray(source.settlements) ? source.settlements : [];
  const recentAll = Array.isArray(source.recent_transactions) ? source.recent_transactions : [];
  return Object.assign({}, source, {
    period_entries: pageEntries,
    recent_transactions: recentAll.slice(0, Math.min(80, page.limit)),
    settlements: settlementsAll.slice(page.offset, page.offset + page.limit),
    recent_refunds: refundsAll.slice(page.offset, page.offset + page.limit),
    refund_count:
      source.refund_count != null ? source.refund_count : refundsAll.length,
    settlement_count:
      source.settlement_count != null ? source.settlement_count : settlementsAll.length,
    sections: sections,
    lines_by_entry_id: pageLines,
    transactions_page: pageMeta(
      allEntries.length,
      page.limit,
      page.offset,
      pageEntries.length
    ),
    section_pages: sectionPages
  });
}

function maxRowId(rows) {
  let max = null;
  (rows || []).forEach(function (row) {
    const id = Number(row && row.id);
    if (!Number.isFinite(id)) return;
    if (max == null || id > max) max = id;
  });
  return max;
}

function paginateDashboardListedRows(dash, opts) {
  const listed = paginateDashboardListedTransactions(
    paginateDashboardListedDocuments(dash, opts),
    opts
  );
  const snapshot = Object.assign(
    {
      tx_snapshot_max_id: maxRowId(dash && dash.period_entries),
      doc_snapshot_max_id: maxRowId(dash && dash.documents),
      frozen: false
    },
    (dash && dash.snapshot) || {}
  );
  if (opts && opts.tx_snapshot_max_id) {
    snapshot.tx_snapshot_max_id = Number(opts.tx_snapshot_max_id);
    snapshot.frozen = true;
  }
  if (opts && opts.doc_snapshot_max_id) {
    snapshot.doc_snapshot_max_id = Number(opts.doc_snapshot_max_id);
    snapshot.frozen = true;
  }
  listed.snapshot = snapshot;
  return listed;
}

function paginateDashboardListedDocuments(dash, opts) {
  const source = dash || {};
  const page = readDashboardDocumentPage(opts || {});
  const allDocs = Array.isArray(source.documents) ? source.documents : [];
  const total = allDocs.length;
  const pageDocs = allDocs.slice(page.offset, page.offset + page.limit);
  const overdueAll = Array.isArray(source.overdue_invoices) ? source.overdue_invoices : [];
  const sections = Object.assign({}, source.sections || {});
  sections.invoices = pageDocs;
  sections.archive = pageDocs;
  if (sections.snapshot_counts) {
    sections.snapshot_counts = Object.assign({}, sections.snapshot_counts, {
      invoices: total
    });
  }
  const nextOffset = page.offset + pageDocs.length;
  return Object.assign({}, source, {
    documents: pageDocs,
    overdue_invoices: overdueAll.slice(page.offset, page.offset + page.limit),
    overdue_count: overdueAll.length,
    sections: sections,
    documents_page: {
      total: total,
      limit: page.limit,
      offset: page.offset,
      returned: pageDocs.length,
      has_more: nextOffset < total,
      next_offset: nextOffset < total ? nextOffset : null
    }
  });
}

module.exports = {
  INVOICE_STATUSES,
  SDI_LIFECYCLE_STATUSES,
  REVENUE_STREAMS,
  DEFAULT_FEATURES,
  FINANCE_SECTIONS,
  BOLLO_THRESHOLD_CENTS,
  periodBounds,
  streamLivePaymentTruth,
  loadFeatures,
  buildDashboard,
  buildReport,
  buildMultiPeriodReports,
  buildIncomeSplitSummary,
  secureHas59Backfill,
  buildAccountantPackFiles,
  buildAccountingSnapshot,
  buildReportFingerprint,
  buildCopySummaryText,
  buildExcelSpreadsheetMl,
  partitionSectionRows,
  entryMatchesClientFilters,
  isOwnerTestOrVerifyEntry,
  isTestFinanceDocument,
  taxCeilingIncomeCents,
  annotateFinanceDocument,
  annotateAndFilterDocuments,
  documentMatchesClientFilters,
  publicFinanceDocument,
  buildTransactionsCsv,
  buildRefundsCsv,
  runOwnerFinanceReconciliation,
  classifyStreamFromMeta,
  classifyTransactionTax,
  formatOnlyCheck,
  liveViesCheck,
  assertNeverLabelFormatAsLive,
  evaluateSdiPath,
  buildFatturaPaXmlDraft,
  validateFatturaPaXml,
  shouldApplyBollo,
  buildReceiptPdf,
  documentsToCsv,
  paginateDashboardListedDocuments,
  paginateDashboardListedTransactions,
  paginateDashboardListedRows,
  readDashboardDocumentPage,
  readDashboardTransactionPage,
  DASHBOARD_DOCUMENT_PAGE_SIZE,
  DASHBOARD_DOCUMENT_PAGE_MAX,
  DASHBOARD_TRANSACTION_PAGE_SIZE,
  DASHBOARD_TRANSACTION_PAGE_MAX,
  HAS59_LIVE_EVIDENCE
};
