/**
 * MOCK TESTS — no real Duffel network calls, no real payments/orders.
 * Label: mock unit + static integration / role-security / fraud scenarios.
 */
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
  buildDuffelDeviceHeaders,
  rightMostValidIp
} = require("../lib/duffel-device-headers.cjs");

const {
  SAFE_USER_MESSAGE,
  DEADLINE_TIMEZONE,
  extractDuffelRequestId,
  isDuffelFraudRejection,
  shouldRetryDuffelFailure,
  buildDuffelOrderFailureResponse,
  buildFraudReviewEvent,
  recordFraudReviewEvent,
  logDuffelFailureSafely,
  normalizeIdempotencyKey,
  claimOrderAttempt,
  finalizeOrderAttempt,
  addBusinessDaysRome,
  computeFraudResponseDueAt
} = require("../lib/duffel-fraud.cjs");

const {
  handleDuffelFraudOwnerAction
} = require("../lib/duffel-fraud-owner-api.cjs");

console.log("MOCK_TEST_SUITE: duffel-fraud-readiness (no real Duffel)");

/* ---------- IP extraction / validation (trusted sources) ---------- */

assert.equal(isValidIpAddress("93.184.216.34"), true);
assert.equal(isValidIpAddress("2001:db8::1"), true);
assert.equal(isValidIpAddress("not-an-ip"), false);
assert.equal(isValidIpAddress("0.0.0.0"), false);

assert.equal(rightMostValidIp("1.1.1.1, 203.0.113.9"), "203.0.113.9");
assert.equal(rightMostValidIp("spoofed-bad, 198.51.100.7"), "198.51.100.7");

// Prefer platform x-real-ip over left-most spoofed XFF
assert.equal(
  extractClientIp({
    headers: {
      "x-forwarded-for": "1.2.3.4, 10.0.0.1",
      "x-real-ip": "203.0.113.55"
    }
  }),
  "203.0.113.55"
);

// Without x-real-ip, use right-most XFF hop (not left-most spoof)
assert.equal(
  extractClientIp({
    headers: { "x-forwarded-for": "8.8.8.8, 198.51.100.20" }
  }),
  "198.51.100.20"
);

assert.equal(
  extractClientIp({
    headers: { "x-vercel-forwarded-for": "203.0.113.88" }
  }),
  "203.0.113.88"
);

assert.equal(extractClientIp({ headers: {} }), null);

// Incomplete data: inbound spoofed x-duffel-device-ip must be ignored
const spoofHeaders = buildDuffelDeviceHeaders({
  headers: {
    "x-duffel-device-ip": "1.1.1.1",
    "x-duffel-device-user-agent": "SPOOF-UA",
    "user-agent": "Real-UA/1.0"
  }
});
assert.equal(Object.prototype.hasOwnProperty.call(spoofHeaders, "x-duffel-device-ip"), false);
assert.equal(spoofHeaders["x-duffel-device-user-agent"], "Real-UA/1.0");

const headersOk = buildDuffelDeviceHeaders({
  headers: {
    "x-real-ip": "93.184.216.34",
    "user-agent": "Mozilla/5.0 (Test)"
  }
});
assert.equal(headersOk["x-duffel-device-ip"], "93.184.216.34");
assert.equal(headersOk["x-duffel-device-user-agent"], "Mozilla/5.0 (Test)");

assert.equal(extractClientUserAgent({ headers: {} }), null);

/* ---------- Fraud 422 + no-retry + generic message ---------- */

const fraudPayload = {
  errors: [
    {
      type: "fraud_error",
      code: "high_fraud_risk",
      message: "SECRET fraud detail must not reach traveller"
    }
  ]
};
assert.equal(isDuffelFraudRejection(422, fraudPayload), true);
assert.equal(shouldRetryDuffelFailure(422, fraudPayload), false);

const mockResponse = {
  headers: {
    get(name) {
      return name === "x-request-id" ? "Fs1ffv5QZAgVh6kATEST" : null;
    }
  }
};
const failure = buildDuffelOrderFailureResponse(422, fraudPayload, mockResponse);
assert.equal(failure.shouldRetry, false);
assert.equal(failure.body.fraud_blocked, true);
assert.equal(failure.body.no_retry, true);
assert.equal(failure.body.error, SAFE_USER_MESSAGE);
assert.equal(failure.body.error.includes("SECRET"), false);
assert.equal(failure.body.duffel.request_id, "Fs1ffv5QZAgVh6kATEST");

const incomplete = buildDuffelOrderFailureResponse(422, { errors: [] }, mockResponse);
assert.equal(incomplete.body.fraud_blocked, undefined);

const logged = logDuffelFailureSafely(failure.log);
assert.equal(logged.request_id, "Fs1ffv5QZAgVh6kATEST");
assert.equal(Object.prototype.hasOwnProperty.call(logged, "ip"), false);

/* ---------- Deadline Europe/Rome skip weekends ---------- */

assert.equal(DEADLINE_TIMEZONE, "Europe/Rome");
// Friday 2027-01-29 → next business day Monday 2027-02-01 (skip Sat/Sun)
const friday = new Date("2027-01-29T10:00:00.000Z");
const due = addBusinessDaysRome(friday, 1);
const dueIso = computeFraudResponseDueAt(friday);
assert.ok(dueIso.includes("2027-02-01") || due.toISOString().includes("2027-02-01"));

/* ---------- Idempotency / duplicate-request (mock supabase) ---------- */

assert.equal(normalizeIdempotencyKey("short"), null);
assert.ok(normalizeIdempotencyKey("idem-key-12345"));

const store = new Map();
const mockAdmin = {
  from(table) {
    return {
      select() {
        return {
          eq() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    const key = [...store.keys()][0];
                    return { data: store.get(key) || null, error: null };
                  }
                };
              }
            };
          }
        };
      },
      insert(row) {
        return {
          select() {
            return {
              async maybeSingle() {
                const key = row.user_id + ":" + row.idempotency_key;
                if (store.has(key)) {
                  return { data: null, error: { message: "duplicate key" } };
                }
                const saved = { id: 1, ...row };
                store.set(key, saved);
                return { data: saved, error: null };
              }
            };
          },
          async then(resolve) {
            return resolve({ error: null });
          }
        };
      },
      update(patch) {
        return {
          eq() {
            return {
              eq() {
                return {
                  async then(resolve) {
                    for (const [k, v] of store.entries()) {
                      store.set(k, { ...v, ...patch });
                    }
                    return resolve({ error: null });
                  }
                };
              }
            };
          }
        };
      }
    };
  }
};

const claim1 = await claimOrderAttempt(mockAdmin, {
  user_id: "00000000-0000-0000-0000-000000000001",
  idempotency_key: "idem-key-12345",
  offer_id: "off_abc"
});
assert.equal(claim1.ok, true);
assert.equal(claim1.duplicate, false);

// Force duplicate by pre-seeding
store.set("00000000-0000-0000-0000-000000000001:idem-key-12345", {
  id: 1,
  status: "fraud_blocked",
  duffel_request_id: "Fs1ffv5QZAgVh6kATEST",
  response_json: {}
});
const claim2 = await claimOrderAttempt(mockAdmin, {
  user_id: "00000000-0000-0000-0000-000000000001",
  idempotency_key: "idem-key-12345",
  offer_id: "off_abc"
});
assert.equal(claim2.duplicate, true);
assert.equal(claim2.attempt.status, "fraud_blocked");

const fin = await finalizeOrderAttempt(
  mockAdmin,
  "00000000-0000-0000-0000-000000000001",
  "idem-key-12345",
  { status: "fraud_blocked", duffel_request_id: "Fs1ffv5QZAgVh6kATEST" }
);
assert.equal(fin.ok, true);

/* ---------- Owner API role security (mock) ---------- */

function mockRes() {
  return {
    statusCode: 0,
    body: null,
    setHeader() {},
    end(text) {
      this.body = JSON.parse(text);
    }
  };
}

const deniedRes = mockRes();
await handleDuffelFraudOwnerAction({
  action: "duffel_fraud_owner_list",
  req: {},
  res: deniedRes,
  body: {},
  authenticateUser: async () => ({ user: { id: "non-owner" }, error: null }),
  isPrimaryHavkarOwner: async () => false,
  getSupabaseAdmin: () => mockAdmin
});
assert.equal(deniedRes.statusCode, 403);
assert.equal(deniedRes.body.code, "OWNER_ONLY");

const anonRes = mockRes();
await handleDuffelFraudOwnerAction({
  action: "duffel_fraud_owner_list",
  req: {},
  res: anonRes,
  body: {},
  authenticateUser: async () => ({ user: null, error: "Authentication required" }),
  isPrimaryHavkarOwner: async () => false,
  getSupabaseAdmin: () => mockAdmin
});
assert.equal(anonRes.statusCode, 401);

/* ---------- Static wiring / migration / Owner panel ---------- */

const flightOrder = fs.readFileSync(path.join(root, "api/flight-order.js"), "utf8");
assert.match(flightOrder, /buildDuffelDeviceHeaders/);
assert.match(flightOrder, /claimOrderAttempt/);
assert.match(flightOrder, /idempotency_key/);
assert.match(flightOrder, /fraud_blocked/);

const tickets = fs.readFileSync(path.join(root, "tickets.html"), "utf8");
assert.match(tickets, /Idempotency-Key/);
assert.match(tickets, /fraud_blocked/);

const admin = fs.readFileSync(path.join(root, "admin.html"), "utf8");
assert.match(admin, /duffelFraudPanel/);
assert.match(admin, /duffel_fraud_manual_intake/);
assert.match(admin, /Europe\/Rome/);

const checkout = fs.readFileSync(path.join(root, "api/create-event-checkout.js"), "utf8");
assert.match(checkout, /isDuffelFraudOwnerRequest/);
assert.match(checkout, /duffelFraud/);

const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261211120000_duffel_fraud_review_events.sql"),
  "utf8"
);
assert.match(migration, /duffel_fraud_review_events/);
assert.match(migration, /duffel_fraud_review_actions/);
assert.match(migration, /duffel_order_attempt_guards/);
assert.match(migration, /caller_is_owner/);
assert.match(migration, /FORCE ROW LEVEL SECURITY/);
assert.doesNotMatch(migration, /device_ip|user_agent/);

const down = fs.readFileSync(
  path.join(root, "supabase/migrations/20261211120000_duffel_fraud_review_events.down.sql"),
  "utf8"
);
assert.match(down, /DROP TABLE IF EXISTS public.duffel_fraud_review_events/);

const event = buildFraudReviewEvent({
  requestId: "Fs1ffv5QZAgVh6kATEST",
  intakeSource: "manual_owner"
});
assert.equal(event.deadline_timezone || DEADLINE_TIMEZONE, DEADLINE_TIMEZONE);
assert.equal(event.intake_source, "manual_owner");

const insertSkip = await recordFraudReviewEvent(null, event);
assert.equal(insertSkip.skipped, true);

console.log("DUFFEL_FRAUD_READINESS_TEST_OK");
console.log("MOCK_TESTS_COMPLETE");
