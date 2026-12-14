/**
 * Messages-simple acceptance (dual Chromium).
 * REAL browser checks against Preview/Staging JWT accounts.
 * Marker: hm-wa-20261214-msg-simple
 *
 * Labels:
 *  - REAL: Playwright against live Preview URL + Staging auth
 *  - Does NOT prove Production Google translate spend / physical devices
 */
import { chromium, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (
  process.env.PREVIEW_URL ||
  process.env.BASE_URL ||
  ""
).replace(/\/$/, "");
if (!BASE) {
  console.error("PREVIEW_URL required");
  process.exit(2);
}
const PASS = fs
  .readFileSync(
    process.env.E2E_PASS_FILE || "/tmp/havkar-msgfix2-dual/e2e.pass",
    "utf8"
  )
  .trim();
const ART =
  process.env.OUT_DIR ||
  "/opt/cursor/artifacts/messages-simple-accept";
fs.mkdirSync(ART, { recursive: true });
const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";
const CONV = "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
const MARKER = "hm-wa-20261214-msg-simple";

const results = [];
function record(id, ok, note, kind = "REAL") {
  results.push({ id, ok: !!ok, note: String(note || ""), kind });
  console.log(`${ok ? "PASS" : "FAIL"} [${kind}] ${id}: ${note}`);
}

function chatUrl(extra = {}) {
  const u = new URL(BASE + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("conversation_id", CONV);
  u.searchParams.set("hm_deliv", MARKER);
  Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, String(v)));
  return u.toString();
}

async function login(page, email) {
  for (let i = 0; i < 3; i++) {
    await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForTimeout(700);
    if (await page.locator("#email").count()) {
      await page.fill("#email", email);
      await page.fill("#password", PASS);
      await page.click("#loginBtn");
      await page.waitForTimeout(5000);
    }
    const c = page.locator("#accountContinueMessenger");
    if ((await c.count()) && (await c.isVisible().catch(() => false))) {
      await c.click();
      await page.waitForTimeout(1000);
    }
    await page.goto(chatUrl(), { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    if (await page.locator("#messageInput").count()) return true;
  }
  return false;
}

async function safeClick(locator) {
  try {
    await locator.click({ force: true, timeout: 8000 });
    return true;
  } catch (_e) {
    try {
      await locator.evaluate((el) => el.click());
      return true;
    } catch (_e2) {
      return false;
    }
  }
}

async function sendText(page, text) {
  const input = page.locator("#messageInput");
  await input.click();
  await input.fill("");
  await input.type(text, { delay: 6 });
  await page.dispatchEvent("#messageInput", "input");
  await safeClick(page.locator("#sendButton"));
  await page.waitForTimeout(1600);
}

async function runViewport(label, deviceDescriptor) {
  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-blink-features=AutomationControlled"]
  });
  const aliceCtx = await browser.newContext({
    ...deviceDescriptor,
    colorScheme: label.includes("dark") ? "dark" : "light",
    locale: "fa-IR"
  });
  const bobCtx = await browser.newContext({
    ...deviceDescriptor,
    colorScheme: label.includes("dark") ? "dark" : "light",
    locale: "it-IT"
  });
  const alice = await aliceCtx.newPage();
  const bob = await bobCtx.newPage();

  const turnHits = [];
  for (const p of [alice, bob]) {
    await p.route("**/*", async (route) => {
      const url = route.request().url();
      if (
        /messenger-calls|session_create|ephemeral_ice|warm_turn|metered/i.test(
          url
        )
      ) {
        turnHits.push(url);
      }
      /* Abort Vercel live overlay */
      if (/vercel\.live/i.test(url)) {
        return route.abort();
      }
      return route.continue();
    });
  }

  const aOk = await login(alice, ALICE);
  const bOk = await login(bob, BOB);
  record(`${label}/login`, aOk && bOk, `alice=${aOk} bob=${bOk}`);

  const marker = await alice.evaluate(() => {
    return (
      document.querySelector("[data-hm-build]")?.getAttribute("data-hm-build") ||
      window.HAVKAR_MESSENGER_BUILD_ID ||
      ""
    );
  });
  record(`${label}/marker`, marker.includes("msg-simple"), marker);

  const simple = await alice.evaluate(() => !!window.HAVKAR_MESSAGES_SIMPLE);
  record(`${label}/simple-flag`, simple, `HAVKAR_MESSAGES_SIMPLE=${simple}`);

  /* Call chrome hidden */
  const callUi = await alice.evaluate(() => {
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el) return false;
      const st = getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden" && !el.hidden;
    };
    return {
      voice: vis("chatVoiceCallButton"),
      video: vis("chatVideoCallButton"),
      navCalls: vis("hmNavCalls"),
      voiceRec: vis("hmVoiceRecorder"),
      sheetCall: vis("hmSheetCall"),
      sheetAudio: vis("hmSheetAudio")
    };
  });
  record(
    `${label}/call-ui-hidden`,
    !callUi.voice &&
      !callUi.video &&
      !callUi.navCalls &&
      !callUi.sheetCall &&
      !callUi.sheetAudio,
    JSON.stringify(callUi)
  );

  /* Attempt call gate → toast, no session */
  turnHits.length = 0;
  await alice.evaluate(async () => {
    if (typeof openMessengerCallGate === "function") {
      await openMessengerCallGate("voice");
    }
  });
  await alice.waitForTimeout(800);
  record(
    `${label}/call-gate-noop`,
    turnHits.length === 0,
    `turnHits=${turnHits.length}`
  );

  /* API reject */
  const apiReject = await alice.evaluate(async () => {
    const session = await window.supabaseClient?.auth?.getSession?.();
    const token =
      session?.data?.session?.access_token ||
      (await window.HAVKAR_MESSENGER_AUTH?.getAccessToken?.()) ||
      "";
    const res = await fetch("/api/messenger-calls", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ action: "messenger_calls_session_create" })
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  });
  record(
    `${label}/api-session-create-reject`,
    apiReject.status === 403 &&
      String(apiReject.json?.error || "").includes("messages_only"),
    JSON.stringify(apiReject)
  );

  const iceReject = await alice.evaluate(async () => {
    const res = await fetch("/api/messenger-calls", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "messenger_calls_ephemeral_ice" })
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, error: json.error };
  });
  record(
    `${label}/api-ice-reject`,
    iceReject.status === 403,
    JSON.stringify(iceReject)
  );

  /* Text send/receive + composer clear */
  const token = `MSG-SIMPLE-${Date.now()}-${label}`;
  await sendText(alice, token);
  const composerEmpty = await alice.evaluate(() => {
    const el = document.getElementById("messageInput");
    return !el || !String(el.value || "").trim();
  });
  record(`${label}/composer-cleared`, composerEmpty, `empty=${composerEmpty}`);

  let bobSaw = false;
  for (let i = 0; i < 12; i++) {
    bobSaw = await bob.evaluate((t) => {
      return document.body.innerText.indexOf(t) >= 0;
    }, token);
    if (bobSaw) break;
    await bob.waitForTimeout(1000);
  }
  record(`${label}/text-receive`, bobSaw, token);

  /* Contact name visible in header */
  const peerName = await alice.evaluate(() => {
    const t = document.getElementById("chatTitle");
    const sub = document.getElementById("chatSubtitle");
    return {
      title: (t && t.textContent.trim()) || "",
      sub: (sub && sub.textContent.trim()) || "",
      avatar: !!document.querySelector(
        "#chatScreen header img, #chatScreen header .avatar, #chatPeerAvatar, .chat-header-avatar"
      )
    };
  });
  record(
    `${label}/peer-header`,
    !!(peerName.title || peerName.sub),
    JSON.stringify(peerName)
  );

  /* Photo attach control present; voice/call absent in sheet */
  await safeClick(alice.locator("#attachButton, #chatAttachButton, #hmAttachBtn").first());
  await alice.waitForTimeout(500);
  const sheet = await alice.evaluate(() => {
    const vis = (id) => {
      const el = document.getElementById(id);
      if (!el) return false;
      const st = getComputedStyle(el);
      return st.display !== "none" && !el.hidden;
    };
    return {
      photo: vis("hmSheetPhoto"),
      file: vis("hmSheetFile"),
      video: vis("hmSheetVideo"),
      call: vis("hmSheetCall"),
      voice: vis("hmSheetVoiceRec")
    };
  });
  record(
    `${label}/attach-photo-pdf-only`,
    sheet.photo && sheet.file && !sheet.video && !sheet.call && !sheet.voice,
    JSON.stringify(sheet)
  );

  /* No call history rows painted */
  const callRows = await alice.evaluate(
    () => document.querySelectorAll('.message-row[data-call-history="1"]').length
  );
  record(`${label}/no-call-history-ui`, callRows === 0, `rows=${callRows}`);

  await alice.screenshot({
    path: path.join(ART, `${label.replace(/\s+/g, "-")}-alice.png`),
    fullPage: true
  });
  await bob.screenshot({
    path: path.join(ART, `${label.replace(/\s+/g, "-")}-bob.png`),
    fullPage: true
  });

  await browser.close();
  return turnHits;
}

async function main() {
  const home = await (async () => {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(1500);
    const tile = await page.evaluate(() => {
      const a = document.querySelector('[data-havkar-tile="messenger"]');
      if (!a) return null;
      const label = a.querySelector(".tile-label")?.textContent?.trim() || "";
      const src = a.querySelector("img")?.getAttribute("src") || "";
      return { label, src };
    });
    await page.screenshot({
      path: path.join(ART, "home-tile.png"),
      fullPage: false
    });
    await browser.close();
    return tile;
  })();
  record(
    "home/tile-name",
    home &&
      /Messages|پیام‌ها|Messaggi|Nachrichten/i.test(home.label) &&
      !/پیام‌رسان/i.test(home.label),
    JSON.stringify(home)
  );
  record(
    "home/tile-logo-cachebust",
    !!(home && /msg-simple/.test(home.src)),
    home ? home.src : "missing"
  );

  await runViewport("phone-light", devices["iPhone 12"]);
  await runViewport("tablet-dark", devices["iPad Pro 11"]);

  const summary = {
    marker: MARKER,
    base: BASE,
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results
  };
  fs.writeFileSync(
    path.join(ART, "summary.json"),
    JSON.stringify(summary, null, 2)
  );
  console.log(JSON.stringify(summary, null, 2));
  if (summary.failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
