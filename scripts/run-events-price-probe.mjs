#!/usr/bin/env node
/**
 * Run Events Stripe capability Price-probe (sk_test only) and write snapshot.
 * Usage:
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/run-events-price-probe.mjs
 * Never pass live keys. Never prints the secret.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  runEventsStripePriceProbe,
  buildCommittedSnapshot,
  assertTestSecret
} = require("../lib/events-stripe-price-probe.cjs");

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath = path.join(root, "store/events-stripe-price-probe-results.json");

async function main() {
  const gate = assertTestSecret(process.env);
  if (!gate.ok) {
    console.error("REFUSED:", gate.code, gate.error);
    process.exit(2);
  }
  const only = process.env.EVENTS_PROBE_ONLY_CODES
    ? String(process.env.EVENTS_PROBE_ONLY_CODES)
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    : undefined;
  console.log(
    "Running Events sk_test Price-probe…",
    only ? "subset=" + only.join(",") : "full registry"
  );
  const result = await runEventsStripePriceProbe({
    env: process.env,
    onlyCodes: only,
    concurrency: Number(process.env.EVENTS_PROBE_CONCURRENCY || 4)
  });
  if (!result.ok) {
    console.error("PROBE_FAILED", result.code || "", result.error || "");
    process.exit(1);
  }
  const snap = buildCommittedSnapshot(result);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(snap, null, 2) + "\n");
  console.log(
    "OK accepted=",
    result.accepted_count,
    "rejected=",
    result.rejected_count,
    "account=",
    result.stripe_account_id,
    "wrote=",
    outPath
  );
}

main().catch((err) => {
  console.error("FATAL", String((err && err.message) || err));
  process.exit(1);
});
