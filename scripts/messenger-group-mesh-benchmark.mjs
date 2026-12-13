#!/usr/bin/env node
/**
 * Offline benchmark report for group mesh ≤4 vs LiveKit free tier (no network).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compareOptions,
  MESH_MAX
} from "../lib/havkar-messenger-group-mesh-eval.cjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath =
  process.env.HM_MESH_BENCH_OUT ||
  path.join(root, "backups/messenger-group-mesh-benchmark-20261213.json");

const report = {
  build: "hm-mesh-bench-20261213f",
  mesh_max: MESH_MAX,
  scenarios: []
};

for (const n of [2, 3, 4]) {
  for (const modality of ["voice", "video"]) {
    report.scenarios.push(compareOptions(n, modality));
  }
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ok: true, out: outPath, scenarios: report.scenarios.length }));