/*
 * HAVKAR — Duffel end-traveller device headers (trusted IP only)
 *
 * Official docs:
 * https://duffel.com/docs/api/overview/making-requests/device-details
 *
 * Trust model (Vercel):
 * 1) x-real-ip — platform-set client IP (preferred)
 * 2) x-vercel-forwarded-for — Vercel platform header when present
 * 3) right-most hop of x-forwarded-for — infrastructure-appended hop
 *    (left-most / arbitrary client-supplied XFF prefix is NOT trusted)
 *
 * Never use client-supplied x-duffel-device-* from the inbound request body/headers.
 * Invalid / missing → omit (never forge). No raw IP persistence in these helpers.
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

function isValidIpAddress(value) {
  const ip = cleanHeaderValue(value);
  if (!ip || ip.length > 45) {
    return false;
  }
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

  if (ip.includes(":") && /^[0-9a-fA-F:.]+$/.test(ip)) {
    return true;
  }

  return false;
}

/**
 * Pick the right-most valid IP from a comma-separated XFF list.
 * On reverse-proxy chains, the right-most hop is the one closest to
 * the trusted edge (Vercel). Left-most values can be client-spoofed.
 */
function rightMostValidIp(forwardedHeader) {
  const raw = cleanHeaderValue(forwardedHeader);
  if (!raw) {
    return null;
  }
  const parts = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if (isValidIpAddress(parts[i])) {
      return parts[i];
    }
  }
  return null;
}

/**
 * Derive client IP from trusted platform / proxy sources only.
 */
function extractClientIp(req) {
  const headers = (req && req.headers) || {};

  const realIp = cleanHeaderValue(headers["x-real-ip"]);
  if (isValidIpAddress(realIp)) {
    return realIp;
  }

  const vercelForwarded = cleanHeaderValue(headers["x-vercel-forwarded-for"]);
  if (vercelForwarded) {
    // Vercel may send a single IP or a list; use right-most trusted hop.
    const fromVercel = rightMostValidIp(vercelForwarded);
    if (fromVercel) {
      return fromVercel;
    }
  }

  const forwarded = cleanHeaderValue(headers["x-forwarded-for"]);
  if (forwarded) {
    const rightMost = rightMostValidIp(forwarded);
    if (rightMost) {
      return rightMost;
    }
  }

  return null;
}

function extractClientUserAgent(req) {
  const headers = (req && req.headers) || {};
  // Only the standard User-Agent request header (browser/device).
  // Ignore any client-supplied x-duffel-device-user-agent on the inbound request.
  const ua = cleanHeaderValue(headers["user-agent"]);
  if (!ua || ua.length > 512) {
    return null;
  }
  return ua;
}

/**
 * Build optional Duffel device headers. Omits keys when unavailable.
 * Explicitly ignores inbound x-duffel-device-* (spoofable by clients).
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
  rightMostValidIp,
  cleanHeaderValue
};
