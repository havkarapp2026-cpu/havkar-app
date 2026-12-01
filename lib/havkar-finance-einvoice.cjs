"use strict";

/**
 * Italian e-invoice (FatturaPA) draft helpers.
 * Produces ready XML + marks internal PDF ≠ SdI-accepted.
 * NEVER fakes SdI submit/accept. Auto-submit only when gates + infra exist.
 */

const {
  OPERATOR_DEFAULTS,
  evaluateIssuanceGates
} = require("./havkar-finance-documents.cjs");
const {
  REGIME_FORFETTARIO_CANDIDATE
} = require("./havkar-finance-tax-engine.cjs");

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
    status: canAuto
      ? "auto_sdi_armed"
      : evaluation.can_issue_tax_invoice
        ? "xml_draft_only"
        : "blocked_gates",
    note:
      "No valid SdI connection in Production — XML draft + internal PDF + receipt registration only. Internal PDF is NOT SdI-accepted."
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

  if (!partita) {
    return {
      ok: false,
      blocked: true,
      error: "partita_iva_unpublished",
      sdi: sdi,
      xml: null,
      note: "Partita IVA not published — refusing to invent digits in FatturaPA XML"
    };
  }

  if (sdi.evaluation.can_issue_tax_invoice !== true) {
    return {
      ok: false,
      blocked: true,
      error: "tax_invoicing_gated_off",
      sdi: sdi,
      xml: null
    };
  }

  const number = String((doc && doc.document_number) || "DRAFT");
  const issueDate = String((doc && doc.issue_date) || new Date().toISOString().slice(0, 10));
  const amount = (Number((doc && doc.amount_cents) || 0) / 100).toFixed(2);
  const currency = String((doc && doc.currency) || "EUR");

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
    "      <CodiceDestinatario>0000000</CodiceDestinatario>\n" +
    "    </DatiTrasmissione>\n" +
    "    <CedentePrestatore>\n" +
    "      <DatiAnagrafici>\n" +
    "        <IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>" +
    xmlEscape(partita) +
    "</IdCodice></IdFiscaleIVA>\n" +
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
    "    </DatiGeneraliDocumento></DatiGenerali>\n" +
    "    <DatiBeniServizi>\n" +
    "      <DettaglioLinee>\n" +
    "        <NumeroLinea>1</NumeroLinea>\n" +
    "        <Descrizione>" +
    xmlEscape(
      (doc &&
        doc.line_items &&
        doc.line_items[0] &&
        doc.line_items[0].description) ||
        "HAVKAR service"
    ) +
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
    "      </DatiRiepilogo>\n" +
    "    </DatiBeniServizi>\n" +
    "  </FatturaElettronicaBody>\n" +
    "</p:FatturaElettronica>\n";

  return {
    ok: true,
    blocked: false,
    xml: xml,
    sdi: sdi,
    internal_pdf_is_sdi_accepted: false,
    submitted: false,
    accepted: false,
    regime_fiscale_used: regimeCandidate,
    regime_status: regimeStatus,
    natura_used: natura
  };
}

module.exports = {
  evaluateSdiPath,
  buildFatturaPaXmlDraft,
  xmlEscape
};
