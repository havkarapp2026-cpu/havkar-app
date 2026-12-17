import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const headers = require("../lib/duffel-device-headers.cjs");
const fraud = require("../lib/duffel-fraud.cjs");

assert.equal(headers.extractClientIp({ headers: { "x-real-ip": "8.8.8.8" } }), "8.8.8.8");
assert.equal(
  headers.extractClientIp({
    headers: { "x-forwarded-for": "9.9.9.9, 1.1.1.1" }
  }),
  "1.1.1.1"
);
assert.equal(
  headers.buildDuffelDeviceHeaders({
    headers: {
      "x-real-ip": "8.8.8.8",
      "user-agent": "Browser",
      "x-duffel-device-ip": "3.3.3.3"
    }
  })["x-duffel-device-ip"],
  "8.8.8.8"
);

const publicFraud = fraud.buildDuffelOrderFailureResponse(
  422,
  { errors: [{ type: "fraud_error", code: "high_fraud_risk" }] },
  { headers: { get: (name) => (name === "x-request-id" ? "req_abc" : null) } }
);
assert.equal(publicFraud.shouldRetry, false);
assert.equal(publicFraud.body.error, fraud.SAFE_USER_MESSAGE);
assert.equal(publicFraud.requestId, "req_abc");
assert.equal("request_id" in publicFraud.body, false);

const order = fs.readFileSync("api/flight-order.js", "utf8");
assert.match(order, /buildDuffelDeviceHeaders/);
assert.match(order, /fraud_blocked/);
assert.doesNotMatch(order, /req\.headers\["x-forwarded-for"\]/);

const migration = fs.readFileSync(
  "supabase/migrations/20261217090000_ticket_sales_stack.sql",
  "utf8"
);
assert.match(migration, /duffel_fraud_review_events/);
assert.match(migration, /caller_is_owner/);

const ownerApi = fs.readFileSync("lib/duffel-fraud-owner-api.cjs", "utf8");
assert.match(ownerApi, /isPrimaryHavkarOwner/);
assert.match(ownerApi, /info@havkar.online/);

console.log("DUFFEL_FRAUD_READINESS_TEST_OK");
