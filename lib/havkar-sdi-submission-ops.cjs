"use strict";

/**
 * HAS-73 — Official SdI submission operational paths (no fake send/accept).
 * Priority: free AdE Fatture e Corrispettivi. Secondary: Owner PEC ops inbox.
 * Auto-channel only if valid transmitter credentials already exist (they do not).
 */

const OWNER_PEC = "amirjalilnia@pec.it";

const ADE_PORTALE = Object.freeze({
  id: "ade_portale_fatture_e_corrispettivi",
  name: "Agenzia delle Entrate — Fatture e Corrispettivi",
  cost_eur: 0,
  url: "https://www.agenziaentrate.gov.it/portale/web/guest/schede/comunicazioni/fatture-e-corrispettivi",
  auth_required: ["SPID", "CIE", "CNS"],
  auto_submit_available: false,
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

const PEC_OPS = Object.freeze({
  id: "owner_pec_ops_inbox",
  name: "Owner PEC operational inbox for SdI esiti / correspondence",
  pec_address: OWNER_PEC,
  role: "receive_sdi_notifications_and_manual_ops",
  auto_send_available: false,
  reason_auto_off:
    "No PEC mailbox API credentials / SMTP / Aruba PEC token present in repo or Production env — agent cannot send or read PEC.",
  file_requirements: {
    inbound_esiti: "SdI notification XML/P7M attachments (RC/NS/MC/NE/DT)",
    outbound_not_primary:
      "PEC is NOT the primary free SdI transmitter for private FPR12; use AdE Portale upload. PEC Destinatario on invoice is customer delivery metadata when CodiceDestinatario=0000000."
  },
  destination: OWNER_PEC,
  response_codes: {
    RC: "Ricevuta di consegna — delivery to SdI/recipient confirmed",
    NS: "Notifica di scarto — rejection; fix XML and reissue",
    MC: "Mancata consegna — delivery failure to recipient mailbox/code",
    NE: "Notifica esito — customer outcome (accept/refuse where applicable)",
    DT: "Decorrenza termini — deadline notice"
  },
  error_handling: [
    "On NS: store scarto payload on sdi_submission, set status=rejected, do not mark accepted",
    "Fix XML validation issues, allocate new ProgressivoInvio / document number if required",
    "Re-prepare send package; Owner re-uploads via AdE",
    "On RC/NE positive: Owner registers accept with evidence id — never auto-fake",
    "Archive XML+PDF+esito under finance document archive"
  ]
});

const SDI_RECEIPT_STATUSES = Object.freeze([
  "prepared",
  "awaiting_owner_send",
  "submitted_by_owner",
  "accepted",
  "rejected",
  "scarto",
  "mancata_consegna",
  "archived"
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
    missing_preconditions: [
      {
        id: "ade_forfettario_accession_protocol_or_ricevuta",
        status: "MISSING",
        evidence_gap:
          "No AdE protocollo/ricevuta number for adesione al regime forfettario is stored in gates/docs. AA9/12 option 2 is a REQUEST (tax_start_date 2026-10-21). Esito 03/11/2026 matches companyRegistrationDate (Camera di Commercio), not an AdE forfettario accession protocol.",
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
 * Prepare an Owner-authorized send package — never transmits.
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

  const readyForOwnerManual =
    blockers.length === 0 && hasXml && xmlOk && !creds.auto_channel_allowed;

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
    blockers: blockers,
    preferred_channel: ADE_PORTALE,
    pec_ops: PEC_OPS,
    transmitter_credentials: creds,
    auto_channel: {
      available: creds.auto_channel_allowed,
      used: false,
      note: creds.auto_channel_allowed
        ? "Credentials detected by name only — still requires Owner-authorized send action."
        : "No transmitter/PEC API credentials — AdE Portale manual upload is the only free path."
    },
    owner_actions: [
      "Download validated XML from Owner Finance",
      "Login AdE Fatture e Corrispettivi with SPID/CIE",
      "Upload XML",
      "Register SdI receipt (RC/NS/…) via finance action sdi_register_receipt",
      "On NS: fix, re-validate, re-prepare"
    ],
    document_number: doc && doc.document_number,
    validation: validation || null,
    sole_auth_blocker_when_xml_ready:
      blockers.length === 0
        ? "Owner SPID/CIE login to AdE Portale (or connect paid transmitter with separate OK)"
        : null
  };
}

/**
 * Register an Owner-provided SdI receipt — never invents acceptance.
 */
function registerSdiReceipt(input) {
  const i = input || {};
  const code = String(i.receipt_code || i.esito || "")
    .trim()
    .toUpperCase();
  const allowed = ["RC", "NS", "MC", "NE", "DT", "AT", "MC", "ACCEPT", "REJECT"];
  if (!code) {
    return { ok: false, error: "receipt_code_required", accepted: false };
  }
  const rejected = code === "NS" || code === "REJECT" || code === "SCARTO";
  const accepted =
    i.force_accepted === true
      ? false /* never honor force */
      : code === "RC" || code === "ACCEPT" || (code === "NE" && i.customer_accepted === true);
  if (i.force_accepted === true) {
    return {
      ok: false,
      error: "force_accepted_forbidden",
      accepted: false,
      note: "SdI acceptance cannot be forced/faked."
    };
  }
  return {
    ok: true,
    receipt_code: code,
    accepted: accepted && !rejected,
    rejected: rejected,
    status: rejected ? "rejected" : accepted ? "accepted" : "submitted_by_owner",
    evidence_ref: i.evidence_ref || null,
    registered_at: new Date().toISOString(),
    note: accepted
      ? "Owner-registered positive SdI receipt — not agent-fabricated."
      : rejected
        ? "Owner-registered scarto/reject — fix XML and reissue."
        : "Owner-registered intermediate SdI notice."
  };
}

function buildSdiOpsInventory(env) {
  const creds = detectTransmitterCredentials(env);
  const rf19 = buildExactRf19Preconditions();
  return {
    ok: true,
    version: "has73-sdi-ops-1",
    live_submit: false,
    fake_accept_forbidden: true,
    preferred_path: ADE_PORTALE,
    pec_path: PEC_OPS,
    transmitter_credentials: creds,
    receipt_statuses: SDI_RECEIPT_STATUSES,
    rf19_preconditions: rf19,
    sole_send_blocker_when_xml_unlocked:
      "Owner SPID/CIE authentication to free AdE Fatture e Corrispettivi (no PEC mailbox API credentials present for auto-send).",
    flow: ADE_PORTALE.flow
  };
}

module.exports = {
  OWNER_PEC,
  ADE_PORTALE,
  PEC_OPS,
  SDI_RECEIPT_STATUSES,
  detectTransmitterCredentials,
  buildExactRf19Preconditions,
  prepareSdiSendPackage,
  registerSdiReceipt,
  buildSdiOpsInventory
};
