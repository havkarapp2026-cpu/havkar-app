/**
 * Mandate §10 — dark/light + phone/tablet portrait/landscape screenshots (non-call panels).
 * Optional E2E_PASS_FILE for authenticated messenger chrome.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, devices } from "playwright";

const BASE = (
  process.env.PREVIEW_URL ||
  process.env.PROD_URL ||
  "https://havkar.online"
).replace(/\/$/, "");
const PASS_FILE = process.env.E2E_PASS_FILE || "";
const MEDIA =
  process.env.MEDIA_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-final-notify-design";
const OUT = path.join(MEDIA, "capture-results.json");

fs.mkdirSync(MEDIA, { recursive: true });

const layouts = [
  { name: "phone-portrait", viewport: { width: 390, height: 844 } },
  { name: "phone-landscape", viewport: { width: 844, height: 390 } },
  { name: "tablet-portrait", viewport: { width: 834, height: 1194 } },
  { name: "tablet-landscape", viewport: { width: 1194, height: 834 } }
];
const themes = ["dark", "light"];

const results = { base: BASE, when: new Date().toISOString(), shots: [], errors: [] };

async function setTheme(page, theme) {
  await page.evaluate((t) => {
    document.documentElement.setAttribute("data-hm-theme", t);
    try {
      localStorage.setItem("havkar_hm_theme", t);
    } catch (_e) {}
  }, theme);
}

async function tryLogin(page, email, password) {
  await page.goto(`${BASE}/login.html?next=${encodeURIComponent("/chat.html")}`, {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.fill('input[type="email"], #email, input[name="email"]', email).catch(() => {});
  await page.fill('input[type="password"], #password, input[name="password"]', password).catch(() => {});
  await page.click('button[type="submit"], #loginButton, .login-btn').catch(() => {});
  await page.waitForTimeout(4000);
  const url = page.url();
  return url.includes("chat.html");
}

async function openPanels(page) {
  await page.evaluate(() => {
    if (typeof window.showPanel === "function") {
      window.showPanel("hmSettingsScreen", "hmNavSettings");
    }
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(MEDIA, "settings.png"), fullPage: false });
  await page.evaluate(() => {
    if (typeof window.showPanel === "function") {
      window.showPanel("hmCallsHubScreen", "hmNavCalls");
    }
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(MEDIA, "calls-hub.png"), fullPage: false });
  await page.evaluate(() => {
    if (typeof window.showPanel === "function") {
      window.showPanel("hmContactsScreen", "hmNavContacts");
    }
  });
  await page.waitForTimeout(600);
}

async function captureLayout(browser, layout) {
  const ctx = await browser.newContext({
    viewport: layout.viewport,
    deviceScaleFactor: 2
  });
  const page = await ctx.newPage();
  page.on("dialog", async (d) => {
    try {
      await d.accept();
    } catch (_e) {}
  });
  let authed = false;
  if (PASS_FILE && fs.existsSync(PASS_FILE)) {
    const pass = fs.readFileSync(PASS_FILE, "utf8").trim();
    authed = await tryLogin(page, "dualinbox.preview.a@havkar.test", pass);
  }
  if (!authed) {
    await page.goto(`${BASE}/chat.html`, { waitUntil: "domcontentloaded", timeout: 120000 });
  }
  for (const theme of themes) {
    await setTheme(page, theme);
    await page.waitForTimeout(400);
    const file = `${layout.name}-${theme}.png`;
    const shotPath = path.join(MEDIA, file);
    try {
      if (authed) await openPanels(page);
      await page.screenshot({ path: shotPath, fullPage: true });
      results.shots.push({ file, authed, theme, layout: layout.name });
    } catch (err) {
      results.errors.push({ file, error: String(err && err.message) });
    }
  }
  await ctx.close();
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const layout of layouts) {
      await captureLayout(browser, layout);
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log("Wrote", OUT, "shots", results.shots.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});