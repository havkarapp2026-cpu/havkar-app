/**
 * Final mandate lanes 3+9 — group mesh eval + staging E2EE wire (no Production enable).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const require = createRequire(import.meta.url);

test("group mesh eval recommends zero-cost small mesh for voice", () => {
  const evalMod = require("../lib/havkar-messenger-group-mesh-eval.cjs");
  const cmp = evalMod.compareOptions(3, "voice");
  assert.equal(cmp.mesh.cost_usd_month, 0);
  assert.equal(cmp.livekit.enabled, false);
  assert.match(cmp.capacity_limit_statement, /max 4/);
  assert.ok(cmp.mesh.bandwidth.uplink_kbps_approx > 0);
});

test("group gate: production mesh ≤4; rollback env and capacity cap", () => {
  const gate = require("../havkar-messenger-group-calls-gate.js");
  assert.equal(gate.serverStagingMeshAllowed({}), true);
  assert.equal(
    gate.serverStagingMeshAllowed({ HAVKAR_GROUP_MESH_PROD: "false" }),
    false
  );
  const adapter = require("../lib/messenger-calls-adapter.cjs");
  const blocked = adapter.authorizeCallAccess({
    callerId: "11111111-1111-4111-8111-111111111111",
    calleeId: "22222222-2222-4222-8222-222222222222",
    conversationId: "33333333-3333-4333-8333-333333333333",
    membershipIds: [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      "44444444-4444-4444-8444-444444444444"
    ],
    blockedPeerIds: [],
    isGroup: true,
    participant_count: 3,
    env: { HAVKAR_GROUP_MESH_PROD: "false" }
  });
  assert.equal(blocked.error, "group_calls_deferred");
  const allowed = adapter.authorizeCallAccess({
    callerId: "11111111-1111-4111-8111-111111111111",
    calleeId: "22222222-2222-4222-8222-222222222222",
    conversationId: "33333333-3333-4333-8333-333333333333",
    membershipIds: [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      "44444444-4444-4444-8444-444444444444"
    ],
    blockedPeerIds: [],
    isGroup: true,
    participant_count: 3,
    env: {}
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.mode, "small_mesh");
  const over = adapter.authorizeCallAccess({
    callerId: "11111111-1111-4111-8111-111111111111",
    calleeId: "22222222-2222-4222-8222-222222222222",
    conversationId: "33333333-3333-4333-8333-333333333333",
    membershipIds: [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      "44444444-4444-4444-8444-444444444444",
      "55555555-5555-4555-8555-555555555555",
      "66666666-6666-4666-8666-666666666666"
    ],
    blockedPeerIds: [],
    isGroup: true,
    participant_count: 5,
    env: {}
  });
  assert.equal(over.error, "group_calls_capacity_exceeded");
});

test("mesh group module exposes MeshRoom and MAX=4", () => {
  const mesh = read("havkar-messenger-mesh-group.js");
  assert.match(mesh, /MAX\s*=\s*4/);
  assert.match(mesh, /MeshRoom/);
});

test("E2EE wire: round-trip + migration staging flag (public OFF)", async () => {
  const wire = require("../lib/havkar-messenger-e2ee-wire.cjs");
  const rt = await wire.roundTripStaging("سلام staging wire");
  assert.equal(rt.ok, true);
  assert.equal(rt.plaintext, "سلام staging wire");
  assert.equal(rt.enc.e2ee_v, 1);
  const mig = read("supabase/migrations/20261213_messenger_e2ee_staging_wire.sql");
  assert.match(mig, /e2ee_staging_wire/);
  assert.match(mig, /e2ee_public/);
  assert.doesNotMatch(mig, /e2ee_public.*true/i);
  const e2ee = require("../havkar-messenger-e2ee.js");
  assert.equal(e2ee.PUBLIC_ENABLED, false);
  assert.equal(e2ee.isActive(), false);
});

test("chat wires staging E2EE send augment + bundle artifact", () => {
  const chat = read("chat.html");
  assert.match(chat, /hmAugmentSendPayloadE2EE/);
  assert.match(chat, /havkar-messenger-e2ee-wire\.bundle\.js/);
  assert.match(chat, /HavkarMessengerE2EEStaging/);
  assert.ok(fs.existsSync(path.join(root, "havkar-messenger-e2ee-wire.bundle.js")));
});

test("security migration keeps rate limits and RLS force", () => {
  const sec = read(
    "supabase/migrations/20261213_messenger_security_call_force_rls_signal_rate.sql"
  );
  assert.match(sec, /FORCE ROW LEVEL SECURITY/);
  assert.match(sec, /call_signal/);
  assert.match(sec, /group_calls_deferred/);
});