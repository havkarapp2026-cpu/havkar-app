"use strict";

/**
 * Events digital ticket QR helpers (HAS-75).
 * Payload format: HAVKAR:<TICKET_CODE> or HAVKAR:<TICKET_CODE>:<HMAC8>
 * Validation of entry remains server-side via havkar_check_in_event_ticket.
 * Does not invent paid status. Does not arm live charges.
 */

const crypto = require("crypto");

function normalizeTicketCode(raw) {
  const text = String(raw || "").trim().toUpperCase();
  if (!text) return "";
  let code = text;
  if (code.indexOf("HAVKAR:") === 0) {
    code = code.split(":")[1] || "";
  }
  return code.replace(/[^A-Z0-9]/g, "");
}

function parseTicketQrPayload(raw) {
  const text = String(raw || "").trim();
  if (!text) {
    return { ok: false, error: "empty_payload" };
  }
  const upper = text.toUpperCase();
  let code = "";
  let sig = null;
  if (upper.indexOf("HAVKAR:") === 0) {
    const parts = text.split(":");
    code = normalizeTicketCode(parts[1] || "");
    sig = parts[2] ? String(parts[2]).trim().toLowerCase() : null;
  } else {
    code = normalizeTicketCode(text);
  }
  if (!code || code.length < 6) {
    return { ok: false, error: "invalid_ticket_code" };
  }
  return { ok: true, ticket_code: code, signature: sig, raw: text };
}

function signTicketCode(ticketCode, secret) {
  const code = normalizeTicketCode(ticketCode);
  if (!code) return null;
  const key = String(secret || "").trim();
  if (!key) {
    return "HAVKAR:" + code;
  }
  const digest = crypto
    .createHmac("sha256", key)
    .update("havkar-event-ticket:" + code)
    .digest("hex")
    .slice(0, 8);
  return "HAVKAR:" + code + ":" + digest;
}

function verifyTicketQrPayload(raw, secret) {
  const parsed = parseTicketQrPayload(raw);
  if (!parsed.ok) return parsed;
  const key = String(secret || "").trim();
  if (!key) {
    return {
      ok: true,
      ticket_code: parsed.ticket_code,
      signature_required: false,
      signature_valid: parsed.signature == null ? true : null,
      note: "Unsigned QR accepted when EVENTS_TICKET_QR_HMAC_SECRET is unset"
    };
  }
  if (!parsed.signature) {
    return {
      ok: false,
      error: "signature_required",
      ticket_code: parsed.ticket_code
    };
  }
  const expected = signTicketCode(parsed.ticket_code, key);
  const expectedSig = expected && expected.split(":")[2];
  const valid =
    expectedSig &&
    expectedSig.length === parsed.signature.length &&
    crypto.timingSafeEqual(
      Buffer.from(expectedSig),
      Buffer.from(parsed.signature)
    );
  return {
    ok: valid === true,
    ticket_code: parsed.ticket_code,
    signature_required: true,
    signature_valid: valid === true,
    error: valid === true ? undefined : "signature_mismatch"
  };
}

function qrImageUrl(ticketCodeOrPayload, size) {
  const payload =
    String(ticketCodeOrPayload || "").indexOf("HAVKAR:") === 0
      ? String(ticketCodeOrPayload)
      : signTicketCode(ticketCodeOrPayload, process.env.EVENTS_TICKET_QR_HMAC_SECRET);
  const px = Math.max(120, Math.min(Number(size) || 160, 512));
  return (
    "https://api.qrserver.com/v1/create-qr-code/?size=" +
    px +
    "x" +
    px +
    "&data=" +
    encodeURIComponent(payload || "")
  );
}

module.exports = {
  normalizeTicketCode,
  parseTicketQrPayload,
  signTicketCode,
  verifyTicketQrPayload,
  qrImageUrl
};
