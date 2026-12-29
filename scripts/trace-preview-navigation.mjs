/**
 * Trace HTTP + in-page navigation for preview chat/login URLs.
 * Records redirect chains and whether location ever hits staging.havkar.online.
 */
import { chromium } from "playwright";

const BASE =
  process.env.PREVIEW_BASE ||
  "https://havkar-app-git-cursor-messe-7e3e4c-havkarapp2026-4055s-projects.vercel.app";
const SHARE = process.env.VERCEL_SHARE || "";

function withShare(path) {
  const u = new URL(path, BASE);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.href;
}

async function traceScenario(name, path, localStorageSeed) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  if (localStorageSeed) {
    await context.addInitScript((seed) => {
      for (const [k, v] of Object.entries(seed)) {
        localStorage.setItem(k, v);
      }
    }, localStorageSeed);
  }
  const page = await context.newPage();
  const chain = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) {
      chain.push({ kind: "navigate", url: frame.url() });
    }
  });
  const url = withShare(path);
  chain.push({ kind: "goto", url });
  const response = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.waitForTimeout(2500);
  const finalHost = new URL(page.url()).hostname;
  const stagingHit = chain.some((e) =>
    /staging\.havkar\.online/i.test(String(e.url || ""))
  );
  const result = {
    scenario: name,
    status: response?.status(),
    finalUrl: page.url(),
    finalHost,
    stagingInChain: stagingHit,
    chain: chain.map((c) => {
      try {
        const u = new URL(c.url);
        return `${c.kind} ${u.hostname}${u.pathname}${u.search}`;
      } catch (_e) {
        return `${c.kind} ${c.url}`;
      }
    })
  };
  await browser.close();
  return result;
}

const stagingReturn = {
  havkar_messenger_return_v1:
    "https://staging.havkar.online/chat.html?havkar_db=staging&hm_deliv=hm-wa-20261213x",
  havkar_messenger_auth_intent_v1: "messenger",
  havkar_db: "staging"
};

const scenarios = [
  ["chat_clean", "/chat.html?havkar_db=staging", null],
  ["chat_staging_return_pin", "/chat.html?havkar_db=staging", stagingReturn],
  ["login_clean", "/login.html?havkar_db=staging", null],
  ["login_staging_return_pin", "/login.html?havkar_db=staging", stagingReturn]
];

const out = [];
for (const [name, path, seed] of scenarios) {
  out.push(await traceScenario(name, path, seed));
}
console.log(JSON.stringify({ base: BASE, results: out }, null, 2));