"use strict";

/**
 * VIES helpers for Owner Finance Center.
 * Format-only must NEVER be labeled as live VIES.
 * Live checks are optional and may be disabled / outage-aware.
 */

const { validateEuVatId } = require("./havkar-ads-tax-sellability.cjs");

const VIES_SOAP_URL =
  "https://ec.europa.eu/taxation_customs/vies/services/checkVatService";

function formatOnlyCheck(vatId, countryHint) {
  const result = validateEuVatId(vatId, countryHint);
  return {
    check_mode: "format_only",
    format_valid: Boolean(result.ok && result.validated),
    live_valid: null,
    live_available: false,
    live_outage: false,
    vies_live_checked: false,
    vies_live_claimed: false,
    label: "FORMAT_ONLY_NOT_VIES",
    vat_id_normalized: result.normalized || result.vat_id || null,
    country_code: result.country || countryHint || null,
    detail: result,
    checked_at: new Date().toISOString()
  };
}

/**
 * Attempt live VIES SOAP check. On any failure → outage, never invent validity.
 * Disabled by default unless explicitly enabled via options.enableLive.
 */
async function liveViesCheck(vatId, countryHint, options) {
  const opts = options || {};
  const format = formatOnlyCheck(vatId, countryHint);
  if (!opts.enableLive) {
    return Object.assign({}, format, {
      check_mode: "format_only",
      note: "Live VIES disabled — format-only result. Do not label as live VIES."
    });
  }
  if (!format.format_valid || !format.vat_id_normalized || !format.country_code) {
    return Object.assign({}, format, {
      check_mode: "format_only",
      note: "Format invalid — live VIES not attempted"
    });
  }

  const countryCode = String(format.country_code).toUpperCase();
  const vatNumber = String(format.vat_id_normalized)
    .toUpperCase()
    .replace(new RegExp("^" + countryCode), "");

  const envelope =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
    'xmlns:urn="urn:ec.europa.eu:taxud:vies:services:checkVat:types">' +
    "<soapenv:Header/><soapenv:Body><urn:checkVat>" +
    "<urn:countryCode>" +
    countryCode +
    "</urn:countryCode><urn:vatNumber>" +
    vatNumber +
    "</urn:vatNumber></urn:checkVat></soapenv:Body></soapenv:Envelope>";

  const fetchImpl = opts.fetchImpl || fetch;
  try {
    const res = await fetchImpl(VIES_SOAP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        SOAPAction: ""
      },
      body: envelope
    });
    if (!res.ok) {
      return Object.assign({}, format, {
        check_mode: "live_vies",
        live_available: false,
        live_outage: true,
        live_valid: null,
        vies_live_checked: true,
        vies_live_claimed: false,
        label: "LIVE_VIES_OUTAGE",
        http_status: res.status,
        note: "VIES HTTP failure — outage recorded; validity unknown"
      });
    }
    const text = await res.text();
    const validMatch = text.match(/<valid>\s*(true|false)\s*<\/valid>/i);
    if (!validMatch) {
      return Object.assign({}, format, {
        check_mode: "live_vies",
        live_available: false,
        live_outage: true,
        live_valid: null,
        vies_live_checked: true,
        vies_live_claimed: false,
        label: "LIVE_VIES_OUTAGE",
        note: "VIES response unparseable — outage/unknown"
      });
    }
    const liveValid = String(validMatch[1]).toLowerCase() === "true";
    return Object.assign({}, format, {
      check_mode: "live_vies",
      live_available: true,
      live_outage: false,
      live_valid: liveValid,
      vies_live_checked: true,
      vies_live_claimed: true,
      label: liveValid ? "LIVE_VIES_VALID" : "LIVE_VIES_INVALID",
      note: "Live VIES result — distinct from format-only"
    });
  } catch (err) {
    return Object.assign({}, format, {
      check_mode: "live_vies",
      live_available: false,
      live_outage: true,
      live_valid: null,
      vies_live_checked: true,
      vies_live_claimed: false,
      label: "LIVE_VIES_OUTAGE",
      error: String((err && err.message) || err),
      note: "VIES network/error — outage recorded"
    });
  }
}

function assertNeverLabelFormatAsLive(check) {
  if (!check) return false;
  if (check.check_mode === "format_only" && check.vies_live_claimed === true) {
    return false;
  }
  if (check.label === "FORMAT_ONLY_NOT_VIES" && check.vies_live_claimed === true) {
    return false;
  }
  return true;
}

module.exports = {
  VIES_SOAP_URL,
  formatOnlyCheck,
  liveViesCheck,
  assertNeverLabelFormatAsLive
};
