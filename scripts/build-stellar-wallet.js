#!/usr/bin/env node
/**
 * Idempotent Stellar wallet bundle build.
 * Avoids re-running esbuild (and the 5.6mb warning) on every Vercel
 * per-function vercel-build invocation when the output is already fresh.
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const src = path.join(root, "stellar-wallet-source.js");
const out = path.join(root, "stellar-wallet-bundle.js");
const stamp = path.join(root, ".stellar-wallet-bundle.stamp");

function mtime(p) {
  try {
    return fs.statSync(p).mtimeMs;
  } catch (_e) {
    return 0;
  }
}

const srcMt = mtime(src);
const outMt = mtime(out);
const stampMt = mtime(stamp);
const fresh =
  outMt > 0 &&
  outMt >= srcMt &&
  stampMt >= outMt &&
  fs.existsSync(out) &&
  fs.statSync(out).size > 1000;

if (fresh) {
  console.log("build:stellar skipped (bundle already fresh)");
  process.exit(0);
}

const esbuildBin = path.join(root, "node_modules", "esbuild", "bin", "esbuild");
const cmd = fs.existsSync(esbuildBin) ? esbuildBin : "npx";
const args = fs.existsSync(esbuildBin)
  ? [
      src,
      "--bundle",
      "--format=iife",
      "--platform=browser",
      `--outfile=${out}`
    ]
  : [
      "esbuild",
      "stellar-wallet-source.js",
      "--bundle",
      "--format=iife",
      "--platform=browser",
      "--outfile=stellar-wallet-bundle.js"
    ];

const res = spawnSync(cmd, args, {
  cwd: root,
  stdio: "inherit",
  shell: !fs.existsSync(esbuildBin)
});
if (res.status !== 0) {
  process.exit(res.status || 1);
}
fs.writeFileSync(stamp, String(Date.now()) + "\n");
