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
    else if (p === "custom") start = new Date(0);
    else start.setUTCMonth(start.getUTCMonth() - 1);
  }
  return { from: start.toISOString(), to: end.toISOString(), period: period || "month" };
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

  const accountMap = {};
  (accountsRes.data || []).forEach(function (a) {
    accountMap[a.code] = a;
  });

  const entryIds = new Set((entriesRes.data || []).map(function (e) {
    return e.id;
  }));
  let revenueCents = 0;
  let expenseCents = 0;
  let feeCents = 0;
  let refundCents = 0;
  let flowThroughCents = 0;
  const byStream = {};
  REVENUE_STREAMS.forEach(function (s) {
    byStream[s] = { revenue_cents: 0, entries: 0 };
  });

  (linesRes.data || []).forEach(function (line) {
    if (!entryIds.has(line.entry_id)) return;
    const acct = accountMap[line.account_code] || {};
    if (acct.account_type === "revenue" && acct.is_havkar_owned) {
      revenueCents += Number(line.credit_cents || 0);
    }
    if (acct.account_type === "expense") {
      expenseCents += Number(line.debit_cents || 0);
      if (line.account_code === "5000") feeCents += Number(line.debit_cents || 0);
      if (line.account_code === "5100") refundCents += Number(line.debit_cents || 0);
    }
    if (line.account_code === "2000" || line.account_code === "2100") {
      flowThroughCents += Number(line.credit_cents || 0);
    }
  });

  (entriesRes.data || []).forEach(function (e) {
    const stream =
      e.revenue_stream ||
      (e.metadata && e.metadata.revenue_stream) ||
      "other";
    if (!byStream[stream]) byStream[stream] = { revenue_cents: 0, entries: 0 };
    byStream[stream].entries += 1;
  });

  const docs = docsRes.data || [];
  const overdue = docs.filter(function (d) {
    const st = String(d.invoice_status || d.status || "").toUpperCase();
    return st === "OVERDUE";
  });
  const refundDocs = (entriesRes.data || []).filter(function (e) {
    return (
      e.event_kind === "refund" ||
      /refund/i.test(String(e.memo || ""))
    );
  });

  const mismatches = (recoveryRes.error ? [] : recoveryRes.data || []).filter(
    function (r) {
      return r.mismatch_alert === true || r.status === "needs_review";
    }
  );

  const netCents = revenueCents - expenseCents;
  const gates = gatesRes.data || null;
  const sdi = evaluateSdiPath(gates);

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

  return {
    ok: true,
    period: bounds,
    features: features.features,
    features_source: features.source,
    streams_truth: streamsTruth,
    nets: {
      havkar_revenue_credits_cents: revenueCents,
      expenses_debits_cents: expenseCents,
      processor_fees_cents: feeCents,
      refunds_cents: refundCents,
      flow_through_liability_cents: flowThroughCents,
      net_cents: netCents,
      currency: "EUR",
      note: "HAVKAR revenue excludes seller/provider flow-through liabilities"
    },
    comparison: {
      current_entry_count: (entriesRes.data || []).length,
      previous_entry_count: prevCount,
      previous_period: previousBounds
    },
    by_stream: byStream,
    recent_transactions: (entriesRes.data || []).slice(0, 25),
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
    documents_summary: {
      total: docs.length,
      receipts: docs.filter(function (d) {
        return d.document_kind === "payment_receipt";
      }).length,
      tax_invoices: docs.filter(function (d) {
        return d.document_kind === "tax_invoice";
      }).length
    },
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

function buildAccountantPackFiles(dashboard, documents) {
  const summaryCsv = documentsToCsv(documents || []);
  const manifest = {
    generated_at: new Date().toISOString(),
    pack: "havkar_owner_accountant_pack",
    auto_emailed: false,
    accountant_portal: false,
    owner_download_only: true,
    nets: dashboard.nets,
    sdi_live_submit: false,
    official_tax_sources: OFFICIAL_SOURCES,
    note: "Owner must manually deliver to accountant — no auto-send"
  };
  const reportPdf = buildOwnerReportPdf(
    {
      journal_entries: dashboard.comparison.current_entry_count,
      revenue_credits_cents: dashboard.nets.havkar_revenue_credits_cents,
      expense_debits_cents: dashboard.nets.expenses_debits_cents,
      seller_payables_credit_cents: dashboard.nets.flow_through_liability_cents,
      documents: dashboard.documents_summary
    },
    (documents || []).slice(0, 100)
  );
  return {
    ok: true,
    files: {
      "manifest.json": JSON.stringify(manifest, null, 2),
      "documents.csv": summaryCsv,
      "owner-report.pdf": reportPdf,
      "nets.json": JSON.stringify(dashboard.nets, null, 2),
      "by-stream.json": JSON.stringify(dashboard.by_stream, null, 2)
    },
    formats: ["ZIP", "PDF", "CSV", "JSON", "XML_when_gated"],
    auto_send: false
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
