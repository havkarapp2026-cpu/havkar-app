"use strict";

const crypto = require("node:crypto");

function parseDuffelSignature(header) {
  const raw = String(header || "").trim();
  if (!raw) return null;
  const parts = {};
  raw.split(",").forEach((pair) => {
    const idx = pair.indexOf("=");
    if (idx < 1) return;
    parts[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
  });
  if (!parts.t || !parts.v1) return null;
  return { t: parts.t, v1: parts.v1 };
}

function computeDuffelSignature(secret, timestamp, rawBody) {
  const payload = Buffer.concat([
    Buffer.from(String(timestamp), "utf8"),
    Buffer.from(".", "utf8"),
    Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ""), "utf8")
  ]);
  return crypto
    .createHmac("sha256", Buffer.from(String(secret), "utf8"))
    .update(payload)
    .digest("hex");
}

function verifyDuffelWebhookSignature(secret, header, rawBody, nowMs = Date.now()) {
  if (!secret) {
    return { ok: false, error: "webhook_secret_missing" };
  }
  const parsed = parseDuffelSignature(header);
  if (!parsed) {
    return { ok: false, error: "signature_missing" };
  }
  const ts = Number(parsed.t);
  if (!Number.isFinite(ts)) {
    return { ok: false, error: "timestamp_invalid" };
  }
  const ageMs = Math.abs(nowMs - ts * (String(parsed.t).length > 12 ? 1 : 1000));
  if (ageMs > 5 * 60 * 1000) {
    return { ok: false, error: "timestamp_expired" };
  }
  const expected = computeDuffelSignature(secret, parsed.t, rawBody);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(parsed.v1).toLowerCase(), "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "signature_mismatch" };
  }
  return { ok: true };
}

const HANDLED_TYPES = new Set([
  "order.created",
  "order.creation_failed",
  "air.order.changed",
  "order_cancellation.created",
  "order_cancellation.confirmed",
  "air.payment.succeeded",
  "air.payment.failed",
  "air.payment.cancelled",
  "air.payment.pending",
  "order.airline_initiated_change_detected",
  "ping.triggered"
]);

async function recordWebhookEvent(admin, event) {
  if (!admin || !event || !event.id) {
    return { ok: false, skipped: true };
  }
  const { data: existing, error: readError } = await admin
    .from("ticket_flight_webhook_events")
    .select("id,processed")
    .eq("duffel_event_id", event.id)
    .maybeSingle();
  if (readError) {
    const msg = String(readError.message || readError);
    if (/relation|does not exist|42P01/i.test(msg)) {
      return { ok: true, skipped: true, duplicate: false };
    }
    return { ok: false, error: msg };
  }
  if (existing) {
    return { ok: true, duplicate: true, processed: existing.processed === true };
  }
  const { error } = await admin.from("ticket_flight_webhook_events").insert({
    duffel_event_id: event.id,
    event_type: event.type || null,
    live_mode: event.live_mode === true,
    processed: false,
    payload_digest: crypto
      .createHash("sha256")
      .update(JSON.stringify({ id: event.id, type: event.type }))
      .digest("hex")
  });
  if (error) {
    if (/duplicate|unique/i.test(String(error.message || error))) {
      return { ok: true, duplicate: true };
    }
    return { ok: false, error: String(error.message || error) };
  }
  return { ok: true, duplicate: false };
}

module.exports = {
  parseDuffelSignature,
  computeDuffelSignature,
  verifyDuffelWebhookSignature,
  HANDLED_TYPES,
  recordWebhookEvent
};
