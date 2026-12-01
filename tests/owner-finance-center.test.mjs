import assert from "node:assert/strict";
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
  INVOICE_STATUSES,
  buildAccountantPackFiles
} from "../lib/havkar-owner-finance-center.cjs";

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
assert.equal(euB2cAds.classification, "oss_required_blocked");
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

// --- Features / periods / invoice statuses ---
assert.equal(DEFAULT_FEATURES.dashboard.enabled, true);
assert.equal(DEFAULT_FEATURES.sdi_live_submit.enabled, false);
assert.equal(DEFAULT_FEATURES.ads_public_checkout.enabled, false);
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

const pack = buildAccountantPackFiles(
  {
    nets: { havkar_revenue_credits_cents: 0, net_cents: 0 },
    comparison: { current_entry_count: 0 },
    by_stream: {},
    documents_summary: { receipts: 0, tax_invoices: 0 }
  },
  []
);
assert.equal(pack.auto_send, false);
assert.ok(pack.files["documents.csv"]);
assert.ok(pack.files["owner-report.pdf"]);

// --- Repo wiring ---
const page = fs.readFileSync(path.join(root, "owner-finance.html"), "utf8");
assert.match(page, /owner_finance_dashboard/);
assert.match(page, /has59_secure_backfill/);
assert.match(page, /مرکز مالی و فاکتورها/);

const profile = fs.readFileSync(path.join(root, "profile.html"), "utf8");
assert.match(profile, /profileOwnerFinance/);
assert.match(profile, /owner-finance\.html/);

const admin = fs.readFileSync(path.join(root, "admin.html"), "utf8");
assert.match(admin, /owner-finance\.html/);

const api = fs.readFileSync(path.join(root, "lib/havkar-finance-api.cjs"), "utf8");
assert.match(api, /owner_finance_dashboard/);
assert.match(api, /has59_secure_backfill/);
assert.match(api, /accountant_pack/);
assert.match(api, /einvoice_xml_draft/);
assert.match(api, /vies_check/);
assert.doesNotMatch(api, /SUPABASE_ANON_KEY/);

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

const adsEnvProbe = fs.readFileSync(
  path.join(root, "lib/havkar-owner-finance-center.cjs"),
  "utf8"
);
assert.match(adsEnvProbe, /ads_public_checkout_off/);
assert.match(adsEnvProbe, /no_new_charge/);

console.log("OWNER_FINANCE_CENTER_TEST_OK");
