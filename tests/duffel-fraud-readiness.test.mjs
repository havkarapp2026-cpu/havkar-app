import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const {
  isValidIpAddress,
  extractClientIp,
  extractClientUserAgent,
  buildDuffelDeviceHeaders
} = require("../lib/duffel-device-headers.cjs");

const {
  SAFE_USER_MESSAGE,
  extractDuffelRequestId,
  isDuffelFraudRejection,
  shouldRetryDuffelFailure,
  buildDuffelOrderFailureResponse,
  buildFraudReviewEvent,
  recordFraudReviewEvent,
  logDuffelFailureSafely
} = require("../lib/duffel-fraud.cjs");

/* ---------- IP extraction / validation ---------- */

assert.equal(isValidIpAddress("93.184.216.34"), true);
assert.equal(isValidIpAddress("127.0.0.1"), true);
assert.equal(isValidIpAddress("2001:db8::1"), true);
assert.equal(isValidIpAddress(""), false);
assert.equal(isValidIpAddress("not-an-ip"), false);
assert.equal(isValidIpAddress("999.1.1.1"), false);
assert.equal(isValidIpAddress("0.0.0.0"), false);
assert.equal(isValidIpAddress("unknown"), false);

assert.equal(
  extractClientIp({
    headers: { "x-forwarded-for": "93.184.216.34, 10.0.0.1" }
  }),
  "93.184.216.34"
);

assert.equal(
  extractClientIp({
    headers: { "x-real-ip": "203.0.113.10" }
  }),
  "203.0.113.10"
);

assert.equal(
  extractClientIp({
    headers: { "x-forwarded-for": "garbage, 10.0.0.1", "x-real-ip": "198.51.100.2" }
  }),
  "198.51.100.2"
);

assert.equal(
  extractClientIp({
    headers: { "x-forwarded-for": "not-valid", "x-real-ip": "also-bad" }
  }),
  null
);

assert.equal(
  extractClientIp({ headers: {} }),
  null
);

assert.equal(
  extractClientUserAgent({
    headers: { "user-agent": "Mozilla/5.0 TestAgent" }
  }),
  "Mozilla/5.0 TestAgent"
);

assert.equal(extractClientUserAgent({ headers: {} }), null);

/* ---------- Header forwarding (omit when unavailable) ---------- */

const headersOk = buildDuffelDeviceHeaders({
  headers: {
    "x-forwarded-for": "93.184.216.34",
    "user-agent": "Mozilla/5.0 (Test)"
  }
});
assert.equal(headersOk["x-duffel-device-ip"], "93.184.216.34");
assert.equal(headersOk["x-duffel-device-user-agent"], "Mozilla/5.0 (Test)");

const headersMissing = buildDuffelDeviceHeaders({ headers: {} });
assert.equal(Object.prototype.hasOwnProperty.call(headersMissing, "x-duffel-device-ip"), false);
assert.equal(
  Object.prototype.hasOwnProperty.call(headersMissing, "x-duffel-device-user-agent"),
  false
);

const headersBadIp = buildDuffelDeviceHeaders({
  headers: {
    "x-forwarded-for": "not-an-ip",
    "user-agent": "UA-Only"
  }
});
assert.equal(Object.prototype.hasOwnProperty.call(headersBadIp, "x-duffel-device-ip"), false);
assert.equal(headersBadIp["x-duffel-device-user-agent"], "UA-Only");

/* ---------- Fraud 422 handling + no-retry ---------- */

const fraudPayload = {
  errors: [
    {
      type: "fraud_error",
      code: "high_fraud_risk",
      title: "High fraud risk",
      message: "This booking looks fraudulent — secret detail"
    }
  ]
};

assert.equal(isDuffelFraudRejection(422, fraudPayload), true);
assert.equal(isDuffelFraudRejection(400, fraudPayload), false);
assert.equal(isDuffelFraudRejection(422, { errors: [{ type: "validation_error" }] }), false);
assert.equal(shouldRetryDuffelFailure(422, fraudPayload), false);

const mockResponse = {
  headers: {
    get(name) {
      if (name === "x-request-id") return "Fs1ffv5QZAgVh6kATEST";
      return null;
    }
  }
};

assert.equal(extractDuffelRequestId(mockResponse), "Fs1ffv5QZAgVh6kATEST");

const failure = buildDuffelOrderFailureResponse(422, fraudPayload, mockResponse);
assert.equal(failure.httpStatus, 422);
assert.equal(failure.shouldRetry, false);
assert.equal(failure.body.ok, false);
assert.equal(failure.body.fraud_blocked, true);
assert.equal(failure.body.no_retry, true);
assert.equal(failure.body.error, SAFE_USER_MESSAGE);
assert.equal(failure.body.error.includes("fraudulent"), false);
assert.equal(failure.body.error.includes("secret"), false);
assert.equal(failure.body.duffel.request_id, "Fs1ffv5QZAgVh6kATEST");
assert.equal(failure.body.duffel.type, "fraud_error");
assert.equal(failure.body.duffel.code, "high_fraud_risk");

const nonFraud = buildDuffelOrderFailureResponse(
  400,
  { errors: [{ type: "validation_error", code: "invalid_data", message: "Bad passenger" }] },
  mockResponse
);
assert.equal(nonFraud.httpStatus, 400);
assert.equal(nonFraud.body.fraud_blocked, undefined);
assert.equal(nonFraud.body.error, "Bad passenger");

/* ---------- request-id logging (no IP/UA) ---------- */

const logged = logDuffelFailureSafely(failure.log);
assert.equal(logged.request_id, "Fs1ffv5QZAgVh6kATEST");
assert.equal(logged.error_type, "fraud_error");
assert.equal(logged.http_status, 422);
assert.equal(Object.prototype.hasOwnProperty.call(logged, "ip"), false);
assert.equal(Object.prototype.hasOwnProperty.call(logged, "user_agent"), false);

const reviewEvent = buildFraudReviewEvent({
  requestId: "Fs1ffv5QZAgVh6kATEST",
  offerId: "off_test123",
  userId: "00000000-0000-0000-0000-000000000001",
  liveMode: false,
  responseDueAt: "2027-02-02T12:00:00.000Z"
});
assert.equal(reviewEvent.duffel_request_id, "Fs1ffv5QZAgVh6kATEST");
assert.equal(reviewEvent.review_status, "pending");
assert.equal(Object.prototype.hasOwnProperty.call(reviewEvent, "device_ip"), false);
assert.equal(Object.prototype.hasOwnProperty.call(reviewEvent, "user_agent"), false);

const insertResult = await recordFraudReviewEvent(null, reviewEvent);
assert.equal(insertResult.skipped, true);

const fakeAdmin = {
  from() {
    return {
      async insert() {
        return { error: null };
      }
    };
  }
};
const insertOk = await recordFraudReviewEvent(fakeAdmin, reviewEvent);
assert.equal(insertOk.ok, true);

/* ---------- Wiring / migration presence (static) ---------- */

const flightOrder = fs.readFileSync(path.join(root, "api/flight-order.js"), "utf8");
assert.match(flightOrder, /buildDuffelDeviceHeaders/);
assert.match(flightOrder, /buildDuffelOrderFailureResponse/);
assert.match(flightOrder, /recordFraudReviewEvent/);
assert.match(flightOrder, /x-duffel-device-ip|buildDuffelDeviceHeaders/);
assert.doesNotMatch(flightOrder, /getClientIp\(/);

const tickets = fs.readFileSync(path.join(root, "tickets.html"), "utf8");
assert.match(tickets, /fraud_blocked/);
assert.match(tickets, /no_retry/);

const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261211120000_duffel_fraud_review_events.sql"),
  "utf8"
);
assert.match(migration, /duffel_fraud_review_events/);
assert.match(migration, /duffel_request_id/);
assert.match(migration, /review_status/);
assert.match(migration, /service_role/);
assert.doesNotMatch(migration, /device_ip|user_agent/);

console.log("DUFFEL_FRAUD_READINESS_TEST_OK");
