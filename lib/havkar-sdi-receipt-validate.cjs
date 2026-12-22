"use strict";

/**
 * Isolated SdI receipt validation.
 * Subject or sender alone never confirms an invoice.
 * A Signature element alone never confirms an invoice.
 * Live mailbox FETCH is not performed here.
 */

const crypto = require("crypto");
const { verifySdiReceiptCryptography } = require("./havkar-sdi-receipt-crypto.cjs");

const RECEIPT_ROOTS = Object.freeze({
  RicevutaConsegna: "RC",
  NotificaScarto: "NS",
  NotificaMancataConsegna: "MC",
  FileMetadati: "MT",
  MetadatiInvioFile: "MT",
  NotificaEsito: "NE",
  NotificaDecorrenzaTermini: "DT",
  AttestazioneTrasmissioneFattura: "AT"
});

const FPR12_CONFIRM_CODES = Object.freeze({ RC: true, NS: true, MC: true });
const OFFICIAL_RECEIPT_FILE_RE =
  /^IT[A-Z0-9]{11,16}_[A-Za-z0-9]{1,20}_(RC|NS|MC|MT|NE|DT|AT)_[A-Za-z0-9]{1,3}\.xml(?:\.p7m)?$/i;
const INVOICE_FILE_RE = /^IT[A-Z0-9]{11,16}_[A-Za-z0-9]{1,20}\.xml(?:\.p7m)?$/i;

function textOf(xml, tag) {
  const re = new RegExp(
    "<(?:[A-Za-z0-9_]+:)?" + tag + "(?:\\s[^>]*)?>([^<]*)</(?:[A-Za-z0-9_]+:)?" + tag + ">",
    "i"
  );
  const m = String(xml || "").match(re);
  return m ? m[1].trim() : "";
}

function rootName(xml) {
  const m = String(xml || "").match(
    /<(?:[A-Za-z0-9_]+:)?([A-Za-z][A-Za-z0-9_]*)\b/
  );
  return m ? m[1] : "";
}

function hasXmlSignature(xml) {
  return /<(?:[A-Za-z0-9_]+:)?Signature\b/i.test(String(xml || ""));
}

function isOfficialSdiSender(from) {
  const f = String(from || "").toLowerCase();
  return /(?:^|[<\s])sdi\d{2}@pec\.fatturapa\.it(?:>|$|\s)/.test(f) ||
    /sdi\d{2}@pec\.fatturapa\.it/.test(f);
}

function receiptDedupeKey(parts) {
  return [
    String(parts.receipt_code || ""),
    String(parts.identificativo_sdi || ""),
    String(parts.nome_file || ""),
    String(parts.attachment_name || "")
  ].join("|");
}

/**
 * Validate one PEC message that claims to be an official SdI receipt.
 * expected:
 *   invoice_file_name, document_number, partita_iva, identificativo_sdi (optional)
 * seenKeys: array or Set of previously accepted dedupe keys
 */
function validateSdiReceiptMessage(input) {
  const i = input || {};
  const expected = i.expected || {};
  const reasons = [];

  const fromOk = isOfficialSdiSender(i.from);
  if (!fromOk) reasons.push("sender_not_official_sdi");

  if (i.pec_message_authentic !== true) {
    reasons.push("pec_message_authenticity_not_verified");
  }

  const attachments = Array.isArray(i.attachments) ? i.attachments : [];
  const xmlAtt = attachments.find(function (att) {
    const name = String((att && (att.filename || att.file_name)) || "");
    const body = String((att && (att.xml || att.content)) || "");
    return /\.xml(?:\.p7m)?$/i.test(name) && body.trim().length > 0;
  });

  if (!xmlAtt) {
    reasons.push("xml_attachment_missing");
    return {
      ok: false,
      confirm_invoice: false,
      header_only: true,
      signature_cryptographically_verified: false,
      pec_message_authentic: i.pec_message_authentic === true,
      reasons: reasons,
      error: "subject_or_sender_alone_cannot_confirm_invoice"
    };
  }

  const attachmentName = String(xmlAtt.filename || xmlAtt.file_name || "").trim();
  const xml = String(xmlAtt.xml || xmlAtt.content || "");
  if (!OFFICIAL_RECEIPT_FILE_RE.test(attachmentName)) {
    reasons.push("attachment_name_not_official_sdi_receipt");
  }

  const root = rootName(xml);
  const codeFromRoot = RECEIPT_ROOTS[root] || null;
  const codeFromName = (attachmentName.match(/_(RC|NS|MC|MT|NE|DT|AT)_/i) || [])[1];
  const receiptCode = codeFromRoot || (codeFromName ? codeFromName.toUpperCase() : null);
  if (!codeFromRoot) reasons.push("xml_root_not_official_sdi_receipt");
  if (codeFromName && codeFromRoot && codeFromName.toUpperCase() !== codeFromRoot) {
    reasons.push("filename_code_does_not_match_xml_root");
  }

  const identificativo = textOf(xml, "IdentificativoSdI");
  const nomeFile = textOf(xml, "NomeFile");
  if (!identificativo) reasons.push("identificativo_sdi_missing");
  if (!nomeFile) reasons.push("nome_file_missing");

  if (expected.invoice_file_name) {
    if (nomeFile !== String(expected.invoice_file_name)) {
      reasons.push("invoice_file_name_mismatch");
    }
  } else if (nomeFile && !INVOICE_FILE_RE.test(nomeFile)) {
    reasons.push("nome_file_not_official_invoice_name");
  }

  if (expected.partita_iva) {
    const piva = String(expected.partita_iva).replace(/\D/g, "");
    if (piva && nomeFile && nomeFile.indexOf(piva) < 0 && attachmentName.indexOf(piva) < 0) {
      reasons.push("partita_iva_mismatch");
    }
  }

  if (expected.identificativo_sdi && identificativo &&
      String(expected.identificativo_sdi) !== identificativo) {
    reasons.push("identificativo_sdi_mismatch");
  }

  if (expected.document_number) {
    const numero = textOf(xml, "NumeroFattura") || textOf(xml, "Numero");
    if (numero && numero !== String(expected.document_number)) {
      reasons.push("document_number_mismatch");
    }
  }

  const signed = hasXmlSignature(xml);
  if (!signed) reasons.push("xml_signature_missing");

  const cryptoResult = verifySdiReceiptCryptography(xml, {
    isolated_test: i.isolated_test === true,
    trust_anchors_pem: i.trust_anchors_pem,
    now: i.now
  });
  if (!cryptoResult.signature_cryptographically_verified) {
    (cryptoResult.reasons || []).forEach(function (reason) {
      if (reasons.indexOf(reason) < 0) reasons.push(reason);
    });
    if (reasons.indexOf("signature_not_cryptographically_verified") < 0) {
      reasons.push("signature_not_cryptographically_verified");
    }
  }

  const key = receiptDedupeKey({
    receipt_code: receiptCode,
    identificativo_sdi: identificativo,
    nome_file: nomeFile,
    attachment_name: attachmentName
  });
  const seen = i.seen_keys;
  const already =
    seen &&
    (typeof seen.has === "function" ? seen.has(key) : seen.indexOf(key) >= 0);
  if (already) reasons.push("duplicate_receipt");

  const flowOk = receiptCode && FPR12_CONFIRM_CODES[receiptCode] === true;
  if (receiptCode && !flowOk) reasons.push("receipt_code_not_fpr12_transmitter_outcome");

  const ok = reasons.length === 0;
  return {
    ok: ok,
    confirm_invoice: ok,
    header_only: false,
    receipt_code: receiptCode,
    invoice_flow: flowOk ? "FPR12" : receiptCode ? "other" : null,
    attachment_name: attachmentName,
    identificativo_sdi: identificativo || null,
    nome_file: nomeFile || null,
    sender_official: fromOk,
    pec_message_authentic: i.pec_message_authentic === true,
    signature_element_present: signed,
    signature_value_verified: cryptoResult.signature_value_verified === true,
    certificate_currently_valid: cryptoResult.certificate_currently_valid === true,
    trust_chain_verified: cryptoResult.trust_chain_verified === true,
    signature_cryptographically_verified: cryptoResult.signature_cryptographically_verified === true,
    official_trust_material_verified: cryptoResult.official_trust_material_verified === true,
    dedupe_key: key,
    dedupe_sha256: crypto.createHash("sha256").update(key).digest("hex"),
    reasons: reasons,
    error: ok ? null : reasons[0]
  };
}

module.exports = {
  RECEIPT_ROOTS,
  validateSdiReceiptMessage,
  isOfficialSdiSender,
  receiptDedupeKey
};
