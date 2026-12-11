/*
 * HAVKAR — Duffel fraud rejection handling + minimal audit events
 *
 * Official docs (create order / payment / stays booking):
 * When fraud blocking is enabled, high-risk requests return HTTP 422 with
 * errors[].type = "fraud_error" and errors[].code = "high_fraud_risk".
 * Rejection is final: do not retry.
 *
 * End-user messaging must stay generic (no fraud details).
 * Logs/audit: request-id, error type/code, HTTP status only — never raw IP/UA.
 */

"use strict";

const SAFE_USER_MESSAGE =
  "We could not complete this booking right now. Please try a different payment method or contact support.";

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
  const headers = response.headers;
  return (
    readHeader(headers, "x-request-id") ||
    readHeader(headers, "duffel-request-id") ||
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

/**
 * True when Duffel rejected the request as high fraud risk.
 */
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

/**
 * Should this Duffel failure be retried automatically?
 * Fraud rejections are final — never retry.
 */
function shouldRetryDuffelFailure(httpStatus, payload) {
  if (isDuffelFraudRejection(httpStatus, payload)) {
    return false;
  }
  return null;
}

/**
 * Build a safe API/client response for a Duffel order/payment failure.
 * Fraud path: generic message, no Duffel fraud details, no_retry=true.
 */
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

/**
 * Minimal non-sensitive audit row for Owner review queue.
 * Never includes IP, UA, card data, or passenger PII.
 */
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
    response_due_at: options.responseDueAt || null
  };
}

/**
 * Best-effort insert into duffel_fraud_review_events.
 * Never throws; never blocks the booking response.
 */
async function recordFraudReviewEvent(supabaseAdmin, eventRow) {
  if (!supabaseAdmin || !eventRow) {
    return { ok: false, skipped: true };
  }
  try {
    const { error } = await supabaseAdmin
      .from("duffel_fraud_review_events")
      .insert(eventRow);
    if (error) {
      return { ok: false, error: String(error.message || error) };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: String((err && err.message) || err || "insert_failed")
    };
  }
}

/**
 * Structured console log — request-id / type / status only.
 */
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

module.exports = {
  SAFE_USER_MESSAGE,
  extractDuffelRequestId,
  firstDuffelError,
  isDuffelFraudRejection,
  shouldRetryDuffelFailure,
  buildDuffelOrderFailureResponse,
  buildFraudReviewEvent,
  recordFraudReviewEvent,
  logDuffelFailureSafely
};
