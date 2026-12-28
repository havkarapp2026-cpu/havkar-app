const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");
const { isOwnerIdentity } = require("./owner-eur1-checkout.cjs");
const {
  documentsToCsv,
  evaluateIssuanceGates,
  buildReceiptHtml,
  buildReceiptFromPayment,
  nextDocumentNumber,
  normalizeCsvIssueDateBound,
  filterDocumentsByIssueDate,
  issueDateCalendarBounds,
  inclusiveOccurredAtBound,
  fetchFinanceDocuments
} = require("./havkar-finance-documents.cjs");
const {
  fetchFinanceJournalEntries,
  fetchFinanceJournalLines,
  fetchAllFinanceRows
} = require("./havkar-finance-journal.cjs");
const {
  buildReceiptPdf,
  buildOwnerReportPdf
} = require("./havkar-finance-pdf.cjs");
const {
  postStellarSettlementAccounting
} = require("./havkar-finance-stellar.cjs");
const { buildWalletActivity } = require("./havkar-wallet-commerce.cjs");
const { buildStellarMetrics } = require("./havkar-stellar-metrics.cjs");
const { getWalletArchitecture } = require("./havkar-wallet-architecture.cjs");
const {
  buildDashboard,
  periodBounds,
  buildReport,
  buildMultiPeriodReports,
  buildIncomeSplitSummary,
  secureHas59Backfill,
  buildAccountantPackFiles,
  buildAccountingSnapshot,
  buildCopySummaryText,
  buildExcelSpreadsheetMl,
  paginateDashboardListedDocuments,
  paginateDashboardListedRows,
  annotateAndFilterDocuments,
  annotateFinanceDocument,
  runOwnerFinanceReconciliation,
  classifyTransactionTax,
  formatOnlyCheck,
  liveViesCheck,
  assertNeverLabelFormatAsLive,
  buildFatturaPaXmlDraft,
  evaluateSdiPath,
  INVOICE_STATUSES,
  SDI_LIFECYCLE_STATUSES,
  DEFAULT_FEATURES,
  FINANCE_SECTIONS,
  loadFeatures
} = require("./havkar-owner-finance-center.cjs");
const { buildFxRecording } = require("./havkar-finance-fx-recording.cjs");
const {
  buildLegalInvoicingReadiness
} = require("./havkar-legal-invoicing-readiness.cjs");
const {
  buildHas73ActivationReport
} = require("./havkar-has73-international-sales.cjs");
const {
  buildSdiOpsInventory,
  prepareSdiSendPackage,
  registerSdiReceipt,
  registerOwnerPecSend,
  mapSdiStatusForDb,
  OFFICIAL_SDI_PEC,
  OWNER_PEC
} = require("./havkar-sdi-submission-ops.cjs");
const {
  buildHas78ActivationReport,
  buildRevenueSeparationPolicy,
  mapDocumentToFinanceStatuses
} = require("./havkar-has78-fatturapa-sdi-pec.cjs");
const { validateFatturaPaXml } = require("./havkar-finance-einvoice.cjs");
const {
  buildHas129UiStatus,
  buildInvoiceDraftView,
  buildSubmissionStatusView,
  buildTestOnlyXmlExport,
  redactCustomerInvoicePii
} = require("./havkar-has129-einvoice-ui.cjs");
const {
  describeHas126DbSchemaStatus,
  probeHas126DbObjects
} = require("./havkar-fatturapa-issuance-ops.cjs");
const { buildHas132Report } = require("./havkar-has132-auto-einvoice.cjs");
const { buildHas133Report } = require("./havkar-has133-aruba-pec.cjs");
const { policySnapshot } = require("./havkar-giovanni-forfettario-policy.cjs");
const {
  generateAllSamples,
  buildOneSample,
  listSampleSpecs
} = require("./havkar-giovanni-sample-invoices.cjs");
const { buildCorrectionEntry, postJournalEntry } = require("./havkar-finance-ledger.cjs");
const { OWNER_EMAIL } = require("./owner-eur1-checkout.cjs");
const { isStagingFinanceTester } = require("./havkar-staging-finance-tester.cjs");

function env(name) {
  return String(process.env[name] || "").trim();
}

function sdiReceiptSubmissionPayloadHash(documentId, registered) {
  const row = registered || {};
  const canonical = {
    document_id: Number(documentId) || 0,
    receipt_code: row.receipt_code || null,
    evidence_ref: row.evidence_ref || null,
    lifecycle_status: row.lifecycle_status || null,
    assigned_sdi_pec: row.assigned_sdi_pec || null,
    accepted: row.accepted === true
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical), "utf8")
    .digest("hex");
}

function buildSdiReceiptSubmissionInsert(documentId, registered) {
  const row = registered || {};
  return {
    document_id: documentId,
    payload_hash: sdiReceiptSubmissionPayloadHash(documentId, row),
    status: mapSdiStatusForDb(row.lifecycle_status || row.status),
    receipt_code: row.receipt_code,
    evidence_ref: row.evidence_ref,
    metadata: row
  };
}

function getAdminClient() {
  const preview = require("./havkar-preview-supabase.cjs");
  if (preview.isPreviewRuntime()) {
    // Finance reads and writes need the Staging service role.
    // The publishable key is the anon role and has no GRANT on finance tables.
    const adminClient = preview.previewAdminClient();
    if (!adminClient.ok) {
      return { ok: false, error: adminClient.error || "staging_supabase_config_missing" };
    }
    return {
      ok: true,
      url: adminClient.url,
      client: adminClient.client
    };
  }
  const url = env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
  const service =
    env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  if (!url || !service) {
    return { ok: false, error: "supabase_config_missing" };
  }
  return {
    ok: true,
    url,
    client: createClient(url, service, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  };
}

function bearerToken(req) {
  const auth = String((req && req.headers && req.headers.authorization) || "");
  if (!auth.toLowerCase().startsWith("bearer ")) return "";
  return auth.slice(7).trim();
}

async function authenticateBearer(req, db) {
  const token = bearerToken(req);
  if (!token) {
    return { ok: false, error: "missing_bearer_token", httpStatus: 401 };
  }
  const { data, error } = await db.auth.getUser(token);
  if (error || !data || !data.user) {
    return { ok: false, error: "invalid_or_expired_session", httpStatus: 401 };
  }
  return { ok: true, user: data.user };
}

function sessionRole(user) {
  const meta = (user && user.app_metadata) || {};
  return String(meta.havkar_role || meta.role || "")
    .trim()
    .toLowerCase();
}

/**
 * HAS-66: Finance Center is Primary Owner only (havkarapp2026@gmail.com / known id).
 * Role label alone is not enough — blocks staff/mis-tagged sessions.
 */
function isOwnerUser(user) {
  return isOwnerIdentity(user) === true;
}

function cleanFilterValue(value) {
  if (value == null) return undefined;
  const raw = String(value).trim();
  if (!raw || raw === "null" || raw === "undefined") return undefined;
  return raw;
}

function readDashboardFilters(req) {
  const q = (req && req.query) || {};
  const b = (req && req.body) || {};
  return {
    period: cleanFilterValue(q.period || b.period),
    from: cleanFilterValue(q.from || b.from),
    to: cleanFilterValue(q.to || b.to),
    revenue_stream: cleanFilterValue(q.revenue_stream || b.revenue_stream),
    event_kind: cleanFilterValue(q.event_kind || b.event_kind),
    reconciliation_status: cleanFilterValue(
      q.reconciliation_status || b.reconciliation_status
    ),
    currency: cleanFilterValue(q.currency || b.currency),
    country: cleanFilterValue(q.country || b.country),
    payment_method: cleanFilterValue(q.payment_method || b.payment_method),
    status: cleanFilterValue(q.status || b.status),
    accounting_role: cleanFilterValue(q.accounting_role || b.accounting_role),
    q: cleanFilterValue(q.q || b.q || q.search || b.search),
    lang: cleanFilterValue(q.lang || b.lang),
    limit: cleanFilterValue(q.limit || b.limit || q.doc_limit || b.doc_limit),
    offset: cleanFilterValue(q.offset || b.offset || q.doc_offset || b.doc_offset),
    tx_limit: cleanFilterValue(q.tx_limit || b.tx_limit || q.transaction_limit || b.transaction_limit),
    tx_offset: cleanFilterValue(q.tx_offset || b.tx_offset || q.transaction_offset || b.transaction_offset),
    tx_snapshot_max_id: cleanFilterValue(q.tx_snapshot_max_id || b.tx_snapshot_max_id),
    doc_snapshot_max_id: cleanFilterValue(q.doc_snapshot_max_id || b.doc_snapshot_max_id),
    json_file: cleanFilterValue(q.json_file || b.json_file),
    json_offset: cleanFilterValue(q.json_offset || b.json_offset),
    json_limit: cleanFilterValue(q.json_limit || b.json_limit)
  };
}

async function writeAudit(db, actorId, action, detail, entity) {
  try {
    await db.from("havkar_finance_audit_events").insert({
      actor_user_id: actorId || null,
      action: String(action || "access"),
      entity_type: (entity && entity.type) || "finance",
      entity_id: (entity && entity.id) || null,
      detail: detail || {}
    });
  } catch (_err) {
    /* audit must never block finance reads */
  }
}

const FINANCE_RESPONSE_LIMIT_BYTES = Math.floor(4.5 * 1024 * 1024);
const FINANCE_STREAM_CHUNK_BYTES = 256 * 1024;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function sendFinanceJson(res, status, body) {
  const text = JSON.stringify(body);
  const bytes = Buffer.byteLength(text);
  if (bytes > FINANCE_RESPONSE_LIMIT_BYTES) {
    return send(res, 413, {
      error: "export_too_large_use_download",
      bytes: bytes,
      limit_bytes: FINANCE_RESPONSE_LIMIT_BYTES,
      complete: false
    });
  }
  return send(res, status, body);
}

function isPreviewFinanceRequest(req) {
  return require("./havkar-preview-supabase.cjs").isPreviewRuntime(process.env, req);
}

const STAGING_RECEIPT_TEST_DOCUMENT_ID = 9;
const STAGING_RECEIPT_TEST_DOCUMENT_NUMBER = "STAGING-RECEIPT-TEST-20261227";

function stagingReceiptTestAllowsDocument(docId, documentNumber) {
  return (
    Number(docId) === STAGING_RECEIPT_TEST_DOCUMENT_ID &&
    String(documentNumber || "") === STAGING_RECEIPT_TEST_DOCUMENT_NUMBER
  );
}

function syntheticExportBuffer(sizeMb) {
  const bytes = sizeMb * 1024 * 1024;
  const buf = Buffer.allocUnsafe(bytes);
  const pattern = Buffer.allocUnsafe(65536);
  for (let i = 0; i < pattern.length; i += 1) {
    pattern[i] = (i * 31 + sizeMb) & 255;
  }
  for (let offset = 0; offset < bytes; offset += pattern.length) {
    pattern.copy(buf, offset, 0, Math.min(pattern.length, bytes - offset));
  }
  return buf;
}

function sendFinanceDownload(res, body) {
  const buf = Buffer.isBuffer(body)
    ? body
    : Buffer.from(String(body == null ? "" : body), "utf8");
  if (!buf.length) {
    return send(res, 500, { error: "empty_export_refused", complete: false });
  }
  res.statusCode = 200;
  res.setHeader("X-HAVKAR-Export-Complete", "true");
  res.setHeader("X-HAVKAR-Export-Bytes", String(buf.length));
  res.setHeader(
    "X-HAVKAR-Export-Sha256",
    crypto.createHash("sha256").update(buf).digest("hex")
  );
  let offset = 0;
  function writeNext() {
    while (offset < buf.length) {
      const slice = buf.subarray(
        offset,
        Math.min(offset + FINANCE_STREAM_CHUNK_BYTES, buf.length)
      );
      offset += slice.length;
      const ok = res.write(slice);
      if (!ok) {
        res.once("drain", writeNext);
        return;
      }
    }
    res.end();
  }
  writeNext();
}

const PACK_JSON_FILE_KEYS = [
  "manifest.json",
  "financial-summary.json",
  "financial-summary.csv",
  "documents.csv",
  "transactions.csv",
  "refunds.csv",
  "adjustments-audit.csv"
];

function pageAccountantPackJson(pack, dash, filters) {
  const opts = filters || {};
  const files = (pack && pack.files) || {};
  const full = {
    ok: true,
    auto_send: false,
    giovanni_auto_send: false,
    accountant_portal: false,
    formats: pack.formats,
    snapshot_fingerprint: pack.snapshot_fingerprint,
    same_as_dashboard: true,
    copy_summary: pack.copy_summary || (dash && dash.copy_summary),
    accounting: pack.accounting,
    snapshot: (dash && dash.snapshot) || null,
    files: {
      "manifest.json": files["manifest.json"],
      "financial-summary.json": files["financial-summary.json"],
      "financial-summary.csv": files["financial-summary.csv"],
      "documents.csv": files["documents.csv"],
      "transactions.csv": files["transactions.csv"],
      "refunds.csv": files["refunds.csv"],
      "adjustments-audit.csv": files["adjustments-audit.csv"]
    },
    json_complete: true
  };
  const fullBytes = Buffer.byteLength(JSON.stringify(full));
  const wantsPage = Boolean(opts.json_file || opts.json_offset || opts.json_limit);
  if (!wantsPage && fullBytes <= FINANCE_RESPONSE_LIMIT_BYTES) {
    return full;
  }

  const fileKey = PACK_JSON_FILE_KEYS.indexOf(opts.json_file) >= 0
    ? opts.json_file
    : PACK_JSON_FILE_KEYS[0];
  const text = String(files[fileKey] == null ? "" : files[fileKey]);
  const lines = text.length ? text.split("\n") : [];
  let limit = Number(opts.json_limit);
  if (!Number.isFinite(limit) || limit <= 0) limit = 200;
  limit = Math.min(Math.floor(limit), 500);
  let offset = Number(opts.json_offset);
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  offset = Math.floor(offset);
  const pageLines = lines.slice(offset, offset + limit);
  const nextOffset = offset + pageLines.length;
  const fileIndex = PACK_JSON_FILE_KEYS.indexOf(fileKey);
  const fileHasMore = nextOffset < lines.length;
  const nextFile = fileHasMore
    ? fileKey
    : PACK_JSON_FILE_KEYS[fileIndex + 1] || null;
  return {
    ok: true,
    auto_send: false,
    giovanni_auto_send: false,
    accountant_portal: false,
    formats: pack.formats,
    snapshot_fingerprint: pack.snapshot_fingerprint,
    same_as_dashboard: true,
    copy_summary: pack.copy_summary || (dash && dash.copy_summary),
    accounting: pack.accounting,
    snapshot: (dash && dash.snapshot) || null,
    json_complete: !fileHasMore && !nextFile,
    files_page: {
      file: fileKey,
      total_lines: lines.length,
      limit: limit,
      offset: offset,
      returned: pageLines.length,
      has_more: Boolean(fileHasMore || nextFile),
      next_file: fileHasMore ? fileKey : nextFile,
      next_offset: fileHasMore ? nextOffset : nextFile ? 0 : null,
      text: pageLines.join("\n")
    }
  };
}

function readListPage(req, fallbackLimit) {
  const q = (req && req.query) || {};
  const b = (req && req.body) || {};
  let limit = Number(q.limit || b.limit || fallbackLimit);
  if (!Number.isFinite(limit) || limit <= 0) limit = fallbackLimit;
  limit = Math.min(Math.floor(limit), 500);
  let offset = Number(q.offset || b.offset || 0);
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  return { limit: limit, offset: Math.floor(offset) };
}

function paginateListedRows(rows, page) {
  const all = Array.isArray(rows) ? rows : [];
  const listed = all.slice(page.offset, page.offset + page.limit);
  const nextOffset = page.offset + listed.length;
  return {
    rows: listed,
    page: {
      total: all.length,
      limit: page.limit,
      offset: page.offset,
      returned: listed.length,
      has_more: nextOffset < all.length,
      next_offset: nextOffset < all.length ? nextOffset : null
    }
  };
}

async function buildOwnerSummary(db, fromIso, toIso) {
  const fromBound = inclusiveOccurredAtBound(fromIso, "from");
  const toBound = inclusiveOccurredAtBound(toIso, "to");
  const issueBounds = issueDateCalendarBounds(fromIso, toIso);
  const entries = await fetchFinanceJournalEntries(db, {
    select:
      "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,event_kind,revenue_stream,metadata,is_havkar_revenue,original_amount_cents,eur_amount_cents",
    from: fromBound,
    to: toBound,
    ascending: true,
    maxId: null
  });
  if (entries.error) return { error: entries.error };

  const docs = await fetchFinanceDocuments(db, {
    select:
      "id,document_number,document_kind,status,amount_cents,currency,issue_date,sdi_status,metadata,payment_reference",
    fromDate: issueBounds.from,
    toDate: issueBounds.to
  });
  if (docs.error) return { error: docs.error };
  const filteredDocs = filterDocumentsByIssueDate(
    docs.data || [],
    issueBounds.from,
    issueBounds.to
  );

  const lines = await fetchFinanceJournalLines(db, {
    select: "id,entry_id,account_code,debit_cents,credit_cents"
  });
  if (lines.error) return { error: lines.error };

  const accounts = await fetchAllFinanceRows(db, {
    table: "havkar_finance_accounts",
    select: "code,account_type,is_havkar_owned",
    keyField: "code",
    order: [{ column: "code", ascending: true }]
  });
  if (accounts.error) return { error: accounts.error };

  const gates = await db
    .from("havkar_finance_issuance_gates")
    .select("*")
    .eq("id", true)
    .maybeSingle();
  if (gates.error) return { error: gates.error };

  const sdi = evaluateSdiPath(gates.data);
  const snapshot = buildAccountingSnapshot({
    entries: entries.data || [],
    lines: lines.data || [],
    accounts: accounts.data || [],
    documents: filteredDocs,
    period: {
      from: fromBound || null,
      to: toBound || null,
      period: fromIso || toIso ? "custom" : "all"
    },
    requested: {
      period: fromIso || toIso ? "custom" : "all",
      from: fromIso || null,
      to: toIso || null
    },
    sdi_path: sdi
  });

  const stripeLiveCount = (entries.data || []).filter(
    (e) => String(e.source_system || "").indexOf("stripe") === 0
  ).length;
  const stellarCount = (entries.data || []).filter(
    (e) => String(e.source_system || "").indexOf("stellar") === 0
  ).length;

  return {
    data: Object.assign({}, snapshot, {
      stripe_webhook_events_live: stripeLiveCount,
      stellar_settlements: stellarCount,
      issuance_gates: gates.data || null,
      date_basis: {
        transactions: "occurred_at",
        documents: "issue_date",
        transaction_from: fromBound,
        transaction_to: toBound,
        document_from: issueBounds.from,
        document_to: issueBounds.to
      }
    })
  };
}

async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed" });
  }

  const action = String(
    (req.query && req.query.action) ||
      (req.body && req.body.action) ||
      "summary"
  );

  // Public architecture statement (no secrets, no balances).
  if (action === "wallet_architecture") {
    return send(res, 200, getWalletArchitecture());
  }

  const admin = getAdminClient();
  if (!admin.ok) {
    return send(res, 500, { error: admin.error });
  }
  const db = admin.client;

  const auth = await authenticateBearer(req, db);
  if (!auth.ok) {
    return send(res, auth.httpStatus || 401, { error: auth.error });
  }
  const user = auth.user;
  const financeSupabaseUrl =
    admin.url || env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
  const previewHost = require("./havkar-preview-supabase.cjs");
  const isolatedFinanceHost = previewHost.isIsolatedTestHost(
    previewHost.requestHost(req)
  );
  // Isolated Staging/Preview hosts must not grant finance owner access from
  // email alone. Production hosts keep isOwnerUser.
  const owner =
    (isolatedFinanceHost
      ? require("./havkar-staging-owner.cjs").isConfirmedStagingOwner(
          user,
          req,
          financeSupabaseUrl
        )
      : isOwnerUser(user)) ||
    isStagingFinanceTester(user, req, {
      supabaseUrl: financeSupabaseUrl
    });

  if (action === "summary") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const from = req.query && req.query.from ? String(req.query.from) : null;
    const to = req.query && req.query.to ? String(req.query.to) : null;
    const summary = await buildOwnerSummary(db, from, to);
    if (summary.error) {
      return send(res, 400, { error: summary.error.message });
    }
    await writeAudit(db, user.id, "owner_summary", { from, to });
    return send(res, 200, { ok: true, summary: summary.data });
  }

  if (action === "my_receipts") {
    const fetched = await fetchAllFinanceRows(db, {
      table: "havkar_finance_documents",
      select:
        "id,document_number,document_kind,status,issue_date,currency,amount_cents,tax_cents,payment_reference,sdi_status,source_object_id",
      keyField: "id",
      order: [
        { column: "issue_date", ascending: false },
        { column: "id", ascending: false }
      ],
      apply: function (query) {
        return query.eq("customer_user_id", user.id);
      }
    });
    if (fetched.error) {
      return send(res, 400, { error: fetched.error.message });
    }
    const listed = paginateListedRows(fetched.data || [], readListPage(req, 200));
    return send(res, 200, {
      ok: true,
      documents: listed.rows,
      documents_page: listed.page,
      document_count: listed.page.total
    });
  }

  // Authenticated user: own commerce + internal ledger only (no cross-user leak).
  if (action === "wallet_activity") {
    const activity = await buildWalletActivity(db, user.id);
    if (!activity.ok) {
      return send(res, 400, { error: activity.error || "wallet_activity_failed" });
    }
    await writeAudit(db, user.id, "wallet_activity", {
      marketplace_seller: (activity.marketplace.as_seller || []).length,
      marketplace_buyer: (activity.marketplace.as_buyer || []).length,
      services_provider: (activity.services.as_provider || []).length,
      services_customer: (activity.services.as_customer || []).length
    });
    return send(res, 200, activity);
  }

  if (action === "stellar_metrics") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const network =
      (req.query && req.query.network) ||
      (req.body && req.body.network) ||
      "";
    const metrics = await buildStellarMetrics(db, { network });
    if (!metrics.ok) {
      return send(res, 400, { error: metrics.error || "stellar_metrics_failed" });
    }
    await writeAudit(db, user.id, "stellar_metrics", {
      network: network || "all",
      settled: metrics.totals && metrics.totals.settled_with_tx
    });
    return send(res, 200, metrics);
  }

  if (action === "document") {
    const id = Number(
      (req.query && req.query.id) || (req.body && req.body.id) || 0
    );
    if (!id) {
      return send(res, 400, { error: "document id required" });
    }
    const { data, error } = await db
      .from("havkar_finance_documents")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      return send(res, 400, { error: error.message });
    }
    if (!data) {
      return send(res, 404, { error: "not_found" });
    }
    const isCustomer =
      data.customer_user_id && String(data.customer_user_id) === String(user.id);
    if (!owner && !isCustomer) {
      return send(res, 403, { error: "forbidden" });
    }
    await writeAudit(db, user.id, "document_read", {
      document_id: id,
      document_number: data.document_number
    });
    if (String(req.query.format || "") === "html") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'inline; filename="' + data.document_number + '.html"'
      );
      res.end(
        data.html_body ||
          buildReceiptHtml(data, {
            legalEntityName: data.seller_legal_name,
            registeredAddress: data.seller_address,
            reaNumber: data.seller_rea,
            partitaIva: data.seller_partita_iva || ""
          })
      );
      return;
    }
    if (String(req.query.format || "") === "pdf") {
      const lang = cleanFilterValue(
        (req.query && req.query.lang) || (req.body && req.body.lang)
      );
      const pdf = buildReceiptPdf(data, { lang: lang || "it" });
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="' + data.document_number + '.pdf"'
      );
      sendFinanceDownload(res, pdf);
      return;
    }
    return send(res, 200, { ok: true, document: data });
  }

  if (action === "export_csv") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const filters = readDashboardFilters(req);
    const fromBound = normalizeCsvIssueDateBound(filters.from);
    const toBound = normalizeCsvIssueDateBound(filters.to);
    if (!fromBound.ok || !toBound.ok) {
      return send(res, 400, { error: "invalid_date" });
    }
    if (fromBound.date && toBound.date && fromBound.date > toBound.date) {
      return send(res, 400, { error: "invalid_date_range" });
    }
    let csvFrom = fromBound.date;
    let csvTo = toBound.date;
    if (filters.period) {
      const bounds = periodBounds(filters.period, filters.from, filters.to);
      const calendar = issueDateCalendarBounds(bounds.from, bounds.to);
      if (!csvFrom) csvFrom = calendar.from;
      if (!csvTo) csvTo = calendar.to;
    }
    const docsQuery = await fetchFinanceDocuments(db, {
      select:
        "document_number,document_kind,status,invoice_status,issue_date,currency,amount_cents,tax_cents,payment_reference,sdi_status,customer_email,journal_entry_id,metadata",
      fromDate: csvFrom,
      toDate: csvTo
    });
    if (docsQuery.error) {
      return send(res, 400, { error: docsQuery.error.message });
    }
    let exportEntries = [];
    if (
      filters.revenue_stream ||
      filters.accounting_role ||
      filters.q ||
      filters.country ||
      filters.payment_method ||
      filters.currency ||
      filters.status
    ) {
      const entryBounds = periodBounds(
        filters.period || (csvFrom || csvTo ? "custom" : "all"),
        filters.from || csvFrom,
        filters.to || csvTo
      );
      const entriesRes = await fetchFinanceJournalEntries(db, {
        select:
          "id,entry_ref,occurred_at,currency,memo,source_system,source_object_id,reconciliation_status,event_kind,revenue_stream,metadata",
        from: entryBounds.from,
        to: entryBounds.to
      });
      if (entriesRes.error) {
        return send(res, 400, { error: entriesRes.error.message });
      }
      exportEntries = entriesRes.data || [];
    }
    const filtered = annotateAndFilterDocuments(
      filterDocumentsByIssueDate(docsQuery.data || [], csvFrom, csvTo),
      exportEntries,
      filters
    );
    await writeAudit(db, user.id, "export_csv", {
      rows: filtered.length,
      from: csvFrom,
      to: csvTo,
      period: filters.period || null,
      date_basis: "issue_date"
    });
    const csv = documentsToCsv(filtered);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="havkar-finance-documents.csv"'
    );
    sendFinanceDownload(res, csv);
    return;
  }

  if (action === "issuance_gates") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const { data, error } = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    if (error) {
      return send(res, 400, { error: error.message });
    }
    return send(res, 200, {
      ok: true,
      gates: data,
      evaluation: evaluateIssuanceGates(data, {
        partitaIva: (data && data.partita_iva_published) || ""
      })
    });
  }

  if (action === "search") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const q = String((req.query && req.query.q) || "").trim();
    if (!q) {
      return send(res, 400, { error: "q required" });
    }
    const safe = q.replace(/[%(),]/g, "");
    const fetched = await fetchAllFinanceRows(db, {
      table: "havkar_finance_documents",
      select:
        "id,document_number,document_kind,status,invoice_status,issue_date,amount_cents,currency,payment_reference,sdi_status,source_object_id,journal_entry_id,metadata",
      keyField: "id",
      order: [
        { column: "issue_date", ascending: false },
        { column: "id", ascending: false }
      ],
      apply: function (query) {
        return query.or(
          "document_number.ilike.%" +
            safe +
            "%,payment_reference.ilike.%" +
            safe +
            "%,source_object_id.ilike.%" +
            safe +
            "%"
        );
      }
    });
    if (fetched.error) {
      return send(res, 400, { error: fetched.error.message });
    }
    const annotatedSearch = (fetched.data || []).map(function (doc) {
      const annotated = annotateFinanceDocument(doc, []);
      return {
        id: annotated.id,
        document_number: annotated.document_number,
        document_kind: annotated.document_kind,
        status: annotated.status,
        invoice_status: annotated.invoice_status,
        issue_date: annotated.issue_date,
        amount_cents: annotated.amount_cents,
        currency: annotated.currency,
        payment_reference: annotated.payment_reference,
        sdi_status: annotated.sdi_status,
        source_object_id: annotated.source_object_id,
        revenue_stream: annotated.revenue_stream,
        document_class: annotated.document_class
      };
    });
    const listed = paginateListedRows(annotatedSearch, readListPage(req, 200));
    await writeAudit(db, user.id, "search", {
      q: safe,
      total: listed.page.total
    });
    return send(res, 200, {
      ok: true,
      documents: listed.rows,
      documents_page: listed.page,
      document_count: listed.page.total
    });
  }

  if (action === "export_pdf_report") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const filters = readDashboardFilters(req);
    if (!filters.period) {
      filters.period = filters.from || filters.to ? "custom" : "month";
    }
    // Single source of truth: same accounting snapshot as dashboard / pack.
    const dash = await buildDashboard(
      db,
      Object.assign({}, filters, { env: process.env })
    );
    if (!dash.ok) {
      return send(res, 400, { error: dash.error || "dashboard_failed" });
    }
    const pdfIssueBounds = issueDateCalendarBounds(
      dash.period && dash.period.from,
      dash.period && dash.period.to
    );
    const docs = await fetchFinanceDocuments(db, {
      select:
        "document_number,document_kind,issue_date,amount_cents,payment_reference,currency,sdi_status,metadata,line_items,status,invoice_status,journal_entry_id,seller_legal_name,seller_address,seller_rea,seller_partita_iva",
      fromDate: pdfIssueBounds.from,
      toDate: pdfIssueBounds.to
    });
    if (docs.error) {
      return send(res, 400, { error: docs.error.message });
    }
    const pdfDocs = annotateAndFilterDocuments(
      filterDocumentsByIssueDate(
        docs.data || [],
        pdfIssueBounds.from,
        pdfIssueBounds.to
      ),
      dash.period_entries || [],
      filters
    );
    await writeAudit(db, user.id, "export_pdf_report", {
      from: filters.from || null,
      to: filters.to || null,
      period: filters.period || null,
      snapshot_fingerprint: dash.snapshot_fingerprint || null,
      commercial_revenue_cents:
        dash.accounting && dash.accounting.commercial_revenue_cents,
      ledger_revenue_credits_cents:
        dash.accounting && dash.accounting.ledger_revenue_credits_cents
    });
    const pdf = buildOwnerReportPdf(
      dash.accounting || dash.nets,
      pdfDocs
    );
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="havkar-owner-finance-report.pdf"'
    );
    sendFinanceDownload(res, pdf);
    return;
  }

  if (action === "owner_finance_dashboard" || action === "dashboard") {
    if (!owner) {
      return send(res, 403, {
        error: "owner_only",
        required_owner_email: OWNER_EMAIL
      });
    }
    const filters = readDashboardFilters(req);
    const dash = await buildDashboard(
      db,
      Object.assign({}, filters, { env: process.env })
    );
    if (!dash.ok) {
      return send(res, 400, { error: dash.error || "dashboard_failed" });
    }
    await writeAudit(db, user.id, "owner_finance_dashboard", {
      period: dash.period,
      filters: dash.filters_applied || filters
    });
    return sendFinanceJson(
      res,
      200,
      paginateDashboardListedRows(dash, filters)
    );
  }

  if (action === "owner_finance_report" || action === "report") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const filters = readDashboardFilters(req);
    const report = await buildReport(
      db,
      Object.assign({}, filters, { env: process.env })
    );
    if (!report.ok) {
      return send(res, 400, { error: report.error || "report_failed" });
    }
    await writeAudit(db, user.id, "owner_finance_report", {
      period: report.period
    });
    return send(res, 200, report);
  }

  if (action === "features") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const dash = await buildDashboard(db, { period: "day", env: process.env });
    return send(res, 200, {
      ok: true,
      features: (dash.features || DEFAULT_FEATURES),
      invoice_statuses: INVOICE_STATUSES,
      sdi_lifecycle_statuses: SDI_LIFECYCLE_STATUSES,
      ads_public_checkout: false
    });
  }

  if (action === "tax_classify") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const body = req.body || {};
    const classified = classifyTransactionTax({
      customer_country: body.customer_country || (req.query && req.query.customer_country),
      customer_type: body.customer_type || (req.query && req.query.customer_type),
      revenue_stream: body.revenue_stream || (req.query && req.query.revenue_stream),
      vat_id: body.vat_id || (req.query && req.query.vat_id)
    });
    await writeAudit(db, user.id, "tax_classify", {
      classification: classified.classification
    });
    if (classified.classification === "BLOCKED_FOR_TAX_REVIEW" || !classified.ok) {
      try {
        await db.from("havkar_finance_tax_classifications").insert({
          revenue_stream: classified.revenue_stream || "other",
          customer_country: classified.customer_country,
          customer_type: classified.customer_type,
          classification: classified.classification,
          natura_code: classified.natura_code || null,
          regime_fiscale: classified.regime_fiscale || null,
          ten_k_threshold_applicable: Boolean(classified.ten_k_threshold_applicable),
          ten_k_threshold_reason: classified.ten_k_threshold_reason || "",
          official_rule_refs: classified.official_rule_refs || [],
          blocked_reason: classified.blocked_reason || null,
          classified_by: user.id,
          metadata: { engine: "has62" }
        });
      } catch (_taxIns) {
        /* table may not exist yet */
      }
    }
    return send(res, 200, { ok: true, tax: classified });
  }

  if (action === "vies_check") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const vatId =
      (req.body && req.body.vat_id) || (req.query && req.query.vat_id) || "";
    const requestedCountry =
      (req.body && req.body.country) || (req.query && req.query.country) || "";
    const compactVat = String(vatId || "")
      .trim()
      .toUpperCase()
      .replace(/[\s.\-]/g, "");
    const prefixCountry = /^[A-Z]{2}/.test(compactVat) ? compactVat.slice(0, 2) : "";
    const country = prefixCountry || requestedCountry;
    const enableLive =
      String(
        (req.body && req.body.live) || (req.query && req.query.live) || ""
      ) === "1";
    const check = enableLive
      ? await liveViesCheck(vatId, country, { enableLive: true })
      : formatOnlyCheck(vatId, country);
    if (!assertNeverLabelFormatAsLive(check)) {
      return send(res, 500, { error: "vies_label_integrity_failed" });
    }
    try {
      await db.from("havkar_finance_vies_checks").insert({
        vat_id_normalized: check.vat_id_normalized || String(vatId || ""),
        country_code: String(check.country_code || country || "XX"),
        check_mode: check.check_mode,
        format_valid: check.format_valid,
        live_valid: check.live_valid,
        live_available: Boolean(check.live_available),
        live_outage: Boolean(check.live_outage),
        checked_at: check.checked_at || new Date().toISOString(),
        result_payload: check,
        actor_user_id: user.id
      });
    } catch (_viesIns) {
      /* table may not exist yet */
    }
    await writeAudit(db, user.id, "vies_check", {
      mode: check.check_mode,
      label: check.label
    });
    return send(res, 200, {
      ok: true,
      vies: check,
      live_inquiry: check.check_mode === "live_vies",
      tax_confirmation: false
    });
  }

  if (action === "einvoice_xml_draft") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const docId = Number(
      (req.query && req.query.id) || (req.body && req.body.id) || 0
    );
    if (!docId) {
      return send(res, 400, { error: "document id required" });
    }
    const { data: doc, error } = await db
      .from("havkar_finance_documents")
      .select("*")
      .eq("id", docId)
      .maybeSingle();
    if (error) return send(res, 400, { error: error.message });
    if (!doc) return send(res, 404, { error: "not_found" });
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const meta = (doc && doc.metadata) || {};
    const draft = buildFatturaPaXmlDraft(doc, gates.data, {
      natura_code: doc.natura_code || meta.natura_code || null,
      classification:
        doc.tax_classification ||
        meta.tax_classification ||
        meta.classification ||
        null,
      aliquota_iva: meta.aliquota_iva != null ? meta.aliquota_iva : 0,
      bollo_virtuale: meta.bollo_virtuale === true
    });
    await writeAudit(db, user.id, "einvoice_xml_draft", {
      document_id: docId,
      ok: draft.ok,
      blocked: draft.blocked,
      legal_issuance_enabled: false,
      pii_redacted: true
    });
    if (draft.ok && draft.xml) {
      try {
        await db
          .from("havkar_finance_documents")
          .update({
            xml_body: draft.xml,
            sdi_ready: false,
            sdi_submitted: false,
            internal_pdf_not_sdi: true
          })
          .eq("id", docId);
      } catch (_upd) {
        /* immutability or missing columns — return draft anyway */
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="' +
          String(doc.document_number || "havkar") +
          '-DRAFT-NOT-SDI.xml"'
      );
      res.setHeader("X-HAVKAR-Legal-Issuance", "disabled");
      res.setHeader("X-HAVKAR-SDI-Live-Submit", "false");
      sendFinanceDownload(res, draft.xml);
      return;
    }
    return send(res, 200, Object.assign({}, draft, {
      legal_issuance_enabled: false,
      sdi_live_submit: false,
      tax_gates_off: true
    }));
  }

  if (
    action === "einvoice_xml_test_export" ||
    action === "has129_xml_test_export"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const pack = buildTestOnlyXmlExport({
      amount_cents: Number(
        (req.query && req.query.amount_cents) ||
          (req.body && req.body.amount_cents) ||
          1000
      ),
      with_bollo:
        String(
          (req.query && req.query.with_bollo) ||
            (req.body && req.body.with_bollo) ||
            ""
        ) === "1",
      validate_xsd: true
    });
    await writeAudit(db, user.id, "einvoice_xml_test_export", {
      ok: pack.ok,
      test_only: true,
      non_submittable: true,
      real_numbering: false,
      legal_issuance_enabled: false
    });
    if (pack.ok && pack.xml) {
      res.statusCode = 200;
      res.setHeader("Content-Type", pack.content_type);
      res.setHeader("Content-Disposition", pack.content_disposition);
      res.setHeader("X-HAVKAR-Test-Only", "true");
      res.setHeader("X-HAVKAR-Non-Submittable", "true");
      res.setHeader("X-HAVKAR-Legal-Issuance", "disabled");
      sendFinanceDownload(res, pack.xml);
      return;
    }
    return send(res, 200, pack);
  }

  if (
    action === "einvoice_draft_view" ||
    action === "has129_invoice_draft_view"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const docId = Number(
      (req.query && req.query.id) || (req.body && req.body.id) || 0
    );
    if (!docId) {
      return send(res, 400, { error: "document id required" });
    }
    const { data: doc, error } = await db
      .from("havkar_finance_documents")
      .select("*")
      .eq("id", docId)
      .maybeSingle();
    if (error) return send(res, 400, { error: error.message });
    if (!doc) return send(res, 404, { error: "not_found" });
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const view = buildInvoiceDraftView(doc, gates.data || {});
    await writeAudit(db, user.id, "einvoice_draft_view", {
      document_id: docId,
      pii_redacted: true,
      legal_issuance_enabled: false
    });
    return send(res, 200, view);
  }

  if (
    action === "einvoice_submission_status" ||
    action === "has129_submission_status"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const docId = Number(
      (req.query && req.query.id) || (req.body && req.body.id) || 0
    );
    let doc = null;
    if (docId) {
      const q = await db
        .from("havkar_finance_documents")
        .select(
          "id,document_number,document_kind,status,invoice_status,sdi_status,sdi_ready,sdi_submitted,internal_pdf_not_sdi"
        )
        .eq("id", docId)
        .maybeSingle();
      if (q.error) return send(res, 400, { error: q.error.message });
      doc = q.data;
      if (!doc) return send(res, 404, { error: "not_found" });
    }
    let receiptRows = [];
    let schemaDeferred = describeHas126DbSchemaStatus().deferred === true;
    try {
      const probe = await probeHas126DbObjects(db);
      schemaDeferred = probe.deferred === true || probe.present === false;
      if (!schemaDeferred && docId) {
        const hist = await fetchAllFinanceRows(db, {
          table: "havkar_finance_sdi_receipt_events",
          select: "id,receipt_code,lifecycle_status,created_at",
          keyField: "id",
          order: [
            { column: "created_at", ascending: false },
            { column: "id", ascending: false }
          ],
          apply: function (query) {
            return query.eq("document_id", docId);
          }
        });
        if (hist.error) {
          const msg = String(hist.error.message || hist.error || "");
          if (/does not exist|Could not find|PGRST205|42P01|42703|PGRST204/i.test(msg)) {
            schemaDeferred = true;
          } else {
            return send(res, 400, { error: hist.error.message });
          }
        } else {
          receiptRows = hist.data || [];
        }
      }
    } catch (_probeErr) {
      schemaDeferred = true;
    }
    const statusView = buildSubmissionStatusView(doc || {}, receiptRows, {
      schema_deferred: schemaDeferred,
      error: schemaDeferred ? "has126_db_schema_deferred" : null
    });
    await writeAudit(db, user.id, "einvoice_submission_status", {
      document_id: docId || null,
      schema_deferred: schemaDeferred,
      history_count: statusView.history_count,
      pii_redacted: true
    });
    return send(res, 200, statusView);
  }

  if (
    action === "giovanni_forfettario_policy" ||
    action === "has164_policy" ||
    action === "forfettario_policy"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const snap = policySnapshot(gates.data || {});
    await writeAudit(db, user.id, "giovanni_forfettario_policy", {
      reply_date: snap.reply_date,
      official_issuing: "OFF",
      sdi: "OFF"
    });
    return send(res, 200, snap);
  }

  if (
    action === "owner_finance_period_bundle" ||
    action === "has164_period_reports" ||
    action === "finance_day_month_year"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const bundle = await buildMultiPeriodReports(db, {
      nowMs: Date.now()
    });
    await writeAudit(db, user.id, "owner_finance_period_bundle", {
      ok: bundle.ok === true,
      official_issuing: "OFF"
    });
    return send(res, 200, bundle);
  }

  if (action === "finance_fx_record_preview" || action === "has164_fx_preview") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const body = req.body || {};
    const fx = buildFxRecording({
      currency: body.currency || (req.query && req.query.currency),
      original_amount_cents:
        body.original_amount_cents ||
        (req.query && req.query.original_amount_cents),
      exchange_rate: body.exchange_rate || (req.query && req.query.exchange_rate),
      rate_source: body.rate_source || (req.query && req.query.rate_source),
      conversion_date:
        body.conversion_date || (req.query && req.query.conversion_date),
      settlement_at: body.settlement_at,
      eur_equivalent_cents: body.eur_equivalent_cents
    });
    await writeAudit(db, user.id, "finance_fx_record_preview", {
      ok: fx.ok === true,
      currency: fx.transaction_currency || null,
      ledger_write: false
    });
    return send(res, 200, Object.assign({}, fx, { ledger_write: false }));
  }

  if (
    action === "giovanni_sample_invoices" ||
    action === "has164_sample_invoices" ||
    action === "facsimile_sample_invoices"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const caseId = String(
      (req.query && req.query.case_id) ||
        (req.body && req.body.case_id) ||
        ""
    ).trim();
    let pack;
    if (caseId) {
      const spec = listSampleSpecs().find(function (s) {
        return s.case_id === caseId;
      });
      if (!spec) {
        return send(res, 404, { error: "unknown_sample_case", case_id: caseId });
      }
      const one = buildOneSample(spec);
      pack = {
        ok: one.ok,
        sample_only: true,
        never_for_sdi: true,
        real_numbering_consumed: false,
        ledger_write: false,
        count: 1,
        samples: [
          Object.assign({}, one, {
            pdf_base64: undefined,
            pdf: undefined,
            pdf_bytes: one.pdf ? one.pdf.length : 0
          })
        ]
      };
    } else {
      const all = generateAllSamples({ validate_xsd: true });
      pack = {
        ok: all.ok,
        sample_only: true,
        never_for_sdi: true,
        real_numbering_consumed: false,
        ledger_write: false,
        count: all.count,
        required_case_ids: all.required_case_ids,
        samples: all.samples.map(function (s) {
          return Object.assign({}, s, {
            pdf_base64: undefined,
            pdf: undefined,
            pdf_bytes: s.pdf ? s.pdf.length : 0,
            xml_preview: s.xml ? s.xml.slice(0, 400) : null
          });
        })
      };
    }
    await writeAudit(db, user.id, "giovanni_sample_invoices", {
      sample_only: true,
      case_id: caseId || "all",
      count: pack.count,
      real_numbering: false,
      ledger_write: false
    });
    return send(res, 200, pack);
  }

  if (
    action === "has129_einvoice_ui" ||
    action === "has129_status" ||
    action === "einvoice_ui_status"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const status = buildHas129UiStatus(gates.data || {});
    await writeAudit(
      db,
      user.id,
      "has129_einvoice_ui",
      redactCustomerInvoicePii({
        legal_issuance_enabled: false,
        schema_deferred: status.schema_deferred === true
      })
    );
    return send(res, 200, status);
  }

  if (
    action === "has132_auto_einvoice" ||
    action === "has132_status" ||
    action === "auto_einvoice_status"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const report = buildHas132Report(gates.data || {}, process.env, {
      tests_green: true,
      migration_in_repo: true,
      sdi_live_submit: false,
      pec_live_transport_wired: false
    });
    await writeAudit(
      db,
      user.id,
      "has132_auto_einvoice_status",
      {
        readiness_percent: report.readiness && report.readiness.percent,
        chosen_primary: report.channel && report.channel.chosen_primary,
        sdi_live: false,
        no_real_invoice: true
      }
    );
    return send(res, 200, report);
  }

  if (
    action === "has133_aruba_pec" ||
    action === "has133_status" ||
    action === "aruba_pec_status"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const report = buildHas133Report(gates.data || {}, process.env, {});
    await writeAudit(db, user.id, "has133_aruba_pec_status", {
      smtp_ready: report.config && report.config.smtp_ready === true,
      imap_ready: report.config && report.config.imap_ready === true,
      can_enter_secrets: true
    });
    return send(res, 200, report);
  }

  if (action === "sdi_status") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const path = evaluateSdiPath(gates.data);
    const ops = buildSdiOpsInventory(process.env);
    return send(res, 200, {
      ok: true,
      sdi: path,
      ops: ops,
      live_submit_enabled: false,
      fake_accept: false
    });
  }

  if (
    action === "sdi_prepare_send" ||
    action === "has73_sdi_prepare_send"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const docId = Number(
      (req.query && req.query.id) || (req.body && req.body.id) || 0
    );
    if (!docId) {
      return send(res, 400, { error: "document id required" });
    }
    const { data: doc, error } = await db
      .from("havkar_finance_documents")
      .select("*")
      .eq("id", docId)
      .maybeSingle();
    if (error) return send(res, 400, { error: error.message });
    if (!doc) return send(res, 404, { error: "not_found" });
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const g = gates.data || {};
    const xml = doc.xml_body || null;
    const validation = validateFatturaPaXml(xml, {
      require_natura_when_zero_iva: true
    });
    const prepared = prepareSdiSendPackage(doc, validation, {
      env: process.env,
      xml: xml,
      tax_invoicing_enabled: g.tax_invoicing_enabled === true,
      regime_fiscale_confirmed: g.regime_fiscale_confirmed === true,
      natura_policy_confirmed: g.natura_policy_confirmed === true,
      partita_iva: g.partita_iva_published,
      assigned_sdi_pec:
        (doc.metadata && doc.metadata.assigned_sdi_pec) || null,
      owner_invoice_approved:
        doc.owner_approved === true ||
        (doc.metadata && doc.metadata.owner_approved === true),
      require_owner_approval: false
    });
    try {
      await db
        .from("havkar_finance_documents")
        .update({
          sdi_status: prepared.lifecycle_status || prepared.status,
          metadata: Object.assign({}, doc.metadata || {}, {
            sdi_prepare: {
              status: prepared.status,
              lifecycle_status: prepared.lifecycle_status,
              preferred_channel: "pec",
              to: OFFICIAL_SDI_PEC.first_send_address,
              from: OWNER_PEC,
              transmitted: false,
              prepared_at: new Date().toISOString()
            }
          })
        })
        .eq("id", docId);
    } catch (_prepUpd) {
      /* non-fatal */
    }
    await writeAudit(db, user.id, "sdi_prepare_send", {
      document_id: docId,
      status: prepared.status,
      lifecycle_status: prepared.lifecycle_status,
      transmitted: false,
      channel: "pec"
    });
    return send(res, 200, {
      ok: prepared.ok,
      prepared: prepared,
      lifecycle_status: prepared.lifecycle_status,
      transmitted: false,
      accepted: false,
      owner_finance_link: "/owner-finance.html"
    });
  }

  if (
    action === "sdi_register_receipt" ||
    action === "has73_sdi_register_receipt" ||
    action === "staging_receipt_test_register"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    if (req.method !== "POST") {
      return send(res, 405, { error: "POST required" });
    }
    const body = req.body || {};
    const docId = Number(body.id || body.document_id || 0);
    if (!docId) {
      return send(res, 400, { error: "document id required" });
    }
    if (action === "staging_receipt_test_register") {
      if (!isPreviewFinanceRequest(req)) {
        return send(res, 404, { error: "not_found" });
      }
      if (
        !require("./havkar-staging-owner.cjs").isConfirmedStagingOwner(
          user,
          req,
          admin.url
        )
      ) {
        return send(res, 403, { error: "owner_only" });
      }
      if (docId !== STAGING_RECEIPT_TEST_DOCUMENT_ID) {
        return send(res, 400, {
          ok: false,
          error: "staging_receipt_test_document_required",
          accepted: false
        });
      }
    }
    const { data: existingDoc, error: existingDocErr } = await db
      .from("havkar_finance_documents")
      .select("id,document_number,metadata")
      .eq("id", docId)
      .maybeSingle();
    if (existingDocErr) return send(res, 400, { error: existingDocErr.message });
    if (!existingDoc) return send(res, 404, { error: "not_found" });
    if (
      action === "staging_receipt_test_register" &&
      !stagingReceiptTestAllowsDocument(existingDoc.id, existingDoc.document_number)
    ) {
      return send(res, 400, {
        ok: false,
        error: "staging_receipt_test_document_required",
        accepted: false
      });
    }
    const prevMeta = (existingDoc && existingDoc.metadata) || {};
    let existingReceipts = [];
    try {
      const prior = await db
        .from("havkar_finance_sdi_receipt_events")
        .select("receipt_code,evidence_ref")
        .eq("document_id", docId);
      if (prior && prior.error) {
        const missingTable = /does not exist|schema cache|Could not find the table/i.test(
          String(prior.error.message || prior.error.code || "")
        );
        if (!missingTable) {
          return send(res, 400, {
            ok: false,
            error: "receipt_lookup_failed",
            accepted: false
          });
        }
      } else if (prior && Array.isArray(prior.data)) {
        existingReceipts = prior.data;
      }
    } catch (_prior) {
      return send(res, 400, {
        ok: false,
        error: "receipt_lookup_failed",
        accepted: false
      });
    }
    if (prevMeta.sdi_receipt && prevMeta.sdi_receipt.receipt_code) {
      existingReceipts = existingReceipts.concat([
        {
          receipt_code: prevMeta.sdi_receipt.receipt_code,
          evidence_ref: prevMeta.sdi_receipt.evidence_ref || null
        }
      ]);
    }
    const registered = registerSdiReceipt(
      Object.assign({}, body, { existing_receipts: existingReceipts })
    );
    if (!registered.ok) {
      return send(res, 400, registered);
    }
    let submissionId = null;
    try {
      const submissionInsert = await db
        .from("havkar_finance_sdi_submissions")
        .insert(buildSdiReceiptSubmissionInsert(docId, registered))
        .select("id")
        .maybeSingle();
      if (submissionInsert && submissionInsert.error) {
        const msg = String(
          submissionInsert.error.message || submissionInsert.error.code || ""
        );
        const missingTable = /does not exist|schema cache|Could not find the table/i.test(
          msg
        );
        if (/duplicate|unique|23505/i.test(msg) || submissionInsert.error.code === "23505") {
          return send(res, 400, {
            ok: false,
            error: "duplicate_receipt_registration",
            accepted: false
          });
        }
        if (!missingTable) {
          return send(res, 400, {
            ok: false,
            error: "receipt_submission_write_failed",
            accepted: false
          });
        }
      } else if (
        submissionInsert &&
        submissionInsert.data &&
        submissionInsert.data.id != null
      ) {
        submissionId = submissionInsert.data.id;
      } else if (submissionInsert && !submissionInsert.error) {
        return send(res, 400, {
          ok: false,
          error: "receipt_submission_write_failed",
          accepted: false
        });
      }
    } catch (_ins) {
      return send(res, 400, {
        ok: false,
        error: "receipt_submission_write_failed",
        accepted: false
      });
    }
    try {
      const docUpdate = await db
        .from("havkar_finance_documents")
        .update({
          sdi_status: mapSdiStatusForDb(registered.lifecycle_status || registered.status),
          sdi_submitted: true,
          sdi_ready: registered.accepted === true,
          metadata: Object.assign({}, prevMeta, {
            sdi_receipt: registered,
            sdi_accepted: registered.accepted === true,
            italian_sdi_claimed: registered.accepted === true,
            assigned_sdi_pec:
              registered.assigned_sdi_pec || prevMeta.assigned_sdi_pec || null,
            sdi_lifecycle: registered.lifecycle_status
          })
        })
        .eq("id", docId);
      if (docUpdate && docUpdate.error) {
        return send(res, 400, {
          ok: false,
          error: "receipt_document_write_failed",
          accepted: false
        });
      }
    } catch (_upd) {
      return send(res, 400, {
        ok: false,
        error: "receipt_document_write_failed",
        accepted: false
      });
    }
    try {
      const evt = await db.from("havkar_finance_sdi_receipt_events").insert({
        document_id: docId,
        submission_id: submissionId,
        receipt_code: registered.receipt_code,
        lifecycle_status: registered.lifecycle_status,
        evidence_ref: registered.evidence_ref,
        assigned_sdi_pec: registered.assigned_sdi_pec,
        payload: {
          owner_registered: true,
          accepted: registered.accepted === true,
          fake_accept: false
        },
        registered_by: user.id
      });
      if (evt && evt.error) {
        const msg = String(evt.error.message || evt.error.code || "");
        const missingTable = /does not exist|schema cache|Could not find the table/i.test(msg);
        if (/duplicate|unique|23505/i.test(msg) || evt.error.code === "23505") {
          return send(res, 400, {
            ok: false,
            error: "duplicate_receipt_registration",
            accepted: false
          });
        }
        if (!missingTable) {
          return send(res, 400, {
            ok: false,
            error: "receipt_event_write_failed",
            accepted: false
          });
        }
      }
    } catch (_evt) {
      return send(res, 400, {
        ok: false,
        error: "receipt_event_write_failed",
        accepted: false
      });
    }
    await writeAudit(db, user.id, "sdi_register_receipt", {
      document_id: docId,
      receipt_code: registered.receipt_code,
      accepted: registered.accepted,
      rejected: registered.rejected,
      lifecycle_status: registered.lifecycle_status
    });
    return send(res, 200, {
      ok: true,
      registered: registered,
      lifecycle_status: registered.lifecycle_status,
      fake_accept: false
    });
  }

  if (
    action === "sdi_register_owner_pec_send" ||
    action === "has78_sdi_register_owner_pec_send"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    if (req.method !== "POST") {
      return send(res, 405, { error: "POST required" });
    }
    const body = req.body || {};
    const docId = Number(body.id || body.document_id || 0);
    if (!docId) {
      return send(res, 400, { error: "document id required" });
    }
    const { data: existingDoc, error: existingErr } = await db
      .from("havkar_finance_documents")
      .select("id,sdi_status,sdi_submitted,metadata,document_kind")
      .eq("id", docId)
      .maybeSingle();
    if (existingErr) return send(res, 400, { error: existingErr.message });
    if (!existingDoc) return send(res, 404, { error: "not_found" });
    const marked = registerOwnerPecSend(
      Object.assign({}, body, { existing_document: existingDoc })
    );
    if (!marked.ok) {
      return send(res, 400, marked);
    }
    try {
      const prevMeta = (existingDoc && existingDoc.metadata) || {};
      await db
        .from("havkar_finance_documents")
        .update({
          sdi_status: mapSdiStatusForDb("sent"),
          sdi_submitted: true,
          sdi_ready: false,
          metadata: Object.assign({}, prevMeta, {
            owner_pec_send: marked,
            sdi_lifecycle: "sent",
            sdi_accepted: false
          })
        })
        .eq("id", docId);
    } catch (_upd) {
      /* non-fatal */
    }
    await writeAudit(db, user.id, "sdi_register_owner_pec_send", {
      document_id: docId,
      lifecycle_status: "sent",
      transmitted_by_agent: false
    });
    return send(res, 200, {
      ok: true,
      marked: marked,
      lifecycle_status: "sent",
      transmitted_by_agent: false,
      accepted: false
    });
  }

  if (
    action === "has78_fatturapa_sdi_pec" ||
    action === "has78_activation" ||
    action === "revenue_separation"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    if (action === "revenue_separation") {
      const separation = buildRevenueSeparationPolicy();
      await writeAudit(db, user.id, "revenue_separation", {
        ads: true,
        events_gmv_not_havkar: true
      });
      return send(res, 200, { ok: true, revenue_separation: separation });
    }
    const report = buildHas78ActivationReport({
      env: process.env,
      gates: gates.data || {}
    });
    await writeAudit(db, user.id, "has78_fatturapa_sdi_pec", {
      invoice_generation_live: report.answers.invoice_generation_live,
      pec_path_ready: report.answers.pec_path_ready,
      real_sdi_send_possible: report.answers.real_sdi_send_possible
    });
    return send(res, 200, report);
  }

  if (action === "sdi_document_lifecycle") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const docId = Number(
      (req.query && req.query.id) || (req.body && req.body.id) || 0
    );
    if (!docId) {
      return send(res, 400, { error: "document id required" });
    }
    const { data: doc, error } = await db
      .from("havkar_finance_documents")
      .select("*")
      .eq("id", docId)
      .maybeSingle();
    if (error) return send(res, 400, { error: error.message });
    if (!doc) return send(res, 404, { error: "not_found" });
    const mapped = mapDocumentToFinanceStatuses(doc, doc.metadata && doc.metadata.sdi_receipt);
    return send(res, 200, {
      ok: true,
      document_id: docId,
      lifecycle: mapped,
      statuses: SDI_LIFECYCLE_STATUSES
    });
  }

  if (
    action === "has73_international_sales" ||
    action === "has73_activation"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const report = buildHas73ActivationReport({
      env: process.env,
      gates: gates.data || {}
    });
    await writeAudit(db, user.id, "has73_international_sales", {
      electronic_invoice: report.electronic_invoice.mark,
      sdi_send: report.sdi_send.mark,
      eu_b2c: report.eu_b2c.mark,
      non_eu: report.non_eu.mark
    });
    return send(res, 200, report);
  }

  if (
    action === "legal_invoicing_readiness" ||
    action === "has71_legal_invoicing_readiness"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const gates = await db
      .from("havkar_finance_issuance_gates")
      .select("*")
      .eq("id", true)
      .maybeSingle();
    const featurePack = await loadFeatures(db);
    const report = buildLegalInvoicingReadiness({
      gates: gates.data || {},
      features: (featurePack && featurePack.features) || DEFAULT_FEATURES
    });
    await writeAudit(db, user.id, "legal_invoicing_readiness", {
      verdict: report.verdict,
      status_mark: report.status_mark,
      tax_invoicing_enabled: report.gates_presence.tax_invoicing_enabled,
      sdi_enabled: report.gates_presence.sdi_enabled
    });
    return send(res, 200, report);
  }

  if (
    action === "accountant_pack" ||
    action === "giovanni_pack" ||
    action === "accountant_report"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const format = String(
      (req.query && req.query.format) ||
        (req.body && req.body.format) ||
        "zip"
    ).toLowerCase();
    const filters = readDashboardFilters(req);
    if (!filters.period) filters.period = "month";
    const dash = await buildDashboard(
      db,
      Object.assign({}, filters, { env: process.env })
    );
    if (!dash.ok) {
      return send(res, 400, { error: dash.error || "dashboard_failed" });
    }
    const packIssueBounds = issueDateCalendarBounds(
      dash.period && dash.period.from,
      dash.period && dash.period.to
    );
    const docs = await fetchFinanceDocuments(db, {
      select:
        "document_number,document_kind,status,invoice_status,issue_date,currency,amount_cents,tax_cents,payment_reference,sdi_status,customer_email,metadata,journal_entry_id,line_items,seller_legal_name,seller_address,seller_rea,seller_partita_iva",
      fromDate: packIssueBounds.from,
      toDate: packIssueBounds.to
    });
    if (docs.error) {
      return send(res, 400, { error: docs.error.message });
    }
    const packDocs = annotateAndFilterDocuments(
      filterDocumentsByIssueDate(
        docs.data || [],
        packIssueBounds.from,
        packIssueBounds.to
      ),
      dash.period_entries || [],
      filters
    );
    const pack = buildAccountantPackFiles(dash, packDocs);
    if (!pack.ok) {
      return send(res, 400, {
        error: pack.error || "accountant_pack_failed",
        snapshot_fingerprint: dash.snapshot_fingerprint || null
      });
    }
    if (!pack.zip || !Buffer.isBuffer(pack.zip) || pack.zip.length < 4) {
      return send(res, 500, { error: "empty_or_corrupt_zip_refused" });
    }
    await writeAudit(db, user.id, "accountant_pack", {
      formats: pack.formats,
      auto_send: false,
      giovanni_auto_send: false,
      format: format,
      snapshot_fingerprint:
        pack.snapshot_fingerprint ||
        (pack.accounting && pack.accounting.snapshot_fingerprint) ||
        dash.snapshot_fingerprint ||
        null,
      commercial_revenue_cents:
        pack.accounting && pack.accounting.commercial_revenue_cents,
      ledger_revenue_credits_cents:
        pack.accounting && pack.accounting.ledger_revenue_credits_cents,
      journal_entry_count:
        pack.accounting && pack.accounting.journal_entry_count
    });
    if (format === "json") {
      return sendFinanceJson(res, 200, pageAccountantPackJson(pack, dash, filters));
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="havkar-accountant-pack.zip"'
    );
    sendFinanceDownload(res, pack.zip);
    return;
  }

  if (action === "export_json" || action === "copy_summary") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const filters = readDashboardFilters(req);
    if (!filters.period) filters.period = "month";
    const dash = await buildDashboard(
      db,
      Object.assign({}, filters, { env: process.env })
    );
    if (!dash.ok) {
      return send(res, 400, { error: dash.error || "dashboard_failed" });
    }
    const summary =
      dash.copy_summary || buildCopySummaryText(dash);
    await writeAudit(db, user.id, action, {
      snapshot_fingerprint: dash.snapshot_fingerprint
    });
    if (action === "copy_summary") {
      return send(res, 200, {
        ok: true,
        text: summary,
        snapshot_fingerprint: dash.snapshot_fingerprint,
        period: dash.period
      });
    }
    const listed = paginateDashboardListedRows(dash, filters);
    return sendFinanceJson(res, 200, {
      ok: true,
      snapshot_fingerprint: dash.snapshot_fingerprint,
      period: dash.period,
      filters_applied: dash.filters_applied,
      accounting: dash.accounting,
      nets: dash.nets,
      reconciliation: dash.reconciliation,
      by_stream: dash.by_stream,
      sections: dash.sections && dash.sections.snapshot_counts,
      documents_summary: dash.documents_summary,
      documents: listed.documents,
      documents_page: listed.documents_page,
      period_entries: listed.period_entries,
      transactions_page: listed.transactions_page,
      snapshot: listed.snapshot,
      json_complete:
        !(listed.documents_page && listed.documents_page.has_more) &&
        !(listed.transactions_page && listed.transactions_page.has_more),
      journal_entry_count:
        (dash.accounting && dash.accounting.journal_entry_count) ||
        (dash.comparison && dash.comparison.current_entry_count) ||
        0,
      date_basis: dash.date_basis || {
        transactions: "occurred_at",
        documents: "issue_date"
      },
      copy_summary: summary,
      ads_public_checkout: false,
      sdi_live_submit: false
    });
  }

  if (action === "synthetic_export_stream") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    if (!isPreviewFinanceRequest(req)) {
      return send(res, 404, { error: "synthetic_export_preview_only", complete: false });
    }
    const sizeMb = Number(
      (req.query && req.query.mb) || (req.body && req.body.mb) || 0
    );
    if (sizeMb !== 5 && sizeMb !== 25 && sizeMb !== 50) {
      return send(res, 400, { error: "synthetic_export_size_invalid", complete: false });
    }
    const buf = syntheticExportBuffer(sizeMb);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="havkar-finance-synthetic-' + sizeMb + 'mb.bin"'
    );
    res.setHeader("X-HAVKAR-Synthetic-Export", "true");
    res.setHeader("Cache-Control", "no-store");
    sendFinanceDownload(res, buf);
    return;
  }

  if (action === "export_excel" || action === "export_xls") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    const filters = readDashboardFilters(req);
    if (!filters.period) filters.period = "month";
    const dash = await buildDashboard(
      db,
      Object.assign({}, filters, { env: process.env })
    );
    if (!dash.ok) {
      return send(res, 400, { error: dash.error || "dashboard_failed" });
    }
    const xls = buildExcelSpreadsheetMl(dash);
    if (!xls.ok || !xls.body || !xls.body.length) {
      return send(res, 500, { error: "empty_or_corrupt_excel_refused" });
    }
    await writeAudit(db, user.id, "export_excel", {
      snapshot_fingerprint: xls.snapshot_fingerprint,
      bytes: xls.body.length
    });
    res.statusCode = 200;
    res.setHeader("Content-Type", xls.content_type);
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="' + xls.filename + '"'
    );
    sendFinanceDownload(res, xls.body);
    return;
  }

  if (action === "sections") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    return send(res, 200, {
      ok: true,
      sections: FINANCE_SECTIONS,
      features: DEFAULT_FEATURES
    });
  }

  if (action === "has59_secure_backfill") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    if (req.method !== "POST") {
      return send(res, 405, { error: "POST required" });
    }
    const result = await secureHas59Backfill(db, user.id);
    await writeAudit(db, user.id, "has59_secure_backfill", result.evidence || {});
    return send(res, 200, result);
  }

  if (
    action === "reconcile_ledger" ||
    action === "owner_finance_reconcile" ||
    action === "has64_reconcile"
  ) {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    if (req.method !== "POST") {
      return send(res, 405, { error: "POST required" });
    }
    const body = req.body || {};
    const result = await runOwnerFinanceReconciliation(db, {
      actorUserId: user.id,
      dry_run: body.dry_run === true
    });
    if (!result.ok) {
      return send(res, 400, result);
    }
    await writeAudit(db, user.id, "has64_finance_reconciliation", {
      counts: result.counts || {},
      dry_run: Boolean(body.dry_run)
    });
    return send(res, 200, result);
  }

  if (action === "post_correction") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    if (req.method !== "POST") {
      return send(res, 405, { error: "POST required" });
    }
    const body = req.body || {};
    const built = buildCorrectionEntry({
      entry_ref:
        body.entry_ref ||
        "JE-CORR-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      amount_cents: Number(body.amount_cents || 0),
      currency: body.currency || "EUR",
      memo: body.memo || "Owner adjusting entry",
      corrects_entry_id: body.corrects_entry_id || null,
      debit_account_code: body.debit_account_code,
      credit_account_code: body.credit_account_code,
      revenue_stream: body.revenue_stream || "other",
      source_system: "manual_owner",
      metadata: { owner_correction: true }
    });
    if (!built.ok) {
      return send(res, 400, { error: built.error });
    }
    const posted = await postJournalEntry(db, built);
    await writeAudit(db, user.id, "post_correction", {
      entry_ref: posted.entry_ref,
      corrects_entry_id: body.corrects_entry_id || null
    });
    return send(res, 200, posted);
  }

  if (action === "backfill_stellar_settlements") {
    if (!owner) {
      return send(res, 403, { error: "owner_only" });
    }
    if (req.method !== "POST") {
      return send(res, 405, { error: "POST required" });
    }
    // Posts ledger+receipt for already-settled Stellar intents. Never moves funds.
    const intents = await db
      .from("marketplace_payment_intents")
      .select(
        "id,user_id,flow,amount,currency,network,status,amount_xlm,eur_per_xlm,destination,tx_hash,payer_account,refund_tx_hash,settled_at"
      )
      .eq("status", "settled")
      .not("tx_hash", "is", null)
      .limit(50);
    if (intents.error) {
      return send(res, 400, { error: intents.error.message });
    }
    const results = [];
    for (const intent of intents.data || []) {
      const network = String(intent.network || "").toLowerCase();
      const horizon =
        network === "mainnet"
          ? "https://horizon.stellar.org"
          : "https://horizon-testnet.stellar.org";
      let feeCharged = null;
      let operationId = null;
      let horizonCreated = null;
      try {
        const txRes = await fetch(horizon + "/transactions/" + intent.tx_hash);
        if (txRes.ok) {
          const tx = await txRes.json();
          if (tx.successful !== true) {
            results.push({
              id: intent.id,
              ok: false,
              error: "horizon_not_successful"
            });
            continue;
          }
          feeCharged = tx.fee_charged;
          horizonCreated = tx.created_at;
        }
        const payRes = await fetch(
          horizon + "/transactions/" + intent.tx_hash + "/payments?limit=5"
        );
        if (payRes.ok) {
          const pays = await payRes.json();
          const op =
            pays &&
            pays._embedded &&
            pays._embedded.records &&
            pays._embedded.records[0];
          operationId = op && op.id;
        }
      } catch (err) {
        results.push({
          id: intent.id,
          ok: false,
          error: "horizon_fetch_failed"
        });
        continue;
      }
      const posted = await postStellarSettlementAccounting(db, intent, {
        fee_charged_stroops: feeCharged,
        operation_id: operationId,
        horizon_created_at: horizonCreated
      });
      if (posted.posted) {
        const existing = await db
          .from("havkar_finance_documents")
          .select("id")
          .eq("payment_reference", intent.tx_hash)
          .maybeSingle();
        if (!existing.data) {
          const countRes = await db
            .from("havkar_finance_documents")
            .select("id", { count: "exact", head: true })
            .eq("document_kind", "payment_receipt");
          const receipt = buildReceiptFromPayment({
            document_number: nextDocumentNumber(
              "payment_receipt",
              Number(countRes.count || 0) + 1
            ),
            amount_cents: Math.round(Number(intent.amount) * 100),
            currency: intent.currency || "EUR",
            customer_user_id: intent.user_id,
            payment_reference: intent.tx_hash,
            source_object_id: String(intent.id),
            journal_entry_id: posted.entry_id,
            description: "Stellar " + network + " settlement (backfill)"
          });
          if (receipt.ok) {
            await db.from("havkar_finance_documents").insert(receipt.document);
          }
        }
      }
      results.push({
        id: intent.id,
        tx_hash: intent.tx_hash,
        ok: Boolean(posted.ok),
        duplicate: Boolean(posted.duplicate),
        posted: Boolean(posted.posted),
        entry_ref: posted.entry_ref || null,
        error: posted.error || null
      });
    }
    await writeAudit(db, user.id, "backfill_stellar_settlements", {
      count: results.length
    });
    return send(res, 200, { ok: true, results });
  }

  return send(res, 400, { error: "unknown_action" });
}

module.exports = {
  handler: function previewIsolatedFinanceHandler(req, res) {
    return require("./havkar-preview-supabase.cjs").runWithRequest(req, () => handler(req, res));
  },
  isOwnerUser,
  getAdminClient,
  authenticateBearer,
  buildOwnerSummary,
  sendFinanceDownload,
  syntheticExportBuffer,
  isPreviewFinanceRequest,
  stagingReceiptTestAllowsDocument,
  sendFinanceJson,
  pageAccountantPackJson,
  FINANCE_RESPONSE_LIMIT_BYTES,
  sdiReceiptSubmissionPayloadHash,
  buildSdiReceiptSubmissionInsert
};
