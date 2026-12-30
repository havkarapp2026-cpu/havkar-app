"use strict";

/**
 * HAS-164 — FAC-SIMILE / CAMPIONE NON FISCALE sample invoices for accountant.
 *
 * Safety:
 * - Never writes to real ledger / document sequences / SdI queue.
 * - Uses SAMPLE-* numbers only (no FT-/NC- allocation).
 * - Fictional customers only (repo is public).
 * - Cedente uses confirmed OPERATOR_DEFAULTS / gates Visura fields already in repo.
 * - Marked FAC-SIMILE / CAMPIONE NON FISCALE on PDF + XML comments.
 */

const {
  OPERATOR_DEFAULTS
} = require("./havkar-finance-documents.cjs");
const {
  resolveOwnerCodiceFiscaleForFacsimile
} = require("./havkar-finance-operator-secrets.cjs");
const {
  assembleFatturaPaXmlFpr12,
  validateFatturaPaXml,
  BOLLO_AMOUNT_EUR
} = require("./havkar-finance-einvoice.cjs");
const {
  validateFatturaPaXmlAgainstXsd
} = require("./havkar-fatturapa-xsd.cjs");
const {
  buildLegalPhrase,
  evaluateBollo,
  resolveNaturaCode,
  buildCustomerFiscalRouting,
  DOCUMENT_TYPES,
  REGIME
} = require("./havkar-giovanni-forfettario-policy.cjs");
const pdfHelpers = require("./havkar-finance-pdf.cjs");
const wrapPdf = pdfHelpers.wrapPdf;
const buildContentStream = pdfHelpers.buildContentStream;

const FACSIMILE_MARK = "FAC-SIMILE / CAMPIONE NON FISCALE";
const SAMPLE_ISSUE_DATE = "2026-12-14";
const BOLLO_LINE_DESCRIPTION = "Riaddebito imposta di bollo";

/** Fictional customers only — never real PII. */
const FICTIONAL_CUSTOMERS = Object.freeze({
  it_private: Object.freeze({
    name: "MARIO ROSSI (SAMPLE)",
    customer_type: "b2c",
    customer_country: "IT",
    fiscal_code: "RSSMRA80A01H501U",
    address: "VIA ROMA 10",
    street_number: "10",
    postal_code: "00100",
    city: "ROMA",
    province: "RM",
    sdi_code: "0000000",
    invoice_email: "mario.rossi.sample@example.com"
  }),
  it_company: Object.freeze({
    name: "SAMPLE ITALIA SRL",
    customer_type: "b2b",
    customer_country: "IT",
    vat_id: "12345678901",
    fiscal_code: "12345678901",
    address: "CORSO ITALIA 25",
    street_number: "25",
    postal_code: "20121",
    city: "MILANO",
    province: "MI",
    sdi_code: "ABCDEFG",
    pec: "sample.italia@pec.example.com",
    invoice_email: "fatture.sample@example.com"
  }),
  eu_private: Object.freeze({
    name: "JEAN DUPONT (SAMPLE)",
    customer_type: "b2c",
    customer_country: "FR",
    foreign_customer_id: "FR-SAMPLE-JD-001",
    address: "10 RUE DE LA PAIX",
    real_postal_code: "75002",
    city: "PARIS",
    invoice_email: "jean.dupont.sample@example.com"
  }),
  eu_company: Object.freeze({
    name: "SAMPLE EU GMBH",
    customer_type: "b2b",
    customer_country: "DE",
    vat_id: "DE123456789",
    foreign_customer_id: "DE123456789",
    /* Sample A04 demonstrates N2.1 path — fictional valid VIES flag (never live-checked). */
    vies_valid: true,
    address: "MUSTERALLEE 5",
    real_postal_code: "10115",
    city: "BERLIN",
    invoice_email: "ap.sample-eu@example.com"
  }),
  non_eu: Object.freeze({
    name: "SAMPLE US LLC",
    customer_type: "b2b",
    customer_country: "US",
    foreign_customer_id: "US-EIN-SAMPLE-99",
    address: "100 SAMPLE STREET",
    real_postal_code: "10001",
    city: "NEW YORK",
    invoice_email: "billing.sample-us@example.com"
  })
});

function euros(cents) {
  return (Math.round(Number(cents) || 0) / 100).toFixed(2);
}

function sellerFromDefaults(options) {
  const op = OPERATOR_DEFAULTS;
  const addr = String(op.registeredAddress || "");
  const capMatch = addr.match(/\b(\d{5})\b/);
  const comuneMatch = addr.match(/\b(\d{5})\s+([A-ZÁÈÉÌÒÓÙ' \-]+)\s*\(/i);
  return {
    partita: String(op.partitaIva || "").trim(),
    cf: resolveOwnerCodiceFiscaleForFacsimile(options),
    name: String(op.legalEntityName || "").trim(),
    address: "VIA FRANCESCO ANTONIO LUCIFERO 40",
    cap: capMatch ? capMatch[1] : "88900",
    comune: comuneMatch ? comuneMatch[2].trim() : "CROTONE",
    provincia: "KR",
    pec: String(op.pecEmail || "").trim(),
    rea_ufficio: "KR",
    rea_numero: String(op.reaNumber || "")
      .replace(/^KR-?/i, "")
      .trim()
  };
}

function cessionarioFiscalBlock(customer, routing) {
  const country = String(customer.customer_country || "IT").toUpperCase();
  if (country === "IT") {
    if (customer.customer_type === "b2b" && customer.vat_id) {
      return (
        "        <IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>" +
        String(customer.vat_id) +
        "</IdCodice></IdFiscaleIVA>\n" +
        (customer.fiscal_code
          ? "        <CodiceFiscale>" +
            String(customer.fiscal_code) +
            "</CodiceFiscale>\n"
          : "")
      );
    }
    return customer.fiscal_code
      ? "        <CodiceFiscale>" +
          String(customer.fiscal_code) +
          "</CodiceFiscale>\n"
      : "";
  }
  if (customer.vat_id && country.length === 2) {
    const vat = String(customer.vat_id);
    const idCodice = vat.toUpperCase().startsWith(country)
      ? vat.slice(2)
      : vat;
    return (
      "        <IdFiscaleIVA><IdPaese>" +
      country +
      "</IdPaese><IdCodice>" +
      idCodice +
      "</IdCodice></IdFiscaleIVA>\n"
    );
  }
  return "";
}

function buildSamplePdf(meta) {
  const m = meta || {};
  const lineRows = Array.isArray(m.lines) ? m.lines : [];
  const sumCents = lineRows.reduce(function (sum, line) {
    return sum + Math.round(Number(line.amount_cents || 0));
  }, 0);
  const totalFromMeta = Math.round(Number(m.total_amount_cents || 0));
  const totalCents = totalFromMeta || sumCents;
  const totalEur = euros(totalCents);
  const lines = [
    FACSIMILE_MARK,
    "NON FISCALE — NON TRASMETTERE ALLO SdI",
    "",
    "HAVKAR SAMPLE INVOICE FOR ACCOUNTANT REVIEW",
    "Case: " + String(m.case_id || ""),
    "TipoDocumento: " + String(m.tipo_documento || ""),
    "Sample number: " + String(m.document_number || ""),
    "Issue date: " + String(m.issue_date || SAMPLE_ISSUE_DATE),
    "",
    "Cedente: " + String(m.seller_name || ""),
    "P.IVA: " + String(m.seller_partita || ""),
    "CF: " + String(m.seller_cf || ""),
    "REA: KR-" + String(m.seller_rea || ""),
    "RegimeFiscale: " + REGIME.fatturapa_code,
    "",
    "Cessionario: " + String(m.customer_name || ""),
    "Country: " + String(m.customer_country || ""),
    "SDI: " + String(m.codice_destinatario || ""),
    "",
    "Lines:"
  ];
  lineRows.forEach(function (line) {
    lines.push(
      "  " +
        line.number +
        ") " +
        line.description +
        " | EUR " +
        line.amount +
        " | Natura " +
        line.natura_code
    );
  });
  lines.push("");
  lines.push("Imponibile linee EUR: " + euros(sumCents));
  lines.push("Totale documento EUR: " + totalEur);
  lines.push(
    "PDF_TOTAL_CENTS=" +
      String(totalCents) +
      " LINE_SUM_CENTS=" +
      String(sumCents)
  );
  lines.push(
    "Bollo: " +
      (m.bollo_applies
        ? "SI / " + BOLLO_AMOUNT_EUR + " / payer=" + m.bollo_payer_mode
        : "NO")
  );
  lines.push("");
  lines.push(String(m.legal_phrase || ""));
  lines.push("");
  lines.push(
    "This file is a SAMPLE only. It must not enter real accounting or the Italian tax system."
  );
  return wrapPdf(buildContentStream(lines));
}

function buildOneSample(spec) {
  const s = spec || {};
  const seller = sellerFromDefaults();
  const customer = Object.assign({}, s.customer || {});
  const routing = buildCustomerFiscalRouting(customer);
  if (!routing.ok) {
    return {
      ok: false,
      case_id: s.case_id,
      error: routing.blocked_reason,
      sample_only: true
    };
  }

  const rawLines = Array.isArray(s.lines) ? s.lines : [];
  const builtLines = [];
  let subjectCents = 0;

  rawLines.forEach(function (line, idx) {
    const amountCents = Math.round(Number(line.amount_cents || 0));
    subjectCents += amountCents;
    const natura = resolveNaturaCode(
      Object.assign({}, customer, line, {
        line_kind: line.line_kind || "havkar_service"
      })
    );
    builtLines.push({
      number: idx + 1,
      description: String(line.description || "HAVKAR service"),
      amount_cents: amountCents,
      amount: euros(amountCents),
      natura_code:
        (natura.ok && natura.natura_code) ||
        line.natura_code ||
        "N2.2",
      line_kind: line.line_kind || "havkar_service",
      tbollo_assolto: false,
      natura_resolution: natura
    });
  });

  const bollo = evaluateBollo({
    subject_amount_cents: subjectCents,
    bollo_payer_mode: s.bollo_payer_mode || "unset"
  });

  if (bollo.applies && bollo.charge_customer_line) {
    builtLines.push({
      number: builtLines.length + 1,
      description:
        bollo.customer_line_description || BOLLO_LINE_DESCRIPTION,
      amount_cents: 200,
      amount: "2.00",
      natura_code: bollo.customer_line_natura || "N2.2",
      line_kind: "bollo_customer_charged",
      tbollo_assolto: true
    });
  } else if (bollo.applies) {
    if (builtLines.length) {
      builtLines[0].tbollo_assolto = true;
    }
  }

  const totalCents = builtLines.reduce(function (sum, line) {
    return sum + line.amount_cents;
  }, 0);
  const legalPhrase = buildLegalPhrase({ bollo_applies: bollo.applies === true });
  const tipo =
    s.tipo_documento ||
    (s.credit_note ? DOCUMENT_TYPES.credit_note : DOCUMENT_TYPES.invoice);
  const docNumber = String(s.document_number || "SAMPLE-" + s.case_id).slice(
    0,
    20
  );
  const related =
    tipo === DOCUMENT_TYPES.credit_note
      ? "      <DatiFattureCollegate><IdDocumento>" +
        String(s.related_invoice_number || "SAMPLE-A01") +
        "</IdDocumento><Data>" +
        String(s.related_invoice_date || SAMPLE_ISSUE_DATE) +
        "</Data></DatiFattureCollegate>\n"
      : "";

  const assembled = assembleFatturaPaXmlFpr12({
    header_comment:
      FACSIMILE_MARK +
      " — case " +
      s.case_id +
      " — NEVER submit to SdI / AdE — no real numbering",
    partita: seller.partita,
    progressivo: ("S" + String(s.case_id || "1").replace(/[^A-Za-z0-9]/g, "")).slice(
      0,
      10
    ),
    customer_sdi_code: routing.codice_destinatario,
    customer_pec: routing.pec,
    seller_cf: seller.cf,
    seller_name: seller.name,
    seller_address: seller.address,
    seller_cap: seller.cap,
    seller_comune: seller.comune,
    seller_provincia: seller.provincia,
    seller_pec: seller.pec,
    seller_rea_ufficio: seller.rea_ufficio,
    seller_rea_numero: seller.rea_numero,
    regime_code: REGIME.fatturapa_code,
    cessionario_fiscal_block: cessionarioFiscalBlock(customer, routing),
    customer_name: customer.name,
    customer_address: customer.address,
    customer_cap: routing.xml_cap || customer.postal_code || "00000",
    customer_city: routing.city_for_xml || customer.city,
    customer_province: customer.province || null,
    customer_country: customer.customer_country,
    tipo_documento: tipo,
    currency: "EUR",
    issue_date: s.issue_date || SAMPLE_ISSUE_DATE,
    document_number: docNumber,
    amount: euros(totalCents),
    bollo: bollo.applies === true,
    legal_causale: legalPhrase.slice(0, 200),
    lines: builtLines,
    related_invoice_block: related
  });

  const structural = validateFatturaPaXml(assembled.xml, {
    require_natura_when_zero_iva: true
  });
  let xsd = null;
  try {
    xsd = validateFatturaPaXmlAgainstXsd(assembled.xml);
  } catch (err) {
    xsd = {
      ok: false,
      xsd_validated: false,
      error: String(err && err.message ? err.message : err)
    };
  }

  const meta = {
    case_id: s.case_id,
    title: s.title,
    document_number: docNumber,
    issue_date: s.issue_date || SAMPLE_ISSUE_DATE,
    tipo_documento: tipo,
    seller_name: seller.name,
    seller_partita: seller.partita,
    seller_cf: seller.cf,
    seller_rea: seller.rea_numero,
    customer_name: customer.name,
    customer_country: customer.customer_country,
    customer_email: customer.invoice_email,
    codice_destinatario: routing.codice_destinatario,
    lines: builtLines,
    total_amount: euros(totalCents),
    total_amount_cents: totalCents,
    bollo_applies: bollo.applies === true,
    bollo_payer_mode: bollo.payer_mode,
    legal_phrase: legalPhrase
  };

  const pdfBuffer = buildSamplePdf(meta);

  return {
    ok: structural.ok && (xsd ? xsd.ok !== false || xsd.error === "xmllint_not_found" : true),
    sample_only: true,
    facsimile: true,
    never_for_sdi: true,
    real_numbering_consumed: false,
    ledger_write: false,
    case_id: s.case_id,
    title: s.title,
    document_number: docNumber,
    tipo_documento: tipo,
    xml: assembled.xml,
    pdf: pdfBuffer,
    pdf_base64: pdfBuffer.toString("base64"),
    validation: structural,
    xsd_validation: xsd,
    bollo: bollo,
    legal_phrase: legalPhrase,
    routing: routing,
    lines: builtLines,
    total_amount_cents: totalCents,
    meta: meta
  };
}

/**
 * At least 7 required cases + bollo threshold / payer variants.
 */
function listSampleSpecs() {
  return [
    {
      case_id: "A01",
      title: "Italian private individual (TD01, below bollo)",
      customer: FICTIONAL_CUSTOMERS.it_private,
      bollo_payer_mode: "unset",
      document_number: "SAMPLE-A01",
      lines: [
        {
          description: "Commissione piattaforma HAVKAR (Ads)",
          amount_cents: 5000,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "A02",
      title: "Italian company (TD01, above bollo, HAVKAR pays)",
      customer: FICTIONAL_CUSTOMERS.it_company,
      bollo_payer_mode: "havkar_pays",
      document_number: "SAMPLE-A02",
      lines: [
        {
          description: "Servizio digitale HAVKAR Ads",
          amount_cents: 12000,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "A03",
      title: "EU private individual (TD01, equal 77.47 no bollo)",
      customer: FICTIONAL_CUSTOMERS.eu_private,
      bollo_payer_mode: "unset",
      document_number: "SAMPLE-A03",
      lines: [
        {
          description: "Commissione HAVKAR servizio digitale",
          amount_cents: 7747,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "A04",
      title: "Qualifying EU company N2.1 (TD01, above bollo, customer charged)",
      customer: FICTIONAL_CUSTOMERS.eu_company,
      bollo_payer_mode: "customer_charged",
      document_number: "SAMPLE-A04",
      lines: [
        {
          description: "Commission HAVKAR platform services",
          amount_cents: 15000,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "A05",
      title: "Non-EU customer (TD01, below bollo)",
      customer: FICTIONAL_CUSTOMERS.non_eu,
      bollo_payer_mode: "unset",
      document_number: "SAMPLE-A05",
      lines: [
        {
          description: "HAVKAR digital advertising credit",
          amount_cents: 4900,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "A06",
      title: "700 ticket Art.15 N1 + 30 commission N2.2 + bollo",
      customer: FICTIONAL_CUSTOMERS.it_private,
      bollo_payer_mode: "havkar_pays",
      document_number: "SAMPLE-A06",
      lines: [
        {
          description:
            "Rimborso biglietto aereo (Art.15) — intestato al cliente — SAMPLE",
          amount_cents: 70000,
          line_kind: "art15_reimbursement",
          art15_conditions_met: true,
          true_intermediation: true,
          supplier_invoices_customer_directly: true,
          ticket_issued_in_customer_name: true,
          proof_document_id: "sample-proof-ticket-A06"
        },
        {
          description: "Commissione HAVKAR intermediation",
          amount_cents: 3000,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "A07",
      title: "TD04 credit note / refund referencing SAMPLE-A02",
      customer: FICTIONAL_CUSTOMERS.it_company,
      bollo_payer_mode: "havkar_pays",
      credit_note: true,
      related_invoice_number: "SAMPLE-A02",
      related_invoice_date: SAMPLE_ISSUE_DATE,
      document_number: "SAMPLE-A07",
      lines: [
        {
          description: "Nota di credito — storno SAMPLE-A02 (campione)",
          amount_cents: 12000,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "B01",
      title: "Bollo variant: above threshold, customer charged (IT private)",
      customer: FICTIONAL_CUSTOMERS.it_private,
      bollo_payer_mode: "customer_charged",
      document_number: "SAMPLE-B01",
      lines: [
        {
          description: "Commissione HAVKAR (bollo a carico cliente)",
          amount_cents: 10000,
          line_kind: "havkar_service"
        }
      ]
    },
    {
      case_id: "B02",
      title: "Bollo variant: above threshold, HAVKAR pays (IT private)",
      customer: FICTIONAL_CUSTOMERS.it_private,
      bollo_payer_mode: "havkar_pays",
      document_number: "SAMPLE-B02",
      lines: [
        {
          description: "Commissione HAVKAR (bollo a carico HAVKAR)",
          amount_cents: 10000,
          line_kind: "havkar_service"
        }
      ]
    }
  ];
}

function generateAllSamples(options) {
  const opts = options || {};
  const specs = listSampleSpecs();
  const samples = specs.map(buildOneSample);
  const required = [
    "A01",
    "A02",
    "A03",
    "A04",
    "A05",
    "A06",
    "A07",
    "B01",
    "B02"
  ];
  const requiredOk = required.every(function (id) {
    const hit = samples.find(function (s) {
      return s.case_id === id;
    });
    return hit && hit.ok && hit.xml && hit.pdf;
  });
  const totalsMatch = samples.every(function (s) {
    if (!s.ok) return false;
    const lineSum = (s.lines || []).reduce(function (sum, line) {
      return sum + Math.round(Number(line.amount_cents || 0));
    }, 0);
    return lineSum === Math.round(Number(s.total_amount_cents || 0));
  });
  return {
    ok: requiredOk && totalsMatch,
    sample_only: true,
    never_for_sdi: true,
    real_numbering_consumed: false,
    ledger_write: false,
    facsimile_mark: FACSIMILE_MARK,
    count: samples.length,
    required_case_ids: required,
    pdf_xml_file_pairs: samples.length * 2,
    totals_match: totalsMatch,
    samples: samples,
    validate_xsd: opts.validate_xsd !== false
  };
}

module.exports = {
  FACSIMILE_MARK,
  FICTIONAL_CUSTOMERS,
  listSampleSpecs,
  buildOneSample,
  generateAllSamples,
  buildSamplePdf
};
