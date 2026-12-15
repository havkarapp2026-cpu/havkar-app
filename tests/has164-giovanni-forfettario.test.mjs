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
  assert.equal(policy.GIOVANNI_FOLLOWUP_DATE, "2026-12-14");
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

test("Natura: IT/EU private/non-EU → N2.2; EU B2B with VIES → N2.1; without VIES → N2.2", () => {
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

  const withoutVies = policy.resolveNaturaCode({
    customer_country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789"
  });
  assert.equal(withoutVies.natura_code, "N2.2");
  assert.equal(withoutVies.intrastat_eligible, false);

  const withVies = policy.resolveNaturaCode({
    customer_country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789",
    vies_valid: true
  });
  assert.equal(withVies.natura_code, "N2.1");
  assert.equal(withVies.intrastat_eligible, true);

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
    true_intermediation: true,
    supplier_invoices_customer_directly: true,
    ticket_issued_in_customer_name: true,
    proof_document_id: "proof-1"
  });
  assert.equal(n1Ok.natura_code, "N1");
});

test("Bollo: >77.47 applies; customer line is Riaddebito imposta di bollo N2.2", () => {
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
  assert.equal(customer.customer_line_description, "Riaddebito imposta di bollo");
  assert.equal(customer.customer_line_is_havkar_income, true);

  const havkar = policy.evaluateBollo({
    subject_amount_cents: 10000,
    bollo_payer_mode: "havkar_pays"
  });
  assert.equal(havkar.havkar_cost, true);
  assert.equal(havkar.charge_customer_line, false);
});

test("Forfettario ceiling 85k; exit rules; 2027 cap not activated", () => {
  const mid = policy.evaluateForfettarioCeiling({
    ytd_havkar_income_cents: 7000000
  });
  assert.equal(mid.ceiling_eur, 85000);
  assert.ok(mid.warnings.some((w) => w.percent === 70));
  assert.equal(mid.ceiling_2027_100k_activated, false);
  assert.equal(mid.exit_status, "within_cap");

  const nextYear = policy.evaluateForfettarioCeiling({
    ytd_havkar_income_cents: 9000000
  });
  assert.equal(nextYear.exit_status, "exit_next_year_over_85000");

  const immediate = policy.evaluateForfettarioCeiling({
    ytd_havkar_income_cents: 10000001
  });
  assert.equal(immediate.exit_status, "immediate_exit_over_100000");
  assert.equal(policy.FORFETTARIO_CEILING.possible_2027_activated, false);
});

test("Numbering yearly separate series approved; SdI still DISABLED", () => {
  assert.equal(policy.NUMBERING.accountant_approved, true);
  assert.equal(policy.NUMBERING.live_issuance, "DISABLED_until_owner_arm");
  const snap = policy.policySnapshot({});
  assert.equal(snap.fiscal_connection.sdi_official_submission, "DISABLED");
  assert.equal(snap.official_issuing.feature_flag, "OFF");
});

test("Intrastat record requires eligible VIES invoice fields", () => {
  const blocked = policy.buildIntrastatRecord({
    customer_country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789"
  });
  assert.equal(blocked.ok, false);

  const ok = policy.buildIntrastatRecord({
    customer_country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789",
    vies_valid: true,
    vies_number: "DE123456789",
    eur_amount_cents: 15000,
    invoice_number: "SAMPLE-A04",
    invoice_date: "2026-12-14",
    cpa_code_6_digit: "631000",
    service_mode: "digital_services",
    payment_method: "card",
    payment_country: "DE"
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.record.country, "DE");
});

test("Service model mismatches reported without inventing legal text", () => {
  const rows = policy.reportServiceModelMismatches();
  assert.ok(rows.some((r) => r.stream === "ads"));
  assert.ok(rows.some((r) => r.stream === "events"));
  assert.ok(rows.every((r) => r.mismatch && r.source));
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

test("Tax engine: EU B2B without VIES not blocked; N2.2", () => {
  assert.equal(tax.REGIME_FORFETTARIO_CANDIDATE.giovanni_confirms_rf19, true);
  const it = tax.classifyTransactionTax({
    customer_country: "IT",
    customer_type: "b2c",
    revenue_stream: "ads"
  });
  assert.equal(it.ok, true);
  assert.equal(it.natura_policy_code, "N2.2");
  assert.equal(it.regime_fiscale, null);

  const euNoVies = tax.classifyTransactionTax({
    customer_country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789",
    revenue_stream: "ads"
  });
  assert.equal(euNoVies.ok, true);
  assert.equal(euNoVies.natura_policy_code, "N2.2");
  assert.equal(euNoVies.intrastat_eligible, false);

  const euVies = tax.classifyTransactionTax({
    customer_country: "DE",
    customer_type: "b2b",
    vat_id: "DE123456789",
    vies_valid: true,
    revenue_stream: "ads"
  });
  assert.equal(euVies.ok, true);
  assert.equal(euVies.natura_policy_code, "N2.1");
  assert.equal(euVies.intrastat_eligible, true);
});

test("Sample pack: 9 FAC-SIMILE cases + XSD + PDF totals", () => {
  const presence = schemaFilesPresent();
  assert.equal(presence.fpr12_present, true);
  assert.equal(presence.xmldsig_present, true);

  const pack = samples.generateAllSamples({ validate_xsd: true });
  assert.equal(pack.sample_only, true);
  assert.equal(pack.real_numbering_consumed, false);
  assert.equal(pack.ledger_write, false);
  assert.equal(pack.count, 9);
  assert.equal(pack.pdf_xml_file_pairs, 18);
  assert.equal(pack.totals_match, true);
  assert.equal(pack.ok, true);

  for (const id of pack.required_case_ids) {
    const s = pack.samples.find((x) => x.case_id === id);
    assert.ok(s, "missing " + id);
    assert.equal(s.ok, true, id + " not ok: " + JSON.stringify(s.validation));
    assert.ok(s.xml && s.xml.includes("FAC-SIMILE"));
    assert.ok(s.xml.includes("RegimeFiscale>RF19"));
    assert.ok(Buffer.isBuffer(s.pdf) && s.pdf.length > 100);
    const pdfText = s.pdf.toString("latin1");
    assert.ok(pdfText.includes("PDF_TOTAL_CENTS=" + String(s.total_amount_cents)));
    const xsd = validateFatturaPaXmlAgainstXsd(s.xml);
    assert.equal(xsd.ok, true, id + " XSD fail: " + (xsd.issues || []).join(" | "));
    assert.equal(xsd.sdi_accepted, false);
  }

  const a04 = pack.samples.find((x) => x.case_id === "A04");
  assert.ok(a04.lines.some((l) => l.natura_code === "N2.1"));
  assert.ok(
    a04.lines.some((l) => l.description === "Riaddebito imposta di bollo")
  );

  const a06 = pack.samples.find((x) => x.case_id === "A06");
  assert.ok(a06.lines.some((l) => l.natura_code === "N1"));
  assert.ok(a06.lines.some((l) => l.natura_code === "N2.2"));
  assert.equal(a06.bollo.applies, true);

  const a07 = pack.samples.find((x) => x.case_id === "A07");
  assert.equal(a07.tipo_documento, "TD04");
  assert.ok(a07.xml.includes("DatiFattureCollegate"));
});

test("Official issuing remains disabled; no fake approvals", () => {
  const snap = policy.policySnapshot({});
  assert.equal(snap.official_issuing.feature_flag, "OFF");
  assert.equal(snap.fiscal_connection.sdi_official_submission, "DISABLED");
  assert.equal(snap.fiscal_connection.foreign_pdf_email.enabled, false);
  assert.ok(Array.isArray(snap.open_questions_for_accountant));
  assert.ok(snap.open_questions_for_accountant.length >= 3);
  assert.equal(snap.tax_fx_conversion.accountant_approved, true);
});
