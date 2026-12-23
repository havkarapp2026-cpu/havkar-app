"use strict";

/**
 * HAS-73/78 — Official SdI submission operational paths (no fake send/accept).
 * HAS-78 priority free path: Owner PEC → sdi01@pec.fatturapa.it (AdE official).
 * Secondary free path: AdE Fatture e Corrispettivi Portale (SPID/CIE).
 * Auto-channel stays off. Mailbox AUTH/NOOP success is not permission to send.
 *
 * Official PEC destination sources (verified 2026-12-02):
 * - https://www.agenziaentrate.gov.it/portale/aree-tematiche/fatturazione-elettronica/guida-fatturazione-elettronica/come-predisporre-inviare-ricevere-fe/come-inviare-fe-al-cliente
 * - https://www.agenziaentrate.gov.it/portale/schede/comunicazioni/fatture-e-corrispettivi/faq-fe/risposte-alle-domande-piu-frequenti-categoria/modalita-di-trasmissione-delle-fatture-elettroniche-imprese
 * - https://www.fatturapa.gov.it/it/comefare/operatori-economici/inviare-la-fatturapa/index.html
 * - Allegato A Specifiche Tecniche (AdE): first send sdi01@pec.fatturapa.it; subsequent sdiXX assigned by SdI
 */

const OWNER_PEC = "amirjalilnia@pec.it";

/** Official SdI PEC destination — DO NOT guess; AdE/fatturapa.gov.it only. */
const OFFICIAL_SDI_PEC = Object.freeze({
  id: "sdi_official_pec_channel",
  name: "Sistema di Interscambio — canale PEC ufficiale",
  cost_eur: 0,
  first_send_address: "sdi01@pec.fatturapa.it",
  subsequent_address_pattern: "sdiXX@pec.fatturapa.it",
  subsequent_address_note:
    "After first response, SdI communicates the dedicated PEC to use for later sends. Using a different address than the assigned one does not guarantee delivery.",
  forbidden_as_customer_pec_destinatario: true,
  max_message_mb: 30,
  max_single_invoice_mb: 5,
  auth_required_for_agent_auto: ["HAVKAR_PEC_SMTP_URL_or_API_TOKEN"],
  auto_submit_available: false,
  sources: Object.freeze([
    {
      title: "AdE — Come si invia una fattura elettronica al cliente",
      url: "https://www.agenziaentrate.gov.it/portale/aree-tematiche/fatturazione-elettronica/guida-fatturazione-elettronica/come-predisporre-inviare-ricevere-fe/come-inviare-fe-al-cliente"
    },
    {
      title: "AdE FAQ — Modalità di trasmissione delle fatture elettroniche",
      url: "https://www.agenziaentrate.gov.it/portale/schede/comunicazioni/fatture-e-corrispettivi/faq-fe/risposte-alle-domande-piu-frequenti-categoria/modalita-di-trasmissione-delle-fatture-elettroniche-imprese"
    },
    {
      title: "fatturapa.gov.it — Inviare la FatturaPA (PEC)",
      url: "https://www.fatturapa.gov.it/it/comefare/operatori-economici/inviare-la-fatturapa/index.html"
    }
  ])
});

const ADE_PORTALE = Object.freeze({
  id: "ade_portale_fatture_e_corrispettivi",
  name: "Agenzia delle Entrate — Fatture e Corrispettivi",
  cost_eur: 0,
  url: "https://www.agenziaentrate.gov.it/portale/web/guest/schede/comunicazioni/fatture-e-corrispettivi",
  auth_required: ["SPID", "CIE", "CNS"],
  auto_submit_available: false,
  role: "secondary_free_path",
  file_requirements: {
    format: "FatturaPA XML FPR12",
    encoding: "UTF-8",
    extension: ".xml",
    naming_hint: "IT{partita}_{progressive}.xml (portal may rename)",
    must_pass: "HAVKAR structural validateFatturaPaXml before Owner upload"
  },
  destination: "AdE Portale web upload (Sistema di Interscambio)",
  flow: [
    "generate_validate_xml",
    "owner_download_from_finance",
    "owner_login_ade_with_spid",
    "owner_upload_xml",
    "owner_register_sdi_receipt_in_finance",
    "on_reject_fix_and_reissue",
    "archive_xml_pdf_finance"
  ]
});

/**
 * HAS-78 priority free PEC send path — readiness + Owner manual send only.
 * Real transmission requires Owner's authorized mailbox; no passwords in code.
 */
const PEC_SDI_SEND = Object.freeze({
  id: "owner_pec_sdi_send",
  name: "Owner PEC → SdI ufficiale (percorso gratuito prioritario)",
  priority: 1,
  cost_eur: 0,
  from_pec: OWNER_PEC,
  to_first: OFFICIAL_SDI_PEC.first_send_address,
  to_subsequent_rule: OFFICIAL_SDI_PEC.subsequent_address_note,
  auto_send_available: false,
  reason_auto_off:
    "Owner-confirmed SMTP and IMAP AUTH/NOOP succeeded on 23 December 2026. That connection success is not permission to send PEC mail or invoices. Automatic send stays off. A real invoice still requires later owner approval and the tax gates.",
  file_requirements: {
    format: "FatturaPA XML FPR12 as PEC attachment",
    encoding: "UTF-8",
    max_message_mb: OFFICIAL_SDI_PEC.max_message_mb,
    max_invoice_mb: OFFICIAL_SDI_PEC.max_single_invoice_mb,
    must_pass: "validateFatturaPaXml + Owner invoice approval before send"
  },
  subject_template: "FatturaPA {document_number} — Invio SdI",
  body_template:
    "Invio file FatturaPA XML al Sistema di Interscambio. Documento {document_number}.",
  attachment_naming: "IT{partitaIva}_{progressivo}.xml",
  response_codes: {
    RC: "Ricevuta di consegna — delivery to SdI/recipient confirmed",
    NS: "Notifica di scarto — rejection; fix XML and reissue",
    MC: "Mancata consegna — delivery failure to recipient mailbox/code",
    NE: "Notifica esito — customer outcome (accept/refuse where applicable)",
    DT: "Decorrenza termini — deadline notice",
    AT: "Attestazione di trasmissione della fattura con impossibilità di recapito"
  },
  error_handling: [
    "On NS: store scarto payload on sdi_submission, set lifecycle=rejected/needs_correction, do not mark accepted",
    "Fix XML validation issues, allocate new ProgressivoInvio / document number if required",
    "Re-prepare PEC package; Owner re-sends from authorized PEC only",
    "On RC/NE positive: Owner registers accept with evidence id — never auto-fake",
    "Store assigned subsequent sdiXX@pec.fatturapa.it when SdI communicates it",
    "Archive XML+PDF+esito under finance document archive"
  ],
  flow: [
    "generate_validate_xml",
    "owner_approve_invoice",
    "prepare_pec_package",
    "owner_send_from_authorized_pec",
    "owner_register_sdi_receipt",
    "on_reject_needs_correction_and_reissue",
    "archive_xml_pdf_finance"
  ],
  official_destination: OFFICIAL_SDI_PEC
});

/** Legacy alias: ops inbox view of Owner PEC (receive esiti). */
const PEC_OPS = Object.freeze({
  id: "owner_pec_ops_inbox",
  name: "Owner PEC operational inbox for SdI esiti / correspondence",
  pec_address: OWNER_PEC,
  role: "send_to_sdi_and_receive_notifications",
  auto_send_available: false,
  reason_auto_off: PEC_SDI_SEND.reason_auto_off,
  file_requirements: {
    inbound_esiti: "SdI notification XML/P7M attachments (RC/NS/MC/NE/DT/AT)",
    outbound_primary_has78:
      "HAS-78: PEC is the priority free SdI transmitter — send XML attachment to sdi01@pec.fatturapa.it (then assigned sdiXX)."
  },
  destination: OWNER_PEC,
  response_codes: PEC_SDI_SEND.response_codes,
  error_handling: PEC_SDI_SEND.error_handling
});

/**
 * Owner Finance panel SdI lifecycle (real statuses only).
 * ready · pending_send · sent · accepted · rejected · needs_correction
 */
const SDI_LIFECYCLE_STATUSES = Object.freeze([
  "ready",
  "pending_send",
  "sent",
  "accepted",
  "rejected",
  "needs_correction"
]);

const SDI_RECEIPT_STATUSES = Object.freeze([
  "prepared",
  "awaiting_owner_send",
  "submitted_by_owner",
  "accepted",
  "rejected",
  "scarto",
  "mancata_consegna",
  "archived",
  "needs_correction"
]);

function detectTransmitterCredentials(env) {
  const e = env || process.env || {};
  const keys = [
    "HAVKAR_SDI_TRANSMITTER_API_KEY",
    "HAVKAR_SDI_TRANSMITTER_TOKEN",
    "ARUBA_FE_USERNAME",
    "ARUBA_FE_PASSWORD",
    "FATTUREINCLOUD_ACCESS_TOKEN",
    "BILLIT_API_KEY",
    "OPENAPI_SDI_TOKEN",
    "HAVKAR_PEC_SMTP_URL",
    "HAVKAR_PEC_API_TOKEN"
  ];
  const present = keys.filter(function (k) {
    return Boolean(String(e[k] || "").trim());
  });
  return {
    any_present: present.length > 0,
    present_env_names: present,
    values_exposed: false,
    auto_channel_allowed: present.length > 0
  };
}

function buildExactRf19Preconditions() {
  return {
    regime_code_candidate: "RF19",
    natura_candidate_domestic: "N2.2",
    aa9_12_option_2_present: true,
    aa9_request_dated: "2026-10-21",
    camera_esito_or_registration_dated: "2026-11-03",
    visura_dated: "2026-11-17",
    aa9_option_2_is_request_not_confirmed_accession: true,
    missing_preconditions: [
      {
        id: "ade_forfettario_accession_protocol_or_ricevuta",
        status: "MISSING",
        evidence_gap:
          "No AdE protocollo/ricevuta number for adesione al regime forfettario is stored in gates/docs. AA9/12 option 2 is a REQUEST (tax_start_date 2026-10-21). Esito 03/11/2026 matches companyRegistrationDate (Camera di Commercio), not an AdE forfettario accession protocol. Do NOT invent a mandatory separate acceptance receipt without legal basis — only store what AdE/accountant actually issued.",
        who: "Owner",
        action:
          "Upload/store AdE ricevuta or protocollo adesione forfettario (or written accountant confirmation that RF19 applies) then set regime_fiscale_confirmed=true."
      },
      {
        id: "natura_n2_2_policy_confirmation",
        status: "MISSING",
        evidence_gap:
          "Natura N2.2 remains candidate for domestic forfettario zero-IVA lines; natura_policy_confirmed=false in Production gates.",
        who: "Accountant or Owner-counsel",
        action:
          "Confirm Natura N2.2 (or alternate code) for qualifying domestic forfettario Ads tax invoices; set natura_policy_confirmed=true and natura code."
      },
      {
        id: "bollo_virtuale_policy_confirmation",
        status: "MISSING",
        evidence_gap:
          "Bollo €2 above €77.47 is implemented as candidate only; bollo_policy_confirmed=false.",
        who: "Accountant or Owner-counsel",
        action:
          "Confirm bollo virtuale application for exempt invoices > €77.47; set bollo_policy_confirmed=true."
      },
      {
        id: "legal_footer_approved_text",
        status: "MISSING",
        evidence_gap:
          "No accountant/Owner-approved Italian legal footer string is stored — product refuses to invent forfettario footer wording.",
        who: "Accountant or Owner",
        action: "Provide exact footer text to embed on tax invoices/PDF."
      },
      {
        id: "tax_invoicing_arm_and_accountant_approved_at",
        status: "MISSING",
        evidence_gap:
          "tax_invoicing_enabled=false and accountant_approved_at null on Production gates.",
        who: "Owner (after regime/natura/bollo/footer preconditions)",
        action: "Arm tax_invoicing_enabled + set accountant_approved_at."
      }
    ]
  };
}

/**
 * Map internal/receipt state → Owner Finance lifecycle status (real only).
 */
function mapSdiLifecycleStatus(input) {
  const i = input || {};
  if (i.needs_correction === true || i.lifecycle === "needs_correction") {
    return "needs_correction";
  }
  const code = String(i.receipt_code || i.esito || "")
    .trim()
    .toUpperCase();
  const status = String(i.registered_status || i.status || "")
    .trim()
    .toLowerCase();

  if (code === "NS" || code === "REJECT" || code === "SCARTO" || status === "rejected" || status === "scarto") {
    return "needs_correction";
  }
  if (
    code === "RC" ||
    code === "ACCEPT" ||
    status === "accepted" ||
    (code === "NE" && i.customer_accepted === true)
  ) {
    return "accepted";
  }
  if (
    status === "submitted_by_owner" ||
    status === "sent" ||
    code === "MC" ||
    code === "DT" ||
    code === "AT" ||
    code === "NE"
  ) {
    return "sent";
  }
  if (
    status === "awaiting_owner_send" ||
    status === "pending_send" ||
    i.prepared_status === "awaiting_owner_send"
  ) {
    return "pending_send";
  }
  if (status === "prepared" || status === "ready" || i.xml_ready === true) {
    return "ready";
  }
  if (i.blocked === true) {
    return "needs_correction";
  }
  return "ready";
}

/**
 * Build Owner-facing PEC message package — never transmits.
 */
function buildPecSdiMessagePackage(doc, options) {
  const opts = options || {};
  const partita = String(opts.partita_iva || "04086440791").replace(/\D/g, "");
  const number = String((doc && doc.document_number) || "DRAFT");
  const progressive =
    String(number.replace(/[^A-Za-z0-9]/g, "").slice(-10) || "1");
  const assigned = String(opts.assigned_sdi_pec || "").trim().toLowerCase();
  const toAddress = assigned
    ? assigned
    : OFFICIAL_SDI_PEC.first_send_address;
  const usingAssigned = Boolean(assigned);
  if (assigned && !/^sdi\d{2}@pec\.fatturapa\.it$/.test(assigned)) {
    return {
      ok: false,
      error: "invalid_assigned_sdi_pec_format",
      note: "Assigned subsequent address must match sdiXX@pec.fatturapa.it from SdI response."
    };
  }
  const filename = "IT" + partita + "_" + progressive + ".xml";
  return {
    ok: true,
    transmitted: false,
    channel: "pec",
    from: OWNER_PEC,
    to: toAddress,
    using_first_send_address: !usingAssigned,
    using_assigned_subsequent: usingAssigned,
    subject: "FatturaPA " + number + " — Invio SdI",
    body:
      "Invio file FatturaPA XML al Sistema di Interscambio. Documento " +
      number +
      ".",
    attachment_filename: filename,
    attachment_required: true,
    max_message_mb: OFFICIAL_SDI_PEC.max_message_mb,
    official_sources: OFFICIAL_SDI_PEC.sources,
    owner_only_send: true,
    secrets_required_in_code: false,
    instructions: [
      "Approve invoice in Owner Finance",
      "Download validated XML",
      "Open authorized PEC client for " + OWNER_PEC,
      "Compose message To: " + toAddress,
      "Attach XML as " + filename,
      "Send manually — do not paste passwords into HAVKAR",
      "Register SdI esito (RC/NS/…) via sdi_register_receipt",
      "If first response assigns sdiXX@pec.fatturapa.it, store it for subsequent sends"
    ]
  };
}

/**
 * Prepare an Owner-authorized send package — never transmits.
 * HAS-78: preferred channel = official PEC; AdE Portale remains secondary free path.
 */
function prepareSdiSendPackage(doc, validation, options) {
  const opts = options || {};
  const creds = detectTransmitterCredentials(opts.env);
  const xmlOk = validation && validation.ok === true;
  const hasXml = Boolean(doc && (doc.xml_body || opts.xml));
  const blockers = [];
  if (!hasXml) blockers.push("xml_missing");
  if (!xmlOk) blockers.push("xml_validation_failed");
  if (opts.tax_invoicing_enabled !== true) blockers.push("tax_invoicing_enabled_false");
  if (opts.regime_fiscale_confirmed !== true) {
    blockers.push("regime_fiscale_unconfirmed");
  }
  if (opts.natura_policy_confirmed !== true) blockers.push("natura_unconfirmed");
  if (opts.owner_invoice_approved !== true && opts.require_owner_approval === true) {
    blockers.push("owner_invoice_approval_required");
  }

  const readyForOwnerManual =
    blockers.length === 0 && hasXml && xmlOk && !creds.auto_channel_allowed;

  const pecMessage = buildPecSdiMessagePackage(doc, {
    partita_iva: opts.partita_iva,
    assigned_sdi_pec: opts.assigned_sdi_pec
  });

  const lifecycle = readyForOwnerManual
    ? "pending_send"
    : blockers.length
      ? "needs_correction"
      : "ready";

  return {
    ok: blockers.length === 0 && hasXml && xmlOk,
    transmitted: false,
    accepted: false,
    fake_send_forbidden: true,
    status: readyForOwnerManual
      ? "awaiting_owner_send"
      : blockers.length
        ? "blocked"
        : "prepared",
    lifecycle_status: lifecycle,
    blockers: blockers,
    preferred_channel: PEC_SDI_SEND,
    secondary_channel: ADE_PORTALE,
    /* backwards-compatible HAS-73 field */
    preferred_channel_legacy_ade: ADE_PORTALE,
    pec_ops: PEC_OPS,
    pec_message: pecMessage,
    official_sdi_pec: OFFICIAL_SDI_PEC,
    transmitter_credentials: creds,
    auto_channel: {
      available: creds.auto_channel_allowed,
      used: false,
      note: creds.auto_channel_allowed
        ? "Legacy transmitter env names are present. Automatic send stays off. Owner confirmed SMTP and IMAP AUTH/NOOP on 23 December 2026. That success is not permission to send PEC mail or invoices."
        : "Owner confirmed SMTP and IMAP AUTH/NOOP on 23 December 2026. That connection success is not permission to send PEC mail or invoices. Automatic send stays off. Owner manual PEC to sdi01@pec.fatturapa.it (or AdE Portale) remains the free path after invoice approval and tax gates."
    },
    owner_actions: [
      "Approve invoice in Owner Finance",
      "Download validated XML from Owner Finance",
      "From " + OWNER_PEC + " send PEC with XML attachment to " + OFFICIAL_SDI_PEC.first_send_address + " (or assigned sdiXX)",
      "Optional secondary: Login AdE Fatture e Corrispettivi with SPID/CIE and upload XML",
      "Register SdI receipt (RC/NS/…) via finance action sdi_register_receipt",
      "On NS: fix → needs_correction → re-validate → re-prepare"
    ],
    document_number: doc && doc.document_number,
    validation: validation || null,
    sole_auth_blocker_when_xml_ready:
      blockers.length === 0
        ? "Owner must send from authorized PEC " +
          OWNER_PEC +
          " to " +
          OFFICIAL_SDI_PEC.first_send_address +
          " (or use AdE Portale with SPID/CIE). Owner AUTH/NOOP succeeded; that is not permission to send. Automatic send stays off."
        : null
  };
}

/**
 * Register an Owner-provided SdI receipt — never invents acceptance.
 * Also accepts assigned subsequent PEC address from first SdI response.
 */
function registerSdiReceipt(input) {
  const i = input || {};
  const code = String(i.receipt_code || i.esito || "")
    .trim()
    .toUpperCase();
  if (!code) {
    return { ok: false, error: "receipt_code_required", accepted: false };
  }
  if (i.force_accepted === true) {
    return {
      ok: false,
      error: "force_accepted_forbidden",
      accepted: false,
      note: "SdI acceptance cannot be forced/faked."
    };
  }
  const prior = Array.isArray(i.existing_receipts) ? i.existing_receipts : [];
  const duplicateReceipt = prior.some(function (row) {
    if (!row) return false;
    return (
      String(row.receipt_code || "")
        .trim()
        .toUpperCase() === code
    );
  });
  if (duplicateReceipt) {
    return {
      ok: false,
      error: "duplicate_receipt_registration",
      accepted: false,
      note: "The same SdI receipt is already registered for this document."
    };
  }

  const knownEsiti = ["RC", "NS", "MC", "NE", "DT", "AT", "ACCEPT", "REJECT", "SCARTO"];
  if (knownEsiti.indexOf(code) < 0) {
    return {
      ok: false,
      error: "unsupported_receipt_code",
      accepted: false,
      supported_codes: ["RC", "NS", "MC", "NE", "DT", "AT"],
      note: "Only official SdI esito codes may be registered."
    };
  }

  const rejected = code === "NS" || code === "REJECT" || code === "SCARTO";
  const accepted =
    code === "RC" || code === "ACCEPT" || (code === "NE" && i.customer_accepted === true);
  const intermediate = code === "MC" || code === "DT" || code === "AT" || (code === "NE" && !accepted);

  let assignedPec = null;
  const rawAssigned = String(i.assigned_sdi_pec || i.sdi_pec_assigned || "")
    .trim()
    .toLowerCase();
  if (rawAssigned) {
    if (!/^sdi\d{2}@pec\.fatturapa\.it$/.test(rawAssigned)) {
      return {
        ok: false,
        error: "invalid_assigned_sdi_pec_format",
        accepted: false,
        note: "Only store sdiXX@pec.fatturapa.it addresses communicated by SdI."
      };
    }
    assignedPec = rawAssigned;
  }

  const status = rejected
    ? "rejected"
    : accepted
      ? "accepted"
      : intermediate
        ? "submitted_by_owner"
        : "submitted_by_owner";

  const lifecycle = mapSdiLifecycleStatus({
    receipt_code: code,
    registered_status: status,
    customer_accepted: i.customer_accepted === true,
    needs_correction: rejected
  });

  return {
    ok: true,
    receipt_code: code,
    accepted: accepted && !rejected,
    rejected: rejected,
    intermediate: intermediate && !rejected && !accepted,
    status: status,
    lifecycle_status: lifecycle,
    evidence_ref: i.evidence_ref || null,
    assigned_sdi_pec: assignedPec,
    channel: i.channel || "pec",
    registered_at: new Date().toISOString(),
    note: accepted
      ? "Owner-registered positive SdI receipt — not agent-fabricated."
      : rejected
        ? "Owner-registered scarto/reject — lifecycle=needs_correction; fix XML and reissue."
        : "Owner-registered intermediate SdI notice (" +
          code +
          ") — lifecycle=sent; not acceptance."
  };
}

/**
 * Mark Owner-confirmed PEC send (pending → sent) without inventing SdI accept.
 */
function registerOwnerPecSend(input) {
  const i = input || {};
  if (i.owner_confirmed_send !== true) {
    return {
      ok: false,
      error: "owner_confirmed_send_required",
      transmitted_by_agent: false,
      note: "Agent never sends PEC; Owner must confirm manual send from authorized mailbox."
    };
  }
  if (i.fake_accept === true || i.force_accepted === true) {
    return {
      ok: false,
      error: "fake_accept_forbidden",
      transmitted_by_agent: false
    };
  }
  const existing = i.existing_document || {};
  const meta = existing.metadata || {};
  const life = String(
    existing.sdi_status || meta.sdi_lifecycle || ""
  )
    .trim()
    .toLowerCase();
  if (
    i.already_registered === true ||
    existing.sdi_submitted === true ||
    life === "sent" ||
    life === "accepted" ||
    (meta.owner_pec_send && meta.owner_pec_send.ok === true)
  ) {
    return {
      ok: false,
      error: "duplicate_pec_send_registration",
      transmitted_by_agent: false,
      accepted: false,
      note: "This document already has an owner PEC send registration. A second send mark is refused."
    };
  }
  return {
    ok: true,
    transmitted_by_agent: false,
    status: "submitted_by_owner",
    lifecycle_status: "sent",
    channel: "pec",
    to: i.to || OFFICIAL_SDI_PEC.first_send_address,
    from: OWNER_PEC,
    evidence_ref: i.evidence_ref || null,
    registered_at: new Date().toISOString(),
    note: "Owner confirmed PEC send to SdI — awaiting RC/NS registration. Not SdI acceptance."
  };
}

/**
 * Map lifecycle labels onto the documents.sdi_status check constraint.
 * "sent" and "needs_correction" are lifecycle values, not stored sdi_status values.
 */
function mapSdiStatusForDb(lifecycle) {
  const life = String(lifecycle || "")
    .trim()
    .toLowerCase();
  if (life === "accepted") return "accepted";
  if (life === "rejected" || life === "needs_correction") return "rejected";
  if (life === "ready") return "ready";
  if (
    life === "queued" ||
    life === "sent" ||
    life === "pending_send" ||
    life === "submitted" ||
    life === "submitted_by_owner"
  ) {
    return "queued";
  }
  return "queued";
}

function buildSdiOpsInventory(env) {
  const creds = detectTransmitterCredentials(env);
  const rf19 = buildExactRf19Preconditions();
  return {
    ok: true,
    version: "has78-sdi-ops-1",
    live_submit: false,
    fake_accept_forbidden: true,
    preferred_path: PEC_SDI_SEND,
    secondary_path: ADE_PORTALE,
    /* HAS-73 compat */
    preferred_path_ade_compat: ADE_PORTALE,
    pec_path: PEC_OPS,
    pec_sdi_send: PEC_SDI_SEND,
    official_sdi_pec: OFFICIAL_SDI_PEC,
    transmitter_credentials: creds,
    receipt_statuses: SDI_RECEIPT_STATUSES,
    lifecycle_statuses: SDI_LIFECYCLE_STATUSES,
    rf19_preconditions: rf19,
    sole_send_blocker_when_xml_unlocked:
      "Owner manual send from " +
      OWNER_PEC +
      " to " +
      OFFICIAL_SDI_PEC.first_send_address +
      " (free PEC) or AdE Portale SPID/CIE. Mailbox AUTH/NOOP success does not authorize automatic send.",
    flow: PEC_SDI_SEND.flow,
    cost_eur: 0
  };
}

module.exports = {
  OWNER_PEC,
  OFFICIAL_SDI_PEC,
  ADE_PORTALE,
  PEC_OPS,
  PEC_SDI_SEND,
  SDI_RECEIPT_STATUSES,
  SDI_LIFECYCLE_STATUSES,
  detectTransmitterCredentials,
  buildExactRf19Preconditions,
  mapSdiLifecycleStatus,
  mapSdiStatusForDb,
  buildPecSdiMessagePackage,
  prepareSdiSendPackage,
  registerSdiReceipt,
  registerOwnerPecSend,
  buildSdiOpsInventory
};
