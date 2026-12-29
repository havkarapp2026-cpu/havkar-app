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

const VAT_BY_EU_COUNTRY = {
  AT: "ATU12345678", BE: "BE0123456789", BG: "BG123456789", HR: "HR12345678901", CY: "CY12345678Z",
  CZ: "CZ12345678", DK: "DK12345678", EE: "EE123456789", FI: "FI12345678", FR: "FRAB123456789",
  DE: "DE123456789", GR: "EL123456789", HU: "HU12345678", IE: "IE1234567AB", LV: "LV12345678901",
  LT: "LT123456789", LU: "LU12345678", MT: "MT12345678", NL: "NL123456789B12", PL: "PL1234567890",
  PT: "PT123456789", RO: "RO1234567890", SK: "SK1234567890", SI: "SI12345678", ES: "ESA1234567Z",
  SE: "SE123456789012"
};

/* How each language names Italy, the EU, the United States, the United Kingdom and Switzerland. */
const COUNTRY_NAMES = {
  en: ["Italy", "EU", "United States", "United Kingdom", "Switzerland"],
  it: ["Italia", "UE", "Stati Uniti", "Regno Unito", "Svizzera"],
  de: ["Italien", "EU", "Vereinigten Staaten", "Vereinigten Königreich", "Schweiz"],
  fr: ["Italie", "UE", "États-Unis", "Royaume-Uni", "Suisse"],
  es: ["Italia", "UE", "Estados Unidos", "Reino Unido", "Suiza"],
  pt: ["Itália", "UE", "Estados Unidos", "Reino Unido", "Suíça"],
  nl: ["Italië", "EU", "Verenigde Staten", "Verenigd Koninkrijk", "Zwitserland"],
  sv: ["Italien", "EU", "USA", "Storbritannien", "Schweiz"],
  pl: ["Włoszech", "UE", "Stanach Zjednoczonych", "Wielkiej Brytanii", "Szwajcarii"],
  id: ["Italia", "UE", "Amerika Serikat", "Britania Raya", "Swiss"],
  zh: ["意大利", "欧盟", "美国", "英国", "瑞士"],
  ja: ["イタリア", "EU", "アメリカ合衆国", "イギリス", "スイス"],
  ko: ["이탈리아", "EU", "미국", "영국", "스위스"],
  hi: ["इटली", "EU", "संयुक्त राज्य अमेरिका", "यूनाइटेड किंगडम", "स्विट्ज़रलैंड"],
  ru: ["Италии", "ЕС", "США", "Великобритании", "Швейцарии"],
  ckb: ["ئیتاڵیا", "یەکێتیی ئەوروپا", "ویلایەتە یەکگرتووەکان", "شانشینی یەکگرتوو", "سویسرا"],
  kmr: ["Îtalya", "YE", "Dewletên Yekbûyî", "Keyaniya Yekbûyî", "Swîsre"],
  tr: ["İtalya", "AB", "Amerika Birleşik Devletleri", "Birleşik Krallık", "İsviçre"],
  ar: ["إيطاليا", "الاتحاد الأوروبي", "الولايات المتحدة", "المملكة المتحدة", "سويسرا"],
  fa: ["ایتالیا", "اتحادیهٔ اروپا", "ایالات متحده", "بریتانیا", "سوئیس"],
  ur: ["اٹلی", "یورپی یونین", "ریاستہائے متحدہ", "برطانیہ", "سوئٹزرلینڈ"]
};

/* Distinctive part of the old "closed until the owner turns on sales" sentence in each language. */
const OLD_CLOSED_WORDING = {
  en: "Checkout is OFF", it: "resta chiuso", de: "bleibt geschlossen", fr: "reste fermé", es: "sigue cerrado",
  pt: "fica fechado", nl: "blijft dicht", sv: "förblir stängd", pl: "pozostaje zamknięta", id: "tetap tertutup",
  zh: "结账保持关闭", ja: "決済はオフ", ko: "결제는 꺼져", hi: "भुगतान बंद", ru: "остаётся закрытой",
  ckb: "داخراو دەمێنێتەوە", kmr: "girtî dimîne", tr: "kapalı kalır", ar: "الدفع مغلق", fa: "خاموش", ur: "بند رہتی"
};
const OLD_CLOSED_ANY_LANGUAGE =
  /stays? OFF|restano OFF|Checkout (is )?OFF|Non-EU Ads|Non-UE|until Owner arms|only when Owner arms|No proven payable Ads route/;

test("Every EU country and the US accept a business; every other country is refused", async () => {
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const accepted = [];
  for (const country of letters.flatMap((a) => letters.map((b) => a + b))) {
    if (country === "EL" || country === "UK") continue; /* aliases of GR and GB */
    const r = await checkout({
      ...US_BUSINESS,
      customer_country: country,
      vat_id: VAT_BY_EU_COUNTRY[country],
      codice_destinatario: country === "IT" ? "SUBMPE3" : undefined
    });
    if (r.body.ok) accepted.push(country);
    else assert.equal(r.body.error, "ADS_PATH_NOT_SELLABLE", country);
  }
  assert.deepEqual(accepted, ["IT", "US", ...Object.keys(VAT_BY_EU_COUNTRY)].sort());
});

test("Austrian VAT numbers need the U and eight digits", async () => {
  const austria = { ...DE_BUSINESS, customer_country: "AT" };
  for (const vat_id of ["ATU12345678", "U12345678", "atu 1234 5678"]) {
    const r = await checkout({ ...austria, vat_id });
    assert.equal(r.status, 200);
    assert.equal(r.sessions[0].metadata.vat_id, "ATU12345678");
  }
  for (const vat_id of ["AT12345678", "AT123456789", "ATU1234567"]) {
    const r = await checkout({ ...austria, vat_id });
    assert.equal(r.body.error, "vat_id_format_invalid");
  }
});

test("Checkout text names the accepted and refused countries in all 21 languages", () => {
  const { LANGS, STRINGS } = require("../havkar-ads-i18n.js");
  assert.equal(LANGS.length, 21);
  assert.deepEqual(Object.keys(COUNTRY_NAMES).sort(), [...LANGS].sort());
  for (const lang of LANGS) {
    const pack = STRINGS[lang];
    const [italy, eu, us, uk, switzerland] = COUNTRY_NAMES[lang];
    for (const name of [italy, eu, us]) {
      assert.ok(pack.sdi_routing_note.includes(name), lang + " form text: " + name);
      assert.ok(pack.checkout_note.includes(name), lang + " payment note: " + name);
    }
    for (const name of [uk, switzerland]) {
      assert.ok(
        pack.sdi_routing_note.indexOf(name) > pack.sdi_routing_note.indexOf(us),
        lang + " refused: " + name
      );
      assert.ok(!pack.checkout_note.includes(name), lang + " payment note: " + name);
    }
    for (const term of ["Codice Destinatario", "PEC", "SdI"]) {
      assert.ok(pack.sdi_routing_note.includes(term), lang + " " + term);
    }
    for (const key of ["sdi_routing_note", "checkout_note", "checkout_off"]) {
      assert.ok(!pack[key].includes(OLD_CLOSED_WORDING[lang]), lang + " " + key);
      assert.doesNotMatch(pack[key], OLD_CLOSED_ANY_LANGUAGE, lang + " " + key);
      if (lang !== "en") assert.notEqual(pack[key], STRINGS.en[key], lang + " " + key);
    }
  }
});

test("Ads pages do not say checkout is off to a country that can pay", () => {
  const { STRINGS } = require("../havkar-ads-i18n.js");
  const adView = fs.readFileSync(path.join(root, "ad-view.html"), "utf8");
  const ads = fs.readFileSync(path.join(root, "ads.html"), "utf8");
  for (const [name, html] of [["ad-view.html", adView], ["ads.html", ads]]) {
    assert.doesNotMatch(html, OLD_CLOSED_ANY_LANGUAGE, name);
    assert.doesNotMatch(html, /data-ads-i18n=\\?["']checkout_off/, name);
    assert.ok(html.includes(STRINGS.en.checkout_note), name);
  }
  assert.ok(adView.includes('data-ads-i18n="sdi_routing_note">' + STRINGS.en.sdi_routing_note + "<"));
  assert.match(adView, /id="packagePayNote" data-ads-i18n="checkout_note"/);
});
