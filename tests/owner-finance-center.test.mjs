import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import {
  classifyRevenueStream,
  buildEntryFromStripeEvent,
  buildHas59BackfillEntries,
  buildCorrectionEntry,
  assertBalanced
} from "../lib/havkar-finance-ledger.cjs";
import {
  classifyTransactionTax,
  featureTaxHonestyFlags
} from "../lib/havkar-finance-tax-engine.cjs";
import {
  formatOnlyCheck,
  assertNeverLabelFormatAsLive
} from "../lib/havkar-finance-vies.cjs";
import {
  evaluateSdiPath,
  buildFatturaPaXmlDraft
} from "../lib/havkar-finance-einvoice.cjs";
import {
  periodBounds,
  streamLivePaymentTruth,
  DEFAULT_FEATURES,
  FINANCE_SECTIONS,
  INVOICE_STATUSES,
  buildAccountantPackFiles,
  buildAccountingSnapshot,
  buildCopySummaryText,
  buildExcelSpreadsheetMl,
  partitionSectionRows,
  isOwnerTestOrVerifyEntry
} from "../lib/havkar-owner-finance-center.cjs";
import {
  shouldApplyBollo,
  validateFatturaPaXml,
  BOLLO_THRESHOLD_CENTS
} from "../lib/havkar-finance-einvoice.cjs";
import { buildOwnerReportPdf } from "../lib/havkar-finance-pdf.cjs";
import { extractPdfText } from "./helpers/extract-pdf-text.mjs";
import { buildZipBuffer } from "../lib/havkar-finance-zip.cjs";

process.env.HAVKAR_OWNER_PERSONAL_EMAIL = "owner-personal-fixture@havkar.test";
const require = createRequire(import.meta.url);
const { isOwnerIdentity } = require("../lib/owner-eur1-checkout.cjs");

const root = process.cwd();

// --- Stream classification across modules ---
assert.equal(classifyRevenueStream({ havkar_flow: "ads_package" }).revenue_stream, "ads");
assert.equal(classifyRevenueStream({ havkar_flow: "ads_package" }).revenue_account_code, "4400");
assert.equal(classifyRevenueStream({ havkar_flow: "jobs" }).revenue_stream, "jobs");
assert.equal(classifyRevenueStream({ havkar_flow: "services" }).revenue_stream, "services");
assert.equal(classifyRevenueStream({ havkar_flow: "marketplace" }).kind_hint, "marketplace_split");
assert.equal(classifyRevenueStream({ havkar_flow: "delivery" }).revenue_stream, "delivery");
assert.equal(classifyRevenueStream({ havkar_flow: "health" }).revenue_stream, "health");
assert.equal(classifyRevenueStream({ havkar_flow: "ai_subscription" }).revenue_stream, "ai_subscriptions");

const adsEvent = {
  id: "evt_ads_test",
  type: "checkout.session.completed",
  livemode: true,
  created: Math.floor(Date.now() / 1000),
  data: {
    object: {
      id: "cs_test_ads",
      amount_total: 499,
      currency: "eur",
      payment_status: "paid",
      metadata: { havkar_flow: "ads_package", ads_live_verify: "true" }
    }
  }
};
const adsBuilt = buildEntryFromStripeEvent(adsEvent);
assert.equal(adsBuilt.ok, true);
assert.equal(adsBuilt.entry.revenue_stream, "ads");
assert.equal(adsBuilt.entry.currency, "EUR");

const failEvent = {
  id: "evt_fail",
  type: "payment_intent.payment_failed",
  livemode: true,
  created: Math.floor(Date.now() / 1000),
  data: { object: { id: "pi_fail", metadata: { havkar_flow: "hotels" } } }
};
const failBuilt = buildEntryFromStripeEvent(failEvent);
assert.equal(failBuilt.skipped, true);
assert.match(String(failBuilt.reason || ""), /payment_fail/);

// --- HAS-59 backfill: gross + fee + full refund, NOT net €4.99 income ---
const has59 = buildHas59BackfillEntries({
  amount_cents: 499,
  stripe_fee_cents: 32,
  payment_intent: "pi_3UhmkFECWiUpELSP0WgC9OGf",
  refund: "re_3UhmkFECWiUpELSP01doMl7g"
});
assert.equal(has59.ok, true);
assert.equal(has59.payment.ok, true);
assert.equal(has59.refund.ok, true);
assertBalanced(has59.payment.lines);
assertBalanced(has59.refund.lines);
const payRevenue = has59.payment.lines.find((l) => l.account_code === "4400");
const feeLine = has59.payment.lines.find((l) => l.account_code === "5000");
assert.equal(payRevenue.credit_cents, 499);
assert.equal(feeLine.debit_cents, 32);
assert.equal(has59.refund.entry.event_kind, "refund");
assert.equal(has59.payment.entry.revenue_stream, "ads");

const corr = buildCorrectionEntry({
  entry_ref: "JE-CORR-TEST",
  amount_cents: 100,
  memo: "test correction",
  corrects_entry_id: 1
});
assert.equal(corr.ok, true);
assert.equal(corr.entry.event_kind, "correction");
assertBalanced(corr.lines);

// --- Tax engine honesty ---
const honesty = featureTaxHonestyFlags();
assert.equal(honesty.invents_vat_lines, false);
assert.equal(honesty.invents_partita_iva, false);
assert.equal(honesty.ten_k_only_when_legally_applicable, true);

const domestic = classifyTransactionTax({
  customer_country: "IT",
  customer_type: "b2c",
  revenue_stream: "ads"
});
assert.equal(domestic.classification, "exempt_forfettario_domestic");
assert.equal(domestic.ok, true);

const euB2cAds = classifyTransactionTax({
  customer_country: "DE",
  customer_type: "b2c",
  revenue_stream: "ads"
});
/* HAS-73: under proven €10k origin threshold → origin forfettario (not OSS block). */
assert.equal(euB2cAds.classification, "eu_b2c_origin_under_10k_forfettario");
assert.equal(euB2cAds.ten_k_threshold_applicable, true);

const unclear = classifyTransactionTax({
  customer_country: "",
  customer_type: "b2c",
  revenue_stream: "ads"
});
assert.equal(unclear.classification, "BLOCKED_FOR_TAX_REVIEW");

// --- VIES format vs live ---
const vies = formatOnlyCheck("DE123456789", "DE");
assert.equal(vies.check_mode, "format_only");
assert.equal(vies.vies_live_claimed, false);
assert.equal(vies.label, "FORMAT_ONLY_NOT_VIES");
assert.equal(assertNeverLabelFormatAsLive(vies), true);
assert.equal(
  assertNeverLabelFormatAsLive({
    check_mode: "format_only",
    vies_live_claimed: true,
    label: "FORMAT_ONLY_NOT_VIES"
  }),
  false
);

// --- SdI path: no fake submit ---
const sdi = evaluateSdiPath({
  tax_invoicing_enabled: false,
  sdi_enabled: false,
  partita_iva_published: null
});
assert.equal(sdi.sdi_live_submit_available, false);
assert.equal(sdi.fakes_submit, false);
assert.equal(sdi.fakes_accept, false);

const xmlBlocked = buildFatturaPaXmlDraft(
  { document_number: "FT-2026-000001", amount_cents: 499, currency: "EUR", issue_date: "2026-12-01" },
  { tax_invoicing_enabled: false, partita_iva_published: "" }
);
assert.equal(xmlBlocked.ok, false);
assert.equal(xmlBlocked.xml, null);

assert.equal(shouldApplyBollo(499, { classification: "exempt_forfettario_domestic", bollo_policy_confirmed: true }), false);
assert.equal(
  shouldApplyBollo(BOLLO_THRESHOLD_CENTS + 1, {
    classification: "exempt_forfettario_domestic",
    bollo_policy_confirmed: true
  }),
  true
);
assert.equal(
  shouldApplyBollo(BOLLO_THRESHOLD_CENTS + 1, {
    classification: "exempt_forfettario_domestic"
  }),
  false
);
assert.equal(shouldApplyBollo(BOLLO_THRESHOLD_CENTS + 1, {}), false);
assert.equal(shouldApplyBollo(BOLLO_THRESHOLD_CENTS + 1, { aliquota_iva: 0 }), false);

const xmlUnconfirmedRegime = buildFatturaPaXmlDraft(
  {
    document_number: "FT-2026-000098",
    amount_cents: 8000,
    currency: "EUR",
    issue_date: "2026-12-01"
  },
  {
    tax_invoicing_enabled: true,
    sdi_enabled: false,
    accountant_approved_at: "2026-12-01",
    partita_iva_published: "12345678901"
  },
  { classification: "exempt_forfettario_domestic", natura_candidates: ["N2.2"] }
);
assert.equal(xmlUnconfirmedRegime.ok, false);
assert.equal(xmlUnconfirmedRegime.error, "regime_fiscale_unconfirmed");

const xmlOk = buildFatturaPaXmlDraft(
  {
    document_number: "FT-2026-000099",
    document_kind: "tax_invoice",
    amount_cents: 8000,
    currency: "EUR",
    issue_date: "2026-12-01",
    customer_email: "cliente@example.com",
    customer_name: "Cliente Demo",
    line_items: [{ description: "HAVKAR Ads package", amount_cents: 8000 }]
  },
  {
    tax_invoicing_enabled: true,
    sdi_enabled: false,
    accountant_approved_at: "2026-12-01",
    partita_iva_published: "12345678901",
    regime_fiscale_confirmed: true,
    natura_policy_confirmed: true,
    bollo_policy_confirmed: true
  },
  {
    classification: "exempt_forfettario_domestic",
    regime_fiscale: "RF19",
    regime_fiscale_confirmed: true,
    natura_code: "N2.2",
    bollo_policy_confirmed: true
  }
);
assert.equal(xmlOk.ok, true);
assert.ok(xmlOk.xml);
assert.match(xmlOk.xml, /CessionarioCommittente/);
assert.match(xmlOk.xml, /DatiBollo/);
assert.match(xmlOk.xml, /BolloVirtuale/);
assert.match(xmlOk.xml, /<Natura>N2\.2<\/Natura>/);
assert.match(xmlOk.xml, /<TipoDocumento>TD01<\/TipoDocumento>/);
assert.equal(xmlOk.submitted, false);
assert.equal(xmlOk.accepted, false);
assert.equal(validateFatturaPaXml(xmlOk.xml).ok, true);
assert.equal(validateFatturaPaXml(xmlOk.xml).sdi_accepted, false);

// --- Features / periods / invoice statuses ---
assert.equal(DEFAULT_FEATURES.dashboard.enabled, true);
assert.equal(DEFAULT_FEATURES.sdi_live_submit.enabled, false);
assert.equal(DEFAULT_FEATURES.ads_public_checkout.enabled, true);
assert.equal(DEFAULT_FEATURES.auto_email_accountant.enabled, false);
assert.ok(INVOICE_STATUSES.includes("DRAFT"));
assert.ok(INVOICE_STATUSES.includes("CANCELLED_OR_CORRECTED"));

const bounds = periodBounds("week");
assert.ok(bounds.from);
assert.ok(bounds.to);

const truth = streamLivePaymentTruth({
  HAVKAR_ADS_SALES_ENABLED: "false",
  HAVKAR_ADS_CHECKOUT_ENABLED: "false"
});
assert.equal(truth.ads.public_checkout, false);
assert.equal(truth.ads.fake_revenue_allowed, false);
assert.equal(truth.hotels.live_payments_observed, false);

// --- Owner-test classification (HAS-59 must not be commercial) ---
assert.equal(
  isOwnerTestOrVerifyEntry({
    entry_ref: "JE-HAS59-PAY-pi_x",
    memo: "HAS-59 Ads Italy BASIC live verify payment",
    metadata: { ads_live_verify: true, has59_backfill: true }
  }),
  true
);
assert.equal(
  isOwnerTestOrVerifyEntry({
    memo: "Owner EUR micro-test / platform verification payment",
    metadata: {}
  }),
  true
);
assert.equal(
  isOwnerTestOrVerifyEntry({
    memo: "Stellar marketplace settlement",
    revenue_stream: "stellar",
    metadata: {}
  }),
  false
);

const snap = buildAccountingSnapshot({
  entries: [
    {
      id: 1,
      entry_ref: "JE-HAS59-PAY",
      memo: "HAS-59 Ads Italy BASIC live verify payment",
      metadata: { ads_live_verify: true },
      revenue_stream: "ads",
      reconciliation_status: "matched"
    },
    {
      id: 2,
      entry_ref: "JE-commercial",
      memo: "Stellar marketplace settlement",
      metadata: {},
      revenue_stream: "stellar",
      reconciliation_status: "matched"
    }
  ],
  lines: [
    { entry_id: 1, account_code: "4400", debit_cents: 0, credit_cents: 499 },
    { entry_id: 1, account_code: "5000", debit_cents: 32, credit_cents: 0 },
    { entry_id: 1, account_code: "1000", debit_cents: 467, credit_cents: 0 },
    { entry_id: 2, account_code: "4300", debit_cents: 0, credit_cents: 105 },
    { entry_id: 2, account_code: "1000", debit_cents: 105, credit_cents: 0 }
  ],
  accounts: [
    { code: "4400", account_type: "revenue", is_havkar_owned: true },
    { code: "4300", account_type: "revenue", is_havkar_owned: true },
    { code: "5000", account_type: "expense", is_havkar_owned: true },
    { code: "1000", account_type: "asset", is_havkar_owned: true }
  ],
  documents: [],
  period: { from: "2026-11-01", to: "2026-12-01", period: "month" },
  sdi_path: { sdi_live_submit_available: false }
});
assert.equal(snap.ledger_revenue_credits_cents, 604);
assert.equal(snap.owner_test_revenue_cents, 499);
assert.equal(snap.commercial_revenue_cents, 105);
assert.equal(snap.processor_fees_cents, 32);
assert.equal(snap.sdi_live_submit, false);
assert.equal(snap.revenue_credit_cents, 105);

const pdfBuf = buildOwnerReportPdf(snap, []);
assert.ok(Buffer.isBuffer(pdfBuf));
const pdfText = extractPdfText(pdfBuf);
assert.match(pdfText, /Ricavi commerciali/);
assert.match(pdfText, /1\.05/);
assert.match(pdfText, /4\.99/);
assert.match(pdfText, /Invio vivo SdI: SPENTO/);
assert.doesNotMatch(pdfText, /Revenue credits \(cents\): 0/);

const packLinesById = {
  "1": [
    { entry_id: 1, account_code: "4400", debit_cents: 0, credit_cents: 499 },
    { entry_id: 1, account_code: "5000", debit_cents: 32, credit_cents: 0 },
    { entry_id: 1, account_code: "1000", debit_cents: 467, credit_cents: 0 }
  ],
  "2": [
    { entry_id: 2, account_code: "4300", debit_cents: 0, credit_cents: 105 },
    { entry_id: 2, account_code: "1000", debit_cents: 105, credit_cents: 0 }
  ],
  "6": [
    { entry_id: 6, account_code: "4300", debit_cents: 0, credit_cents: 102 },
    { entry_id: 6, account_code: "1000", debit_cents: 102, credit_cents: 0 }
  ],
  "15": [
    { entry_id: 15, account_code: "4300", debit_cents: 102, credit_cents: 0 },
    { entry_id: 15, account_code: "1000", debit_cents: 0, credit_cents: 102 }
  ]
};
const pack = buildAccountantPackFiles(
  {
    accounting: snap,
    snapshot_fingerprint: snap.snapshot_fingerprint,
    lines_by_entry_id: packLinesById,
    nets: {
      havkar_revenue_credits_cents: snap.ledger_revenue_credits_cents,
      commercial_revenue_cents: snap.commercial_revenue_cents,
      owner_test_revenue_cents: snap.owner_test_revenue_cents,
      expenses_debits_cents: snap.expenses_debits_cents,
      processor_fees_cents: snap.processor_fees_cents,
      refunds_cents: snap.refunds_cents,
      commercial_net_cents: snap.commercial_net_cents,
      net_cents: snap.commercial_net_cents
    },
    comparison: { current_entry_count: 2 },
    by_stream: snap.by_stream,
    documents_summary: snap.documents,
    period_entries: [
      {
        id: 1,
        entry_ref: "JE-HAS59-PAY",
        memo: "HAS-59",
        event_kind: "payment_success",
        metadata: { ads_live_verify: true },
        eur_amount_cents: 499,
        reconciliation_status: "matched"
      },
      {
        id: 2,
        entry_ref: "JE-stellar",
        memo: "Stellar marketplace settlement",
        event_kind: "payment_success",
        metadata: { stellar_tx_hash: "ab".repeat(32) },
        eur_amount_cents: null,
        original_amount_cents: null,
        reconciliation_status: "matched",
        source_system: "stellar_mainnet"
      },
      {
        id: 6,
        entry_ref: "JE-dup-pi",
        memo: "Owner EUR micro-test PaymentIntent",
        event_kind: "payment_success",
        metadata: { accounting_duplicate_superseded: true },
        reconciliation_status: "exception",
        eur_amount_cents: null
      },
      {
        id: 15,
        entry_ref: "JE-HAS64-REV-dup",
        memo: "HAS-64 reverse duplicate",
        event_kind: "correction",
        metadata: {
          adjusting_entry: true,
          reverses_duplicate: true,
          reversed_entry_ref: "JE-dup-pi"
        },
        reconciliation_status: "matched",
        eur_amount_cents: 102
      }
    ],
    recent_refunds: [],
    sdi_path: { sdi_live_submit_available: false }
  },
  []
);
assert.equal(pack.ok, true);
assert.equal(pack.auto_send, false);
assert.equal(pack.snapshot_fingerprint, snap.snapshot_fingerprint);
assert.ok(pack.files["documents.csv"]);
assert.ok(pack.files["owner-report.pdf"]);
assert.ok(pack.files["transactions.csv"]);
assert.ok(pack.files["refunds.csv"]);
assert.ok(pack.files["adjustments-audit.csv"]);
assert.ok(pack.files["financial-summary.json"]);
assert.ok(Buffer.isBuffer(pack.zip));
assert.equal(pack.zip[0], 0x50);
assert.equal(pack.zip[1], 0x4b);
const summaryJson = JSON.parse(pack.files["financial-summary.json"]);
assert.equal(summaryJson.ledger_revenue_credits_cents, snap.ledger_revenue_credits_cents);
assert.equal(summaryJson.commercial_revenue_cents, snap.commercial_revenue_cents);
assert.equal(summaryJson.snapshot_fingerprint, snap.snapshot_fingerprint);
assert.match(pack.files["transactions.csv"], /journal_revenue_net|eur_amount_cents/);
assert.match(pack.files["transactions.csv"], /duplicate_exception_retained/);
assert.match(pack.files["transactions.csv"], /adjusting_reversal/);
assert.doesNotMatch(pack.files["transactions.csv"], /,amount_UNKNOWN,/);
assert.match(pack.files["adjustments-audit.csv"], /JE-HAS64-REV-dup/);
assert.match(pack.files["adjustments-audit.csv"], /JE-dup-pi/);
const packPdfText = extractPdfText(Buffer.from(pack.files["owner-report.pdf"]));
assert.match(packPdfText, /1\.05/);
assert.match(packPdfText, /4\.99/);
assert.match(packPdfText, /Impronta snapshot/);
assert.match(packPdfText, /Storni di rettifica/);

const missingSnapPack = buildAccountantPackFiles({ nets: {} }, []);
assert.equal(missingSnapPack.ok, false);

const zipSmoke = buildZipBuffer({
  "a.txt": "hello",
  "b.csv": "x,y\n1,2\n"
});
assert.equal(zipSmoke[0], 0x50);
assert.equal(zipSmoke[1], 0x4b);

// --- HAS-66 helpers ---
assert.ok(FINANCE_SECTIONS.includes("dashboard"));
assert.ok(FINANCE_SECTIONS.includes("accountant"));
assert.ok(FINANCE_SECTIONS.includes("reconciliation"));
assert.equal(DEFAULT_FEATURES.fatturapa_xml_draft.enabled, true);
assert.equal(DEFAULT_FEATURES.sdi_live_submit.enabled, false);
assert.equal(DEFAULT_FEATURES.accountant_portal.enabled, false);

const copyText = buildCopySummaryText({
  period: { period: "month", from: "2026-11-01", to: "2026-12-01" },
  snapshot_fingerprint: "abc123",
  nets: {
    havkar_revenue_credits_cents: 1106,
    commercial_revenue_cents: 205,
    owner_test_revenue_cents: 901
  },
  reconciliation: { matched_count: 12, unreconciled_count: 0, duplicate_exception_count: 2 }
});
assert.match(copyText, /Fingerprint: abc123/);
assert.match(copyText, /€11\.06/);
assert.match(copyText, /Giovanni/);

const xls = buildExcelSpreadsheetMl({
  snapshot_fingerprint: "abc123",
  nets: { havkar_revenue_credits_cents: 1106, commercial_revenue_cents: 205 },
  period_entries: [
    {
      entry_ref: "JE-1",
      entry_class: "canonical",
      reconciliation_status: "matched",
      occurred_at: "2026-12-01",
      amount_cents: 100,
      revenue_stream: "events",
      event_kind: "payment_success",
      source_system: "stripe_live",
      memo: "Events"
    }
  ]
});
assert.equal(xls.ok, true);
assert.ok(Buffer.isBuffer(xls.body));
assert.match(xls.body.toString("utf8"), /Workbook/);
assert.match(xls.body.toString("utf8"), /abc123/);
assert.match(xls.body.toString("utf8"), /JE-1/);

const parts = partitionSectionRows(
  [
    { event_kind: "payment_success", is_havkar_revenue: true, memo: "pay" },
    { event_kind: "refund", memo: "refund" },
    { event_kind: "settlement", source_system: "stellar_mainnet", memo: "xlm" },
    { event_kind: "processor_fee", memo: "fee", processor_fee_cents: 32 }
  ],
  [{ id: 1, document_number: "RC-1" }],
  { unreconciled_count: 0 }
);
assert.equal(parts.revenues.length, 1);
assert.equal(parts.refunds.length, 1);
assert.equal(parts.settlements.length, 1);
assert.equal(parts.fees.length, 1);

assert.equal(
  isOwnerIdentity({ email: "owner-personal-fixture@havkar.test" }),
  true
);
assert.equal(
  isOwnerIdentity({
    email: "staff@example.com",
    app_metadata: { role: "owner" }
  }),
  false
);

// --- Repo wiring ---
const page = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
assert.match(page, /owner_finance_dashboard/);
assert.match(page, /has59_secure_backfill/);
assert.match(page, /مرکز مالی و فاکتورها/);
assert.match(page, /havkar-accountant-pack\.zip/);
assert.match(page, /commercial_revenue_cents/);
assert.match(page, /تهیه گزارش حسابدار/);
assert.match(page, /panel-accountant/);
assert.match(page, /export_excel/);
assert.match(page, /giovanni_pack/);
assert.match(page, /max-width:100%/);
assert.match(page, /giovanniBtnStatus/);
assert.match(page, /giovanniPdfBtnStatus/);
assert.match(page, /giovanniCopyBtnStatus/);
assert.match(page, /giovanniJsonBtnStatus/);
assert.match(page, /receiptLang/);
assert.match(page, /function downloadUrlFor\(action, extra\) \{[\s\S]*params\[key\] != null && params\[key\] !== ""[\s\S]*qs\.set\(key, params\[key\]\)/);
assert.match(page, /function applyFinancePlaceholders\(/);
assert.match(page, /function refreshBtnStatuses\(/);
assert.match(page, /uiT\("auto_send"/);
assert.match(page, /ynText\(autoSend\)/);
assert.doesNotMatch(page, /new URLSearchParams\(Object\.assign\(\{ action: action \}, filterParams\(\)/);
assert.doesNotMatch(page, /havkar-accountant-pack\.json/);

const profile = fs.readFileSync(path.join(root, "profile.html"), "utf8");
assert.match(profile, /profileOwnerFinance/);
assert.match(profile, /owner-finance\.html/);

const admin = fs.readFileSync(path.join(root, "admin.html"), "utf8");
assert.match(admin, /owner-finance\.html/);

const api = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");
assert.match(api, /owner_finance_dashboard/);
assert.match(api, /has59_secure_backfill/);
assert.match(api, /accountant_pack/);
assert.match(api, /giovanni_pack/);
assert.match(api, /export_excel/);
assert.match(api, /copy_summary/);
assert.match(api, /application\/zip/);
assert.match(api, /havkar-accountant-pack\.zip/);
assert.match(api, /einvoice_xml_draft/);
assert.match(api, /einvoice_xml_test_export/);
assert.match(api, /einvoice_draft_view/);
assert.match(api, /einvoice_submission_status/);
assert.match(api, /has129_einvoice_ui/);
assert.match(api, /legal_invoicing_readiness/);
assert.match(api, /vies_check/);
assert.match(api, /isOwnerIdentity\(user\) === true/);
assert.doesNotMatch(api, /SUPABASE_ANON_KEY/);
assert.doesNotMatch(api, /owner-report\.pdf_base64/);

const ownerPageHas129 = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
assert.match(ownerPageHas129, /LEGAL ISSUANCE DISABLED/);
assert.match(ownerPageHas129, /has129Btn/);
assert.match(ownerPageHas129, /einvoice_xml_test_export/);

const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261201180000_owner_finance_center.sql"),
  "utf8"
);
assert.match(migration, /havkar_finance_tax_classifications/);
assert.match(migration, /havkar_finance_vies_checks/);
assert.match(migration, /BLOCKED_FOR_TAX_REVIEW/);
assert.match(migration, /havkar_finance_forbid_journal_mutation/);
assert.match(migration, /sdi_live_submit/);
assert.match(migration, /ads_public_checkout/);
assert.doesNotMatch(migration, /tax_invoicing_enabled = true/);
assert.doesNotMatch(migration, /sdi_enabled = true/);

const has91Migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261202010000_has91_visura_aa9_legal_sync.sql"),
  "utf8"
);
assert.match(has91Migration, /aa9_12_option/);
assert.match(has91Migration, /regime_forfettario/);
assert.match(has91Migration, /tax_invoicing_enabled = false/);
assert.match(has91Migration, /regime_fiscale_confirmed = false/);
assert.match(has91Migration, /natura_policy_confirmed = false/);
assert.match(has91Migration, /bollo_policy_confirmed = false/);
assert.doesNotMatch(has91Migration, /tax_invoicing_enabled = true/);
assert.doesNotMatch(has91Migration, /regime_fiscale_confirmed = true/);
assert.doesNotMatch(has91Migration, /sdi_enabled = true/);

const adsEnvProbe = fs.readFileSync(
  path.join(root, "lib/havkar-owner-finance-center.cjs"),
  "utf8"
);
assert.match(adsEnvProbe, /ads_public_checkout_off/);
assert.match(adsEnvProbe, /no_new_charge/);

console.log("OWNER_FINANCE_CENTER_TEST_OK");
