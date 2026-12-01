"use strict";

/**
 * Italian e-invoice (FatturaPA) helpers — HAS-66.
 * Produces ready XML + marks internal PDF ≠ SdI-accepted.
 * NEVER fakes SdI submit/accept. Auto-submit only when gates + infra exist.
 * Bollo virtuale (€2) only when forfettario amount > €77.47 and tax invoice gates allow.
 */

const {
  OPERATOR_DEFAULTS,
  evaluateIssuanceGates
} = require("./havkar-finance-documents.cjs");
const {
  REGIME_FORFETTARIO_CANDIDATE
} = require("./havkar-finance-tax-engine.cjs");

/** Italian stamp duty threshold for exempt invoices (cents). */
const BOLLO_THRESHOLD_CENTS = 7747;
const BOLLO_AMOUNT_EUR = "2.00";

function xmlEscape(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function evaluateSdiPath(gates, options) {
  const evaluation = evaluateIssuanceGates(gates, options && options.operator);
  const hasTransmitter =
    options && options.sdi_transmitter_configured === true;
  const ownerPermission = options && options.owner_auto_sdi_permission === true;
  const canAuto =
    evaluation.can_queue_sdi === true && hasTransmitter && ownerPermission;

  return {
    evaluation: evaluation,
    sdi_live_submit_available: false,
    sdi_transmitter_configured: Boolean(hasTransmitter),
    owner_auto_sdi_permission: Boolean(ownerPermission),
    auto_sdi_allowed: canAuto,
    produces_ready_xml: true,
    produces_draft_pdf: true,
    registers_receipt: true,
    fakes_submit: false,
    fakes_accept: false,
    finance_center_depends_on_sdi: false,
    status: canAuto
      ? "auto_sdi_armed"
      : evaluation.can_issue_tax_invoice
        ? "xml_draft_only"
        : "blocked_gates",
    note:
      "No valid SdI connection in Production — XML draft + internal PDF + receipt registration only. Internal PDF is NOT SdI-accepted. Finance Center does not depend on SdI."
  };
}

function customerFromDoc(doc) {
  const d = doc || {};
  const meta = d.metadata || {};
  const customer = d.customer || meta.customer || {};
  return {
    email: String(
      d.customer_email || customer.email || meta.customer_email || ""
    ).trim(),
    name: String(
      d.customer_name ||
        customer.name ||
        customer.denominazione ||
        meta.customer_name ||
        ""
    ).trim(),
    vat_id: String(
      d.customer_vat_id || customer.vat_id || meta.customer_vat_id || ""
    ).trim(),
    fiscal_code: String(
      d.customer_fiscal_code ||
        customer.fiscal_code ||
        meta.customer_fiscal_code ||
        ""
    ).trim(),
    address: String(
      d.customer_address || customer.address || meta.customer_address || ""
    ).trim(),
    city: String(d.customer_city || customer.city || meta.customer_city || "").trim(),
    cap: String(d.customer_cap || customer.cap || meta.customer_cap || "").trim(),
    province: String(
      d.customer_province || customer.province || meta.customer_province || ""
    ).trim(),
    country: String(
      d.customer_country || customer.country || meta.customer_country || "IT"
    )
      .trim()
      .toUpperCase()
      .slice(0, 2) || "IT",
    sdi_code: String(
      d.customer_sdi_code ||
        customer.sdi_code ||
        meta.customer_sdi_code ||
        "0000000"
    )
      .trim()
      .slice(0, 7) || "0000000",
    pec: String(d.customer_pec || customer.pec || meta.customer_pec || "").trim()
  };
}

function shouldApplyBollo(amountCents, taxClassification) {
  const cents = Number(amountCents || 0);
  if (cents <= BOLLO_THRESHOLD_CENTS) return false;
  const cls = String(
    (taxClassification && taxClassification.classification) || ""
  );
  // Only when classification explicitly says domestic forfettario exempt.
  // Never invent Bollo from empty/unknown classification.
  if (cls === "exempt_forfettario_domestic") {
    return true;
  }
  if (
    taxClassification &&
    taxClassification.bollo_virtuale === true &&
    Number(taxClassification.aliquota_iva || 0) === 0
  ) {
    return true;
  }
  return false;
}

/**
 * Structural validation of generated FatturaPA XML (not SdI acceptance).
 */
function validateFatturaPaXml(xml) {
  const text = String(xml || "");
  const issues = [];
  if (!text) issues.push("empty_xml");
  if (text.indexOf("<p:FatturaElettronica") < 0) {
    issues.push("missing_root");
  }
  if (text.indexOf("<CedentePrestatore>") < 0) {
    issues.push("missing_cedente");
  }
  if (text.indexOf("<CessionarioCommittente>") < 0) {
    issues.push("missing_cessionario");
  }
  if (text.indexOf("<DatiBeniServizi>") < 0) {
    issues.push("missing_beni_servizi");
  }
  if (text.indexOf("<Numero>") < 0) issues.push("missing_numero");
  if (/IdCodice><\/IdCodice>/.test(text) || /IdCodice>\s*<\/IdCodice>/.test(text)) {
    issues.push("empty_id_codice");
  }
  if (text.indexOf("INVENTED") >= 0 || text.indexOf("TODO_PARTITA") >= 0) {
    issues.push("placeholder_detected");
  }
  return {
    ok: issues.length === 0,
    issues: issues,
    sdi_accepted: false,
    note: "Structural draft validation only — not SdI acceptance"
  };
}

/**
 * Build a FatturaPA-shaped XML draft from verified fields only.
 * Missing Partita IVA → blocked XML body with explicit reason (no invented digits).
 */
function buildFatturaPaXmlDraft(doc, gates, taxClassification) {
  const op = OPERATOR_DEFAULTS;
  const partita = String(
    (gates && gates.partita_iva_published) || op.partitaIva || ""
  ).trim();
  const sdi = evaluateSdiPath(gates);
  const regimeCandidate = REGIME_FORFETTARIO_CANDIDATE.fatturapa_regime_fiscale_candidate;
  const regimeStatus = REGIME_FORFETTARIO_CANDIDATE.status;
  const natura =
    (taxClassification && taxClassification.natura_code) ||
    (taxClassification &&
      taxClassification.natura_candidates &&
      taxClassification.natura_candidates[0]) ||
    null;
  const customer = customerFromDoc(doc);
  const amountCents = Number((doc && doc.amount_cents) || 0);
  const bollo = shouldApplyBollo(amountCents, taxClassification);

  if (!partita) {
    return {
      ok: false,
      blocked: true,
      error: "partita_iva_unpublished",
      sdi: sdi,
      xml: null,
      validation: { ok: false, issues: ["partita_iva_unpublished"], sdi_accepted: false },
      bollo_applicable: bollo,
      archive_status: "not_generated",
      note: "Partita IVA not published — refusing to invent digits in FatturaPA XML"
    };
  }

  if (sdi.evaluation.can_issue_tax_invoice !== true) {
    return {
      ok: false,
      blocked: true,
      error: "tax_invoicing_gated_off",
      sdi: sdi,
      xml: null,
      validation: { ok: false, issues: ["tax_invoicing_gated_off"], sdi_accepted: false },
      bollo_applicable: bollo,
      archive_status: "not_generated"
    };
  }

  const number = String((doc && doc.document_number) || "DRAFT");
  const issueDate = String(
    (doc && doc.issue_date) || new Date().toISOString().slice(0, 10)
  );
  const amount = (amountCents / 100).toFixed(2);
  const currency = String((doc && doc.currency) || "EUR");
  const serviceDesc =
    (doc &&
      doc.line_items &&
      doc.line_items[0] &&
      doc.line_items[0].description) ||
    (doc && doc.description) ||
    "HAVKAR service";

  const cessionarioBlock = customer.vat_id
    ? "        <IdFiscaleIVA><IdPaese>" +
      xmlEscape(customer.country) +
      "</IdPaese><IdCodice>" +
      xmlEscape(customer.vat_id.replace(/^[A-Z]{2}/i, "")) +
      "</IdCodice></IdFiscaleIVA>\n"
    : customer.fiscal_code
      ? "        <CodiceFiscale>" +
        xmlEscape(customer.fiscal_code) +
        "</CodiceFiscale>\n"
      : "        <!-- Customer fiscal id pending — draft only -->\n";

  const anagraficaName =
    customer.name || customer.email || "Cliente HAVKAR";

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<p:FatturaElettronica versione="FPR12" ' +
    'xmlns:ds="http://www.w3.org/2000/09/xmldsig#" ' +
    'xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n' +
    "  <!-- HAVKAR DRAFT — NOT submitted to SdI. Internal PDF ≠ SdI-accepted. -->\n" +
    "  <!-- RegimeFiscale candidate " +
    xmlEscape(regimeCandidate) +
    " status=" +
    xmlEscape(regimeStatus) +
    " — accountant confirmation required before live use. -->\n" +
    "  <FatturaElettronicaHeader>\n" +
    "    <DatiTrasmissione>\n" +
    "      <IdTrasmittente><IdPaese>IT</IdPaese><IdCodice>" +
    xmlEscape(partita) +
    "</IdCodice></IdTrasmittente>\n" +
    "      <ProgressivoInvio>" +
    xmlEscape(number.replace(/[^A-Za-z0-9]/g, "").slice(-10) || "1") +
    "</ProgressivoInvio>\n" +
    "      <FormatoTrasmissione>FPR12</FormatoTrasmissione>\n" +
    "      <CodiceDestinatario>" +
    xmlEscape(customer.sdi_code) +
    "</CodiceDestinatario>\n" +
    (customer.pec
      ? "      <PECDestinatario>" + xmlEscape(customer.pec) + "</PECDestinatario>\n"
      : "") +
    "    </DatiTrasmissione>\n" +
    "    <CedentePrestatore>\n" +
    "      <DatiAnagrafici>\n" +
    "        <IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>" +
    xmlEscape(partita) +
    "</IdCodice></IdFiscaleIVA>\n" +
    (op.codiceFiscale
      ? "        <CodiceFiscale>" +
        xmlEscape(String(op.codiceFiscale)) +
        "</CodiceFiscale>\n"
      : "") +
    "        <Anagrafica><Denominazione>" +
    xmlEscape(op.legalEntityName) +
    "</Denominazione></Anagrafica>\n" +
    "        <RegimeFiscale>" +
    xmlEscape(regimeCandidate) +
    "</RegimeFiscale>\n" +
    "      </DatiAnagrafici>\n" +
    "      <Sede>\n" +
    "        <Indirizzo>" +
    xmlEscape(op.registeredAddress) +
    "</Indirizzo>\n" +
    "        <CAP>88900</CAP><Comune>Crotone</Comune><Provincia>KR</Provincia><Nazione>IT</Nazione>\n" +
    "      </Sede>\n" +
    "      <IscrizioneREA><Ufficio>KR</Ufficio><NumeroREA>" +
    xmlEscape(String(op.reaNumber).replace(/^KR-?/i, "")) +
    "</NumeroREA><StatoLiquidazione>LN</StatoLiquidazione></IscrizioneREA>\n" +
    "    </CedentePrestatore>\n" +
    "    <CessionarioCommittente>\n" +
    "      <DatiAnagrafici>\n" +
    cessionarioBlock +
    "        <Anagrafica><Denominazione>" +
    xmlEscape(anagraficaName) +
    "</Denominazione></Anagrafica>\n" +
    "      </DatiAnagrafici>\n" +
    "      <Sede>\n" +
    "        <Indirizzo>" +
    xmlEscape(customer.address || "Indirizzo da completare") +
    "</Indirizzo>\n" +
    "        <CAP>" +
    xmlEscape(customer.cap || "00000") +
    "</CAP>\n" +
    "        <Comune>" +
    xmlEscape(customer.city || "Da completare") +
    "</Comune>\n" +
    (customer.province
      ? "        <Provincia>" + xmlEscape(customer.province) + "</Provincia>\n"
      : "") +
    "        <Nazione>" +
    xmlEscape(customer.country) +
    "</Nazione>\n" +
    "      </Sede>\n" +
    "    </CessionarioCommittente>\n" +
    "  </FatturaElettronicaHeader>\n" +
    "  <FatturaElettronicaBody>\n" +
    "    <DatiGenerali><DatiGeneraliDocumento>\n" +
    "      <TipoDocumento>TD01</TipoDocumento>\n" +
    "      <Divisa>" +
    xmlEscape(currency) +
    "</Divisa>\n" +
    "      <Data>" +
    xmlEscape(issueDate) +
    "</Data>\n" +
    "      <Numero>" +
    xmlEscape(number) +
    "</Numero>\n" +
    "      <ImportoTotaleDocumento>" +
    xmlEscape(amount) +
    "</ImportoTotaleDocumento>\n" +
    (bollo
      ? "      <DatiBollo><BolloVirtuale>SI</BolloVirtuale><ImportoBollo>" +
        BOLLO_AMOUNT_EUR +
        "</ImportoBollo></DatiBollo>\n"
      : "") +
    "    </DatiGeneraliDocumento></DatiGenerali>\n" +
    "    <DatiBeniServizi>\n" +
    "      <DettaglioLinee>\n" +
    "        <NumeroLinea>1</NumeroLinea>\n" +
    "        <Descrizione>" +
    xmlEscape(serviceDesc) +
    "</Descrizione>\n" +
    "        <Quantita>1.00</Quantita>\n" +
    "        <PrezzoUnitario>" +
    xmlEscape(amount) +
    "</PrezzoUnitario>\n" +
    "        <PrezzoTotale>" +
    xmlEscape(amount) +
    "</PrezzoTotale>\n" +
    "        <AliquotaIVA>0.00</AliquotaIVA>\n" +
    (natura
      ? "        <Natura>" + xmlEscape(natura) + "</Natura>\n"
      : "        <!-- Natura omitted until accountant confirms (candidates N2.1/N2.2). -->\n") +
    (bollo
      ? "        <AltriDatiGestionali><TipoDato>AswBolloVirt</TipoDato><RiferimentoTesto>ASSOLTO</RiferimentoTesto></AltriDatiGestionali>\n"
      : "") +
    "      </DettaglioLinee>\n" +
    "      <DatiRiepilogo>\n" +
    "        <AliquotaIVA>0.00</AliquotaIVA>\n" +
    (natura
      ? "        <Natura>" + xmlEscape(natura) + "</Natura>\n"
      : "") +
    "        <ImponibileImporto>" +
    xmlEscape(amount) +
    "</ImponibileImporto>\n" +
    "        <Imposta>0.00</Imposta>\n" +
    (bollo
      ? "        <EsigibilitaIVA>I</EsigibilitaIVA>\n"
      : "") +
    "      </DatiRiepilogo>\n" +
    "    </DatiBeniServizi>\n" +
    "  </FatturaElettronicaBody>\n" +
    "</p:FatturaElettronica>\n";

  const validation = validateFatturaPaXml(xml);

  return {
    ok: validation.ok,
    blocked: !validation.ok,
    xml: validation.ok ? xml : null,
    sdi: sdi,
    internal_pdf_is_sdi_accepted: false,
    submitted: false,
    accepted: false,
    regime_fiscale_used: regimeCandidate,
    regime_status: regimeStatus,
    natura_used: natura,
    bollo_applicable: bollo,
    bollo_amount_eur: bollo ? BOLLO_AMOUNT_EUR : null,
    customer: customer,
    validation: validation,
    archive_status: validation.ok ? "draft_archived_on_download" : "invalid",
    sdi_live_submit: false
  };
}

module.exports = {
  evaluateSdiPath,
  buildFatturaPaXmlDraft,
  validateFatturaPaXml,
  shouldApplyBollo,
  customerFromDoc,
  xmlEscape,
  BOLLO_THRESHOLD_CENTS,
  BOLLO_AMOUNT_EUR
};
