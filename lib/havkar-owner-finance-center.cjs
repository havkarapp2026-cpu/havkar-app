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
  OPERATOR_DEFAULTS
} = require("./havkar-finance-documents.cjs");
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
  buildFatturaPaXmlDraft
} = require("./havkar-finance-einvoice.cjs");
const { HAS59_LIVE_EVIDENCE } = require("./havkar-ads-payment-blockers.cjs");
const { readGates } = require("./havkar-ads-billing.cjs");
const {
  enrichTransactionRow,
  runOwnerFinanceReconciliation
} = require("./havkar-finance-reconciliation.cjs");
const { buildZipBuffer } = require("./havkar-finance-zip.cjs");

const INVOICE_STATUSES = Object.freeze([
  "DRAFT",
  "ISSUED",
  "SENT",
  "PAID",
  "OVERDUE",
  "CANCELLED_OR_CORRECTED"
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
  reports: { enabled: true, status_label: "live" },
  exports: { enabled: true, status_label: "live" },
  invoices_internal: { enabled: true, status_label: "live" },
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
    reason: "Owner download only — no accountant access"
  },
  ads_public_checkout: {
    enabled: false,
    status_label: "disabled",
    reason: "HAS-62 Ads PUBLIC CHECKOUT OFF"
  },
  auto_email_accountant: {
    enabled: false,
    status_label: "disabled",
    reason: "No auto-send without Owner"
  }
});

function periodBounds(period, fromIso, toIso, nowMs) {
  const now = new Date(nowMs || Date.now());
  const end = toIso ? new Date(toIso) : now;
  let start;
  if (fromIso) {
    start = new Date(fromIso);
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
  return false;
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
      entries: 0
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
        entries: 0
      };
    }
    byStream[stream].entries += 1;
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
        entries: 0
      };
    }

    if (acct.account_type === "revenue" && acct.is_havkar_owned) {
      // Net revenue (credits − debits) so reversing corrections reduce totals.
      const net =
        Number(line.credit_cents || 0) - Number(line.debit_cents || 0);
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
    const meta = d.metadata || {};
    return (
      meta.ads_live_verify ||
      meta.has59_backfill ||
      meta.owner_test ||
      meta.accounting_role === "owner_test" ||
      /HAS-59|live verify|micro-test/i.test(String(d.payment_reference || ""))
    );
  }).length;

  const commercialNet =
    commercialRevenue - commercialFees - commercialRefunds;
  const ownerTestNet = ownerTestRevenue - ownerTestFees - ownerTestRefunds;
  const ledgerNet = ledgerRevenue - expenseCents;

  const unreconciledCount = entries.filter(function (e) {
    return e.reconciliation_status === "unreconciled";
  }).length;

  const sdiLive =
    sdiPath && sdiPath.sdi_live_submit_available === true ? true : false;

  return {
    generated_at: generatedAt,
    period: period,
    currency: "EUR",
    journal_entry_count: entries.length,
    journal_entries: entries.length,
    receipt_count: receiptDocs.length,
    tax_invoice_count: taxInvoiceDocs.length,
    owner_test_receipt_count: ownerTestReceipts,
    sales_invoice_count: taxInvoiceDocs.length,
    unreconciled_count: unreconciledCount,
    // Gross ledger (includes owner-test credits) — matches prior dashboard €12.08
    ledger_revenue_credits_cents: ledgerRevenue,
    havkar_revenue_credits_cents: ledgerRevenue,
    revenue_credits_cents: ledgerRevenue,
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
      sales_invoices: taxInvoiceDocs.length
    },
    note:
      "Commercial revenue excludes owner-test/live-verify (e.g. HAS-59). SdI submit remains OFF unless gates prove otherwise.",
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
    const { data, error } = await db
      .from("havkar_finance_center_features")
      .select("feature_key,enabled,status_label,reason,ship_without_blocking_center");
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

async function buildDashboard(db, options) {
  const opts = options || {};
  const bounds = periodBounds(opts.period, opts.from, opts.to, opts.nowMs);
  const features = await loadFeatures(db);
  const streamsTruth = streamLivePaymentTruth(opts.env);

  let entriesQuery = db
    .from("havkar_finance_journal_entries")
    .select(
      "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,event_kind,revenue_stream,commercial_model,is_havkar_revenue,is_flow_through,original_amount_cents,eur_amount_cents,tax_status,metadata"
    )
    .gte("occurred_at", bounds.from)
    .lte("occurred_at", bounds.to)
    .order("occurred_at", { ascending: false })
    .limit(500);
  if (opts.revenue_stream) {
    entriesQuery = entriesQuery.eq("revenue_stream", opts.revenue_stream);
  }
  const entriesRes = await entriesQuery;
  if (entriesRes.error) {
    // Pre-migration column fallback
    const fallback = await db
      .from("havkar_finance_journal_entries")
      .select(
        "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,metadata"
      )
      .gte("occurred_at", bounds.from)
      .lte("occurred_at", bounds.to)
      .order("occurred_at", { ascending: false })
      .limit(500);
    if (fallback.error) return { ok: false, error: fallback.error.message };
    entriesRes.data = fallback.data;
  }

  const linesRes = await db
    .from("havkar_finance_journal_lines")
    .select("entry_id,account_code,debit_cents,credit_cents");
  if (linesRes.error) return { ok: false, error: linesRes.error.message };

  const accountsRes = await db
    .from("havkar_finance_accounts")
    .select("code,account_type,is_havkar_owned,name");
  if (accountsRes.error) return { ok: false, error: accountsRes.error.message };

  const docsRes = await db
    .from("havkar_finance_documents")
    .select(
      "id,document_number,document_kind,status,invoice_status,amount_cents,currency,issue_date,sdi_status,payment_reference,sdi_ready,sdi_submitted,internal_pdf_not_sdi"
    )
    .order("issue_date", { ascending: false })
    .limit(200);

  const gatesRes = await db
    .from("havkar_finance_issuance_gates")
    .select("*")
    .eq("id", true)
    .maybeSingle();

  const recoveryRes = await db
    .from("havkar_finance_webhook_recovery")
    .select("id,status,mismatch_alert,external_object_id,event_type,first_seen_at")
    .order("first_seen_at", { ascending: false })
    .limit(50);

  const docs = docsRes.data || [];
  const overdue = docs.filter(function (d) {
    const st = String(d.invoice_status || d.status || "").toUpperCase();
    return st === "OVERDUE";
  });
  const refundDocs = (entriesRes.data || []).filter(function (e) {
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
    entries: entriesRes.data || [],
    lines: linesRes.data || [],
    accounts: accountsRes.data || [],
    documents: docs,
    period: bounds,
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

  const linesByEntryId = {};
  (linesRes.data || []).forEach(function (l) {
    const key = String(l.entry_id);
    if (!linesByEntryId[key]) linesByEntryId[key] = [];
    linesByEntryId[key].push(l);
  });

  const enrichedAll = (entriesRes.data || []).map(function (e) {
    return enrichTransactionRow(e, linesByEntryId);
  });
  const recentTx = enrichedAll.slice(0, 40);

  return {
    ok: true,
    period: bounds,
    features: features.features,
    features_source: features.source,
    streams_truth: streamsTruth,
    accounting: snapshot,
    nets: {
      havkar_revenue_credits_cents: snapshot.ledger_revenue_credits_cents,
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
      currency: "EUR",
      note:
        "Commercial net excludes owner-test/live-verify (e.g. HAS-59). Gross ledger credits shown separately. Revenue nets reversing corrections."
    },
    reconciliation: {
      unreconciled_count: snapshot.unreconciled_count,
      matched_count: enrichedAll.filter(function (e) {
        return e.reconciliation_status === "matched";
      }).length,
      exception_count: enrichedAll.filter(function (e) {
        return e.reconciliation_status === "exception";
      }).length
    },
    comparison: {
      current_entry_count: (entriesRes.data || []).length,
      previous_entry_count: prevCount,
      previous_period: previousBounds
    },
    by_stream: snapshot.by_stream,
    period_entries: enrichedAll,
    recent_transactions: recentTx,
    settlements: (entriesRes.data || [])
      .filter(function (e) {
        return (
          e.event_kind === "settlement" ||
          String(e.source_system || "").indexOf("stellar") === 0
        );
      })
      .slice(0, 20),
    mismatch_alerts: mismatches,
    overdue_invoices: overdue,
    recent_refunds: refundDocs.slice(0, 20),
    documents_summary: snapshot.documents,
    issuance_gates: gates,
    sdi_path: sdi,
    tax_honesty: featureTaxHonestyFlags(),
    official_tax_sources: OFFICIAL_SOURCES,
    invoice_statuses: INVOICE_STATUSES,
    empty_states: {
      no_entries: !(entriesRes.data || []).length,
      no_overdue: !overdue.length,
      no_mismatches: !mismatches.length,
      honest: true
    },
    operator: {
      legal_name: OPERATOR_DEFAULTS.legalEntityName,
      address: OPERATOR_DEFAULTS.registeredAddress,
      rea: OPERATOR_DEFAULTS.reaNumber,
      partita_iva_published: Boolean(
        gates && String(gates.partita_iva_published || "").trim()
      )
    },
    ads_public_checkout: false,
    currencies_supported_presentment: 133,
    xlm_accounting: true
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

function buildTransactionsCsv(entries) {
  return rowsToCsv(
    [
      "entry_ref",
      "reconciliation_status",
      "payment_reference",
      "occurred_at",
      "amount_cents",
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
      const row = enrichTransactionRow(e, null);
      return [
        row.entry_ref,
        row.reconciliation_status,
        row.payment_reference,
        row.occurred_at,
        row.amount_cents,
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

function buildRefundsCsv(entries) {
  const refunds = (entries || []).filter(function (e) {
    return (
      e.event_kind === "refund" || /refund/i.test(String(e.memo || ""))
    );
  });
  return rowsToCsv(
    [
      "entry_ref",
      "occurred_at",
      "accounting_role",
      "currency",
      "amount_cents",
      "memo",
      "source_object_id"
    ],
    refunds.map(function (e) {
      return [
        e.entry_ref,
        e.occurred_at,
        isOwnerTestOrVerifyEntry(e) ? "owner_test" : "commercial",
        e.currency,
        e.eur_amount_cents || e.original_amount_cents || "",
        e.memo,
        e.source_object_id
      ];
    })
  );
}

function buildAccountantPackFiles(dashboard, documents) {
  const snap =
    (dashboard && dashboard.accounting) ||
    buildAccountingSnapshot({
      entries: (dashboard && dashboard.recent_transactions) || [],
      lines: [],
      accounts: [],
      documents: documents || [],
      period: dashboard && dashboard.period,
      sdi_path: dashboard && dashboard.sdi_path
    });
  // Prefer full snapshot from dashboard; fall back merge with nets for tests.
  const accounting = Object.assign({}, snap, dashboard && dashboard.nets ? {
    ledger_revenue_credits_cents:
      snap.ledger_revenue_credits_cents != null
        ? snap.ledger_revenue_credits_cents
        : dashboard.nets.havkar_revenue_credits_cents,
    commercial_revenue_cents:
      snap.commercial_revenue_cents != null
        ? snap.commercial_revenue_cents
        : dashboard.nets.commercial_revenue_cents,
    owner_test_revenue_cents:
      snap.owner_test_revenue_cents != null
        ? snap.owner_test_revenue_cents
        : dashboard.nets.owner_test_revenue_cents,
    expenses_debits_cents:
      snap.expenses_debits_cents != null
        ? snap.expenses_debits_cents
        : dashboard.nets.expenses_debits_cents,
    processor_fees_cents:
      snap.processor_fees_cents != null
        ? snap.processor_fees_cents
        : dashboard.nets.processor_fees_cents,
    refunds_cents:
      snap.refunds_cents != null
        ? snap.refunds_cents
        : dashboard.nets.refunds_cents,
    commercial_net_cents:
      snap.commercial_net_cents != null
        ? snap.commercial_net_cents
        : dashboard.nets.commercial_net_cents != null
          ? dashboard.nets.commercial_net_cents
          : dashboard.nets.net_cents,
    journal_entry_count:
      snap.journal_entry_count ||
      (dashboard.comparison && dashboard.comparison.current_entry_count) ||
      0,
    documents: snap.documents || dashboard.documents_summary || {}
  } : {});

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
  const txCsv = buildTransactionsCsv(periodEntries);
  const refundsCsv = buildRefundsCsv(
    (dashboard && dashboard.recent_refunds) || periodEntries
  );
  const financialSummary = {
    generated_at: accounting.generated_at || new Date().toISOString(),
    period: accounting.period || (dashboard && dashboard.period) || null,
    currency: "EUR",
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
    documents: accounting.documents || {},
    sdi_live_submit: false,
    note: accounting.note
  };
  const financialSummaryCsv = rowsToCsv(
    ["metric", "value_cents_or_count"],
    [
      ["ledger_revenue_credits_cents", financialSummary.ledger_revenue_credits_cents],
      ["commercial_revenue_cents", financialSummary.commercial_revenue_cents],
      ["owner_test_revenue_cents", financialSummary.owner_test_revenue_cents],
      ["expenses_debits_cents", financialSummary.expenses_debits_cents],
      ["processor_fees_cents", financialSummary.processor_fees_cents],
      ["refunds_cents", financialSummary.refunds_cents],
      ["commercial_net_cents", financialSummary.commercial_net_cents],
      ["owner_test_net_cents", financialSummary.owner_test_net_cents],
      ["journal_entry_count", financialSummary.journal_entry_count]
    ]
  );

  const manifest = {
    generated_at: financialSummary.generated_at,
    pack: "havkar_owner_accountant_pack",
    auto_emailed: false,
    accountant_portal: false,
    owner_download_only: true,
    format: "zip",
    files: [
      "owner-report.pdf",
      "transactions.csv",
      "refunds.csv",
      "financial-summary.csv",
      "financial-summary.json",
      "documents.csv",
      "manifest.json"
    ],
    accounting: financialSummary,
    sdi_live_submit: false,
    official_tax_sources: OFFICIAL_SOURCES,
    note: "Owner must manually deliver to accountant — no auto-send. Real ZIP with readable PDF + CSVs."
  };

  const reportPdf = buildOwnerReportPdf(accounting, docs.slice(0, 100));
  const files = {
    "manifest.json": JSON.stringify(manifest, null, 2),
    "financial-summary.json": JSON.stringify(financialSummary, null, 2),
    "financial-summary.csv": financialSummaryCsv,
    "documents.csv": summaryCsv,
    "transactions.csv": txCsv,
    "refunds.csv": refundsCsv,
    "owner-report.pdf": reportPdf
  };
  const zip = buildZipBuffer(files);
  return {
    ok: true,
    files: files,
    zip: zip,
    formats: ["ZIP", "PDF", "CSV", "JSON"],
    auto_send: false,
    accounting: accounting
  };
}

function classifyStreamFromMeta(meta) {
  return classifyRevenueStream(meta || {});
}

module.exports = {
  INVOICE_STATUSES,
  REVENUE_STREAMS,
  DEFAULT_FEATURES,
  periodBounds,
  streamLivePaymentTruth,
  loadFeatures,
  buildDashboard,
  buildReport,
  secureHas59Backfill,
  buildAccountantPackFiles,
  buildAccountingSnapshot,
  isOwnerTestOrVerifyEntry,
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
  buildReceiptPdf,
  documentsToCsv,
  HAS59_LIVE_EVIDENCE
};
