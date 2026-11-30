"use strict";

/**
 * Messenger-safe Delivery notifications with idempotent dedupe keys.
 * Dedupe is scoped per user_id (UNIQUE(user_id, dedupe_key)) — never global.
 * Never invents delivery/read state. Duplicate inserts are treated as success (no second send).
 */

const ALLOWED_TYPES = new Set([
  "request_received",
  "mission_accepted",
  "status_change",
  "approaching",
  "delivered",
  "problem_or_delay",
  "docs_review",
  "fleet_update",
  "taxi_intent_saved"
]);

const ALLOWED_CHANNELS = new Set(["in_app", "messenger", "push"]);

function buildDedupeKey(parts) {
  const p = parts || {};
  const type = String(p.event_type || "").trim();
  const userId = String(p.user_id || "").trim();
  const deliveryId = p.delivery_id != null ? String(p.delivery_id) : "none";
  const status = String(p.status || p.phase || "na").trim();
  const extra = String(p.extra || "").trim() || "x";
  return ["dlv", type, userId, deliveryId, status, extra].join(":");
}

/**
 * Insert a notification event. On unique violation, returns duplicated=true without re-sending.
 * @param {object} admin - Supabase service-role client (or authenticated client for own rows)
 * @param {object} event
 */
async function recordDeliveryNotification(admin, event) {
  const e = event || {};
  const eventType = String(e.event_type || "").trim();
  const channel = String(e.channel || "in_app").trim();
  const userId = String(e.user_id || "").trim();

  if (!userId) {
    return { ok: false, error: "user_id_required" };
  }
  if (!ALLOWED_TYPES.has(eventType)) {
    return { ok: false, error: "invalid_event_type" };
  }
  if (!ALLOWED_CHANNELS.has(channel)) {
    return { ok: false, error: "invalid_channel" };
  }

  const dedupeKey =
    String(e.dedupe_key || "").trim() ||
    buildDedupeKey({
      event_type: eventType,
      user_id: userId,
      delivery_id: e.delivery_id,
      status: e.status,
      extra: e.extra
    });

  const row = {
    user_id: userId,
    delivery_id: e.delivery_id != null ? Number(e.delivery_id) : null,
    event_type: eventType,
    dedupe_key: dedupeKey,
    channel,
    payload_json: e.payload_json && typeof e.payload_json === "object" ? e.payload_json : {},
    messenger_thread_id: e.messenger_thread_id || null
  };

  const { data, error } = await admin
    .from("delivery_notification_events")
    .insert(row)
    .select("id,dedupe_key,created_at,event_type,channel")
    .maybeSingle();

  if (error) {
    const msg = String(error.message || error.code || "");
    // Unique violation → already notified; Messenger-safe no-dupe.
    if (
      error.code === "23505" ||
      /duplicate|unique/i.test(msg)
    ) {
      return {
        ok: true,
        duplicated: true,
        dedupe_key: dedupeKey,
        sent: false,
        note: "Duplicate suppressed — no second Messenger/in-app notification."
      };
    }
    return { ok: false, error: msg || "insert_failed" };
  }

  return {
    ok: true,
    duplicated: false,
    sent: true,
    event: data,
    dedupe_key: dedupeKey,
    messenger_note:
      channel === "messenger"
        ? "Recorded once for Messenger bridge — client must not re-post same dedupe_key."
        : "In-app ledger only."
  };
}

function notificationHonesty() {
  return {
    messenger_safe: true,
    dedupe_required: true,
    invent_read_state_forbidden: true,
    voice_video_armed: false,
    allowed_types: Array.from(ALLOWED_TYPES),
    allowed_channels: Array.from(ALLOWED_CHANNELS)
  };
}

module.exports = {
  ALLOWED_TYPES,
  ALLOWED_CHANNELS,
  buildDedupeKey,
  recordDeliveryNotification,
  notificationHonesty
};
