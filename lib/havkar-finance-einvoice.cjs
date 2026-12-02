"use strict";

/**
 * Italian e-invoice (FatturaPA) helpers — HAS-66 / HAS-71.
 * Produces ready XML + marks internal PDF ≠ SdI-accepted.
 * NEVER fakes SdI submit/accept. Auto-submit only when gates + infra exist.
 * RF19 / Natura / Bollo embed ONLY when accountant-confirmed flags are set.
 * Bollo virtuale (€2) only when forfettario amount > €77.47 AND bollo policy confirmed.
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

/**
 * Bollo only with explicit confirmation — never from candidate classification alone.
 */
function shouldApplyBollo(amountCents, taxClassification) {
  const cents = Number(amountCents || 0);
  if (cents <= BOLLO_THRESHOLD_CENTS) return false;
  const cls = taxClassification || {};
  const confirmed =
    cls.bollo_policy_confirmed === true || cls.bollo_virtuale === true;
  if (!confirmed) return false;
  if (String(cls.classification || "") === "exempt_forfettario_domestic") {
    return true;
  }
  if (Number(cls.aliquota_iva || 0) === 0 && cls.bollo_virtuale === true) {
    return true;
  }
  return false;
}

function resolveRegimeForXml(taxClassification, gates) {
  const cls = taxClassification || {};
  const g = gates || {};
  const confirmed =
    cls.regime_fiscale_confirmed === true ||
    g.regime_fiscale_confirmed === true;
  const code = String(
    cls.regime_fiscale || g.regime_fiscale_code || ""
  ).trim();
  if (confirmed && code) {
    return {
      code: code,
      status: "accountant_confirmed",
      embed: true
    };
  }
  return {
    code: REGIME_FORFETTARIO_CANDIDATE.fatturapa_regime_fiscale_candidate,
    status: REGIME_FORFETTARIO_CANDIDATE.status,
    embed: false
  };
}

function resolveNaturaForXml(taxClassification, gates) {
  const cls = taxClassification || {};
  const g = gates || {};
  const confirmed =
    cls.natura_policy_confirmed === true ||
    g.natura_policy_confirmed === true ||
    Boolean(cls.natura_code);
  // Never auto-pick from natura_candidates — candidates are report-only.
  const code = String(cls.natura_code || "").trim();
  if (confirmed && code) {
    return { code: code, status: "explicit", embed: true };
  }
  return {
    code: null,
    status: "candidate_only_not_embedded",
    candidates: cls.natura_candidates || ["N2.2"],
    embed: false
  };
}

/**
 * Structural validation of generated FatturaPA XML against FPR12 required nodes.
 * Not XSD schema validation and NOT SdI acceptance.
 */
function validateFatturaPaXml(xml, options) {
  const opts = options || {};
  const text = String(xml || "");
  const issues = [];
  if (!text) issues.push("empty_xml");
  if (text.indexOf("<p:FatturaElettronica") < 0) {
    issues.push("missing_root");
  }
  if (text.indexOf('versione="FPR12"') < 0 && text.indexOf("versione='FPR12'") < 0) {
    issues.push("missing_or_non_fpr12_version");
  }
  if (text.indexOf("<DatiTrasmissione>") < 0) {
    issues.push("missing_dati_trasmissione");
  }
  if (text.indexOf("<FormatoTrasmissione>FPR12</FormatoTrasmissione>") < 0) {
    issues.push("missing_formato_trasmissione_fpr12");
  }
  if (text.indexOf("<ProgressivoInvio>") < 0) {
    issues.push("missing_progressivo_invio");
  }
  if (text.indexOf("<CodiceDestinatario>") < 0) {
    issues.push("missing_codice_destinatario");
  }
  if (text.indexOf("<CedentePrestatore>") < 0) {
    issues.push("missing_cedente");
  }
  if (text.indexOf("<CessionarioCommittente>") < 0) {
    issues.push("missing_cessionario");
  }
  if (text.indexOf("<IdFiscaleIVA>") < 0) {
    issues.push("missing_id_fiscale_iva");
  }
  if (text.indexOf("<RegimeFiscale>") < 0) {
    issues.push("missing_regime_fiscale");
  }
  if (text.indexOf("<DatiGeneraliDocumento>") < 0) {
    issues.push("missing_dati_generali_documento");
  }
  if (text.indexOf("<TipoDocumento>") < 0) {
    issues.push("missing_tipo_documento");
  }
  if (text.indexOf("<Divisa>") < 0) issues.push("missing_divisa");
  if (text.indexOf("<Data>") < 0) issues.push("missing_data");
  if (text.indexOf("<Numero>") < 0) issues.push("missing_numero");
  if (text.indexOf("<ImportoTotaleDocumento>") < 0) {
    issues.push("missing_importo_totale");
  }
  if (text.indexOf("<DatiBeniServizi>") < 0) {
    issues.push("missing_beni_servizi");
  }
  if (text.indexOf("<DettaglioLinee>") < 0) {
    issues.push("missing_dettaglio_linee");
  }
  if (text.indexOf("<Descrizione>") < 0) {
    issues.push("missing_descrizione");
  }
  if (text.indexOf("<PrezzoTotale>") < 0) {
    issues.push("missing_prezzo_totale");
  }
  if (text.indexOf("<AliquotaIVA>") < 0) {
    issues.push("missing_aliquota_iva");
  }
  if (text.indexOf("<DatiRiepilogo>") < 0) {
    issues.push("missing_dati_riepilogo");
  }
  if (text.indexOf("<ImponibileImporto>") < 0) {
    issues.push("missing_imponibile");
  }
  if (text.indexOf("<Imposta>") < 0) issues.push("missing_imposta");
  if (/IdCodice><\/IdCodice>/.test(text) || /IdCodice>\s*<\/IdCodice>/.test(text)) {
    issues.push("empty_id_codice");
  }
  if (text.indexOf("INVENTED") >= 0 || text.indexOf("TODO_PARTITA") >= 0) {
    issues.push("placeholder_detected");
  }
  if (opts.require_natura_when_zero_iva !== false) {
    const zeroIva = /<AliquotaIVA>\s*0(?:\.0+)?\s*<\/AliquotaIVA>/.test(text);
    if (zeroIva && text.indexOf("<Natura>") < 0) {
      issues.push("missing_natura_for_zero_iva");
    }
  }
  const tipoMatch = text.match(/<TipoDocumento>\s*([^<]+)\s*<\/TipoDocumento>/);
  if (tipoMatch) {
    const tipo = String(tipoMatch[1]).trim();
    if (tipo !== "TD01" && tipo !== "TD04" && tipo !== "TD02" && tipo !== "TD03") {
      issues.push("unsupported_tipo_documento:" + tipo);
    }
  }
  return {
    ok: issues.length === 0,
    issues: issues,
    sdi_accepted: false,
    schema: "FPR12_structural_required_nodes",
    xsd_validated: false,
    note:
      "Structural FPR12 required-node validation only — not AdE XSD certification and not SdI acceptance"
  };
}

/**
 * Checklist for required legal invoice fields (HAS-71).
 */
function invoiceFieldChecklist(input) {
  const i = input || {};
  const seller = i.seller || {};
  return {
    numbering: Boolean(i.document_number),
    document_kind: Boolean(i.document_kind),
    seller_legal_name: seller.legal_name_present !== false,
    seller_partita: seller.partita_present === true,
    seller_cf: seller.cf_present === true,
    seller_address: seller.address_present !== false,
    seller_rea: seller.rea_present !== false,
    customer_fields_supported: i.customer_fields_supported === true,
    service_line_supported: i.service_line_supported === true,
    amount_currency_date_supported: i.amount_currency_date_supported === true,
    tax_bollo_credit_note_supported: i.tax_bollo_credit_note_supported === true,
    complete:
      Boolean(i.document_number) &&
      Boolean(i.document_kind) &&
      seller.partita_present === true &&
      i.customer_fields_supported === true &&
      i.service_line_supported === true &&
      i.amount_currency_date_supported === true &&
      i.tax_bollo_credit_note_supported === true
  };
}

/**
 * Build a FatturaPA-shaped XML draft from verified fields only.
 * Missing Partita IVA → blocked (no invented digits).
 * RF19 / Natura / Bollo embed only when confirmation flags are present.
 */
function buildFatturaPaXmlDraft(doc, gates, taxClassification) {
  const op = OPERATOR_DEFAULTS;
  const partita = String(
    (gates && gates.partita_iva_published) || op.partitaIva || ""
  ).trim();
  const sdi = evaluateSdiPath(gates);
  const regime = resolveRegimeForXml(taxClassification, gates);
  const natura = resolveNaturaForXml(taxClassification, gates);
  const customer = customerFromDoc(doc);
  const amountCents = Number((doc && doc.amount_cents) || 0);
  const bollo = shouldApplyBollo(amountCents, taxClassification);
  const kind = String(
    (doc && doc.document_kind) ||
      (doc && doc.metadata && doc.metadata.document_kind) ||
      "tax_invoice"
  );
  const tipoDocumento = kind === "credit_note" ? "TD04" : "TD01";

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
      tipo_documento: tipoDocumento,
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
      archive_status: "not_generated",
      tipo_documento: tipoDocumento
    };
  }

  if (!regime.embed) {
    return {
      ok: false,
      blocked: true,
      error: "regime_fiscale_unconfirmed",
      sdi: sdi,
      xml: null,
      validation: {
        ok: false,
        issues: ["regime_fiscale_unconfirmed"],
        sdi_accepted: false
      },
      regime_fiscale_candidate: regime.code,
      regime_status: regime.status,
      bollo_applicable: bollo,
      archive_status: "not_generated",
      tipo_documento: tipoDocumento,
      missing_precondition: {
        id: "ade_forfettario_accession_protocol_or_ricevuta",
        evidence_gap:
          "AA9/12 option 2 request (2026-10-21) ≠ AdE forfettario accession protocol. Esito 03/11/2026 = Camera companyRegistrationDate, not AdE protocollo.",
        who: "Owner",
        action:
          "Store AdE ricevuta/protocollo adesione forfettario or written accountant RF19 confirmation; set regime_fiscale_confirmed=true."
      },
      note:
        "RF19 remains candidate_not_accountant_confirmed — not embedded as definitive RegimeFiscale."
    };
  }

  if (!natura.embed) {
    return {
      ok: false,
      blocked: true,
      error: "natura_unconfirmed",
      sdi: sdi,
      xml: null,
      validation: {
        ok: false,
        issues: ["natura_unconfirmed"],
        sdi_accepted: false
      },
      natura_candidates: natura.candidates || null,
      bollo_applicable: bollo,
      archive_status: "not_generated",
      tipo_documento: tipoDocumento,
      missing_precondition: {
        id: "natura_n2_2_policy_confirmation",
        evidence_gap:
          "natura_policy_confirmed=false — N2.2 is candidate only for domestic forfettario zero-IVA lines.",
        who: "Accountant or Owner-counsel",
        action:
          "Confirm Natura code for qualifying invoices; set natura_policy_confirmed=true."
      },
      note:
        "Natura (e.g. N2.2) not embedded until explicit natura_code / policy confirmation."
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

  const sellerCf = String(
    (gates && gates.codice_fiscale_published) || op.codiceFiscale || ""
  ).trim();
  const sellerPec = String(
    (gates && gates.pec_published) || op.pecEmail || ""
  ).trim();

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

  const relatedInvoice =
    kind === "credit_note" && (doc.related_invoice_number || doc.metadata)
      ? "      <DatiFattureCollegate><IdDocumento>" +
        xmlEscape(
          String(
            doc.related_invoice_number ||
              (doc.metadata && doc.metadata.related_invoice_number) ||
              ""
          )
        ) +
        "</IdDocumento>" +
        (doc.related_invoice_date ||
        (doc.metadata && doc.metadata.related_invoice_date)
          ? "<Data>" +
            xmlEscape(
              String(
                doc.related_invoice_date ||
                  doc.metadata.related_invoice_date
              )
            ) +
            "</Data>"
          : "") +
        "</DatiFattureCollegate>\n"
      : "";

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<p:FatturaElettronica versione="FPR12" ' +
    'xmlns:ds="http://www.w3.org/2000/09/xmldsig#" ' +
    'xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n' +
    "  <!-- HAVKAR DRAFT — NOT submitted to SdI. Internal PDF ≠ SdI-accepted. -->\n" +
    "  <!-- RegimeFiscale " +
    xmlEscape(regime.code) +
    " status=" +
    xmlEscape(regime.status) +
    " — embedded only after accountant confirmation. -->\n" +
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
    (sellerCf
      ? "        <CodiceFiscale>" +
        xmlEscape(sellerCf) +
        "</CodiceFiscale>\n"
      : "") +
    "        <Anagrafica><Denominazione>" +
    xmlEscape(op.legalEntityName) +
    "</Denominazione></Anagrafica>\n" +
    "        <RegimeFiscale>" +
    xmlEscape(regime.code) +
    "</RegimeFiscale>\n" +
    "      </DatiAnagrafici>\n" +
    "      <Sede>\n" +
    "        <Indirizzo>" +
    xmlEscape(op.registeredAddress) +
    "</Indirizzo>\n" +
    "        <CAP>88900</CAP><Comune>Crotone</Comune><Provincia>KR</Provincia><Nazione>IT</Nazione>\n" +
    "      </Sede>\n" +
    (sellerPec
      ? "      <Contatti><Email>" + xmlEscape(sellerPec) + "</Email></Contatti>\n"
      : "") +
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
    "      <TipoDocumento>" +
    tipoDocumento +
    "</TipoDocumento>\n" +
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
    relatedInvoice +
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
    "        <Natura>" +
    xmlEscape(natura.code) +
    "</Natura>\n" +
    (bollo
      ? "        <AltriDatiGestionali><TipoDato>AswBolloVirt</TipoDato><RiferimentoTesto>ASSOLTO</RiferimentoTesto></AltriDatiGestionali>\n"
      : "") +
    "      </DettaglioLinee>\n" +
    "      <DatiRiepilogo>\n" +
    "        <AliquotaIVA>0.00</AliquotaIVA>\n" +
    "        <Natura>" +
    xmlEscape(natura.code) +
    "</Natura>\n" +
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

  const validation = validateFatturaPaXml(xml, {
    require_natura_when_zero_iva: true
  });

  const legalFooter =
    (gates && gates.legal_footer_text) ||
    (taxClassification && taxClassification.legal_footer_text) ||
    null;

  return {
    ok: validation.ok,
    blocked: !validation.ok,
    xml: validation.ok ? xml : null,
    sdi: sdi,
    internal_pdf_is_sdi_accepted: false,
    submitted: false,
    accepted: false,
    tipo_documento: tipoDocumento,
    document_kind: kind,
    regime_fiscale_used: regime.code,
    regime_status: regime.status,
    natura_used: natura.code,
    bollo_applicable: bollo,
    bollo_amount_eur: bollo ? BOLLO_AMOUNT_EUR : null,
    legal_footer_embedded: Boolean(legalFooter),
    legal_footer_text: legalFooter || null,
    customer: customer,
    validation: validation,
    archive_status: validation.ok ? "ready_for_secure_archive" : "invalid",
    commercial_receipt_vs_tax_invoice: {
      payment_receipt_is_tax_invoice: false,
      tax_invoice_requires_gates: true,
      split_enforced: true
    },
    duplicate_prevention: {
      key_fields: [
        "document_number",
        "source_object_id",
        "document_kind",
        "progressivo_invio"
      ],
      note:
        "Callers must refuse re-issue when an open tax_invoice already exists for the same source_object_id unless credit_note/TD04 path."
    },
    sdi_live_submit: false
  };
}

/**
 * HAS-73 duplicate guard — same Stripe/source payment must not mint two open tax invoices.
 */
function detectDuplicateTaxInvoice(existingDocs, sourceObjectId) {
  const source = String(sourceObjectId || "").trim();
  if (!source) {
    return { duplicate: false, reason: "no_source_object_id" };
  }
  const list = Array.isArray(existingDocs) ? existingDocs : [];
  const hit = list.find(function (d) {
    return (
      d &&
      String(d.document_kind || "") === "tax_invoice" &&
      String(d.source_object_id || "") === source &&
      String(d.status || "") !== "void" &&
      String(d.status || "") !== "superseded_by_credit_note"
    );
  });
  if (hit) {
    return {
      duplicate: true,
      existing_document_number: hit.document_number || null,
      existing_id: hit.id || null,
      reason: "open_tax_invoice_exists_for_source"
    };
  }
  return { duplicate: false };
}

module.exports = {
  evaluateSdiPath,
  buildFatturaPaXmlDraft,
  validateFatturaPaXml,
  shouldApplyBollo,
  resolveRegimeForXml,
  resolveNaturaForXml,
  invoiceFieldChecklist,
  detectDuplicateTaxInvoice,
  customerFromDoc,
  xmlEscape,
  BOLLO_THRESHOLD_CENTS,
  BOLLO_AMOUNT_EUR
};
