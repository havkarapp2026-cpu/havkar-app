#!/usr/bin/env node
import esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "lib/havkar-messenger-e2ee-wire.cjs");
const outfile = path.join(root, "havkar-messenger-e2ee-wire.bundle.js");
const cryptoShim = path.join(root, "lib/shims/crypto-browser.cjs");

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  format: "iife",
  globalName: "HavkarMessengerE2EEWire",
  platform: "browser",
  outfile,
  logLevel: "info",
  mainFields: ["browser", "module", "main"],
  alias: {
    crypto: cryptoShim
  }
});
console.log("built", outfile);