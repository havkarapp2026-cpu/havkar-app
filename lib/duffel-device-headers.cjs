/*
 * HAVKAR — Duffel end-traveller device headers
 *
 * Official docs (https://duffel.com/docs/api/overview/making-requests/device-details):
 * - x-duffel-device-ip: valid IPv4 or IPv6 of the traveller device
 * - x-duffel-device-user-agent: traveller device user agent
 * Supported on: create order, create payment, confirm order change,
 *   create stays booking, create cars booking.
 *
 * Privacy: helpers never persist IP/UA. Callers must not log raw IP.
 * Invalid / missing values are omitted (never forged or hard-coded).
 */

"use strict";

const IPV4_RE =
  /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

function cleanHeaderValue(value) {
  if (Array.isArray(value)) {
    value = value[0];
  }
  if (typeof value !== "string") {
    return "";
  }
  return value.trim();
}

/**
 * Validate IPv4 or IPv6. Rejects empty, hostnames, and forged junk.
 * Uses Node net.isIP when available; falls back to conservative regex.
 */
function isValidIpAddress(value) {
  const ip = cleanHeaderValue(value);
  if (!ip || ip.length > 45) {
    return false;
  }
  // Reject obvious forgeries / placeholders.
  if (
    ip === "0.0.0.0" ||
    ip === "::" ||
    ip === "unknown" ||
    /[^0-9a-fA-F:.]/.test(ip)
  ) {
    return false;
  }

  try {
    const net = require("node:net");
    if (typeof net.isIP === "function") {
      return net.isIP(ip) !== 0;
    }
  } catch (_err) {
    /* fall through */
  }

  if (IPV4_RE.test(ip)) {
    return true;
  }

  // Conservative IPv6: must contain ':' and only hex/colon/dot chars.
  if (ip.includes(":") && /^[0-9a-fA-F:.]+$/.test(ip)) {
    return true;
  }

  return false;
}

/**
 * Derive client IP from trusted proxy headers on Vercel.
 * Prefer first hop of x-forwarded-for, then x-real-ip.
 * Never invent a value.
 */
function extractClientIp(req) {
  const headers = (req && req.headers) || {};

  const forwarded = cleanHeaderValue(headers["x-forwarded-for"]);
  if (forwarded) {
    const firstHop = forwarded.split(",")[0].trim();
    if (isValidIpAddress(firstHop)) {
      return firstHop;
    }
  }

  const realIp = cleanHeaderValue(headers["x-real-ip"]);
  if (isValidIpAddress(realIp)) {
    return realIp;
  }

  return null;
}

function extractClientUserAgent(req) {
  const ua = cleanHeaderValue((req && req.headers && req.headers["user-agent"]) || "");
  if (!ua || ua.length > 512) {
    return null;
  }
  return ua;
}

/**
 * Build optional Duffel device headers. Omits keys when unavailable.
 */
function buildDuffelDeviceHeaders(req) {
  const out = {};
  const ip = extractClientIp(req);
  const ua = extractClientUserAgent(req);

  if (ip) {
    out["x-duffel-device-ip"] = ip;
  }
  if (ua) {
    out["x-duffel-device-user-agent"] = ua;
  }

  return out;
}

module.exports = {
  isValidIpAddress,
  extractClientIp,
  extractClientUserAgent,
  buildDuffelDeviceHeaders,
  cleanHeaderValue
};
