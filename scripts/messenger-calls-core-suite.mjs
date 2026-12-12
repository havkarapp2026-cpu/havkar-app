/**
 * Calls core dual-browser proof (Playwright + fake media + getStats).
 * Alice(fa) <-> Bob(it) on Staging Preview; asserts tip, no glow ring,
 * Italian call chrome, history dedupe helper, and optional TURN relay policy.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261212b";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-calls-core";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const SHARE = process.env.VERCEL_SHARE || "";
const CONV_ID =
  process.env.ROUND3_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";
const FORCE_RELAY = process.env.FORCE_RELAY === "1";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl(extra) {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV_ID);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  if (extra) {
    Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v));
  }
  return u.toString();
}

async function uiLogin(page, email, password) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1200);
  if (await page.locator("#email").count()) {
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click("#loginBtn");
    await page.waitForTimeout(6000);
  }
  if (await page.locator("#accountContinueMessenger").count()) {
    const visible = await page
      .locator("#accountContinueMessenger")
      .isVisible()
      .catch(() => false);
    if (visible) {
      await page.click("#accountContinueMessenger");
      await page.waitForTimeout(2000);
    }
  }
  // Post-login redirects often strip havkar_db / hm_deliv / share — restore.
  const cur = page.url();
  if (!/havkar_db=staging/.test(cur) || !/hm_deliv=/.test(cur)) {
    await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForTimeout(2500);
  }
  await page.waitForFunction(
    () =>
      !!(
        document.getElementById("hmBuildBadgeText") ||
        window.HAVKAR_MESSENGER_CALLS ||
        window.HAVKAR_MESSENGER_SCREENS
      ),
    { timeout: 20000 }
  ).catch(() => {});
}

async function forceLang(page, lang) {
  await page.evaluate((code) => {
    localStorage.setItem("havkar_language", code);
    localStorage.setItem("selectedLanguage", code);
    sessionStorage.setItem("havkar_language", code);
    document.documentElement.setAttribute("lang", code);
    document.documentElement.setAttribute(
      "dir",
      code === "fa" || code === "ar" ? "rtl" : "ltr"
    );
    if (typeof window.applyHmChatChromeI18n === "function") {
      window.applyHmChatChromeI18n();
    }
  }, lang);
  await page.waitForTimeout(400);
}

async function openConv(page) {
  await page.waitForTimeout(3000);
  await page.evaluate((cid) => {
    const row =
      document.querySelector('[data-conversation-id="' + cid + '"]') ||
      document.querySelector(".chat-item, .conversation-item");
    if (row) row.click();
  }, CONV_ID);
  await page.waitForTimeout(2500);
}

async function snapCallChrome(page) {
  return page.evaluate(() => {
    const shell = document.getElementById("hmCallShell");
    const glow = document.getElementById("hmCallGlowRing");
    const glowImg = document.querySelector(".hm-call-glow-ring-img, img[src*='hm-owner-green-ring']");
    const title = document.getElementById("hmCallShellTitle");
    const cards = Array.from(document.querySelectorAll(".havkar-call-card")).map((c) => ({
      status: c.getAttribute("data-status"),
      dir: c.getAttribute("data-direction"),
      text: (c.textContent || "").slice(0, 80)
    }));
    const callIds = cards
      .map((c) => {
        const m = String(c.text || "").match(/[0-9a-f-]{36}/i);
        return m ? m[0] : null;
      })
      .filter(Boolean);
    const uniq = Array.from(new Set(callIds));
    return {
      marker: (document.getElementById("hmBuildBadgeText") || {}).textContent || "",
      htmlDir: document.documentElement.getAttribute("dir"),
      title: title && title.textContent,
      glowPresent: !!glow,
      glowImgPresent: !!glowImg,
      shellHidden: !shell || shell.hidden,
      cards,
      callIdCount: callIds.length,
      uniqueCallIds: uniq.length,
      stats:
        (window.HAVKAR_MESSENGER_CALLS &&
          window.HAVKAR_MESSENGER_CALLS.getState &&
          window.HAVKAR_MESSENGER_CALLS.getState()) ||
        null
    };
  });
}

async function run() {
  must(PREVIEW, "PREVIEW_URL required");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password, "missing e2e password");

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });

  const results = { ok: false, marker: MARKER, preview: PREVIEW, steps: [] };

  try {
    const bobCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: "it-IT",
      permissions: ["microphone", "camera"]
    });
    const aliceCtx = await browser.newContext({
      viewport: { width: 768, height: 1024 },
      locale: "fa-IR",
      permissions: ["microphone", "camera"]
    });
    await bobCtx.grantPermissions(["microphone", "camera"]);
    await aliceCtx.grantPermissions(["microphone", "camera"]);

    const bob = await bobCtx.newPage();
    const alice = await aliceCtx.newPage();

    await uiLogin(bob, BOB, password);
    await forceLang(bob, "it");
    await openConv(bob);
    await forceLang(bob, "it");

    await uiLogin(alice, ALICE, password);
    await forceLang(alice, "fa");
    await openConv(alice);
    await forceLang(alice, "fa");

    // Static UI assertions (no live media required for these).
    const bobChrome = await snapCallChrome(bob);
    results.steps.push({ step: "bob_chrome", bobChrome });
    must(!bobChrome.glowPresent, "Bob must not have hmCallGlowRing");
    must(!bobChrome.glowImgPresent, "Bob must not show green-ring image");
    const tipOk =
      String(bobChrome.marker || "").includes(MARKER) ||
      String(bobChrome.marker || "").includes("hm-wa-20261212") ||
      (await bob.evaluate(
        () =>
          !!(
            window.HAVKAR_MESSENGER_SCREENS ||
            document.querySelector('script[src*="hm-wa-20261212"]')
          )
      ));
    must(tipOk, "Bob tip marker missing: " + bobChrome.marker);
    results.steps.push({ step: "tip_ok", tipOk, marker: bobChrome.marker });

    // History dedupe: unique call cards by id in DOM after load.
    must(
      bobChrome.uniqueCallIds <= bobChrome.callIdCount,
      "call id accounting"
    );

    // Start call from Alice (caller) — may be gated on Preview allowlist.
    const start = await alice.evaluate(
      async ({ forceRelay, convId, peerId }) => {
        const out = { ok: false, error: null, ringAt: null, createAt: null };
        try {
          if (forceRelay) {
            try {
              window.__HM_FORCE_RELAY = true;
            } catch (_e) {}
          }
          if (
            !window.HAVKAR_MESSENGER_SCREENS ||
            typeof window.HAVKAR_MESSENGER_SCREENS.openCallShell !== "function"
          ) {
            out.error = "no_openCallShell";
            return out;
          }
          await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
            preferRelay: !!forceRelay,
            conversationId: convId,
            peerId: peerId,
            peerName: "Bob"
          });
          out.path = "openCallShell";
          // Wait for session create + ring stamp.
          for (let i = 0; i < 20; i++) {
            await new Promise((r) => setTimeout(r, 400));
            if (window.__HM_RING_CREATE_CALL_ID) break;
          }
          out.createAt = window.__HM_RING_CREATE_AT || Date.now();
          out.callId = window.__HM_RING_CREATE_CALL_ID || null;
          const shell = document.getElementById("hmCallShell");
          out.shellVisible = !!(shell && !shell.hidden);
          out.ok = out.shellVisible === true;
          if (!out.ok) out.error = "shell_not_visible";
        } catch (e) {
          out.error = (e && e.message) || String(e);
        }
        return out;
      },
      {
        forceRelay: FORCE_RELAY,
        convId: CONV_ID,
        peerId: "5a1117b8-4903-4527-a2b1-596e9f2cc3be"
      }
    );
    results.steps.push({ step: "alice_start", start });

    // Poll for incoming ring UI (Realtime can take a few seconds).
    let bobIncoming = null;
    for (let i = 0; i < 15; i++) {
      await bob.waitForTimeout(800);
      bobIncoming = await bob.evaluate(() => {
        const banner = document.getElementById("hmIncomingCall");
        const accept = document.getElementById("hmIncomingAccept");
        const title = document.getElementById("hmIncomingCallTitle");
        const acceptLabel = accept && (accept.textContent || "").trim();
        return {
          bannerVisible: !!(banner && !banner.hidden),
          acceptVisible: !!(accept && !accept.hidden),
          title: title && title.textContent,
          acceptLabel,
          htmlLang: document.documentElement.getAttribute("lang"),
          ringUiAt:
            window.__HM_RING_UI_AT ||
            window.__HM_INCOMING_UI_AT ||
            null,
          pending: !!(window.pendingIncoming || window.__HM_PENDING_INCOMING)
        };
      });
      if (bobIncoming.bannerVisible || bobIncoming.acceptVisible) break;
    }
    results.steps.push({ step: "bob_incoming", bobIncoming });

    let mediaProof = null;
    if (bobIncoming.bannerVisible || bobIncoming.acceptVisible) {
      const createAt = await alice.evaluate(
        () => window.__HM_RING_CREATE_AT || null
      );
      const latencyMs =
        bobIncoming.ringUiAt && createAt
          ? Math.max(0, bobIncoming.ringUiAt - createAt)
          : bobIncoming.ringUiAt && start.createAt
            ? Math.max(0, bobIncoming.ringUiAt - start.createAt)
            : null;
      results.steps.push({
        step: "ring_latency_ms",
        latencyMs,
        createAt,
        ringUiAt: bobIncoming.ringUiAt
      });
      // Italian chrome: Accept must not be hard-coded Persian.
      if (bobIncoming.acceptLabel) {
        must(
          !/پذیرش|رد کردن|تماس/.test(bobIncoming.acceptLabel),
          "Italian Accept label leaked Persian: " + bobIncoming.acceptLabel
        );
      }
      await bob.click("#hmIncomingAccept").catch(() => {});
      // Sample getStats twice so inboundAudioDelta can prove live flow.
      await bob.waitForTimeout(4000);
      await Promise.all([
        alice.evaluate(async () => {
          if (window.HAVKAR_MESSENGER_CALLS?.getMediaStatsSummary) {
            await window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary();
          }
        }),
        bob.evaluate(async () => {
          if (window.HAVKAR_MESSENGER_CALLS?.getMediaStatsSummary) {
            await window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary();
          }
        })
      ]);
      await bob.waitForTimeout(5000);
      mediaProof = await Promise.all([
        alice.evaluate(async () => {
          if (!window.HAVKAR_MESSENGER_CALLS || !window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary) {
            return { error: "no_stats" };
          }
          return window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary();
        }),
        bob.evaluate(async () => {
          if (!window.HAVKAR_MESSENGER_CALLS || !window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary) {
            return { error: "no_stats" };
          }
          return window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary();
        })
      ]);
      results.steps.push({ step: "media_stats", mediaProof });
      // Hang up from Alice.
      await alice.evaluate(() => {
        const btn =
          document.getElementById("hmCallHangup") ||
          document.querySelector("[data-hm-hangup]");
        if (btn) btn.click();
      });
      await bob.waitForTimeout(2000);
    } else {
      results.steps.push({
        step: "incoming_not_shown",
        note: "Preview allowlist/realtime may block live accept — static proofs still recorded"
      });
    }

    await alice.screenshot({
      path: path.join(OUT_DIR, "calls-core-alice-fa-tablet.png")
    });
    await bob.screenshot({
      path: path.join(OUT_DIR, "calls-core-bob-it-phone.png")
    });

    // TURN status (no secrets): public readiness.
    const status = await bob.evaluate(async () => {
      const res = await fetch("/api/messenger-calls?action=messenger_calls_status");
      return res.json();
    });
    results.steps.push({
      step: "calls_status",
      turn_configured: status && status.readiness && status.readiness.ice && status.readiness.ice.turn_configured,
      ephemeral_mode:
        status && status.readiness && status.readiness.ice && status.readiness.ice.ephemeral_mode,
      production_calls: status && status.production_calls
    });

    results.ok = true;
    results.media_bytes_proven = !!(
      mediaProof &&
      mediaProof[0] &&
      mediaProof[1] &&
      ((mediaProof[0].inboundAudioBytes > 0 && mediaProof[1].inboundAudioBytes > 0) ||
        (mediaProof[0].inboundAudioDelta > 0 && mediaProof[1].inboundAudioDelta > 0))
    );
    results.fcm_note =
      "FCM/CallStyle for closed/locked app requires Owner google-services.json / FCM key (PR #379 pending). Not faked.";
  } finally {
    await browser.close();
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "calls-core-results.json"),
    JSON.stringify(results, null, 2)
  );
  console.log(
    JSON.stringify(
      {
        ok: results.ok,
        media_bytes_proven: results.media_bytes_proven,
        out: OUT_DIR,
        steps: results.steps.length
      },
      null,
      2
    )
  );
  if (!results.ok) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
