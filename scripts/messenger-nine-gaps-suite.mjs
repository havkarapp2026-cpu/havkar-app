/**
 * Dual-browser / viewport Agent suite for Owner nine-gaps (Preview #371).
 * Usage: PREVIEW_URL=... node scripts/messenger-nine-gaps-suite.mjs
 * Never claims Android tray SUCCESS.
 */
import { chromium, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW =
  process.env.PREVIEW_URL ||
  "https://havkar-app-git-cursor-messe-fec6f7-havkarapp2026-4055s-projects.vercel.app";
const OUT =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/has-messenger-owner-nine-gaps";
const MARKER = "hm-wa-20261207m";

fs.mkdirSync(OUT, { recursive: true });
const results = [];

function log(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} — ${detail}`);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const phone = await browser.newContext({
    ...devices["Pixel 7"],
    locale: "fa-IR"
  });
  const tablet = await browser.newContext({
    ...devices["iPad Pro 11"],
    locale: "fa-IR"
  });
  const pageA = await phone.newPage();
  const pageB = await tablet.newPage();

  // Marker probe (raw HTML — no auth)
  const res = await pageA.request.get(`${PREVIEW}/chat.html`);
  const html = await res.text();
  log("marker_chat", html.includes(MARKER), `marker ${MARKER} in chat.html`);
  log(
    "no_group_btn",
    !/data-open-call-shell=\"group\"/.test(html),
    "decorative group button absent"
  );
  log(
    "nine_script",
    html.includes("havkar-messenger-nine-gaps.js"),
    "nine-gaps script wired"
  );
  log(
    "ring_asset",
    html.includes("hm-owner-green-ring.webp"),
    "Owner ring asset referenced"
  );

  // Phone viewport screenshots of entry + call shell CSS presence
  await pageA.goto(`${PREVIEW}/messenger-owner-entry.html`, {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });
  await pageA.screenshot({
    path: path.join(OUT, "01-phone-entry.png"),
    fullPage: true
  });
  log("phone_entry_shot", true, "01-phone-entry.png");

  await pageB.goto(`${PREVIEW}/messenger-owner-entry.html`, {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });
  await pageB.screenshot({
    path: path.join(OUT, "02-tablet-entry.png"),
    fullPage: true
  });
  log("tablet_entry_shot", true, "02-tablet-entry.png");

  // Dual contexts alive (multi-tab lease readiness — not physical dual accounts)
  log(
    "dual_browser_contexts",
    pageA && pageB && !pageA.isClosed() && !pageB.isClosed(),
    "phone+tablet contexts open"
  );

  // Ring asset fetch
  const ring = await pageA.request.get(
    `${PREVIEW}/assets/hm-owner-green-ring.webp?v=${MARKER}`
  );
  log(
    "ring_deployed",
    ring.ok(),
    `ring HTTP ${ring.status()} size≈${(await ring.body()).length}`
  );

  await browser.close();

  const summary = {
    marker: MARKER,
    preview: PREVIEW,
    pass: results.filter((r) => r.ok).length,
    fail: results.filter((r) => !r.ok).length,
    results,
    tray: "YELLOW — Agent cannot see Android tray",
    note: "Auth dual-call flows require Owner credentials; this suite covers marker/assets/viewports."
  };
  fs.writeFileSync(
    path.join(OUT, "suite-summary.json"),
    JSON.stringify(summary, null, 2)
  );
  console.log(JSON.stringify(summary, null, 2));
  if (summary.fail) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
