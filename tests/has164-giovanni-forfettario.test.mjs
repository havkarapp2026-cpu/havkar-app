import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const policy = require("../lib/havkar-giovanni-forfettario-policy.cjs");
const samples = require("../lib/havkar-giovanni-sample-invoices.cjs");
const tax = require("../lib/havkar-finance-tax-engine.cjs");
const { validateFatturaPaXmlAgainstXsd, schemaFilesPresent } = require(
  "../lib/havkar-fatturapa-xsd.cjs"
);

test("Giovanni policy: RF19 + exact legal phrases", () => {
  assert.equal(policy.REGIME.fatturapa_code, "RF19");
  assert.equal(policy.GIOVANNI_REPLY_DATE, "2026-12-12");
  assert.match(
    policy.buildLegalPhrase({ bollo_applies: false }),
    /Legge n\. 190\/2014/
  );
  assert.match(
    policy.buildLegalPhrase({ bollo_applies: true }),
    /Imposta di bollo assolta in modo virtuale/
  );
  assert.doesNotMatch(
    policy.buildLegalPhrase({ bollo_applies: false }),
    /Imposta di bollo/
  );
});

test("Natura matrix: IT / EU private / non-EU → N2.2; EU B2B VAT → N2.1; N1 gated", () => {
  assert.equal(
    policy.resolveNaturaCode({
      customer_country: "IT",
      customer_type: "b2c"
    }).natura_code,
    "N2.2"
  );
  assert.equal(
    policy.resolveNaturaCode({
      customer_country: "FR",
      customer_type: "b2c"
    }).natura_code,
    "N2.2"
  );
  assert.equal(
    policy.resolveNaturaCode({
      customer_country: "US",
      customer_type: "b2b"
    }).natura_code,
    "N2.2"
  );
  const euB2b = policy.resolveNaturaCode({
    customer_country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789"
  });
  assert.equal(euB2b.natura_code, "N2.1");

  const n1Blocked = policy.resolveNaturaCode({
    customer_country: "IT",
    customer_type: "b2c",
    line_kind: "art15_reimbursement"
  });
  assert.equal(n1Blocked.ok, false);
  assert.equal(n1Blocked.natura_code, null);

  const n1Ok = policy.resolveNaturaCode({
    customer_country: "IT",
    customer_type: "b2c",
    line_kind: "art15_reimbursement",
    art15_conditions_met: true,
    ticket_issued_in_customer_name: true,
    proof_document_id: "proof-1"
  });
  assert.equal(n1Ok.natura_code, "N1");
});

test("Bollo: >77.47 applies; =77.47 does not; payer default unset", () => {
  const below = policy.evaluateBollo({ subject_amount_cents: 7747 });
  assert.equal(below.applies, false);

  const aboveUnset = policy.evaluateBollo({
    subject_amount_cents: 7748,
    bollo_payer_mode: "unset"
  });
  assert.equal(aboveUnset.applies, true);
  assert.equal(aboveUnset.official_ready, false);
  assert.equal(aboveUnset.payer_mode, "unset");

  const customer = policy.evaluateBollo({
    subject_amount_cents: 10000,
    bollo_payer_mode: "customer_charged"
  });
  assert.equal(customer.charge_customer_line, true);
  assert.equal(customer.customer_line_natura, "N2.2");

  const havkar = policy.evaluateBollo({
    subject_amount_cents: 10000,
    bollo_payer_mode: "havkar_pays"
  });
  assert.equal(havkar.havkar_cost, true);
  assert.equal(havkar.charge_customer_line, false);
});

test("Forfettario ceiling 85k; 100k/2027 inactive", () => {
  const mid = policy.evaluateForfettarioCeiling({
    ytd_havkar_income_cents: 7000000
  });
  assert.equal(mid.ceiling_eur, 85000);
  assert.ok(mid.warnings.some((w) => w.percent === 70));
  assert.equal(mid.ceiling_2027_100k_activated, false);
  assert.equal(policy.FORFETTARIO_CEILING.possible_2027_activated, false);
});

test("Foreign customer routing uses XXXXXXX + CAP 00000", () => {
  const r = policy.buildCustomerFiscalRouting({
    customer_country: "FR",
    customer_type: "b2c",
    city: "PARIS",
    real_postal_code: "75002"
  });
  assert.equal(r.ok, true);
  assert.equal(r.codice_destinatario, "XXXXXXX");
  assert.equal(r.xml_cap, "00000");
  assert.match(r.city_for_xml, /75002/);
});

test("Tax engine exposes Giovanni reply metadata without arming", () => {
  assert.equal(tax.REGIME_FORFETTARIO_CANDIDATE.giovanni_confirms_rf19, true);
  const it = tax.classifyTransactionTax({
    customer_country: "IT",
    customer_type: "b2c",
    revenue_stream: "ads"
  });
  assert.equal(it.ok, true);
  assert.equal(it.natura_policy_code, "N2.2");
  assert.equal(it.regime_fiscale, null);
});

test("Sample pack: 7 required FAC-SIMILE cases + XSD validation", () => {
  const presence = schemaFilesPresent();
  assert.equal(presence.fpr12_present, true);
  assert.equal(presence.xmldsig_present, true);

  const pack = samples.generateAllSamples({ validate_xsd: true });
  assert.equal(pack.sample_only, true);
  assert.equal(pack.real_numbering_consumed, false);
  assert.equal(pack.ledger_write, false);
  assert.ok(pack.count >= 7);

  for (const id of pack.required_case_ids) {
    const s = pack.samples.find((x) => x.case_id === id);
    assert.ok(s, "missing " + id);
    assert.equal(s.ok, true, id + " not ok: " + JSON.stringify(s.validation));
    assert.ok(s.xml && s.xml.includes("FAC-SIMILE"));
    assert.ok(s.xml.includes("RegimeFiscale>RF19"));
    assert.ok(Buffer.isBuffer(s.pdf) && s.pdf.length > 100);
    const xsd = validateFatturaPaXmlAgainstXsd(s.xml);
    assert.equal(xsd.ok, true, id + " XSD fail: " + (xsd.issues || []).join(" | "));
    assert.equal(xsd.sdi_accepted, false);
  }

  const a06 = pack.samples.find((x) => x.case_id === "A06");
  assert.ok(a06.lines.some((l) => l.natura_code === "N1"));
  assert.ok(a06.lines.some((l) => l.natura_code === "N2.2"));
  assert.equal(a06.bollo.applies, true);

  const a07 = pack.samples.find((x) => x.case_id === "A07");
  assert.equal(a07.tipo_documento, "TD04");
  assert.ok(a07.xml.includes("DatiFattureCollegate"));
});

test("Official issuing remains disabled in fiscal connection status", () => {
  const snap = policy.policySnapshot({});
  assert.equal(snap.official_issuing.feature_flag, "OFF");
  assert.equal(snap.fiscal_connection.sdi_official_submission, "DISABLED");
  assert.equal(snap.fiscal_connection.foreign_pdf_email.enabled, false);
  assert.ok(Array.isArray(snap.open_questions_for_accountant));
  assert.ok(snap.open_questions_for_accountant.length >= 5);
});
