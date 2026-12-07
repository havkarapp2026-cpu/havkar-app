/**
 * tip-o dual independent browser sessions — real WebRTC media (fake devices).
 * Not a physical phone claim. Requires Preview allowlist = dualinbox A+B temporarily.
 *
 * Usage:
 *   PREVIEW_URL=https://… E2E_PASS_FILE=/tmp/.../e2e.pass \
 *   node scripts/messenger-tip-o-dual-av-suite.mjs
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261207o";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/has-messenger-owner-av-background-complete";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-tip-o-av/e2e.pass";
const STAGING_URL =
  process.env.STAGING_SUPABASE_URL ||
  "https://keglioewbkgdabsizvys.supabase.co";
const STAGING_ANON =
  process.env.STAGING_SUPABASE_ANON ||
  process.env.HAVKAR_STAGING_ANON_KEY ||
  "";

const ALICE = {
  email: "dualinbox.preview.a@havkar.test",
  id: "a142e407-a008-4402-8ee6-f158b1f5b575"
};
const BOB = {
  email: "dualinbox.preview.b@havkar.test",
  id: "5a1117b8-4903-4527-a2b1-596e9f2cc3be"
};

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function loginApi(email, password) {
  const res = await fetch(`${STAGING_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: STAGING_ANON,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email, password })
  });
  const body = await res.json().catch(() => ({}));
  must(res.ok && body.access_token, `login fail ${email}: ${res.status}`);
  return body;
}

async function injectSession(page, session) {
  await page.addInitScript(
    ({ url, anon, session }) => {
      window.__HAVKAR_E2E_SESSION__ = { url, anon, session };
    },
    {
      url: STAGING_URL,
      anon: STAGING_ANON,
      session: {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_in: session.expires_in || 3600,
        token_type: "bearer",
        user: session.user
      }
    }
  );
}

async function waitCallPhase(page, want, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const snap = await page.evaluate(() => {
      const shell = document.getElementById("hmCallShell");
      const phase =
        (shell && shell.getAttribute("data-ring-phase")) ||
        (shell && shell.getAttribute("data-phase")) ||
        null;
      const hidden = !shell || shell.hidden;
      const note =
        (document.getElementById("hmCallShellNote") &&
          document.getElementById("hmCallShellNote").textContent) ||
        "";
      const timer =
        (document.getElementById("hmCallShellTimer") &&
          document.getElementById("hmCallShellTimer").textContent) ||
        "";
      let stats = null;
      try {
        if (window.HAVKAR_MESSENGER_CALLS) {
          return window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary().then(
            (s) => ({ phase, hidden, note, timer, stats: s })
          );
        }
      } catch (_e) {}
      return Promise.resolve({ phase, hidden, note, timer, stats });
    });
    if (
      want === "connected" &&
      snap &&
      !snap.hidden &&
      snap.stats &&
      (snap.stats.ice === "connected" || snap.stats.ice === "completed") &&
      Number(snap.stats.inboundAudioBytes || 0) > 500
    ) {
      return snap;
    }
    if (want === "hidden" && snap && snap.hidden) return snap;
    if (
      want === "incoming" &&
      (await page.locator("#hmIncomingBanner:not([hidden])").count()) > 0
    ) {
      return { incoming: true };
    }
    await page.waitForTimeout(400);
  }
  throw new Error(`timeout waiting ${want}`);
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  must(fs.existsSync(PASS_FILE), `missing ${PASS_FILE}`);
  must(STAGING_ANON, "STAGING_ANON / HAVKAR_STAGING_ANON_KEY required");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password.length >= 12, "password too short");

  const rows = [];
  const push = (id, ok, detail) => {
    rows.push({ id, ok, detail });
    console.log(JSON.stringify({ id, ok, detail }));
  };

  const aliceTok = await loginApi(ALICE.email, password);
  const bobTok = await loginApi(BOB.email, password);
  push("api_login", true, { a: aliceTok.user?.id || ALICE.id, b: bobTok.user?.id || BOB.id });

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });
  const ctxA = await browser.newContext({
    permissions: ["microphone", "camera", "notifications"]
  });
  const ctxB = await browser.newContext({
    permissions: ["microphone", "camera", "notifications"]
  });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  await injectSession(pageA, aliceTok);
  await injectSession(pageB, bobTok);

  const chatUrl = `${PREVIEW}/chat.html?havkar_db=staging&hm_deliv=${MARKER}`;
  await Promise.all([pageA.goto(chatUrl, { waitUntil: "domcontentloaded" }), pageB.goto(chatUrl, { waitUntil: "domcontentloaded" })]);
  await pageA.waitForTimeout(2500);
  await pageB.waitForTimeout(2500);

  // Prefer storage session restore used by prior suites if initScript alone is insufficient.
  for (const [page, tok] of [
    [pageA, aliceTok],
    [pageB, bobTok]
  ]) {
    await page.evaluate(
      async ({ url, anon, session }) => {
        try {
          const key = Object.keys(localStorage).find((k) =>
            /supabase|havkar/i.test(k)
          );
          const payload = JSON.stringify(session);
          if (key) localStorage.setItem(key, payload);
          localStorage.setItem(
            "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token",
            payload
          );
        } catch (_e) {}
        if (window.supabase && window.supabase.auth) {
          await window.supabase.auth.setSession({
            access_token: session.access_token,
            refresh_token: session.refresh_token
          });
        }
      },
      { url: STAGING_URL, anon: STAGING_ANON, session: tok }
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
  }

  const badge = await pageA.evaluate(() => {
    const el = document.getElementById("hmBuildBadgeText");
    return el ? el.textContent : document.body.innerText.slice(0, 200);
  });
  push("marker_tip_o", String(badge || "").includes(MARKER), { badge });

  await pageA.screenshot({ path: path.join(OUT_DIR, "01-alice-home.png"), fullPage: true });
  await pageB.screenshot({ path: path.join(OUT_DIR, "02-bob-home.png"), fullPage: true });

  // Open first DM if needed — click conversation row.
  async function openFirstDm(page) {
    const row = page.locator(".hm-conv-row, [data-conversation-id], .conversation-item").first();
    if ((await row.count()) > 0) {
      await row.click();
      await page.waitForTimeout(800);
      return true;
    }
    return false;
  }
  await openFirstDm(pageA);
  await openFirstDm(pageB);

  // Start voice from Alice screens API if available.
  const started = await pageA.evaluate(async () => {
    try {
      if (window.HAVKAR_MESSENGER_SCREENS && HAVKAR_MESSENGER_SCREENS.openCallShell) {
        await HAVKAR_MESSENGER_SCREENS.openCallShell("voice");
        return { ok: true, via: "openCallShell" };
      }
      const btn = document.querySelector("#hmCallVoiceBtn, [data-call='voice'], .hm-call-voice");
      if (btn) {
        btn.click();
        return { ok: true, via: "button" };
      }
      return { ok: false, reason: "no_call_entry" };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || "start_fail" };
    }
  });
  push("alice_start_voice", !!started.ok, started);

  let incomingMs = null;
  const t0 = Date.now();
  try {
    await waitCallPhase(pageB, "incoming", 20000);
    incomingMs = Date.now() - t0;
    push("bob_incoming_ui", true, { incomingMs });
    await pageB.screenshot({ path: path.join(OUT_DIR, "03-bob-incoming.png"), fullPage: true });
    await pageA.screenshot({ path: path.join(OUT_DIR, "04-alice-outgoing.png"), fullPage: true });
    // Accept
    const accepted = await pageB.evaluate(async () => {
      if (window.HAVKAR_MESSENGER_SCREENS && HAVKAR_MESSENGER_SCREENS.acceptIncomingCall) {
        await HAVKAR_MESSENGER_SCREENS.acceptIncomingCall();
        return true;
      }
      const btn = document.querySelector("#hmIncomingAccept, #hmCallAccept");
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    });
    push("bob_accept", !!accepted, {});
  } catch (e) {
    push("bob_incoming_ui", false, { error: e.message });
  }

  let aliceLive = null;
  let bobLive = null;
  try {
    aliceLive = await waitCallPhase(pageA, "connected", 45000);
    bobLive = await waitCallPhase(pageB, "connected", 45000);
    push("real_media_or_ice", true, {
      alice: {
        phase: aliceLive.phase,
        timer: aliceLive.timer,
        note: aliceLive.note,
        stats: aliceLive.stats
      },
      bob: {
        phase: bobLive.phase,
        timer: bobLive.timer,
        note: bobLive.note,
        stats: bobLive.stats
      }
    });
    await pageA.screenshot({ path: path.join(OUT_DIR, "05-alice-connected.png"), fullPage: true });
    await pageB.screenshot({ path: path.join(OUT_DIR, "06-bob-connected.png"), fullPage: true });
  } catch (e) {
    push("real_media_or_ice", false, { error: e.message });
  }

  // Hold briefly so duration > 0
  await pageA.waitForTimeout(4000);

  const hangT0 = Date.now();
  await pageA.evaluate(async () => {
    if (window.HAVKAR_MESSENGER_SCREENS && HAVKAR_MESSENGER_SCREENS.closeCallShell) {
      await HAVKAR_MESSENGER_SCREENS.closeCallShell();
      return;
    }
    const btn = document.querySelector("#hmCallShellEnd");
    if (btn) btn.click();
  });
  let aliceHide = null;
  let bobHide = null;
  try {
    await waitCallPhase(pageA, "hidden", 5000);
    aliceHide = Date.now() - hangT0;
  } catch (_e) {
    aliceHide = null;
  }
  try {
    await waitCallPhase(pageB, "hidden", 8000);
    bobHide = Date.now() - hangT0;
  } catch (_e) {
    bobHide = null;
  }
  push("hangup_sync", aliceHide != null && bobHide != null && bobHide < 3000, {
    aliceHide,
    bobHide
  });
  await pageA.screenshot({ path: path.join(OUT_DIR, "07-alice-after-hangup.png"), fullPage: true });
  await pageB.screenshot({ path: path.join(OUT_DIR, "08-bob-after-hangup.png"), fullPage: true });

  // SW action surface present (code path) — not physical tray.
  const swOk = await pageA.evaluate(async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      return {
        ok: !!reg,
        scriptURL: reg && reg.active && reg.active.scriptURL
      };
    } catch (e) {
      return { ok: false, error: (e && e.message) || "sw" };
    }
  });
  push("sw_registered", !!swOk.ok, swOk);

  await browser.close();

  const summary = {
    tip: MARKER,
    preview: PREVIEW,
    rows,
    final_ok: rows.every((r) => r.ok),
    note: "Agent dual browser + fake media devices — NOT Owner physical phone"
  };
  fs.writeFileSync(
    path.join(OUT_DIR, "suite-summary.json"),
    JSON.stringify(summary, null, 2)
  );
  console.log("FINAL", summary.final_ok ? "OK" : "FAIL");
  process.exit(summary.final_ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
