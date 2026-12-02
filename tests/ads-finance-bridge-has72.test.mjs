import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const require = createRequire(import.meta.url);
const bridge = require("../lib/havkar-ads-finance-bridge.cjs");
const billing = require("../lib/havkar-ads-billing.cjs");
const launch = require("../lib/havkar-ads-commercial-launch.cjs");

const PRICE_ENV = {
  STRIPE_ADS_PRICE_BASIC: "price_1UhYTLECWiUpELSPlu5DeT0t",
  STRIPE_ADS_PRICE_STANDARD: "price_1UhYTLECWiUpELSPsOxRVzoJ",
  STRIPE_ADS_PRICE_PROFESSIONAL: "price_1UhYTMECWiUpELSPxrRtWExC",
  STRIPE_ADS_PRICE_PREMIUM: "price_1UhYTMECWiUpELSPuc3NaxCZ",
  STRIPE_ADS_PRICE_MULTI_COUNTRY: "price_1UhYTMECWiUpELSPt1gMF1xi",
  STRIPE_ADS_PRICE_GLOBAL: "price_1UhYTNECWiUpELSPCqKZhx9T",
  STRIPE_SECRET_KEY: "sk_live_dummy_for_gates",
  HAVKAR_ADS_SALES_ENABLED: "true",
  HAVKAR_ADS_CHECKOUT_ENABLED: "true",
  HAVKAR_ADS_BILLING_ENABLED: "true",
  HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
  HAVKAR_ADS_AUTOMATIC_TAX: "false"
};

test("HAS-72 bridge posts ledger+receipt and honestly blocks FatturaPA without RF19 confirm", async () => {
  const docs = [];
  const journals = [];
  const store = {
    async postFinanceJournal(built) {
      journals.push(built);
      return {
        ok: true,
        posted: true,
        entry_id: "je-test-1",
        amount_cents: 499
      };
    },
    async nextFinanceDocumentSequence(kind) {
      return docs.filter((d) => d.document_kind === kind).length + 1;
    },
    async insertFinanceDocument(doc) {
      docs.push(doc);
      return { ok: true };
    }
  };

  const session = {
    id: "cs_test_has72",
    amount_total: 499,
    currency: "eur",
    payment_status: "paid",
    invoice: null,
    customer_details: {
      email: "buyer@example.com",
      address: { country: "IT" }
    },
    metadata: {
      havkar_flow: "ads_package",
      package_id: "basic",
      duration_days: "7",
      customer_country: "IT",
      customer_type: "b2c",
      ads_payment_intent_id: "42",
      ad_id: "101"
    }
  };
  const event = {
    id: "evt_test_has72",
    type: "checkout.session.completed",
    livemode: true,
    created: Math.floor(Date.now() / 1000),
    data: { object: session }
  };

  const outcome = await bridge.postAdsPackageFinanceBridge({
    store,
    event,
    session,
    adsOutcome: { ok: true, published: true, ad_id: 101, charge_applied: true },
    financeGates: {
      tax_invoicing_enabled: false,
      sdi_enabled: false,
      accountant_approved_at: null,
      partita_iva_published: "04086440791",
      regime_fiscale_confirmed: false,
      natura_policy_confirmed: false,
      bollo_policy_confirmed: false
    }
  });

  assert.equal(outcome.ok, true);
  assert.equal(outcome.ledger.posted, true);
  assert.equal(outcome.payment_receipt.ok, true);
  assert.equal(outcome.payment_receipt.not_a_tax_invoice, true);
  assert.equal(outcome.fatturapa.sdi_accepted, false);
  assert.equal(outcome.fatturapa.blocked, true);
  assert.ok(
    outcome.fatturapa.blockers.includes("regime_fiscale_unconfirmed_rf19_not_embedded")
  );
  assert.equal(outcome.sdi.accepted, false);
  assert.equal(outcome.sdi.ade_portale.cost_eur, 0);
  assert.equal(journals.length, 1);
  assert.ok(docs.some((d) => d.document_kind === "payment_receipt"));
  assert.ok(
    docs.some(
      (d) =>
        d.document_kind === "tax_invoice" &&
        (d.status === "blocked_pending_legal_preconditions" ||
          d.status === "blocked_pending_accountant") &&
        d.metadata &&
        d.metadata.sdi_accepted === false
    )
  );
});

test("HAS-72 armed gates report partial IT/EU B2B commercial arm", () => {
  const prereq = billing.ownerPrerequisites(PRICE_ENV);
  assert.equal(prereq.ready_for_owner_arm, true);
  assert.equal(
    prereq.checkout_arm_decision,
    "PARTIAL_IT_EU_B2B_EU_B2C_THRESHOLD_US_ARMED"
  );
  assert.equal(prereq.commercial_checkout_armed, true);
  assert.equal(prereq.tax_invoice_sdi_armed, false);
  assert.equal(prereq.safe_commercial_launch, true);
  assert.equal(prereq.has72.fake_sdi_forbidden, true);

  const report = launch.adsCommercialLaunchReadiness(PRICE_ENV);
  assert.equal(
    report.checkout_arm_decision,
    "PARTIAL_IT_EU_B2B_EU_B2C_THRESHOLD_US_ARMED"
  );
  assert.equal(report.public_payment.armed, true);
  assert.equal(report.tax_invoice.italian_sdi_einvoice, false);
  assert.equal(report.tax_invoice.eu_b2c, "ARMED_ORIGIN_THRESHOLD");
  assert.equal(report.tax_invoice.non_eu, "US_ONLY");
});

test("HAS-72 webhook + migration wire bridge without arming SdI", () => {
  const webhook = fs.readFileSync(path.join(root, "api/stripe-webhook.js"), "utf8");
  assert.match(webhook, /postAdsPackageFinanceBridge/);
  assert.match(webhook, /havkar-ads-finance-bridge/);

  const migration = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261202020000_has72_ads_partial_commercial_arm.sql"
    ),
    "utf8"
  );
  assert.match(migration, /checkout_enabled = true/);
  assert.match(migration, /ads_public_checkout/);
  assert.match(migration, /tax_invoicing_enabled = false/);
  assert.match(migration, /sdi_enabled = false/);
  assert.match(migration, /regime_fiscale_confirmed = false/);
  assert.match(migration, /sdi_live_submit/);
});
