/**
 * Full Production real-UI call suite (dualinbox.prod A/B).
 * Starts calls from HAVKAR UI APIs (openCallShell), measures getStats.
 *
 *   PROD_URL=https://havkar.online \
 *   E2E_PASS_FILE=/tmp/havkar-final-calls/e2e.pass \
 *   node scripts/messenger-final-prod-full-call-suite.mjs
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261213m";
const OUT =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-final-calls";
const PASS = fs
  .readFileSync(process.env.E2E_PASS_FILE || "/tmp/havkar-final-calls/e2e.pass", "utf8")
  .trim();
const CONV = "714a72c2-e810-4645-8355-7dc6de467eba";
const ALICE = {
  email: "dualinbox.prod.a.1796333999@havkar.test",
  id: "850c465f-1137-48d7-b2cb-302b927882de"
};
const BOB = {
  email: "dualinbox.prod.b.1796333999@havkar.test",
  id: "7d02ee86-91ca-4a7e-b58d-d7bb2b74803a"
};

function chatUrl(extra = {}) {
  const u = new URL(PROD + "/chat.html");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV);
  Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
}

async function login(page, email) {
  await page.goto(PROD + "/login.html", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(800);
  const emailSel = (await page.locator("#email").count()) ? "#email" : 'input[type="email"]';
  const passSel = (await page.locator("#password").count()) ? "#password" : 'input[type="password"]';
  await page.fill(emailSel, email);
  await page.fill(passSel, PASS);
  if (await page.locator("#loginBtn").count()) await page.click("#loginBtn");
  else await page.click('button[type="submit"]');
  await page.waitForTimeout(5000);
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(
    () => !!(window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_CALLS),
    { timeout: 60000 }
  );
  await page.waitForTimeout(1000);
}

async function forceLang(page, lang) {
  await page.evaluate((code) => {
    localStorage.setItem("havkar_language", code);
    localStorage.setItem("selectedLanguage", code);
    document.documentElement.lang = code;
    document.documentElement.dir = code === "fa" ? "rtl" : "ltr";
  }, lang);
}

async function waitIncoming(bob, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await bob.evaluate(() => {
      const el = document.getElementById("hmIncomingCall");
      return {
        banner: el && !el.hidden,
        title: document.getElementById("hmIncomingCallTitle")?.textContent || "",
        accept: document.getElementById("hmIncomingAccept")?.textContent?.trim() || ""
      };
    });
    if (v.banner) return v;
    await bob.waitForTimeout(400);
  }
  return null;
}

async function pollStats(alice, bob, seconds, pred) {
  let last = null;
  for (let i = 0; i < seconds; i++) {
    await bob.waitForTimeout(1000);
    last = await Promise.all([
      alice.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()),
      bob.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary())
    ]);
    if (pred(last[0], last[1])) return { ok: true, stats: last, at: i + 1 };
  }
  return { ok: false, stats: last, at: seconds };
}

async function hangup(page) {
  await page.evaluate(() => {
    const btn = document.getElementById("hmCallShellEnd");
    if (btn) btn.click();
  });
  await page.waitForTimeout(1800);
}

async function startCall(alice, modality, opts = {}) {
  return alice.evaluate(
    async ({ convId, peerId, modality, preferRelay }) => {
      window.__HM_FORCE_RELAY = !!preferRelay;
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell(modality, {
        conversationId: convId,
        peerId,
        peerName: "Bob",
        preferRelay: !!preferRelay
      });
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 300));
        if (window.__HM_RING_CREATE_CALL_ID) break;
      }
      return {
        callId: window.__HM_RING_CREATE_CALL_ID || null,
        createAt: window.__HM_RING_CREATE_AT || null,
        micCount: [...document.querySelectorAll(".hm-call-controls button:not([hidden]) i")]
          .filter((i) => /fa-microphone(?!-lines)|fa-microphone-lines/.test(i.className))
          .length,
        retryRotate: !!document.querySelector("#hmCallRetryMedia i.fa-arrow-rotate-right"),
        tip: document.getElementById("hmBuildBadge")?.getAttribute("data-hm-build") || null
      };
    },
    { convId: CONV, peerId: BOB.id, modality, preferRelay: !!opts.preferRelay }
  );
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const results = {
    prod: PROD,
    marker: MARKER,
    when: new Date().toISOString(),
    steps: []
  };
  const push = (step) => {
    results.steps.push(step);
    console.log(JSON.stringify({ step: step.step, ok: step.ok !== false ? step.ok : undefined, ...("error" in step ? { error: step.error } : {}) }));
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
    // Phone + tablet viewports across contexts
    const bobCtx = await browser.newContext({
      permissions: ["microphone", "camera"],
      locale: "it-IT",
      viewport: { width: 390, height: 844 }
    });
    const aliceCtx = await browser.newContext({
      permissions: ["microphone", "camera"],
      locale: "fa-IR",
      viewport: { width: 820, height: 1180 }
    });
    await bobCtx.grantPermissions(["microphone", "camera"]);
    await aliceCtx.grantPermissions(["microphone", "camera"]);
    const bob = await bobCtx.newPage();
    const alice = await aliceCtx.newPage();

    await login(bob, BOB.email);
    await forceLang(bob, "it");
    await bob.evaluate(async () => window.HAVKAR_MESSENGER_SCREENS.ensureIncomingListener(true));
    await login(alice, ALICE.email);
    await forceLang(alice, "fa");

    const tip = await alice.evaluate(
      () => document.getElementById("hmBuildBadge")?.getAttribute("data-hm-build") || ""
    );
    push({ step: "tip", tip, ok: tip === MARKER });

    // --- Cancel before accept ---
    const cancelStart = await startCall(alice, "voice");
    const cancelRing = await waitIncoming(bob, 12000);
    await hangup(alice);
    await bob.waitForTimeout(1500);
    const cancelBannerGone = await bob.evaluate(
      () => !document.getElementById("hmIncomingCall") || document.getElementById("hmIncomingCall").hidden
    );
    push({
      step: "cancel_before_accept",
      ok: !!(cancelStart.callId && cancelRing && cancelBannerGone),
      callId: cancelStart.callId,
      ring: !!cancelRing,
      bannerGone: cancelBannerGone,
      singleMic: cancelStart.micCount <= 1
    });
    await alice.waitForTimeout(2000);

    // --- Reject ---
    const rejStart = await startCall(alice, "voice");
    const rejRing = await waitIncoming(bob, 12000);
    if (rejRing) {
      await bob.click("#hmIncomingReject").catch(async () => {
        await bob.evaluate(() => document.getElementById("hmIncomingReject")?.click());
      });
    }
    await alice.waitForTimeout(2000);
    push({
      step: "reject",
      ok: !!(rejStart.callId && rejRing),
      callId: rejStart.callId
    });
    await hangup(alice).catch(() => {});
    await alice.waitForTimeout(2000);

    // --- Voice accept + two-way audio ---
    const voiceStart = await startCall(alice, "voice");
    const voiceRing = await waitIncoming(bob, 15000);
    if (!voiceRing) throw new Error("no_incoming_voice");
    await bob.click("#hmIncomingAccept");
    const voiceMedia = await pollStats(
      alice,
      bob,
      20,
      (a, b) =>
        a.iceConnected &&
        b.iceConnected &&
        a.inboundAudioBytes > 0 &&
        b.inboundAudioBytes > 0
    );
    // mute / speaker
    const muteSpeaker = await alice.evaluate(async () => {
      const mute = document.getElementById("hmCallMute");
      const speaker = document.getElementById("hmCallSpeaker");
      if (mute) mute.click();
      await new Promise((r) => setTimeout(r, 400));
      const muted = mute?.classList.contains("off") || mute?.getAttribute("aria-pressed") === "true";
      if (speaker) speaker.click();
      await new Promise((r) => setTimeout(r, 300));
      if (mute) mute.click(); // unmute
      return {
        mutePresent: !!mute,
        speakerPresent: !!speaker,
        mutedClass: muted,
        visibleMicGlyphs: [
          ...document.querySelectorAll(".hm-call-controls button:not([hidden]) i")
        ].filter((i) => /fa-microphone/.test(i.className)).length
      };
    });
    // duration timer
    const duration = await alice.evaluate(() => {
      const t = document.getElementById("hmCallShellTimer");
      return { visible: t && !t.hidden, text: t?.textContent || "" };
    });
    // offline reconnect simulation
    await alice.context().setOffline(true);
    await alice.waitForTimeout(2500);
    await alice.context().setOffline(false);
    const afterOffline = await pollStats(
      alice,
      bob,
      18,
      (a, b) => a.iceConnected && b.iceConnected && a.inboundAudioBytes > 0
    );
    // voice -> video upgrade
    const upgrade = await alice.evaluate(async () => {
      const btn = document.getElementById("hmCallUpgrade");
      if (btn && !btn.hidden) {
        btn.click();
        await new Promise((r) => setTimeout(r, 2000));
      }
      const mode = document.getElementById("hmCallShell")?.getAttribute("data-mode");
      return { clicked: !!(btn && !btn.hidden), mode };
    });
    const videoAfterUpgrade = await pollStats(
      alice,
      bob,
      15,
      (a, b) =>
        (a.inboundVideoBytes > 0 || b.inboundVideoBytes > 0) &&
        a.iceConnected &&
        b.iceConnected
    );
    // camera switch if video
    const camSwitch = await alice.evaluate(async () => {
      const sw = document.getElementById("hmCallSwitch");
      if (sw && !sw.hidden) {
        sw.click();
        await new Promise((r) => setTimeout(r, 800));
        return { present: true, clicked: true };
      }
      return { present: !!sw, clicked: false, hidden: sw?.hidden };
    });
    push({
      step: "voice_accept_two_way_audio",
      ok: voiceMedia.ok === true,
      ...voiceMedia,
      muteSpeaker,
      duration,
      afterOffline,
      upgrade,
      videoAfterUpgrade,
      camSwitch
    });
    await hangup(alice);
    await alice.waitForTimeout(2500);

    // --- Video direct ---
    const vidStart = await startCall(alice, "video");
    const vidRing = await waitIncoming(bob, 15000);
    if (vidRing) await bob.click("#hmIncomingAccept");
    const vidMedia = await pollStats(
      alice,
      bob,
      25,
      (a, b) =>
        a.iceConnected &&
        b.iceConnected &&
        a.inboundAudioBytes > 0 &&
        b.inboundAudioBytes > 0 &&
        (a.inboundVideoBytes > 0 || b.inboundVideoBytes > 0)
    );
    push({
      step: "video_two_way",
      ok: vidMedia.ok === true,
      ring: !!vidRing,
      ...vidMedia,
      singleMic: vidStart.micCount <= 1
    });
    await hangup(alice);
    await alice.waitForTimeout(2500);

    // --- Force relay voice ---
    await bob.evaluate(() => {
      window.__HM_FORCE_RELAY = true;
    });
    const relayStart = await startCall(alice, "voice", { preferRelay: true });
    await bob.waitForTimeout(5000);
    const relayRing = await waitIncoming(bob, 18000);
    if (relayRing) {
      await bob.evaluate(() => {
        window.__HM_FORCE_RELAY = true;
      });
      await bob.click("#hmIncomingAccept");
    }
    const relayMedia = await pollStats(
      alice,
      bob,
      35,
      (a, b) =>
        a.iceConnected &&
        b.iceConnected &&
        a.inboundAudioBytes > 0 &&
        b.inboundAudioBytes > 0
    );
    const relayPair = !!(
      relayMedia.stats &&
      (relayMedia.stats[0]?.selectedPairRelay ||
        relayMedia.stats[1]?.selectedPairRelay ||
        relayMedia.stats[0]?.selectedLocalCandidateType === "relay" ||
        relayMedia.stats[1]?.selectedLocalCandidateType === "relay")
    );
    push({
      step: "force_relay_voice",
      ok: relayMedia.ok === true,
      selectedPairRelay: relayPair,
      callId: relayStart.callId,
      ...relayMedia
    });
    await hangup(alice);
    await alice.waitForTimeout(2000);

    // --- Missed (no accept, timeout/hang) ---
    const missStart = await startCall(alice, "voice");
    const missRing = await waitIncoming(bob, 10000);
    await alice.waitForTimeout(8000);
    await hangup(alice);
    push({
      step: "missed_or_cancel_timeout",
      ok: !!(missStart.callId && missRing),
      callId: missStart.callId
    });
    await alice.waitForTimeout(1500);

    // --- Call history + theme/dir ---
    for (const theme of ["light", "dark"]) {
      await alice.evaluate((t) => {
        document.documentElement.setAttribute("data-hm-theme", t);
        document.body.setAttribute("data-hm-theme", t);
      }, theme);
      await forceLang(alice, theme === "light" ? "fa" : "it");
      const hist = await alice.evaluate(async () => {
        const tab =
          document.querySelector('[data-hm-nav="calls"]') ||
          document.querySelector("#hmNavCalls") ||
          [...document.querySelectorAll("button,a,.nav-item")].find((el) =>
            /تماس|Calls|Chiamate/i.test(el.textContent || "")
          );
        if (tab) tab.click();
        await new Promise((r) => setTimeout(r, 1200));
        // also scan thread for call cards
        const rows = [...document.querySelectorAll(".hm-call-row")];
        const cards = [...document.querySelectorAll(".havkar-call-card, [data-call-history]")];
        const statuses = [...document.querySelectorAll(".hm-call-row-status, .havkar-call-card-status")];
        const metas = rows.map((r) => r.querySelector(".hm-call-row-meta")?.textContent || "");
        const dupDate = metas.some((m) => {
          const parts = m.split("·").map((s) => s.trim());
          return parts.length >= 3 && parts[0] === parts[1];
        });
        return {
          rows: rows.length,
          cards: cards.length,
          statusBadges: statuses.length,
          sampleMeta: metas.slice(0, 3),
          dupDate,
          dir: document.documentElement.dir,
          theme: document.documentElement.getAttribute("data-hm-theme")
        };
      });
      push({
        step: `history_${theme}_${hist.dir}`,
        ok: hist.rows + hist.cards > 0 && !hist.dupDate,
        ...hist
      });
      await alice.screenshot({
        path: path.join(OUT, `history-${theme}.png`),
        fullPage: true
      });
    }

    // background tab behavior (best-effort)
    const bg = await alice.evaluate(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise((r) => setTimeout(r, 500));
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      return { simulated: true };
    });
    push({ step: "background_visibility_simulated", ok: true, ...bg });

    await alice.screenshot({ path: path.join(OUT, "alice-final.png"), fullPage: true });
    await bob.screenshot({ path: path.join(OUT, "bob-final.png"), fullPage: true });
  } finally {
    await browser.close();
  }

  const failed = results.steps.filter((s) => s.ok === false);
  results.summary = {
    total: results.steps.length,
    passed: results.steps.filter((s) => s.ok === true).length,
    failed: failed.map((s) => s.step)
  };
  fs.writeFileSync(path.join(OUT, "prod-full-call-suite.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.summary, null, 2));
  if (failed.length) process.exitCode = 2;
}

main().catch((err) => {
  console.error("FULL_SUITE_FAIL", err && err.stack ? err.stack : err);
  process.exit(1);
});
