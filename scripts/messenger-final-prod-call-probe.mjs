/**
 * Production dual-account call probe (API + light UI).
 * Uses dualinbox.prod.* — does NOT claim media success when Metered auth fails.
 *
 *   PROD_URL=https://havkar.online \
 *   E2E_PASS_FILE=/tmp/havkar-final-calls/e2e.pass \
 *   node scripts/messenger-final-prod-call-probe.mjs
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-final-calls/e2e.pass";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-final-calls";
const ALICE = {
  email: "dualinbox.prod.a.1796333999@havkar.test",
  id: "850c465f-1137-48d7-b2cb-302b927882de"
};
const BOB = {
  email: "dualinbox.prod.b.1796333999@havkar.test",
  id: "7d02ee86-91ca-4a7e-b58d-d7bb2b74803a"
};
const CONV = "714a72c2-e810-4645-8355-7dc6de467eba";
const SUPA = "https://gispovnciifgikvgpzck.supabase.co";
const PUBLISHABLE = "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const EXPECT_TIP = process.env.HM_MARKER || "hm-wa-20261213i";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function passwordLogin(email, password) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: PUBLISHABLE,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email, password })
  });
  const body = await res.json();
  must(body.access_token, `login_failed:${email}:${body.error_description || body.msg || res.status}`);
  return body.access_token;
}

async function api(token, payload) {
  const res = await fetch(`${PROD}/api/messenger-calls`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 400), http: res.status };
  }
  return { status: res.status, body };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  must(fs.existsSync(PASS_FILE), "E2E_PASS_FILE missing");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password.length >= 12, "password too short");

  const tokenA = await passwordLogin(ALICE.email, password);
  const tokenB = await passwordLogin(BOB.email, password);

  const status = await api(null, { action: "messenger_calls_status" });
  const session = await api(tokenA, {
    action: "messenger_calls_session_create",
    conversation_id: CONV,
    caller_id: ALICE.id,
    callee_id: BOB.id,
    modality: "voice"
  });
  const fp = await api(tokenA, {
    action: "messenger_calls_runtime_turn_fingerprint"
  });

  const report = {
    prod: PROD,
    expect_tip: EXPECT_TIP,
    status: status.body,
    session_create: {
      http: session.status,
      ok: session.body.ok,
      error: session.body.error,
      reason: session.body.reason,
      auth_probe_status: session.body.auth_probe_status ?? null,
      auth_probe_error: session.body.auth_probe_error ?? null,
      turn_configured: session.body.turn_configured,
      permanent_turn_configured: session.body.permanent_turn_configured
    },
    fingerprint: fp.body,
    ui: null
  };

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });
  try {
    const ctx = await browser.newContext({
      locale: "fa-IR",
      permissions: ["microphone", "camera"]
    });
    const page = await ctx.newPage();
    await page.goto(`${PROD}/login.html`, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.fill("#email", ALICE.email).catch(async () => {
      await page.fill('input[type="email"]', ALICE.email);
    });
    await page.fill("#password", password).catch(async () => {
      await page.fill('input[type="password"]', password);
    });
    await page.click("#loginBtn").catch(async () => {
      await page.click('button[type="submit"]');
    });
    await page.waitForTimeout(5000);
    await page.goto(`${PROD}/chat.html?conversation_id=${CONV}&hm_deliv=${EXPECT_TIP}`, {
      waitUntil: "domcontentloaded",
      timeout: 90000
    });
    await page.waitForTimeout(4000);
    const tip = await page.evaluate(() => {
      const el = document.getElementById("hmBuildBadgeText");
      const badge = document.getElementById("hmBuildBadge");
      return {
        tipText: el ? el.textContent : null,
        dataBuild: badge ? badge.getAttribute("data-hm-build") : null,
        muteMic: !!document.querySelector("#hmCallMute i.fa-microphone"),
        retryMicLines: !!document.querySelector("#hmCallRetryMedia i.fa-microphone-lines"),
        retryRotate: !!document.querySelector("#hmCallRetryMedia i.fa-arrow-rotate-right"),
        callRows: document.querySelectorAll(".hm-call-row").length
      };
    });
    // Open call shell if possible to count visible mic-like buttons
    const callAttempt = await page.evaluate(async () => {
      const start =
        (window.HAVKAR_MESSENGER_SCREENS &&
          window.HAVKAR_MESSENGER_SCREENS.startOutgoingCall) ||
        null;
      return { hasStart: typeof start === "function" };
    });
    report.ui = { tip, callAttempt, url: page.url() };
    await page.screenshot({
      path: path.join(OUT_DIR, "prod-alice-chat.png"),
      fullPage: true
    });
  } finally {
    await browser.close();
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "prod-call-probe.json"),
    JSON.stringify(report, null, 2)
  );
  console.log(
    JSON.stringify(
      {
        session_error: report.session_create.error,
        fp_action_ok: report.fingerprint && report.fingerprint.ok,
        fp_error: report.fingerprint && report.fingerprint.error,
        tip: report.ui && report.ui.tip,
        retry_is_mic_lines: report.ui && report.ui.tip && report.ui.tip.retryMicLines,
        retry_is_rotate: report.ui && report.ui.tip && report.ui.tip.retryRotate
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("FINAL_PROD_PROBE_FAIL", err && err.stack ? err.stack : err);
  process.exit(1);
});
