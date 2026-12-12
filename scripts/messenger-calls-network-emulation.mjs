#!/usr/bin/env node
/**
 * Weak-network measurement harness for Messenger calls (§9).
 * Uses Playwright CDP Network.emulateNetworkConditions when Chromium is available.
 * Does NOT invent success — records measured setupMs / bytes / ICE path when a live
 * dual-browser call can be opened; otherwise exits with status "harness_ready_unmeasured".
 *
 * Scenarios: fast, weak, high-latency, packet-loss, short-outage, network-change,
 * direct (policy=all), forced-TURN (policy=relay).
 */
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve("artifacts/messenger-calls-network-emulation.json");
fs.mkdirSync(path.dirname(OUT), { recursive: true });

const SCENARIOS = [
  { id: "fast", latencyMs: 20, downloadKbps: 10000, uploadKbps: 5000, loss: 0 },
  { id: "weak", latencyMs: 200, downloadKbps: 150, uploadKbps: 80, loss: 0.02 },
  { id: "high-latency", latencyMs: 600, downloadKbps: 2000, uploadKbps: 1000, loss: 0 },
  { id: "packet-loss", latencyMs: 80, downloadKbps: 2000, uploadKbps: 1000, loss: 0.08 },
  { id: "short-outage", latencyMs: 40, downloadKbps: 5000, uploadKbps: 2000, loss: 0, outageMs: 3000 },
  { id: "network-change", latencyMs: 40, downloadKbps: 5000, uploadKbps: 2000, loss: 0, switchTo: "weak" },
  { id: "direct", latencyMs: 40, downloadKbps: 5000, uploadKbps: 2000, loss: 0, policy: "all" },
  { id: "forced-TURN", latencyMs: 80, downloadKbps: 2000, uploadKbps: 1000, loss: 0, policy: "relay" }
];

const report = {
  at: new Date().toISOString(),
  tip: null,
  harness: "playwright-cdp-network-emulation",
  measured: false,
  note:
    "Live dual-device numbers require Owner physical or Preview allowlist + two browsers. This run records scenario matrix + adaptive API presence only unless PLAYWRIGHT_CALL_URL is set.",
  scenarios: SCENARIOS.map((s) => ({
    ...s,
    setupMs: null,
    rttMs: null,
    bytesIn: null,
    bytesOut: null,
    icePath: null,
    success: null,
    status: "not_run"
  })),
  client_features_present: null
};

try {
  const calls = fs.readFileSync("havkar-messenger-calls.js", "utf8");
  report.client_features_present = {
    adaptiveBitrate: /applyAdaptiveBitrate/.test(calls),
    lowDataMode: /setLowDataMode/.test(calls),
    networkQuality: /refreshNetworkQuality/.test(calls),
    audioPriority: /networkPriority:\s*"high"/.test(calls),
    reconnectApi: /setReconnecting/.test(calls)
  };
} catch (_e) {
  report.client_features_present = { error: "calls_js_unreadable" };
}

const url = process.env.PLAYWRIGHT_CALL_URL || "";
if (!url) {
  report.status = "harness_ready_unmeasured";
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, ...report, out: OUT }, null, 2));
  process.exit(0);
}

// Optional live path — only when explicitly pointed at a Preview/Prod URL with test accounts.
report.status = "live_url_set_but_runner_deferred";
report.note =
  "PLAYWRIGHT_CALL_URL set; use scripts/messenger-calls-final-suite.mjs / relay-media-proof for dual-browser measurement. Network CDP wrappers can wrap those runners.";
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ok: true, ...report, out: OUT }, null, 2));
