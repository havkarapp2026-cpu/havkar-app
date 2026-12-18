"use strict";

const {
  verifyDuffelWebhookSignature,
  HANDLED_TYPES,
  recordWebhookEvent
} = require("./duffel-webhook.cjs");
const { getSupabaseAdmin } = require("./tickets-flight-auth.cjs");
const { recordReconciliationHook } = require("./tickets-flight-ledger.cjs");

const config = {
  api: {
    bodyParser: false
  }
};

async function getRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }

  const secret = String(process.env.DUFFEL_WEBHOOK_SECRET || "").trim();
  if (!secret) {
    return res.status(503).json({
      ok: false,
      error: "Duffel webhook secret is not configured."
    });
  }

  const rawBody = await getRawBody(req);
  const signature = req.headers["x-duffel-signature"] || req.headers["X-Duffel-Signature"];
  const verified = verifyDuffelWebhookSignature(secret, signature, rawBody);
  if (!verified.ok) {
    return res.status(400).json({ ok: false, error: "Invalid webhook signature." });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ ok: false, error: "Invalid webhook payload." });
  }

  const admin = getSupabaseAdmin(process.env);
  if (!admin) {
    return res.status(500).json({ ok: false, error: "Server configuration error" });
  }

  const recorded = await recordWebhookEvent(admin, event);
  if (recorded.duplicate) {
    return res.status(200).json({ ok: true, duplicate: true });
  }

  if (event && HANDLED_TYPES.has(event.type)) {
    const data = event.data && event.data.object ? event.data.object : event.data || {};
    const duffelOrderId = data.order_id || data.id || event.idempotency_key || null;
    if (duffelOrderId && event.type !== "ping.triggered") {
      const patch = { updated_at: new Date().toISOString() };
      if (event.type === "order.created") patch.status = "issued";
      if (event.type === "order.creation_failed") patch.status = "failed";
      if (event.type === "order_cancellation.confirmed") patch.status = "cancelled";
      if (event.type === "air.payment.succeeded") patch.payment_status = "paid";
      if (event.type === "air.payment.failed") patch.payment_status = "failed";
      await admin
        .from("ticket_flight_orders")
        .update(patch)
        .eq("duffel_order_id", duffelOrderId);
      await recordReconciliationHook(admin, {
        source: "duffel_webhook",
        event_type: event.type,
        external_id: event.id,
        status: "recorded"
      });
    }
    await admin
      .from("ticket_flight_webhook_events")
      .update({ processed: true })
      .eq("duffel_event_id", event.id);
  }

  return res.status(200).json({ ok: true, received: event.type || null });
}

module.exports = handler;
module.exports.config = config;
