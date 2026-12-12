/**
 * Playwright day/night screenshot audit for HAVKAR tiles.
 * Usage: node tests/has-final-b-theme-screenshots.mjs [baseUrl]
 * Default baseUrl: http://127.0.0.1:4177 (local static) or pass https://havkar.online
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT =
  process.env.HK_THEME_SHOT_DIR ||
  "/opt/cursor/artifacts/has-final-b-theme";
const BASE = process.argv[2] || process.env.HK_THEME_BASE || "";

const TILES = [
  { id: "home", path: "/index.html" },
  { id: "buy-sell", path: "/buy-sell.html" },
  { id: "jobs", path: "/jobs.html" },
  { id: "services", path: "/services.html" },
  { id: "wallet", path: "/wallet.html" },
  { id: "tickets", path: "/tickets.html" },
  { id: "accommodation", path: "/accommodation.html" },
  { id: "ads", path: "/ads.html" },
  { id: "delivery", path: "/delivery.html" },
  { id: "events", path: "/events.html" },
  { id: "messenger", path: "/chat.html" },
  { id: "ai", path: "/havkar-ai.html" },
  { id: "health", path: "/health.html" },
  { id: "profile", path: "/profile.html" },
  { id: "language", path: "/language.html" },
  { id: "market", path: "/market.html" },
  { id: "alerts", path: "/alerts.html" },
  { id: "login", path: "/login.html" },
  { id: "search", path: "/search.html" },
  { id: "support", path: "/support.html" },
  { id: "about", path: "/about.html" },
  { id: "notifications", path: "/notifications.html" },
  { id: "settings", path: "/settings.html" },
  { id: "history", path: "/history.html" },
  { id: "taxi", path: "/taxi.html" },
  { id: "finance", path: "/finance.html" }
];

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".webp")) return "image/webp";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

async function startStaticServer() {
  const server = http.createServer((req, res) => {
    try {
      let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      if (urlPath === "/") urlPath = "/index.html";
      const filePath = path.join(ROOT, urlPath.replace(/^\/+/, ""));
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, { "Content-Type": contentType(filePath) });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });
  await new Promise((resolve) => server.listen(4177, "127.0.0.1", resolve));
  return { server, base: "http://127.0.0.1:4177" };
}

async function setTheme(context, mode) {
  await context.addInitScript((m) => {
    try {
      localStorage.setItem("havkar_appearance", m);
      localStorage.setItem("havkar_messenger_theme", m);
      /* Prevent first-visit bounce from tiles → language.html during audits. */
      localStorage.setItem("havkar_language", "en");
      localStorage.setItem("selectedLanguage", "en");
      localStorage.setItem("languageSelected", "1");
      const raw = localStorage.getItem("havkar_profile_settings");
      const parsed = raw ? JSON.parse(raw) : {};
      parsed.appearance = m;
      parsed.darkMode = m === "dark";
      localStorage.setItem("havkar_profile_settings", JSON.stringify(parsed));
    } catch (_) {}
  }, mode);
}

async function shotTile(browser, base, tile, mode) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: mode === "dark" ? "dark" : "light"
  });
  await setTheme(context, mode);
  const page = await context.newPage();
  const url = base.replace(/\/$/, "") + tile.path;
  let status = "ok";
  let themeAttr = "";
  let bg = "";
  try {
    const resp = await page.goto(url, { waitUntil: "load", timeout: 45000 });
    if (resp && resp.status() >= 400) status = "http-" + resp.status();
    await page.waitForTimeout(1200);
    try {
      await page.waitForLoadState("networkidle", { timeout: 5000 });
    } catch (_) {}
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        themeAttr = await page.evaluate(
          () => document.documentElement.getAttribute("data-theme") || ""
        );
        bg = await page.evaluate(() => {
          const cs = getComputedStyle(document.documentElement);
          return (
            cs.getPropertyValue("--hk-bg").trim() ||
            getComputedStyle(document.body).backgroundColor
          );
        });
        break;
      } catch (_) {
        await page.waitForTimeout(500);
      }
    }
    const outFile = path.join(OUT, `${tile.id}-${mode}.png`);
    await page.screenshot({ path: outFile, fullPage: false });
  } catch (err) {
    status = "error:" + String(err && err.message ? err.message : err).slice(0, 120);
  }
  await context.close();
  return { id: tile.id, mode, status, themeAttr, bg, url };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  let server = null;
  let base = BASE;
  if (!base) {
    const started = await startStaticServer();
    server = started.server;
    base = started.base;
  }
  const browser = await chromium.launch({ headless: true });
  const results = [];
  for (const tile of TILES) {
    for (const mode of ["light", "dark"]) {
      const row = await shotTile(browser, base, tile, mode);
      results.push(row);
      console.log(
        `${row.id}/${row.mode}: ${row.status} data-theme=${row.themeAttr} bg=${row.bg}`
      );
    }
  }
  await browser.close();
  if (server) server.close();
  const summaryPath = path.join(OUT, "summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify({ base, results, at: new Date().toISOString() }, null, 2));
  const bad = results.filter((r) => r.status !== "ok" || (r.mode === "dark" && /#000|#050d08|#0b1610/i.test(r.bg)));
  console.log("summary:", summaryPath);
  console.log("failures:", bad.length);
  if (bad.length) {
    console.log(JSON.stringify(bad, null, 2));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
