/**
 * Workstream A — Metered warm slots + private call feature surface.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const {
  clampTtl,
  SLOT_TTL_SEC,
  SLOT_ROTATE_AFTER_SEC,
  CAP_SOFT_LIMIT_GB,
  PROD_SLOT_LABEL,
  PREVIEW_SLOT_LABEL,
  resolveSlotLabel,
  publicIceMintResult,
  clearEphemeralIceCache
} = require("../lib/messenger-turn-ephemeral.cjs");

const { SIGNAL_KINDS } = require("../lib/messenger-calls-adapter.cjs");

test("Metered warm-slot constants match official 48h/24h rotation", () => {
  assert.equal(SLOT_TTL_SEC, 172800);
  assert.equal(SLOT_ROTATE_AFTER_SEC, 86400);
  assert.equal(CAP_SOFT_LIMIT_GB, 0.45);
  assert.ok(clampTtl(172800) === 172800);
  assert.ok(clampTtl(999999) === 172800);
});

test("preview vs prod slot labels are separated", () => {
  assert.equal(
    resolveSlotLabel({ VERCEL_ENV: "preview" }),
    PREVIEW_SLOT_LABEL
  );
  assert.equal(
    resolveSlotLabel({ VERCEL_ENV: "production" }),
    PROD_SLOT_LABEL
  );
  assert.equal(
    resolveSlotLabel({ VERCEL_ENV: "preview" }, { label: "custom-slot" }),
    "custom-slot"
  );
});

test("publicIceMintResult never leaks internal password fields", () => {
  const pub = publicIceMintResult({
    ok: true,
    mode: "metered_api",
    expires_in_sec: 100,
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    _metered_username: "secret-user",
    _metered_password: "secret-pass"
  });
  assert.equal(pub.ok, true);
  assert.ok(!("_metered_password" in pub));
  assert.ok(!("_metered_username" in pub));
  clearEphemeralIceCache();
});

test("signal kinds include modality + screen-share consent", () => {
  for (const k of [
    "modality_request",
    "modality_accept",
    "modality_reject",
    "screen_share_request",
    "screen_share_stop"
  ]) {
    assert.ok(SIGNAL_KINDS.includes(k), k);
  }
});

test("call client exports private-call + weak-net APIs", () => {
  const src = fs.readFileSync(path.join(root, "havkar-messenger-calls.js"), "utf8");
  for (const name of [
    "setAudioOutput",
    "listAudioOutputs",
    "startScreenShare",
    "stopScreenShare",
    "applyModalityChange",
    "setLowDataMode",
    "refreshNetworkQuality",
    "applyAdaptiveBitrate",
    "handleSystemInterference",
    "groupCallCapacity",
    "VERIFIED_MESH_CAPACITY"
  ]) {
    assert.match(src, new RegExp(name));
  }
  assert.match(src, /echoCancellation:\s*true/);
  assert.match(src, /noiseSuppression:\s*true/);
  assert.match(src, /autoGainControl:\s*true/);
  assert.match(src, /verified_participants:\s*VERIFIED_MESH_CAPACITY/);
});

test("call screens wire upgrade/share/low-data + Owner Metered diag", () => {
  const screens = fs.readFileSync(
    path.join(root, "havkar-messenger-screens.js"),
    "utf8"
  );
  assert.match(screens, /requestCallModalityUpgrade/);
  assert.match(screens, /toggleCallScreenShare/);
  assert.match(screens, /messenger_calls_metered_diagnostics/);
  assert.match(screens, /startCallNetQualityMonitor/);
  assert.match(screens, /handleSystemInterference/);
  assert.match(screens, /hmCallUpgrade/);
  assert.match(screens, /hmCallShare/);
  assert.match(screens, /hmCallLowData/);
});

test("API exposes metered diagnostics + warm turn + no default selfcheck delete", () => {
  const api = fs.readFileSync(
    path.join(root, "lib/havkar-messenger-calls-api.cjs"),
    "utf8"
  );
  assert.match(api, /messenger_calls_metered_diagnostics/);
  assert.match(api, /messenger_calls_warm_turn/);
  assert.match(api, /delete_after:\s*body\.delete_after === true/);
  const turn = fs.readFileSync(
    path.join(root, "lib/messenger-turn-ephemeral.cjs"),
    "utf8"
  );
  assert.match(turn, /ensureWarmMeteredSlot/);
  assert.match(turn, /getMeteredOwnerDiagnostics/);
  assert.match(turn, /credential_delete_skipped/);
  assert.match(turn, /selfcheck_deletes_by_default:\s*false/);
});

test("modality migration extends kind check", () => {
  const sql = fs.readFileSync(
    path.join(
      root,
      "supabase/migrations/20261212_messenger_call_signals_modality_kinds.sql"
    ),
    "utf8"
  );
  assert.match(sql, /modality_request/);
  assert.match(sql, /screen_share_stop/);
  assert.match(sql, /havkar_post_messenger_call_signal/);
});
