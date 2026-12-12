/*
 * HAVKAR — Duffel fraud rejection handling, deadlines, audit, idempotency helpers
 *
 * Official: HTTP 422 + type fraud_error + code high_fraud_risk → final, do not retry.
 * No dedicated Duffel "fraud alert" webhook type is documented in webhook-events
 * (verified 2026-12-11 against https://duffel.com/docs/api/v2/webhook-events).
 *
 * Deadline timezone: Europe/Rome. Weekends (Sat/Sun) skipped. Public holidays are
 * NOT auto-skipped (Owner calendar) — documented limitation.
 */

"use strict";

const SAFE_USER_MESSAGE =
  "We could not complete this booking right now. Please try a different payment method or contact support.";

const DEADLINE_TIMEZONE = "Europe/Rome";

function readHeader(headers, name) {
  if (!headers) {
    return null;
  }
  if (typeof headers.get === "function") {
    const value = headers.get(name);
    return value ? String(value).trim() : null;
  }
  const raw = headers[name] || headers[name.toLowerCase()];
  if (Array.isArray(raw)) {
    return raw[0] ? String(raw[0]).trim() : null;
  }
  return raw ? String(raw).trim() : null;
}

function extractDuffelRequestId(response) {
  if (!response) {
    return null;
  }
  return (
    readHeader(response.headers, "x-request-id") ||
    readHeader(response.headers, "duffel-request-id") ||
    null
  );
}

function firstDuffelError(payload) {
  const errors = payload && payload.errors;
  if (!Array.isArray(errors) || errors.length === 0) {
    return null;
  }
  const first = errors[0] || {};
  return {
    type: first.type || null,
    code: first.code || null,
    title: first.title || null,
    message: first.message || null
  };
}

function isDuffelFraudRejection(httpStatus, payload) {
  if (Number(httpStatus) !== 422) {
    return false;
  }
  const errors = (payload && payload.errors) || [];
  if (!Array.isArray(errors)) {
    return false;
  }
  return errors.some((row) => {
    const type = String((row && row.type) || "").toLowerCase();
    const code = String((row && row.code) || "").toLowerCase();
    return type === "fraud_error" || code === "high_fraud_risk";
  });
}

function shouldRetryDuffelFailure(httpStatus, payload) {
  if (isDuffelFraudRejection(httpStatus, payload)) {
    return false;
  }
  return null;
}

/**
 * Add N business days in Europe/Rome, skipping Saturday/Sunday.
 * Holidays are NOT skipped (Owner must handle manually).
 */
function addBusinessDaysRome(fromDate, businessDays) {
  const days = Math.max(0, Number(businessDays) || 0);
  // Work in UTC calendar parts approximating Europe/Rome civil date via Intl.
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEADLINE_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short"
  });

  function partsOf(date) {
    const map = {};
    formatter.formatToParts(date).forEach((p) => {
      if (p.type !== "literal") map[p.type] = p.value;
    });
    return map;
  }

  let cursor = fromDate instanceof Date ? new Date(fromDate.getTime()) : new Date(fromDate);
  let remaining = days;
  // Advance at least into a weekday start, then count business days.
  while (remaining > 0) {
    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
    const parts = partsOf(cursor);
    const wd = parts.weekday;
    if (wd !== "Sat" && wd !== "Sun") {
      remaining -= 1;
    }
  }

  const finalParts = partsOf(cursor);
  // Noon Rome-ish as UTC ISO for deadline display (date-stable).
  const y = finalParts.year;
  const m = finalParts.month;
  const d = finalParts.day;
  return new Date(`${y}-${m}-${d}T17:00:00.000Z`);
}

function computeFraudResponseDueAt(fromDate = new Date()) {
  return addBusinessDaysRome(fromDate, 1).toISOString();
}

function buildDuffelOrderFailureResponse(httpStatus, payload, response) {
  const requestId = extractDuffelRequestId(response);
  const first = firstDuffelError(payload);
  const fraud = isDuffelFraudRejection(httpStatus, payload);
  const status =
    Number.isInteger(httpStatus) && httpStatus >= 400 && httpStatus <= 599
      ? httpStatus
      : 502;

  if (fraud) {
    return {
      httpStatus: 422,
      body: {
        ok: false,
        error: SAFE_USER_MESSAGE,
        fraud_blocked: true,
        no_retry: true,
        duffel: {
          type: "fraud_error",
          code: "high_fraud_risk",
          request_id: requestId
        }
      },
      log: {
        event: "duffel_fraud_rejection",
        request_id: requestId,
        error_type: "fraud_error",
        error_code: "high_fraud_risk",
        http_status: 422
      },
      shouldRetry: false
    };
  }

  return {
    httpStatus: status,
    body: {
      ok: false,
      error:
        (first && (first.message || first.title)) ||
        "Duffel order creation failed.",
      no_retry: false,
      duffel: {
        type: (first && first.type) || null,
        code: (first && first.code) || null,
        request_id: requestId
      }
    },
    log: {
      event: "duffel_order_error",
      request_id: requestId,
      error_type: (first && first.type) || null,
      error_code: (first && first.code) || null,
      http_status: status
    },
    shouldRetry: shouldRetryDuffelFailure(httpStatus, payload)
  };
}

function buildFraudReviewEvent(opts) {
  const options = opts || {};
  return {
    duffel_request_id: options.requestId || null,
    error_type: options.errorType || "fraud_error",
    error_code: options.errorCode || "high_fraud_risk",
    http_status: Number(options.httpStatus) || 422,
    endpoint: options.endpoint || "air/orders",
    offer_id: options.offerId || null,
    user_id: options.userId || null,
    live_mode: options.liveMode === true,
    review_status: "pending",
    owner_notes: null,
    response_due_at:
      options.responseDueAt || computeFraudResponseDueAt(new Date()),
    intake_source: options.intakeSource || "booking_api",
    deadline_timezone: DEADLINE_TIMEZONE,
    meta_json: options.metaJson && typeof options.metaJson === "object"
      ? options.metaJson
      : {}
  };
}

async function recordFraudReviewEvent(supabaseAdmin, eventRow) {
  if (!supabaseAdmin || !eventRow) {
    return { ok: false, skipped: true };
  }
  try {
    const { data, error } = await supabaseAdmin
      .from("duffel_fraud_review_events")
      .insert(eventRow)
      .select("id")
      .maybeSingle();
    if (error) {
      return { ok: false, error: String(error.message || error) };
    }
    if (data && data.id) {
      try {
        await supabaseAdmin.from("duffel_fraud_review_actions").insert({
          event_id: data.id,
          actor_user_id: eventRow.user_id || null,
          action: "created",
          from_status: null,
          to_status: eventRow.review_status || "pending",
          note:
            eventRow.intake_source === "manual_owner"
              ? "Manual Owner intake"
              : "Auto-recorded from booking API fraud rejection"
        });
      } catch (_e) {
        /* action history best-effort */
      }
    }
    return { ok: true, id: data && data.id };
  } catch (err) {
    return {
      ok: false,
      error: String((err && err.message) || err || "insert_failed")
    };
  }
}

function logDuffelFailureSafely(logPayload) {
  const safe = {
    event: (logPayload && logPayload.event) || "duffel_error",
    request_id: (logPayload && logPayload.request_id) || null,
    error_type: (logPayload && logPayload.error_type) || null,
    error_code: (logPayload && logPayload.error_code) || null,
    http_status: (logPayload && logPayload.http_status) || null
  };
  console.error(JSON.stringify(safe));
  return safe;
}

function normalizeIdempotencyKey(value) {
  const key = String(value || "").trim();
  if (!key || key.length < 8 || key.length > 128) {
    return null;
  }
  if (!/^[A-Za-z0-9._:-]+$/.test(key)) {
    return null;
  }
  return key;
}

/**
 * Double-submit / duplicate-order guard.
 * status: pending | succeeded | failed | fraud_blocked
 */
async function claimOrderAttempt(supabaseAdmin, row) {
  if (!supabaseAdmin || !row || !row.user_id || !row.idempotency_key) {
    return { ok: false, skipped: true };
  }
  try {
    const existing = await supabaseAdmin
      .from("duffel_order_attempt_guards")
      .select("id,status,order_id,duffel_request_id,response_json,created_at")
      .eq("user_id", row.user_id)
      .eq("idempotency_key", row.idempotency_key)
      .maybeSingle();

    if (existing.error) {
      const msg = String(existing.error.message || existing.error);
      if (/relation|does not exist|42P01/i.test(msg)) {
        return { ok: true, skipped: true, duplicate: false };
      }
      return { ok: false, error: msg };
    }

    if (existing.data) {
      return {
        ok: true,
        duplicate: true,
        attempt: existing.data
      };
    }

    const inserted = await supabaseAdmin
      .from("duffel_order_attempt_guards")
      .insert({
        user_id: row.user_id,
        idempotency_key: row.idempotency_key,
        offer_id: row.offer_id || null,
        status: "pending"
      })
      .select("id,status")
      .maybeSingle();

    if (inserted.error) {
      const msg = String(inserted.error.message || inserted.error);
      if (/relation|does not exist|42P01/i.test(msg)) {
        return { ok: true, skipped: true, duplicate: false };
      }
      // Unique race → re-read
      if (/duplicate|unique/i.test(msg)) {
        const again = await supabaseAdmin
          .from("duffel_order_attempt_guards")
          .select("id,status,order_id,duffel_request_id,response_json,created_at")
          .eq("user_id", row.user_id)
          .eq("idempotency_key", row.idempotency_key)
          .maybeSingle();
        return { ok: true, duplicate: true, attempt: again.data || null };
      }
      return { ok: false, error: msg };
    }

    return { ok: true, duplicate: false, attempt: inserted.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

async function finalizeOrderAttempt(supabaseAdmin, userId, idempotencyKey, patch) {
  if (!supabaseAdmin || !userId || !idempotencyKey) {
    return { ok: false, skipped: true };
  }
  try {
    const { error } = await supabaseAdmin
      .from("duffel_order_attempt_guards")
      .update({
        status: patch.status,
        order_id: patch.order_id || null,
        duffel_request_id: patch.duffel_request_id || null,
        response_json: patch.response_json || {},
        updated_at: new Date().toISOString()
      })
      .eq("user_id", userId)
      .eq("idempotency_key", idempotencyKey);
    if (error) {
      return { ok: false, error: String(error.message || error) };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

module.exports = {
  SAFE_USER_MESSAGE,
  DEADLINE_TIMEZONE,
  extractDuffelRequestId,
  firstDuffelError,
  isDuffelFraudRejection,
  shouldRetryDuffelFailure,
  addBusinessDaysRome,
  computeFraudResponseDueAt,
  buildDuffelOrderFailureResponse,
  buildFraudReviewEvent,
  recordFraudReviewEvent,
  logDuffelFailureSafely,
  normalizeIdempotencyKey,
  claimOrderAttempt,
  finalizeOrderAttempt
};
