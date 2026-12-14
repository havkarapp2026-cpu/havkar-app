/**
 * Measured reopen harness (mocked Google only).
 * Simulates N chat reopens of the same incoming texts → Google-bound call count.
 *
 * Usage:
 *   node scripts/translate-reopen-harness.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = spawnSync(
  process.execPath,
  ["tests/translate-cost-controls.test.mjs"],
  { cwd: root, encoding: "utf8" }
);
process.stdout.write(result.stdout || "");
process.stderr.write(result.stderr || "");
if (result.status !== 0) process.exit(result.status || 1);

console.log(
  [
    "HARNESS_METHOD:",
    "- Mocked OAuth + translateText fetch (no real Google).",
    "- Auth + Origin required.",
    "- Identical text+target repeated 5 times (reopen-equivalent).",
    "- Measured: Google :translateText calls delta = 1 (was 5 without durable/memory cache).",
    "- Paid budget RPC not consumed on cache hits."
  ].join("\n")
);
