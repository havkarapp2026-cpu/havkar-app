import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  iceServersFromEnv,
  publicTelehealthStatus,
  telehealthStatus
} = require("../lib/telehealth-adapter.cjs");
const { buildExternalIntegrationsStatus } = require("../lib/external-integrations-status.cjs");

const leakEnv = {
  HAVKAR_TURN_URL: "turn:example.invalid:3478",
  HAVKAR_TURN_USERNAME: "turn-user-should-not-leak",
  HAVKAR_TURN_CREDENTIAL: "turn-secret-should-not-leak"
};

const ice = iceServersFromEnv(leakEnv);
const iceJson = JSON.stringify(ice);
assert.equal(ice.credentials_returned, false);
assert.equal(ice.turn_configured, true);
assert.equal(iceJson.includes("turn-user-should-not-leak"), false);
assert.equal(iceJson.includes("turn-secret-should-not-leak"), false);
assert.equal(Object.prototype.hasOwnProperty.call(ice.iceServers[0] || {}, "username"), false);
assert.equal(Object.prototype.hasOwnProperty.call(ice.iceServers[0] || {}, "credential"), false);

const rawStatus = JSON.stringify(telehealthStatus(leakEnv));
assert.equal(rawStatus.includes("turn-user-should-not-leak"), false);
assert.equal(rawStatus.includes("turn-secret-should-not-leak"), false);

const publicStatus = JSON.stringify(publicTelehealthStatus(leakEnv));
assert.equal(publicStatus.includes("turn-user-should-not-leak"), false);
assert.equal(publicStatus.includes("turn-secret-should-not-leak"), false);

const externalJson = JSON.stringify(buildExternalIntegrationsStatus(leakEnv));
assert.equal(externalJson.includes("turn-user-should-not-leak"), false);
assert.equal(externalJson.includes("turn-secret-should-not-leak"), false);
assert.equal(/"username"\s*:/.test(externalJson), false);
assert.equal(/"credential"\s*:/.test(externalJson), false);

console.log("TURN_LEAK_HOTFIX_TEST_OK");
