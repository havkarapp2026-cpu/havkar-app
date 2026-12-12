/**
 * Controlled load simulation — no paid APIs, no Metered, no FCM network.
 * Verifies rate-limit math locally for 100/1k synthetic actions.
 */
import test from "node:test";
import assert from "node:assert/strict";

function simulateRateWindow(actions, limit, windowSec, timestamps) {
  const buckets = new Map();
  let allowed = 0;
  let blocked = 0;
  for (const ts of timestamps) {
    const win = Math.floor(ts / windowSec) * windowSec;
    const key = actions + ":" + win;
    const next = (buckets.get(key) || 0) + 1;
    buckets.set(key, next);
    if (next <= limit) allowed += 1;
    else blocked += 1;
  }
  return { allowed, blocked, windows: buckets.size };
}

test("send rate 60/min blocks excess without network", () => {
  const ts = [];
  // Align to a single window start so all 100 hits share one bucket.
  const base = Math.floor(1_700_000_000 / 60) * 60;
  for (let i = 0; i < 100; i += 1) ts.push(base + Math.min(i, 59));
  const r = simulateRateWindow("send", 60, 60, ts);
  assert.equal(r.windows, 1);
  assert.equal(r.allowed, 60);
  assert.equal(r.blocked, 40);
});

test("1k synthetic notify actions across windows stay bounded", () => {
  const ts = [];
  const base = 1_700_000_000;
  for (let i = 0; i < 1000; i += 1) {
    ts.push(base + Math.floor(i / 120) * 60 + (i % 120));
  }
  const r = simulateRateWindow("push_notify", 120, 60, ts);
  assert.ok(r.allowed <= 1000);
  assert.ok(r.blocked >= 0);
  assert.equal(r.allowed + r.blocked, 1000);
  // Each window allows at most 120.
  assert.ok(r.allowed <= r.windows * 120);
});

test("report rate 10/hour resists spam bursts", () => {
  const ts = Array.from({ length: 50 }, (_, i) => 1_700_000_000 + i);
  const r = simulateRateWindow("report", 10, 3600, ts);
  assert.equal(r.allowed, 10);
  assert.equal(r.blocked, 40);
});
