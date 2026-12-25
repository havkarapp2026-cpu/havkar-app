/*
 * Payment receipts and gated tax-invoice helpers.
 * Never fabricates Partita IVA or marks SDI accepted without gates.
 */

const OPERATOR_DEFAULTS = {
  legalEntityName: "HAVKAR DI JALILNIA AMIR",
  ownerName: "JALILNIA AMIR",
  legalForm: "impresa_individuale",
  impresaStatus: "active",
  registeredAddress:
    "VIA FRANCESCO ANTONIO LUCIFERO 40, 88900 CROTONE (KR), ITALIA",
  reaNumber: "KR-234170",
  /* HAS-69/70/91: Official Visura Camerale 17/11/2026 + AA9/12 Owner declaration.
     Finance gates remain the issuance source of truth for published IDs.
     tax_invoicing / SdI / regime_confirmed stay OFF until accountant (Giovanni) + Owner arm. */
  partitaIva: "04086440791",
  /* Server-side only mirror of Visura CF — never copy into public client config. */
  codiceFiscale: "JLLMRA87C09Z224T",
  pecEmail: "amirjalilnia@pec.it",
  atecoPrimary: "63.91.00",
  atecoSecondary: [
    "47.91.10",
    "47.91.20",
    "55.40.00",
    "62.10.00",
    "63.10.10",
    "73.11.02"
  ],
  taxStartDate: "2026-10-21",
  activityStartDate: "2026-10-30",
  companyRegistrationDate: "2026-11-03",
  visuraExtractDate: "2026-11-17",
  /* AA9/12 option 2 = request Regime Forfettario — Owner-declared only.
     Does NOT set regime_fiscale_confirmed / RF19 embed / tax_invoicing. */
  aa912Declaration: Object.freeze({
    option: "2",
    regime_requested: "regime_forfettario",
    declared_by: "owner",
    source: "AA9/12",
    declared_at: "2026-12-02T00:00:00.000Z",
    status: "owner_declared_not_accountant_confirmed"
  })
};

function euros(cents) {
  return (Math.round(Number(cents) || 0) / 100).toFixed(2);
}

function evaluateIssuanceGates(gates, operator) {
  const g = gates || {};
  const partita = String(
    (g.partita_iva_published || (operator && operator.partitaIva) || "")
  ).trim();
  const taxEnabled = g.tax_invoicing_enabled === true;
  const sdiEnabled = g.sdi_enabled === true;
  const accountantOk = Boolean(g.accountant_approved_at);

  if (!partita) {
    return {
      can_issue_tax_invoice: false,
      can_queue_sdi: false,
      sdi_status: "blocked_missing_partita",
      reason:
        "Partita IVA is not published. Payment receipts remain available; tax invoices and SDI stay blocked."
    };
  }
  if (!taxEnabled || !accountantOk) {
    return {
      can_issue_tax_invoice: false,
      can_queue_sdi: false,
      sdi_status: "blocked_awaiting_accountant",
      reason:
        "Accountant approval and tax_invoicing_enabled are required before legal tax invoices."
    };
  }
  if (!sdiEnabled) {
    return {
      can_issue_tax_invoice: true,
      can_queue_sdi: false,
      sdi_status: "ready",
      reason: "Tax invoices allowed; SDI transmission still disabled."
    };
  }
  return {
    can_issue_tax_invoice: true,
    can_queue_sdi: true,
    sdi_status: "ready",
    reason: "Tax invoices and SDI queueing enabled."
  };
}

/** Stable document-kind vocabulary for legal invoicing (HAS-71). */
const DOCUMENT_KINDS = Object.freeze([
  "payment_receipt",
  "tax_invoice",
  "credit_note",
  "statement"
]);

function nextDocumentNumber(kind, sequence, options) {
  const opts = options || {};
  const year = Number(opts.year) || new Date().getUTCFullYear();
  const prefix =
    kind === "tax_invoice"
      ? "FT"
      : kind === "credit_note"
        ? "NC"
        : kind === "statement"
          ? "ST"
          : "RC";
  const seq = String(sequence || 1).padStart(6, "0");
  return prefix + "-" + year + "-" + seq;
}

/**
 * Presence-only series plan — does not allocate DB sequences or arm tax invoices.
 */
function describeDocumentNumberingPolicy() {
  return {
    series: {
      tax_invoice: { prefix: "FT", pattern: "FT-YYYY-######" },
      credit_note: { prefix: "NC", pattern: "NC-YYYY-######" },
      payment_receipt: { prefix: "RC", pattern: "RC-YYYY-######" },
      statement: { prefix: "ST", pattern: "ST-YYYY-######" }
    },
    currency_default: "EUR",
    note:
      "Numbering helpers are ready. Live tax_invoice / credit_note issuance stays blocked until tax_invoicing_enabled + accountant approval."
  };
}

function buildReceiptHtml(doc, operator) {
  const op = Object.assign({}, OPERATOR_DEFAULTS, operator || {});
  const items = Array.isArray(doc.line_items) ? doc.line_items : [];
  const rows = items
    .map(function (item) {
      return (
        "<tr><td>" +
        String(item.description || "") +
        "</td><td style='text-align:right'>€" +
        euros(item.amount_cents) +
        "</td></tr>"
      );
    })
    .join("");

  return (
    "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<title>" +
    String(doc.document_number) +
    "</title>" +
    "<style>body{font-family:Georgia,serif;max-width:720px;margin:32px auto;color:#123;}" +
    "h1{color:#1b5e20;}table{width:100%;border-collapse:collapse;margin-top:16px;}" +
    "td,th{border-bottom:1px solid #cde;padding:8px;text-align:left;}" +
    ".muted{color:#456;font-size:14px;} .badge{display:inline-block;background:#e8f5e9;color:#1b5e20;padding:4px 8px;border-radius:8px;font-weight:700;}" +
    "</style></head><body>" +
    "<p class=\"badge\">PAYMENT RECEIPT (not a tax invoice / non fattura)</p>" +
    "<h1>HAVKAR</h1>" +
    "<p><strong>" +
    op.legalEntityName +
    "</strong><br>" +
    op.registeredAddress +
    "<br>REA " +
    op.reaNumber +
    (op.partitaIva
      ? "<br>Partita IVA " + op.partitaIva
      : "<br><em>Partita IVA not published</em>") +
    "</p>" +
    "<p>Document: <strong>" +
    String(doc.document_number) +
    "</strong><br>Issue date: " +
    String(doc.issue_date) +
    "<br>Payment reference: " +
    String(doc.payment_reference || doc.source_object_id || "—") +
    "</p>" +
    "<table><thead><tr><th>Description</th><th style='text-align:right'>Amount</th></tr></thead><tbody>" +
    rows +
    "<tr><th>Total</th><th style='text-align:right'>€" +
    euros(doc.amount_cents) +
    " " +
    String(doc.currency || "EUR") +
    "</th></tr></tbody></table>" +
    "<p class=\"muted\">This receipt confirms a successful payment recorded by HAVKAR. " +
    "It is not an Italian electronic invoice (FatturaPA / SDI) unless a separate tax invoice is issued under an enabled legal gate. " +
    "Third-party seller goods amounts are not treated as HAVKAR taxable turnover.</p>" +
    "</body></html>"
  );
}

function csvEscape(value) {
  const text = String(value == null ? "" : value);
  if (/[",\n]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

function normalizeCsvIssueDateBound(value) {
  if (value == null) return { ok: true, date: null };
  const raw = String(value).trim();
  if (!raw || raw === "null" || raw === "undefined") {
    return { ok: true, date: null };
  }
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (!match) return { ok: false, error: "invalid_date" };
  const iso = match[1] + "-" + match[2] + "-" + match[3];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return { ok: false, error: "invalid_date" };
  }
  return { ok: true, date: iso };
}

function issueDateCalendarBounds(fromIso, toIso) {
  function day(value) {
    const raw = String(value || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  }
  return { from: day(fromIso), to: day(toIso) };
}

function inclusiveOccurredAtBound(value, edge) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw || raw === "null" || raw === "undefined") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return edge === "to" ? raw + "T23:59:59.999Z" : raw + "T00:00:00.000Z";
  }
  return raw;
}

function filterDocumentsByIssueDate(rows, fromDate, toDate) {
  const list = Array.isArray(rows) ? rows : [];
  if (!fromDate && !toDate) return list.slice();
  return list.filter(function (row) {
    const day = String((row && row.issue_date) || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    if (fromDate && day < fromDate) return false;
    if (toDate && day > toDate) return false;
    return true;
  });
}

const FINANCE_DOCUMENT_PAGE_SIZE = 1000;

function documentSelectWithId(select) {
  const raw = String(select || "*").trim() || "*";
  if (raw === "*") return raw;
  if (/(^|,)\s*id\s*(,|$)/.test(raw)) return raw;
  return "id," + raw;
}

function documentPageKey(row) {
  const item = row || {};
  if (item.id != null && item.id !== "") return "id:" + String(item.id);
  return "num:" + String(item.document_number || "") + ":" + String(item.issue_date || "");
}

/**
 * Load every matching finance document.
 * Pages with range(), keeps going when a page is shorter than requested
 * (PostgREST max-rows can truncate a page), and stops only on an empty page.
 * Server-side issue_date bounds are applied when provided.
 */
async function fetchFinanceDocuments(db, options) {
  const opts = options || {};
  const select = documentSelectWithId(opts.select);
  const fromDate = opts.fromDate || null;
  const toDate = opts.toDate || null;
  const pageSize = Math.max(1, Number(opts.pageSize) || FINANCE_DOCUMENT_PAGE_SIZE);
  const ascending = opts.ascending === true;
  const rows = [];
  let offset = 0;
  let previousFirstKey = null;
  const maxPages = Math.max(1, Number(opts.maxPages) || 100000);

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    let query = db
      .from("havkar_finance_documents")
      .select(select)
      .order("issue_date", { ascending: ascending })
      .order("id", { ascending: ascending });
    if (fromDate) query = query.gte("issue_date", fromDate);
    if (toDate) query = query.lte("issue_date", toDate);
    if (opts.maxId != null && opts.maxId !== "") query = query.lte("id", opts.maxId);
    const result = await query.range(offset, offset + pageSize - 1);
    if (result && result.error) {
      return { data: null, error: result.error };
    }
    const page = result && Array.isArray(result.data) ? result.data : [];
    if (!page.length) {
      return { data: rows, error: null };
    }
    const firstKey = documentPageKey(page[0]);
    if (previousFirstKey && firstKey === previousFirstKey) {
      return {
        data: null,
        error: { message: "document_pagination_stalled" }
      };
    }
    previousFirstKey = firstKey;
    for (let i = 0; i < page.length; i += 1) rows.push(page[i]);
    offset += page.length;
  }

  return {
    data: null,
    error: { message: "document_pagination_limit" }
  };
}

function documentsToCsv(rows) {
  const header = [
    "document_number",
    "document_kind",
    "status",
    "issue_date",
    "currency",
    "amount_cents",
    "tax_cents",
    "payment_reference",
    "sdi_status",
    "customer_email",
    "document_class"
  ];
  const lines = [header.join(",")];
  (rows || []).forEach(function (row) {
    const meta = row.metadata || {};
    const inferredTest =
      row.document_class === "test" ||
      meta.owner_test === true ||
      meta.has164_test === true ||
      meta.facsimile_only === true ||
      /HAS164-TEST|TEST-DOC/i.test(String(row.document_number || "")) ||
      /HAS164-TEST/i.test(String(row.payment_reference || ""));
    lines.push(
      [
        row.document_number,
        row.document_kind,
        row.status,
        row.issue_date,
        row.currency,
        row.amount_cents,
        row.tax_cents,
        row.payment_reference,
        row.sdi_status,
        row.customer_email,
        inferredTest ? "test" : "recorded"
      ]
        .map(csvEscape)
        .join(",")
    );
  });
  return lines.join("\n") + "\n";
}

function buildReceiptFromPayment(input) {
  const amount = Number(input.amount_cents || 0);
  const kind = "payment_receipt";
  const evaluation = evaluateIssuanceGates(input.gates, input.operator);
  const doc = {
    document_number: input.document_number,
    document_kind: kind,
    status: "issued",
    currency: String(input.currency || "EUR").toUpperCase(),
    amount_cents: amount,
    tax_cents: 0,
    issue_date: input.issue_date || new Date().toISOString().slice(0, 10),
    customer_user_id: input.customer_user_id || null,
    customer_email: input.customer_email || null,
    journal_entry_id: input.journal_entry_id || null,
    source_object_id: input.source_object_id || null,
    payment_reference: input.payment_reference || input.source_object_id || null,
    seller_legal_name:
      (input.operator && input.operator.legalEntityName) ||
      OPERATOR_DEFAULTS.legalEntityName,
    seller_address:
      (input.operator && input.operator.registeredAddress) ||
      OPERATOR_DEFAULTS.registeredAddress,
    seller_rea:
      (input.operator && input.operator.reaNumber) || OPERATOR_DEFAULTS.reaNumber,
    seller_partita_iva:
      (input.gates && input.gates.partita_iva_published) ||
      (input.operator && input.operator.partitaIva) ||
      null,
    line_items: input.line_items || [
      {
        description: input.description || "HAVKAR payment",
        amount_cents: amount
      }
    ],
    sdi_status: "not_applicable",
    metadata: Object.assign({}, input.metadata || {}, {
      issuance: evaluation,
      not_a_tax_invoice: true
    })
  };
  doc.html_body = buildReceiptHtml(doc, input.operator);
  return { ok: true, document: doc, issuance: evaluation };
}

module.exports = {
  OPERATOR_DEFAULTS,
  DOCUMENT_KINDS,
  evaluateIssuanceGates,
  nextDocumentNumber,
  describeDocumentNumberingPolicy,
  buildReceiptHtml,
  documentsToCsv,
  normalizeCsvIssueDateBound,
  filterDocumentsByIssueDate,
  issueDateCalendarBounds,
  inclusiveOccurredAtBound,
  fetchFinanceDocuments,
  FINANCE_DOCUMENT_PAGE_SIZE,
  buildReceiptFromPayment,
  euros
};
