"use strict";

/**
 * Owner-only Duffel fraud review API.
 * No fake fraud webhook — Duffel docs list no fraud-specific webhook type.
 * Manual intake is the documented path for external/email alerts.
 * Fraud-alert email to info@havkar.online is a suggestion only; nothing is sent.
 */

const {
  buildFraudReviewEvent,
  recordFraudReviewEvent,
  computeFraudResponseDueAt,
  DEADLINE_TIMEZONE,
  normalizeIdempotencyKey
} = require("./duffel-fraud.cjs");

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

async function requireOwner(ctx) {
  const { req, authenticateUser, isPrimaryHavkarOwner } = ctx;
  const auth = await authenticateUser(req);
  if (!auth.user) {
    return {
      error: {
        status: 401,
        body: { ok: false, error: auth.error || "Authentication required" }
      }
    };
  }
  if (!(await isPrimaryHavkarOwner(auth.user.id))) {
    return {
      error: {
        status: 403,
        body: {
          ok: false,
          code: "OWNER_ONLY",
          error: "Only the primary HAVKAR Owner can access Duffel fraud review."
        }
      }
    };
  }
  return { user: auth.user };
}

function cleanText(value, max) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return text.slice(0, max || 2000);
}

async function listFraudEvents(admin, limit) {
  const capped = Math.max(1, Math.min(100, Number(limit) || 40));
  const events = await admin
    .from("duffel_fraud_review_events")
    .select(
      "id,created_at,duffel_request_id,error_type,error_code,http_status,endpoint,offer_id,user_id,live_mode,review_status,owner_notes,reviewed_at,reviewer_user_id,response_due_at,intake_source,deadline_timezone"
    )
    .order("created_at", { ascending: false })
    .limit(capped);

  if (events.error) {
    return { ok: false, error: events.error.message };
  }

  const rows = events.data || [];
  const ids = rows.map((r) => r.id).filter(Boolean);
  let actionsByEvent = {};
  if (ids.length) {
    const actions = await admin
      .from("duffel_fraud_review_actions")
      .select("id,event_id,created_at,actor_user_id,action,from_status,to_status,note")
      .in("event_id", ids)
      .order("created_at", { ascending: false });
    if (!actions.error && Array.isArray(actions.data)) {
      actionsByEvent = actions.data.reduce((acc, row) => {
        const key = String(row.event_id);
        if (!acc[key]) acc[key] = [];
        if (acc[key].length < 20) acc[key].push(row);
        return acc;
      }, {});
    }
  }

  const pending = rows.filter(
    (r) => r.review_status === "pending" || r.review_status === "in_review"
  ).length;
  const overdue = rows.filter((r) => {
    if (!(r.review_status === "pending" || r.review_status === "in_review")) {
      return false;
    }
    if (!r.response_due_at) return false;
    return new Date(r.response_due_at).getTime() < Date.now();
  }).length;

  return {
    ok: true,
    badge: {
      pending,
      overdue,
      deadline_timezone: DEADLINE_TIMEZONE,
      notifications: {
        in_app_badge: "operational",
        email: "not_wired_needs_owner_confirmation",
        suggested_alert_mailbox: "info@havkar.online",
        suggested_alert_mailbox_registered_internally: true,
        external_duffel_request_sent: false,
        slack: "not_wired_needs_external_connection"
      }
    },
    events: rows.map((row) => ({
      ...row,
      action_history: actionsByEvent[String(row.id)] || []
    }))
  };
}

async function handleDuffelFraudOwnerAction(ctx) {
  const { action, req, res, body, getSupabaseAdmin } = ctx;
  const gate = await requireOwner(ctx);
  if (gate.error) {
    return send(res, gate.error.status, gate.error.body);
  }

  const admin = getSupabaseAdmin();
  const act = String(action || "").trim();

  if (act === "duffel_fraud_owner_list" || act === "duffel_fraud_badge") {
    const listed = await listFraudEvents(admin, body && body.limit);
    if (!listed.ok) {
      return send(res, 500, { ok: false, error: listed.error || "List failed" });
    }
    return send(res, 200, listed);
  }

  if (act === "duffel_fraud_manual_intake") {
    const requestId = cleanText(body && body.duffel_request_id, 120);
    if (!requestId || requestId.length < 6) {
      return send(res, 400, {
        ok: false,
        error: "duffel_request_id is required for traceable manual intake."
      });
    }
    const note = cleanText(body && body.note, 2000);
    const eventRow = buildFraudReviewEvent({
      requestId,
      errorType: cleanText(body && body.error_type, 80) || "fraud_error",
      errorCode: cleanText(body && body.error_code, 80) || "high_fraud_risk",
      httpStatus: Number(body && body.http_status) || 422,
      endpoint: cleanText(body && body.endpoint, 80) || "external_alert",
      offerId: cleanText(body && body.offer_id, 80) || null,
      userId: null,
      liveMode: body && body.live_mode === true,
      intakeSource: "manual_owner",
      responseDueAt: computeFraudResponseDueAt(new Date()),
      metaJson: {
        owner_manual: true,
        intake_note_present: Boolean(note),
        received_via: "owner_panel"
      }
    });
    eventRow.owner_notes = note || null;
    eventRow.review_status = "pending";

    const recorded = await recordFraudReviewEvent(admin, eventRow);
    if (!recorded.ok) {
      return send(res, 500, {
        ok: false,
        error: recorded.error || "Manual intake insert failed"
      });
    }
    if (recorded.id && note) {
      await admin.from("duffel_fraud_review_actions").insert({
        event_id: recorded.id,
        actor_user_id: gate.user.id,
        action: "manual_intake",
        from_status: null,
        to_status: "pending",
        note
      });
    }
    return send(res, 200, {
      ok: true,
      id: recorded.id,
      response_due_at: eventRow.response_due_at,
      deadline_timezone: DEADLINE_TIMEZONE
    });
  }

  if (act === "duffel_fraud_owner_review") {
    const eventId = Number(body && body.event_id);
    if (!Number.isInteger(eventId) || eventId < 1) {
      return send(res, 400, { ok: false, error: "event_id required" });
    }
    const nextStatus = cleanText(body && body.review_status, 40);
    const allowed = new Set([
      "pending",
      "in_review",
      "responded",
      "closed",
      "false_positive"
    ]);
    if (!allowed.has(nextStatus)) {
      return send(res, 400, { ok: false, error: "Invalid review_status" });
    }
    const note = cleanText(body && body.owner_notes, 4000);

    const current = await admin
      .from("duffel_fraud_review_events")
      .select("id,review_status")
      .eq("id", eventId)
      .maybeSingle();
    if (current.error || !current.data) {
      return send(res, 404, { ok: false, error: "Event not found" });
    }

    const patch = {
      review_status: nextStatus,
      owner_notes: note || null,
      reviewed_at: new Date().toISOString(),
      reviewer_user_id: gate.user.id
    };
    const updated = await admin
      .from("duffel_fraud_review_events")
      .update(patch)
      .eq("id", eventId)
      .select("id,review_status,response_due_at,reviewed_at")
      .maybeSingle();
    if (updated.error) {
      return send(res, 500, { ok: false, error: updated.error.message });
    }

    await admin.from("duffel_fraud_review_actions").insert({
      event_id: eventId,
      actor_user_id: gate.user.id,
      action: "status_change",
      from_status: current.data.review_status,
      to_status: nextStatus,
      note: note || null
    });

    return send(res, 200, { ok: true, event: updated.data });
  }

  return false;
}

module.exports = {
  handleDuffelFraudOwnerAction,
  requireOwner,
  listFraudEvents,
  normalizeIdempotencyKey
};
