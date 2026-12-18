/*
 * Minimal native PDF writer for HAVKAR payment receipts and Owner reports.
 * No external PDF dependency. Distinguishes payment receipts from tax invoices.
 */

function pdfEscape(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function euros(cents) {
  return (Math.round(Number(cents) || 0) / 100).toFixed(2);
}

function pickCents(summary, keys) {
  const s = summary || {};
  for (let i = 0; i < keys.length; i += 1) {
    if (s[keys[i]] != null && s[keys[i]] !== "") {
      return Number(s[keys[i]]) || 0;
    }
  }
  return 0;
}

function pickCount(summary, keys) {
  const s = summary || {};
  for (let i = 0; i < keys.length; i += 1) {
    if (s[keys[i]] != null && s[keys[i]] !== "") {
      return Number(s[keys[i]]) || 0;
    }
  }
  return 0;
}

function buildContentStream(lines) {
  const ops = ["BT", "/F1 11 Tf", "14 TL", "50 780 Td"];
  lines.forEach(function (line, idx) {
    if (idx === 0) {
      ops.push("(" + pdfEscape(line) + ") Tj");
    } else {
      ops.push("T* (" + pdfEscape(line) + ") Tj");
    }
  });
  ops.push("ET");
  return ops.join("\n");
}

function wrapPdf(contentStream) {
  const objects = [];
  objects.push("1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n");
  objects.push("2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n");
  objects.push(
    "3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources<< /Font<< /F1 5 0 R >> >> >>endobj\n"
  );
  objects.push(
    "4 0 obj<< /Length " +
      Buffer.byteLength(contentStream, "utf8") +
      " >>stream\n" +
      contentStream +
      "\nendstream\nendobj\n"
  );
  objects.push("5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n");

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach(function (obj) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  });
  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += "xref\n0 " + (objects.length + 1) + "\n";
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  pdf +=
    "trailer<< /Size " +
    (objects.length + 1) +
    " /Root 1 0 R >>\nstartxref\n" +
    xrefStart +
    "\n%%EOF\n";
  return Buffer.from(pdf, "utf8");
}

function buildReceiptPdf(doc) {
  const kind = String(doc.document_kind || "payment_receipt");
  const isTax = kind === "tax_invoice";
  const role = String(
    (doc.metadata && doc.metadata.accounting_role) ||
      doc.accounting_role ||
      (doc.metadata && doc.metadata.ads_live_verify ? "owner_test" : "unknown")
  );
  const lines = [
    isTax
      ? "HAVKAR TAX INVOICE (gated issuance only)"
      : "HAVKAR PAYMENT RECEIPT (not a tax invoice / non fattura)",
    "",
    "Document: " + String(doc.document_number || ""),
    "Issue date: " + String(doc.issue_date || ""),
    "Status: " + String(doc.status || ""),
    "Accounting role: " + role,
    "SDI status: " + String(doc.sdi_status || "not_applicable"),
    "SDI live submit: OFF",
    "",
    "Seller: " + String(doc.seller_legal_name || "HAVKAR DI JALILNIA AMIR"),
    "Address: " +
      String(
        doc.seller_address ||
          "VIA FRANCESCO ANTONIO LUCIFERO 40, 88900 CROTONE (KR), ITALIA"
      ),
    "REA: " + String(doc.seller_rea || "KR-234170"),
    "Partita IVA: " +
      (doc.seller_partita_iva
        ? String(doc.seller_partita_iva)
        : "(published only after verified Visura)"),
    "",
    "Customer: " + String(doc.customer_email || doc.customer_user_id || "n/a"),
    "Payment reference: " + String(doc.payment_reference || ""),
    "Source object: " + String(doc.source_object_id || ""),
    "",
    "Currency: " + String(doc.currency || "EUR"),
    "Amount: EUR " + euros(doc.amount_cents),
    "Tax: EUR " + euros(doc.tax_cents),
    "",
    "This PDF mirrors the immutable finance document record.",
    isTax
      ? "Official tax invoice — only when issuance gates are armed."
      : "This is a payment receipt, not a legally valid Italian tax invoice."
  ];
  return wrapPdf(buildContentStream(lines));
}

/**
 * Owner financial report PDF.
 * Accepts either legacy summary keys or unified accounting snapshot keys.
 */
function buildOwnerReportPdf(summary, documents) {
  const docs = Array.isArray(documents) ? documents : [];
  const snap = summary || {};
  const docsSummary = snap.documents || {};

  const journalCount = pickCount(snap, [
    "journal_entry_count",
    "journal_entries"
  ]);
  const receiptCount = pickCount(snap, ["receipt_count"]) ||
    Number(docsSummary.receipts || 0);
  const taxInvoiceCount =
    pickCount(snap, ["tax_invoice_count"]) ||
    Number(docsSummary.tax_invoices || 0);

  const ledgerRevenue = pickCents(snap, [
    "ledger_revenue_credits_cents",
    "havkar_revenue_credits_cents",
    "revenue_credits_cents",
    "revenue_credit_cents"
  ]);
  const commercialRevenue = pickCents(snap, [
    "commercial_revenue_cents",
    "revenue_credit_cents"
  ]);
  const ownerTestRevenue = pickCents(snap, ["owner_test_revenue_cents"]);
  const expenseDebits = pickCents(snap, [
    "expenses_debits_cents",
    "expense_debits_cents",
    "expense_debit_cents"
  ]);
  const feeCents = pickCents(snap, [
    "processor_fees_cents",
    "fee_cents"
  ]);
  const refundCents = pickCents(snap, ["refunds_cents", "refund_cents"]);
  const sellerLiability = pickCents(snap, [
    "flow_through_liability_cents",
    "seller_liability_credit_cents",
    "seller_payables_credit_cents"
  ]);
  const commercialNet = pickCents(snap, [
    "commercial_net_cents",
    "net_cents"
  ]);
  const unreconciled = pickCount(snap, ["unreconciled_count"]);
  const sdiSubmit =
    snap.sdi_live_submit === true ||
    (snap.sdi_path && snap.sdi_path.sdi_live_submit_available === true)
      ? "ON"
      : "OFF";

  const fingerprint = String(snap.snapshot_fingerprint || "n/a");
  const matched = pickCount(snap, ["matched_count"]);
  const exceptions = pickCount(snap, ["exception_count", "duplicate_exception_count"]);
  const adjusting = pickCount(snap, ["adjusting_reversal_count"]);
  const lines = [
    "HAVKAR OWNER FINANCIAL REPORT",
    "(Accountant-ready summary — not a tax invoice)",
    "",
    "Generated: " + String(snap.generated_at || new Date().toISOString()),
    "Snapshot fingerprint: " + fingerprint,
    "Source of truth: " + String(snap.source_of_truth || "buildAccountingSnapshot"),
    "Period from: " + String((snap.period && snap.period.from) || snap.from || "all"),
    "Period to: " + String((snap.period && snap.period.to) || snap.to || "all"),
    "Currency: EUR",
    "",
    "Journal entries: " + String(journalCount),
    "Matched: " + String(matched) + " | Exception(dup retained): " + String(exceptions),
    "Adjusting reversals: " + String(adjusting),
    "Payment receipts (test+commercial): " + String(receiptCount),
    "Tax invoices (sales invoices): " + String(taxInvoiceCount),
    "Unreconciled entries: " + String(unreconciled),
    "",
    "--- Ledger totals (same snapshot as dashboard / ZIP / CSV / JSON) ---",
    "Ledger revenue (credits minus reversing debits): EUR " + euros(ledgerRevenue),
    "Commercial revenue (excludes owner-test): EUR " + euros(commercialRevenue),
    "Owner-test / verify revenue (NOT commercial): EUR " + euros(ownerTestRevenue),
    "Expenses (all): EUR " + euros(expenseDebits),
    "Processor fees: EUR " + euros(feeCents),
    "Refunds: EUR " + euros(refundCents),
    "Flow-through liabilities: EUR " + euros(sellerLiability),
    "Commercial net: EUR " + euros(commercialNet),
    "",
    "SdI live submit: " + sdiSubmit + " (honest — no fake acceptance)",
    "Owner-test receipts are separated from sales tax invoices.",
    "Duplicates are retained as exception + reversing adjusting entries (never deleted).",
    "",
    "--- Duplicate / adjusting audit (period) ---"
  ];
  const auditRows = Array.isArray(snap.period_entries) ? snap.period_entries : [];
  let auditShown = 0;
  auditRows.forEach(function (e) {
    const cls = String(e.entry_class || "");
    if (
      cls !== "adjusting_reversal" &&
      cls !== "duplicate_exception_retained" &&
      !(e.metadata && (e.metadata.adjusting_entry || e.metadata.accounting_duplicate_superseded))
    ) {
      return;
    }
    auditShown += 1;
    const amt =
      e.amount_cents != null
        ? euros(e.amount_cents)
        : e.amount_basis === "unknown_missing"
          ? "UNKNOWN"
          : euros(e.eur_amount_cents || e.original_amount_cents || 0);
    lines.push(
      String(e.entry_ref || "") +
        " | " +
        (cls || "audit") +
        " | " +
        String(e.reconciliation_status || "") +
        " | EUR " +
        amt +
        " | link=" +
        String(e.linked_entry_ref || (e.metadata && e.metadata.canonical_entry_ref) || "") +
        " | " +
        String(e.memo || "").slice(0, 80)
    );
  });
  if (!auditShown) {
    lines.push("(none in selected period)");
  }
  lines.push("");
  lines.push("Recent documents:");
  docs.slice(0, 40).forEach(function (d) {
    const role =
      (d.metadata && d.metadata.accounting_role) ||
      d.accounting_role ||
      (String(d.document_kind) === "tax_invoice" ? "sales_invoice" : "receipt");
    const docAmt =
      d.amount_cents != null && d.amount_cents !== ""
        ? euros(d.amount_cents)
        : "UNKNOWN_SEE_LEDGER";
    lines.push(
      String(d.document_number) +
        " | " +
        String(d.document_kind) +
        " | " +
        role +
        " | " +
        String(d.issue_date) +
        " | EUR " +
        docAmt +
        " | SdI=" +
        String(d.sdi_status || "not_applicable") +
        " | " +
        String(d.payment_reference || "")
    );
  });
  lines.push("");
  lines.push("Stripe and Stellar are reconciled in separate source_system ledgers.");
  lines.push("HAS-59 Ads Italy BASIC charge+refund is owner-test, not commercial income.");
  return wrapPdf(buildContentStream(lines));
}

module.exports = {
  buildReceiptPdf,
  buildOwnerReportPdf,
  buildContentStream,
  wrapPdf,
  euros,
  pickCents
};
