import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { handleAdsBillingAction } = require("../lib/ads-billing-api.cjs");
const billing = require("../lib/havkar-ads-billing.cjs");
const { normalizeAdsInvoiceRouting } = require("../lib/havkar-has129-einvoice-ui.cjs");

const ENV = {
  HAVKAR_ADS_SALES_ENABLED: "true",
  HAVKAR_ADS_CHECKOUT_ENABLED: "true",
  HAVKAR_ADS_BILLING_ENABLED: "true",
  HAVKAR_ADS_AUTO_RENEW_ENABLED: "false",
  HAVKAR_ADS_AUTOMATIC_TAX: "false",
  STRIPE_ADS_PRICE_BASIC: "price_test_basic",
  STRIPE_SECRET_KEY: "sk_test_fake_never_sent"
};

const IT_BUSINESS = {
  customer_country: "IT",
  customer_type: "b2b",
  company_name: "Esempio SRL",
  vat_id: "IT12345678901"
};
const DE_BUSINESS = {
  customer_country: "DE",
  customer_type: "b2b",
  company_name: "Beispiel GmbH",
  vat_id: "DE123456789"
};
const US_BUSINESS = {
  customer_country: "US",
  customer_type: "b2b",
  company_name: "Example LLC"
};

function fakeSupabase() {
  const writes = [];
  const rows = {
    ads: { id: 7, user_id: "user-1", listing_surface: "advertising", status: "pending", financial_phase: "tariff" },
    ad_package_payments: { id: 99, status: "created", ad_id: 7, duration_days: 7, user_id: "user-1" }
  };
  return {
    writes,
    from(table) {
      let list = false;
      const query = {
        select: () => query,
        eq: () => query,
        neq: () => query,
        order: () => query,
        in: () => {
          list = true;
          return query;
        },
        limit: () => query,
        insert(values) {
          writes.push({ table, op: "insert", values });
          return query;
        },
        update(values) {
          writes.push({ table, op: "update", values });
          return query;
        },
        single: async () => ({ data: rows[table], error: null }),
        maybeSingle: async () => ({ data: rows[table], error: null }),
        then(resolve) {
          resolve({ data: list ? [] : null, error: null });
        }
      };
      return query;
    }
  };
}

/** Runs the real checkout handler. Stripe is a local fake: nothing leaves the process. */
async function checkout(fields) {
  const sessions = [];
  const supabase = fakeSupabase();
  const res = {
    setHeader() {},
    end(text) {
      this.body = JSON.parse(text);
    }
  };
  await handleAdsBillingAction({
    action: "ads_package_checkout",
    req: { headers: {} },
    res,
    body: { package_id: "basic", ad_id: 7, ...fields },
    env: ENV,
    authenticateUser: async () => ({ user: { id: "user-1", email: "buyer@example.com" } }),
    getStripe: () => ({
      checkout: {
        sessions: {
          async create(params) {
            sessions.push(params);
            return { id: "cs_test_fake", url: "https://checkout.stripe.com/c/pay/cs_test_fake", mode: "payment" };
          }
        }
      }
    }),
    getSupabaseAdmin: () => supabase,
    publicOrigin: "https://havkar.online"
  });
  return { status: res.statusCode, body: res.body, sessions, writes: supabase.writes };
}

test("Italian business is refused without a recipient code or PEC", async () => {
  for (const country of ["IT", "it", " IT "]) {
    const r = await checkout({ ...IT_BUSINESS, customer_country: country });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, "b2b_requires_codice_destinatario_or_pec");
    assert.equal(r.sessions.length, 0);
    assert.equal(r.writes.length, 0);
  }
});

test("Italian business continues with a valid recipient code or PEC", async () => {
  const code = await checkout({ ...IT_BUSINESS, codice_destinatario: "SUBMPE3" });
  assert.equal(code.status, 200);
  assert.equal(code.sessions[0].metadata.customer_sdi_code, "SUBMPE3");

  const pec = await checkout({ ...IT_BUSINESS, customer_pec: "azienda@pec.example.it" });
  assert.equal(pec.status, 200);
  assert.equal(pec.sessions[0].metadata.customer_pec, "azienda@pec.example.it");

  const bad = await checkout({ ...IT_BUSINESS, codice_destinatario: "SHORT" });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "codice_destinatario_invalid_format");
});

test("EU business with a valid VAT number continues without an Italian code or PEC", async () => {
  const r = await checkout(DE_BUSINESS);
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.charge_created, false);
  const { metadata, tax_id_collection, automatic_tax } = r.sessions[0];
  assert.equal(metadata.customer_country, "DE");
  assert.equal(metadata.vat_id, "DE123456789");
  assert.equal(metadata.company_name, "Beispiel GmbH");
  assert.equal(metadata.customer_sdi_code, "XXXXXXX");
  assert.equal(metadata.tax_status, "DOCUMENTED_EU_B2B_REVERSE_CHARGE");
  assert.equal(tax_id_collection.enabled, true);
  assert.equal(automatic_tax, undefined);
});

test("EU business still needs a valid VAT number and a company name", async () => {
  const cases = [
    [{ vat_id: "" }, "vat_id_required"],
    [{ vat_id: "DE12" }, "vat_id_format_invalid"],
    [{ vat_id: "IT12345678901" }, "vat_country_mismatch"],
    [{ company_name: "" }, "company_name_required_for_b2b"]
  ];
  for (const [change, error] of cases) {
    const r = await checkout({ ...DE_BUSINESS, ...change });
    assert.equal(r.body.ok, false);
    assert.equal(r.body.error, error);
    assert.equal(r.sessions.length, 0);
  }
});

test("US business continues without a VAT number, Italian code or PEC", async () => {
  const r = await checkout(US_BUSINESS);
  assert.equal(r.status, 200);
  const { metadata } = r.sessions[0];
  assert.equal(metadata.customer_country, "US");
  assert.equal(metadata.company_name, "Example LLC");
  assert.equal(metadata.customer_sdi_code, "XXXXXXX");
  assert.equal(metadata.tax_status, "DOCUMENTED_NON_EU_SUPPORTABLE_US");
  assert.equal(metadata.vat_id, undefined);

  const noName = await checkout({ ...US_BUSINESS, company_name: "" });
  assert.equal(noName.body.error, "company_name_required_for_b2b");
  assert.equal(noName.sessions.length, 0);
});

test("Countries that are not sellable stay refused", async () => {
  for (const country of ["GB", "UK", "CH", "IR", "BR"]) {
    const r = await checkout({ ...US_BUSINESS, customer_country: country });
    assert.equal(r.body.ok, false);
    assert.equal(r.body.error, "ADS_PATH_NOT_SELLABLE");
    assert.equal(r.sessions.length, 0);
  }
});

test("Missing or unreadable country keeps the Italian requirement", () => {
  for (const country of ["", undefined, "ITA", "Italy", "1T"]) {
    const r = normalizeAdsInvoiceRouting({ customer_type: "b2b", customer_country: country });
    assert.equal(r.ok, false);
    assert.equal(r.error, "b2b_requires_codice_destinatario_or_pec");
  }
});

test("Private buyers keep their existing routing in every country", () => {
  for (const country of ["IT", "DE", "US"]) {
    const r = normalizeAdsInvoiceRouting({ customer_type: "b2c", customer_country: country });
    assert.equal(r.ok, true);
    assert.equal(r.codice_destinatario, "0000000");
  }
});

test("A foreign business PEC is optional but still validated when sent", () => {
  const good = normalizeAdsInvoiceRouting({
    customer_type: "b2b",
    customer_country: "FR",
    customer_pec: "societe@pec.example.it"
  });
  assert.equal(good.ok, true);
  assert.equal(good.customer_pec, "societe@pec.example.it");
  const bad = normalizeAdsInvoiceRouting({
    customer_type: "b2b",
    customer_country: "FR",
    customer_pec: "not-an-email"
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "customer_pec_invalid_format");
});

test("Paid EU and US business sessions are accepted by the webhook step", async () => {
  for (const buyer of [DE_BUSINESS, US_BUSINESS]) {
    const { sessions } = await checkout(buyer);
    const outcome = await billing.applyVerifiedAdsPackageCheckout({
      supabase: fakeSupabase(),
      event: { livemode: false },
      session: {
        id: "cs_test_fake",
        payment_status: "paid",
        metadata: sessions[0].metadata,
        customer_details: { address: { country: buyer.customer_country } }
      }
    });
    assert.equal(outcome.ok, true);
    assert.equal(outcome.published, true);
  }
});

test("Ad page applies the same rule as the server", () => {
  const html = fs.readFileSync(path.join(root, "ad-view.html"), "utf8");
  const pick = (name) => {
    const start = html.indexOf("  function " + name + "(");
    assert.ok(start > 0, name);
    return html.slice(start, html.indexOf("\n  }\n", start) + 5);
  };
  const context = { window: {} };
  vm.runInNewContext(
    pick("isBusinessOutsideItaly") + pick("validateAdsSdiRoutingClient"),
    context
  );
  const validate = context.validateAdsSdiRoutingClient;
  assert.equal(validate("b2b", "", "", "IT").ok, false);
  assert.equal(validate("b2b", "", "", "").ok, false);
  assert.equal(validate("b2b", "SUBMPE3", "", "IT").codice, "SUBMPE3");
  assert.equal(validate("b2b", "", "", "DE").ok, true);
  assert.equal(validate("b2b", "", "", "US").ok, true);
  assert.equal(validate("b2c", "0000000", "", "US").codice, "0000000");
});
