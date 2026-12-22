"use strict";

/**
 * Isolated MIME intake for SdI receipts.
 * Extracts the XML attachment from a provided message and matches it to a
 * recorded invoice. Does not open a live mailbox and does not FETCH.
 */

const { verifyPecMessageAuthenticity } = require("./havkar-pec-message-auth.cjs");
const { validateSdiReceiptMessage } = require("./havkar-sdi-receipt-validate.cjs");

function decodeBody(body, encoding) {
  const enc = String(encoding || "").toLowerCase();
  const text = String(body || "");
  if (enc === "base64") {
    return Buffer.from(text.replace(/\s+/g, ""), "base64").toString("utf8");
  }
  if (enc === "quoted-printable") {
    return text
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-Fa-f]{2})/g, function (_, hex) {
        return String.fromCharCode(parseInt(hex, 16));
      });
  }
  return text;
}

function headerMap(headerText) {
  const headers = {};
  String(headerText || "")
    .replace(/\r?\n[ \t]/g, " ")
    .split(/\r?\n/)
    .forEach(function (line) {
      const idx = line.indexOf(":");
      if (idx < 1) return;
      headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    });
  return headers;
}

function splitHeaderBody(raw) {
  const text = String(raw || "");
  const idx = text.search(/\r?\n\r?\n/);
  if (idx < 0) return { headers: headerMap(text), body: "" };
  const sep = text[idx] === "\r" ? 4 : 2;
  return {
    headers: headerMap(text.slice(0, idx)),
    body: text.slice(idx + sep)
  };
}

function boundaryOf(contentType) {
  const m = String(contentType || "").match(/boundary="?([^";]+)"?/i);
  return m ? m[1] : "";
}

function filenameOf(headers) {
  const disp = headers["content-disposition"] || "";
  const type = headers["content-type"] || "";
  const m =
    disp.match(/filename\*?=(?:UTF-8''|")?([^\";]+)/i) ||
    type.match(/name\*?=(?:UTF-8''|")?([^\";]+)/i);
  return m ? m[1].replace(/"$/, "").trim() : "";
}

function walkParts(raw, out) {
  const parsed = splitHeaderBody(raw);
  const type = parsed.headers["content-type"] || "text/plain";
  if (/^multipart\//i.test(type)) {
    const boundary = boundaryOf(type);
    if (!boundary) return;
    const parts = parsed.body.split("--" + boundary);
    parts.forEach(function (part) {
      const trimmed = part.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
      if (!trimmed || trimmed === "--" || trimmed.indexOf("--") === 0) return;
      walkParts(trimmed, out);
    });
    return;
  }
  const filename = filenameOf(parsed.headers);
  const decoded = decodeBody(parsed.body.replace(/\r?\n$/, ""), parsed.headers["content-transfer-encoding"]);
  out.push({
    filename: filename,
    content_type: type,
    content: decoded
  });
}


function extractEmbeddedOriginalMessage(rawMime) {
  const parts = [];
  walkParts(rawMime, parts);
  const original = parts.find(function (part) {
    return /message\/rfc822/i.test(part.content_type || "") ||
      /^original message/i.test(part.filename || "");
  });
  return original ? original.content : "";
}

function extractSignedPayload(rawMime) {
  const text = String(rawMime || "");
  if (!/multipart\/signed/i.test(text)) return text;
  const parsed = splitHeaderBody(text);
  const boundary = boundaryOf(parsed.headers["content-type"] || "");
  if (!boundary) return text;
  const parts = parsed.body.split("--" + boundary);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].replace(/^\r?\n/, "");
    if (!part || part.indexOf("--") === 0) continue;
    if (/application\/(?:pkcs7|x-pkcs7)-signature/i.test(part)) continue;
    if (!/^(?:From|MIME-Version|Content-Type|To|Subject):/im.test(part)) continue;
    return part.replace(/\r?\n$/, "");
  }
  return text;
}

/**
 * Isolated path: authenticate the provided MIME, fetch the XML attachment,
 * and match it to the recorded invoice. No IMAP.
 */
function looksLikeXmlReceipt(body) {
  return /<(?:[A-Za-z0-9_]+:)?(?:RicevutaConsegna|NotificaScarto|NotificaMancataConsegna|FileMetadati|MetadatiInvioFile|NotificaEsito|NotificaDecorrenzaTermini|AttestazioneTrasmissioneFattura)\b/.test(
    String(body || "")
  );
}

function extractXmlAttachmentsFromMime(rawMime) {
  const parts = [];
  walkParts(rawMime, parts);
  return parts.filter(function (part) {
    const name = String(part.filename || "");
    const body = String(part.content || "");
    // A .p7m envelope is accepted only when the decoded body is already XML.
    // Opaque signed binary is not treated as a receipt XML attachment.
    if (/\.p7m$/i.test(name) && !looksLikeXmlReceipt(body)) return false;
    return (/\.xml(?:\.p7m)?$/i.test(name) || /xml/i.test(part.content_type || "")) &&
      looksLikeXmlReceipt(body);
  }).map(function (part) {
    return {
      filename: part.filename,
      xml: part.content
    };
  });
}

async function intakeIsolatedReceiptMime(input) {
  const i = input || {};
  const raw = String(i.raw_mime || "");
  const pec = await verifyPecMessageAuthenticity(raw, {
    isolated_test: i.isolated_test === true,
    trust_anchors_pem: i.pec_trust_anchors_pem,
    now: i.now
  });
  if (!pec.ok) {
    return {
      ok: false,
      confirm_invoice: false,
      pec_message_authentic: false,
      xml_attachment_fetched: false,
      reasons: pec.reasons.slice(),
      error: pec.error,
      pec: pec
    };
  }

  const payload = extractSignedPayload(raw);
  const attachments = extractXmlAttachmentsFromMime(payload);
  if (!attachments.length) {
    return {
      ok: false,
      confirm_invoice: false,
      pec_message_authentic: true,
      xml_attachment_fetched: false,
      attachment_count: 0,
      reasons: ["xml_attachment_missing"],
      error: "subject_or_sender_alone_cannot_confirm_invoice"
    };
  }
  const embedded = extractEmbeddedOriginalMessage(payload);
  const inner = splitHeaderBody(embedded || payload);
  const from = inner.headers.from || i.from || "";
  const validated = validateSdiReceiptMessage({
    from: from,
    subject: i.subject || splitHeaderBody(raw).headers.subject || "",
    attachments: attachments,
    expected: i.expected || {},
    seen_keys: i.seen_keys || [],
    isolated_test: i.isolated_test === true,
    trust_anchors_pem: i.sdi_trust_anchors_pem,
    now: i.now,
    pec_message_authentic: true
  });

  return {
    ok: validated.ok === true,
    confirm_invoice: validated.confirm_invoice === true,
    pec_message_authentic: true,
    xml_attachment_fetched: attachments.length > 0,
    attachment_count: attachments.length,
    receipt: validated,
    reasons: validated.reasons || [],
    error: validated.error || null
  };
}

module.exports = {
  extractXmlAttachmentsFromMime,
  intakeIsolatedReceiptMime
};
