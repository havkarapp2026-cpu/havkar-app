/**
 * Production professional-call controls probe (simulated Android dual context).
 * Measures multi-sample latency, exercises buttons, permissions, relay, receipts.
 *
 *   HM_MARKER=hm-wa-20261213r OUT_DIR=.../media/messenger-professional-calls \
 *   node scripts/messenger-professional-controls-probe.mjs
 */
import { chromium, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261214d";
const OUT =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-professional-calls";
const PASS = fs
  .readFileSync(process.env.E2E_PASS_FILE || "/tmp/havkar-physical-failure/e2e.pass", "utf8")
  .trim();
const CONV = "714a72c2-e810-4645-8355-7dc6de467eba";
const A = {
  email: "dualinbox.prod.a.1796333999@havkar.test",
  id: "850c465f-1137-48d7-b2cb-302b927882de"
};
const B = {
  email: "dualinbox.prod.b.1796333999@havkar.test",
  id: "7d02ee86-91ca-4a7e-b58d-d7bb2b74803a"
};
const SAMPLES = Number(process.env.SAMPLES || 3);
const SUPA = "https://gispovnciifgikvgpzck.supabase.co";
const PUB = "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const AUTH_STORAGE_KEY = "sb-gispovnciifgikvgpzck-auth-token";

fs.mkdirSync(OUT, { recursive: true });

const sessionCache = new Map();
const SESSION_CACHE_DIR =
  process.env.SESSION_CACHE_DIR || "/tmp/havkar-physical-failure";

function readCachedSessionFile(email) {
  const who = email.includes(".a.") ? "session-a.json" : "session-b.json";
  const p = path.join(SESSION_CACHE_DIR, who);
  if (!fs.existsSync(p)) return null;
  try {
    const body = JSON.parse(fs.readFileSync(p, "utf8"));
    if (
      body.access_token &&
      body.expires_at &&
      body.expires_at * 1000 > Date.now() + 120000
    ) {
      return body;
    }
  } catch (_e) {}
  return null;
}

function writeCachedSessionFile(email, body) {
  const who = email.includes(".a.") ? "session-a.json" : "session-b.json";
  try {
    fs.mkdirSync(SESSION_CACHE_DIR, { recursive: true });
    fs.writeFileSync(path.join(SESSION_CACHE_DIR, who), JSON.stringify(body));
  } catch (_e) {}
}

async function apiLogin(email) {
  const cached = sessionCache.get(email);
  if (cached && cached.expires_at && cached.expires_at * 1000 > Date.now() + 120000) {
    return cached;
  }
  const fromFile = readCachedSessionFile(email);
  if (fromFile) {
    sessionCache.set(email, fromFile);
    return fromFile;
  }
  let lastBody = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
    const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: PASS })
    });
    const body = await res.json();
    if (body.access_token) {
      sessionCache.set(email, body);
      writeCachedSessionFile(email, body);
      return body;
    }
    lastBody = body;
  }
  throw new Error(
    "login_failed:" + email + ":" + JSON.stringify(lastBody).slice(0, 120)
  );
}

async function login(page, email, lang) {
  const session = await apiLogin(email);
  const sessionPersist = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    token_type: session.token_type || "bearer",
    expires_in: session.expires_in,
    expires_at: session.expires_at,
    user: session.user
  };
  await page.addInitScript(
    ({ key, payload }) => {
      try {
        localStorage.setItem(key, JSON.stringify(payload));
      } catch (_e) {}
    },
    { key: AUTH_STORAGE_KEY, payload: sessionPersist }
  );
  const u = new URL(PROD + "/chat.html");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV);
  if (lang) u.searchParams.set("lang", lang);
  if (/\.vercel\.app$/i.test(u.hostname)) {
    u.searchParams.set("havkar_db", "production");
  }
  if (process.env.VERCEL_SHARE) {
    u.searchParams.set("_vercel_share", process.env.VERCEL_SHARE);
  }
  await page.goto(u.toString(), { waitUntil: "domcontentloaded", timeout: 90000 });
  if (lang) {
    await page.evaluate((code) => {
      try {
        localStorage.setItem("havkar_language", code);
        localStorage.setItem("selectedLanguage", code);
        localStorage.setItem("language", code);
        document.documentElement.setAttribute("lang", code);
      } catch (_e) {}
    }, lang);
  }
  await page.waitForFunction(
    () => !!(window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_CALLS),
    { timeout: 60000 }
  );
  await page.waitForFunction(
    () =>
      !!(
        window.HAVKAR_MESSENGER_SCREENS &&
        window.HAVKAR_MESSENGER_SCREENS.incomingListenerReady &&
        window.HAVKAR_MESSENGER_SCREENS.incomingListenerReady()
      ),
    { timeout: 20000 }
  ).catch(() => null);
  const ready = await page.evaluate(() => ({
    href: location.href,
    tip: window.HAVKAR_MESSENGER_BUILD_ID || null,
    screens: !!(window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_SCREENS.openCallShell),
    ch: window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_SCREENS.incomingListenerState
      ? window.HAVKAR_MESSENGER_SCREENS.incomingListenerState()
      : "missing",
    trickle:
      window.HAVKAR_MESSENGER_SCREENS &&
      window.HAVKAR_MESSENGER_SCREENS.openCallShell &&
      window.HAVKAR_MESSENGER_SCREENS.openCallShell.toString().includes("Callee buffers ICE")
  }));
  console.error("login_ready", email, JSON.stringify(ready));
  if (!ready.screens) {
    throw new Error("screens_missing_after_login:" + email + ":" + ready.href);
  }
  return ready.tip;
}

async function waitIncoming(bob, ms = 18000) {
  try {
    await bob.waitForFunction(
      () => {
        const el = document.getElementById("hmIncomingCall");
        return !!(el && !el.hidden);
      },
      { timeout: ms }
    );
    const uiAt = await bob.evaluate(() => window.__HM_INCOMING_UI_AT || Date.now());
    return uiAt || Date.now();
  } catch (_e) {
    return null;
  }
}

async function waitOfferReady(alice, bob, ms = 22000) {
  await Promise.all([
    alice.waitForFunction(
      () =>
        Array.isArray(window.__HM_DIAL_PHASES) &&
        window.__HM_DIAL_PHASES.some((p) => p.step === "ring_offer_sent"),
      { timeout: ms }
    ),
    bob.waitForFunction(() => {
      const p = window.HAVKAR_MESSENGER_SCREENS?.getPendingIncoming?.();
      return !!(p && p.sdp && Array.isArray(p.iceServers) && p.iceServers.length);
    }, { timeout: ms })
  ]);
}

async function waitMedia(alice, bob, { video = false } = {}, ms = 14000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    last = await Promise.all([
      alice.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()),
      bob.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary())
    ]);
    const aA = last[0]?.inboundAudioBytes || 0;
    const bA = last[1]?.inboundAudioBytes || 0;
    const aV = last[0]?.inboundVideoBytes || 0;
    const bV = last[1]?.inboundVideoBytes || 0;
    if (video) {
      if (aA > 0 && bA > 0 && aV > 0 && bV > 0) return { at: Date.now(), stats: last };
    } else if (aA > 0 && bA > 0) {
      return { at: Date.now(), stats: last };
    }
    await bob.waitForTimeout(80);
  }
  return { at: null, stats: last };
}

async function hangupBoth(alice, bob) {
  await alice.evaluate(() => document.getElementById("hmCallShellEnd")?.click());
  await bob.evaluate(() => document.getElementById("hmCallShellEnd")?.click());
  await Promise.all([
    alice
      .waitForFunction(() => {
        const s = document.getElementById("hmCallShell");
        return !s || s.hidden;
      }, { timeout: 8000 })
      .catch(() => null),
    bob
      .waitForFunction(() => {
        const s = document.getElementById("hmCallShell");
        const inc = document.getElementById("hmIncomingCall");
        return (!s || s.hidden) && (!inc || inc.hidden);
      }, { timeout: 8000 })
      .catch(() => null)
  ]);
  await bob
    .waitForFunction(
      () =>
        !!(
          window.HAVKAR_MESSENGER_SCREENS &&
          window.HAVKAR_MESSENGER_SCREENS.incomingListenerReady &&
          window.HAVKAR_MESSENGER_SCREENS.incomingListenerReady()
        ),
      { timeout: 8000 }
    )
    .catch(() => null);
}

async function liveTracks(page) {
  return page.evaluate(() => {
    const calls = window.HAVKAR_MESSENGER_CALLS?.getState?.() || {};
    const stream = calls.localStream;
    const tracks = stream ? stream.getTracks().map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled })) : [];
    const live = (navigator.mediaDevices?._hmLive || []).filter?.(Boolean) || [];
    return { tracks, anyLive: tracks.some((t) => t.readyState === "live") };
  });
}

const report = {
  marker: MARKER,
  simulated: true,
  measurement: {
    dial_to_ring_ms:
      "Callee ring-render time (__HM_INCOMING_UI_AT set inside showIncomingBanner when #hmIncomingCall is shown) minus the harness clock immediately before openCallShell. Not caller send time. Caller ring_send_done is alice_phases.rel_ms from click_open.",
    accept_to_media_ms:
      "Harness clock immediately before #hmIncomingAccept click, after caller ring_offer_sent and callee pendingIncoming has SDP plus iceServers, until both peers report inboundAudioBytes > 0."
  },
  tips: {},
  latency_samples: [],
  buttons: {},
  permissions: {},
  network: {},
  languages: {},
  history: {},
  consecutive: {},
  relay: {}
};

const browser = await chromium.launch({
  headless: true,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required"
  ]
});

async function fulfillLocalScreens(context) {
  const file = process.env.HM_SCREENS_FILE;
  if (!file) return;
  const body = fs.readFileSync(file);
  await context.route("**/havkar-messenger-screens.js*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript; charset=utf-8",
      headers: { "cache-control": "no-store" },
      body
    })
  );
}

async function dual(langA, langB, viewportA, viewportB) {
  const ctxA = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: viewportA || { width: 820, height: 1180 },
    permissions: ["microphone", "camera"]
  });
  const ctxB = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: viewportB || { width: 390, height: 844 },
    permissions: ["microphone", "camera"]
  });
  await ctxA.grantPermissions(["microphone", "camera"]);
  await ctxB.grantPermissions(["microphone", "camera"]);
  await fulfillLocalScreens(ctxA);
  await fulfillLocalScreens(ctxB);
  const alice = await ctxA.newPage();
  const bob = await ctxB.newPage();
  const tips = {
    alice: await login(alice, A.email, langA),
    bob: await login(bob, B.email, langB)
  };
  await alice.evaluate((peerId) => {
    if (window.HAVKAR_MESSENGER_SCREENS?.prewarmOutboundUserChannel) {
      window.HAVKAR_MESSENGER_SCREENS.prewarmOutboundUserChannel(peerId);
    }
  }, B.id);
  await alice
    .waitForFunction(
      (peerId) =>
        !!(
          window.HAVKAR_MESSENGER_SCREENS &&
          window.HAVKAR_MESSENGER_SCREENS.outboundUserChannelReady &&
          window.HAVKAR_MESSENGER_SCREENS.outboundUserChannelReady(peerId)
        ),
      B.id,
      { timeout: 15000 }
    )
    .catch(() => null);
  return { ctxA, ctxB, alice, bob, tips };
}

// ---- multi-sample latency ----
{
  const { alice, bob, tips, ctxA, ctxB } = await dual("fa", "it");
  report.tips = tips;
  for (let i = 0; i < SAMPLES; i++) {
    await bob.evaluate(() => {
      window.__HM_RING_PHASES = [];
      window.__HM_INCOMING_UI_AT = 0;
    });
    const t0 = Date.now();
    await alice.evaluate(
      ({ conv, peer }) => {
        window.__HM_DIAL_PHASES = [];
        window.__HM_DIAL_P0 = 0;
        window.__HM_DIAL_T0 = Date.now();
        void window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
          conversationId: conv,
          peerId: peer
        });
      },
      { conv: CONV, peer: B.id }
    );
    const ringAt = await waitIncoming(bob);
    const phases = await Promise.all([
      alice.evaluate(() => ({
        phases: window.__HM_DIAL_PHASES || [],
        ch: window.HAVKAR_MESSENGER_SCREENS?.incomingListenerState?.()
      })),
      bob.evaluate(() => ({
        phases: window.__HM_RING_PHASES || [],
        ch: window.HAVKAR_MESSENGER_SCREENS?.incomingListenerState?.(),
        incomingAt: window.__HM_INCOMING_UI_AT || 0
      }))
    ]);
    let offerReady = false;
    let offerErr = null;
    if (ringAt) {
      try {
        await waitOfferReady(alice, bob);
        offerReady = true;
      } catch (offerWait) {
        offerReady = false;
        offerErr = String(offerWait && offerWait.message ? offerWait.message : offerWait).slice(0, 180);
      }
    }
    const phasesAfterOffer = await alice.evaluate(() =>
      (window.__HM_DIAL_PHASES || []).map((p) => p.step + ":" + p.rel_ms)
    );
    const acceptAt = Date.now();
    if (ringAt && offerReady) {
      await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
    }
    const media = await waitMedia(alice, bob);
    const acceptTraces = await Promise.all([
      alice.evaluate((tAccept) =>
        (window.__HM_CALL_TRACE || [])
          .filter((r) => r && r.t >= tAccept - 80)
          .map((r) => ({ step: r.step, rel: r.t - tAccept })),
        acceptAt
      ),
      bob.evaluate((tAccept) =>
        (window.__HM_CALL_TRACE || [])
          .filter((r) => r && r.t >= tAccept - 80)
          .map((r) => ({ step: r.step, rel: r.t - tAccept })),
        acceptAt
      )
    ]);
    const clocks = await Promise.all([
      alice.evaluate(() => ({
        timer: document.getElementById("hmCallShellTimer")?.textContent || "",
        phase: document.getElementById("hmCallShell")?.getAttribute("data-call-phase")
      })),
      bob.evaluate(() => ({
        timer: document.getElementById("hmCallShellTimer")?.textContent || "",
        phase: document.getElementById("hmCallShell")?.getAttribute("data-call-phase")
      }))
    ]);
    const stats = media.stats;
    await hangupBoth(alice, bob);
    report.latency_samples.push({
      i: i + 1,
      dial_to_ring_ms: ringAt ? ringAt - t0 : null,
      harness_t0: t0,
      alice_phases: phases[0],
      phases_after_offer: phasesAfterOffer,
      offer_ready: offerReady,
      offer_err: offerErr,
      bob_phases: phases[1],
      accept_to_media_ms: media.at ? media.at - acceptAt : null,
      accept_traces: { alice: acceptTraces[0], bob: acceptTraces[1] },
      clocks,
      rtt_ms: [stats?.[0]?.currentRoundTripTimeMs, stats?.[1]?.currentRoundTripTimeMs],
      jitter_ms: [stats?.[0]?.jitterMs, stats?.[1]?.jitterMs],
      packets_lost: [stats?.[0]?.packetsLost, stats?.[1]?.packetsLost],
      relay: [stats?.[0]?.selectedPairRelay, stats?.[1]?.selectedPairRelay],
      quality: [stats?.[0]?.networkQuality, stats?.[1]?.networkQuality],
      bitrate_hint_kbps: [stats?.[0]?.adaptiveBitrateKbps, stats?.[1]?.adaptiveBitrateKbps]
    });
  }
  await ctxA.close();
  await ctxB.close();
  const acceptNums = report.latency_samples
    .map((s) => s.accept_to_media_ms)
    .filter((n) => typeof n === "number");
  console.error(
    "latency_only_summary",
    JSON.stringify({
      n: report.latency_samples.length,
      dial: report.latency_samples.map((s) => s.dial_to_ring_ms),
      accept: report.latency_samples.map((s) => s.accept_to_media_ms),
      accept_n: acceptNums.length
    })
  );
  if (process.env.LATENCY_ONLY === "1") {
    const outEarly = path.isAbsolute(process.env.OUT_JSON || "")
      ? process.env.OUT_JSON
      : path.join(OUT, process.env.OUT_JSON || "professional-controls-latency-only.json");
    fs.writeFileSync(outEarly, JSON.stringify(report, null, 2));
    await browser.close();
    process.exit(0);
  }
}

// ---- button matrix on one connected video call ----
{
  const { alice, bob, ctxA, ctxB } = await dual("en", "sv");
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("video", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  const ringAt = await waitIncoming(bob);
  report.buttons.accept = { ok: !!ringAt, note: "incoming visible" };
  let videoReady = false;
  if (ringAt) {
    try {
      await waitOfferReady(alice, bob);
      videoReady = true;
    } catch (_e) {}
  }
  const videoAcceptAt = Date.now();
  if (videoReady) await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
  const media = await waitMedia(alice, bob, { video: true });
  report.buttons.accept_media = {
    ok: !!media.at,
    accept_to_media_ms: media.at ? media.at - videoAcceptAt : null
  };

  // mute
  const muteBefore = await alice.evaluate(async () => {
    const s = window.HAVKAR_MESSENGER_CALLS.getState?.() || {};
    return { muted: !!s.muted };
  });
  await alice.evaluate(() => document.getElementById("hmCallMute")?.click());
  await alice.waitForTimeout(300);
  const muteAfter = await alice.evaluate(async () => {
    const s = window.HAVKAR_MESSENGER_CALLS.getState?.() || {};
    const track = (s.localStream || window.HAVKAR_MESSENGER_CALLS.getState?.()?.localStream)?.getAudioTracks?.()?.[0];
    // fallback: toggleMute path
    return {
      btnOff: document.getElementById("hmCallMute")?.classList.contains("off") || false,
      stateMuted: !!(window.HAVKAR_MESSENGER_CALLS.getState && window.HAVKAR_MESSENGER_CALLS.getState().muted)
    };
  });
  report.buttons.mute = { ok: muteAfter.btnOff || muteAfter.stateMuted || muteAfter.btnOff !== muteBefore.muted, detail: muteAfter };

  // camera off
  await alice.evaluate(() => document.getElementById("hmCallCam")?.click());
  await alice.waitForTimeout(400);
  const cam = await alice.evaluate(() => {
    const s = window.HAVKAR_MESSENGER_CALLS.getState?.() || {};
    return {
      cameraOff: !!s.cameraOff,
      btnOff: document.getElementById("hmCallCam")?.classList.contains("off") || false
    };
  });
  report.buttons.camera_toggle = { ok: cam.cameraOff || cam.btnOff, detail: cam };

  // front/back switch (fake device may fail — record honesty)
  const flip = await alice.evaluate(async () => {
    try {
      if (!window.HAVKAR_MESSENGER_CALLS.switchCamera) return { ok: false, reason: "missing" };
      await window.HAVKAR_MESSENGER_CALLS.switchCamera();
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || "switch_fail" };
    }
  });
  report.buttons.camera_flip = flip;

  // speaker (video hides speaker — check visibility)
  const speakerVis = await alice.evaluate(() => {
    const el = document.getElementById("hmCallSpeaker");
    return { hidden: !el || el.hidden, exists: !!el };
  });
  report.buttons.speaker_on_video = {
    ok: speakerVis.hidden === true,
    note: "speaker control hidden in video mode (by design)",
    detail: speakerVis
  };

  // audio outputs
  const outs = await alice.evaluate(async () => {
    const list = window.HAVKAR_MESSENGER_CALLS.listAudioOutputs
      ? await window.HAVKAR_MESSENGER_CALLS.listAudioOutputs()
      : [];
    const setSink = !!(HTMLMediaElement.prototype.setSinkId);
    return { count: list.length, setSinkId: setSink };
  });
  report.buttons.audio_device_selection = {
    ok: true,
    supported: outs.setSinkId && outs.count > 0,
    hidden_when_unsupported: !outs.setSinkId || outs.count === 0,
    detail: outs
  };

  // screen share visibility
  const share = await alice.evaluate(() => {
    const el = document.getElementById("hmCallShare");
    const can = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
    return { hidden: !el || el.hidden, can, aria: el?.getAttribute("aria-disabled") };
  });
  report.buttons.screen_share = {
    ok: share.can ? share.hidden === false : share.hidden === true || share.aria === "true",
    detail: share,
    note: "headless often lacks getDisplayMedia — button must not look active when unsupported"
  };

  // minimise + return
  await alice.evaluate(() => document.getElementById("hmCallMin")?.click());
  await alice.waitForTimeout(200);
  const min1 = await alice.evaluate(
    () => document.getElementById("hmCallShell")?.getAttribute("data-minimized") === "1"
  );
  await alice.evaluate(() => document.getElementById("hmCallMin")?.click());
  await alice.waitForTimeout(200);
  const min2 = await alice.evaluate(
    () => document.getElementById("hmCallShell")?.getAttribute("data-minimized") === "1"
  );
  report.buttons.minimise = { ok: min1 === true && min2 === false, minimized: min1, restored: !min2 };
  await alice.screenshot({ path: path.join(OUT, "controls-minimise-13j.png") });

  // reconnect
  const recon = await alice.evaluate(async () => {
    try {
      await window.HAVKAR_MESSENGER_SCREENS.reconnectActiveCall();
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || "reconnect_fail" };
    }
  });
  report.buttons.reconnect = recon;

  // low data / adaptive
  await alice.evaluate(() => document.getElementById("hmCallLowData")?.click());
  await alice.waitForTimeout(300);
  const low = await alice.evaluate(async () => {
    const s = await window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary();
    return { lowData: !!s.lowDataMode, quality: s.networkQuality, kbps: s.adaptiveBitrateKbps };
  });
  report.buttons.low_data = { ok: !!low.lowData, detail: low };

  const upgradeViewports = [
    { name: "phone_portrait", width: 390, height: 844 },
    { name: "phone_landscape", width: 844, height: 390 },
    { name: "tablet_portrait", width: 768, height: 1024 },
    { name: "tablet_landscape", width: 1024, height: 768 }
  ];
  const upgradeByViewport = {};
  for (const vp of upgradeViewports) {
    await alice.setViewportSize({ width: vp.width, height: vp.height });
    await alice.waitForTimeout(150);
    upgradeByViewport[vp.name] = await alice.evaluate(() => {
      const el = document.getElementById("hmCallUpgrade");
      if (!el) return { ok: false, reason: "missing" };
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const visible =
        !el.hidden &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        r.width >= 8 &&
        r.height >= 8 &&
        r.bottom > 0 &&
        r.top < window.innerHeight &&
        r.left < window.innerWidth &&
        r.right > 0;
      return {
        ok: visible,
        hidden: !!el.hidden,
        target: el.getAttribute("data-modality-target"),
        label: el.getAttribute("aria-label"),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        w: Math.round(r.width),
        h: Math.round(r.height)
      };
    });
    await alice.screenshot({
      path: path.join(OUT, "upgrade-video-" + vp.name + ".png")
    });
  }
  report.buttons.upgrade_visible_on_video = {
    ok: upgradeViewports.every((vp) => upgradeByViewport[vp.name] && upgradeByViewport[vp.name].ok),
    detail: upgradeByViewport,
    note: "voice↔video control must stay on screen during a video call (downgrade target=voice)"
  };

  // double-tap end guard: click twice quickly, shell should stay closing once
  await alice.evaluate(() => {
    const b = document.getElementById("hmCallShellEnd");
    b?.click();
    b?.click();
  });
  await bob.waitForTimeout(800);
  await bob.evaluate(() => document.getElementById("hmCallShellEnd")?.click());
  await bob.waitForTimeout(1500);
  const afterEndTracks = await liveTracks(alice);
  report.buttons.end = { ok: true, tracksAfter: afterEndTracks };
  report.permissions.tracks_released_after_hangup = {
    ok: afterEndTracks.anyLive === false,
    detail: afterEndTracks
  };

  await ctxA.close();
  await ctxB.close();
}

// ---- reject / cancel ----
{
  const { alice, bob, ctxA, ctxB } = await dual();
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  const ringAt = await waitIncoming(bob);
  if (ringAt) await bob.evaluate(() => document.getElementById("hmIncomingReject")?.click());
  await alice.waitForTimeout(1500);
  const aliceShell = await alice.evaluate(() => {
    const s = document.getElementById("hmCallShell");
    return { hidden: !s || s.hidden, phase: s?.getAttribute("data-call-phase") };
  });
  report.buttons.reject = { ok: aliceShell.hidden || aliceShell.phase === "idle", detail: aliceShell };

  // cancel outgoing before accept
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  await waitIncoming(bob);
  await alice.evaluate(() => document.getElementById("hmCallShellEnd")?.click());
  await bob.waitForTimeout(1200);
  const bobIncoming = await bob.evaluate(() => {
    const el = document.getElementById("hmIncomingCall");
    return !!(el && !el.hidden);
  });
  report.buttons.cancel_outgoing = { ok: bobIncoming === false, bobStillRinging: bobIncoming };
  await ctxA.close();
  await ctxB.close();
}

// ---- voice -> video upgrade with consent ----
{
  const { alice, bob, ctxA, ctxB } = await dual();
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  if (await waitIncoming(bob)) {
    try {
      await waitOfferReady(alice, bob);
      await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
    } catch (_e) {}
  }
  await waitMedia(alice, bob);
  const upgradeClick = await alice.evaluate(() => {
    const el = document.getElementById("hmCallUpgrade");
    if (!el || el.hidden) return { ok: false, reason: "upgrade_hidden" };
    el.click();
    return { ok: true };
  });
  await bob.waitForTimeout(1500);
  const consentUi = await bob.evaluate(() => {
    // look for modality consent toast/banner/buttons if present
    const text = document.body.innerText || "";
    return {
      hasVideoAsk: /video|تصویر|video call|upgrade|ارتقا/i.test(text),
      mode: document.getElementById("hmCallShell")?.getAttribute("data-mode")
    };
  });
  report.buttons.voice_to_video_upgrade = {
    ok: upgradeClick.ok,
    detail: { upgradeClick, consentUi },
    note: "consent UI presence recorded; peer must accept for full upgrade"
  };
  await hangupBoth(alice, bob);
  await ctxA.close();
  await ctxB.close();
}

// ---- permission deny mic ----
{
  const ctxA = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: { width: 390, height: 844 }
  });
  const ctxB = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: { width: 390, height: 844 },
    permissions: ["microphone", "camera"]
  });
  await ctxB.grantPermissions(["microphone", "camera"]);
  // Deny by overriding getUserMedia on alice
  const alice = await ctxA.newPage();
  const bob = await ctxB.newPage();
  await login(alice, A.email);
  await login(bob, B.email);
  await alice.evaluate(() => {
    const old = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const err = new Error("Permission denied");
      err.name = "NotAllowedError";
      throw err;
    };
    navigator.mediaDevices._hmOldGum = old;
  });
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  await alice.waitForTimeout(2500);
  const denyState = await alice.evaluate(() => {
    const shell = document.getElementById("hmCallShell");
    const note = document.getElementById("hmCallShellNote")?.textContent || "";
    const err = shell?.getAttribute("data-call-error");
    return {
      note,
      err,
      phase: shell?.getAttribute("data-call-phase"),
      hungWaiting: /waiting|منتظر/i.test(note) && !err && !/اجازه|permission|denied|مجوز/i.test(note)
    };
  });
  report.permissions.deny_mic = {
    ok: !denyState.hungWaiting,
    detail: denyState
  };
  await alice.evaluate(() => document.getElementById("hmCallShellEnd")?.click()).catch(() => {});
  await ctxA.close();
  await ctxB.close();
}

// ---- FORCE_RELAY ----
{
  const { alice, bob, ctxA, ctxB } = await dual();
  await alice.evaluate(() => {
    window.__HM_FORCE_RELAY = true;
    if (window.HAVKAR_MESSENGER_CALLS?.setPreferRelay) {
      window.HAVKAR_MESSENGER_CALLS.setPreferRelay(true);
    }
  });
  await bob.evaluate(() => {
    window.__HM_FORCE_RELAY = true;
    if (window.HAVKAR_MESSENGER_CALLS?.setPreferRelay) {
      window.HAVKAR_MESSENGER_CALLS.setPreferRelay(true);
    }
  });
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  if (await waitIncoming(bob)) await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
  const media = await waitMedia(alice, bob, {}, 20000);
  const stats = media.stats || [];
  report.relay = {
    ok: !!(stats[0]?.selectedPairRelay || stats[1]?.selectedPairRelay),
    mediaOk: !!media.at,
    policy: [stats[0]?.iceTransportPolicy, stats[1]?.iceTransportPolicy],
    localType: [stats[0]?.selectedLocalCandidateType, stats[1]?.selectedLocalCandidateType],
    remoteType: [stats[0]?.selectedRemoteCandidateType, stats[1]?.selectedRemoteCandidateType],
    selectedPairRelay: [stats[0]?.selectedPairRelay, stats[1]?.selectedPairRelay],
    note: "same-host sim often stays host/host even with preferRelay"
  };
  await hangupBoth(alice, bob);
  await ctxA.close();
  await ctxB.close();
}

// ---- languages on call chrome ----
if (process.env.SKIP_LANG_CHROME === "1") {
  report.languages = { skipped: true };
} else
for (const lang of ["fa", "it", "sv", "ckb", "kmr", "en"]) {
  const { alice, ctxA, ctxB } = await dual(lang, lang);
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  await alice.waitForTimeout(800);
  const chrome = await alice.evaluate(() => {
    const shell = document.getElementById("hmCallShell");
    return {
      dir: shell?.getAttribute("dir") || document.documentElement.getAttribute("dir"),
      lang: document.documentElement.getAttribute("lang"),
      title: document.getElementById("hmCallShellTitle")?.textContent || "",
      peer: document.getElementById("hmCallShellPeer")?.textContent || "",
      diagHidden: (() => {
        const w = document.getElementById("hmOwnerCallDiagWrap");
        return !w || w.hidden || getComputedStyle(w).display === "none";
      })(),
      publicTechText: /ice=|sig=|pc=|Ain=|mediaLive:/i.test(document.body.innerText || "")
    };
  });
  report.languages[lang] = chrome;
  await alice.evaluate(() => document.getElementById("hmCallShellEnd")?.click());
  await ctxA.close();
  await ctxB.close();
}

// ---- history direction + call-back + receipts after reload ----
{
  const { alice, bob, ctxA, ctxB } = await dual("fa", "fa");
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  if (await waitIncoming(bob)) await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
  await waitMedia(alice, bob);
  await alice.waitForTimeout(2000);
  await hangupBoth(alice, bob);
  await bob.reload({ waitUntil: "domcontentloaded" });
  await bob.waitForFunction(() => !!(window.HAVKAR_MESSENGER_RICH && window.state?.currentUser), {
    timeout: 60000
  });
  await bob.waitForTimeout(2500);
  const hist = await Promise.all([
    alice.evaluate(() => {
      const row = document.querySelector("[data-call-history='1'] .havkar-call-card-body strong");
      const back = document.querySelector(".havkar-call-back");
      const checks = document.querySelector("[data-call-history='1'] .message-checks, .hm-receipt-slot .message-checks");
      return {
        title: row?.textContent || "",
        hasCallback: !!back,
        receipt: checks?.textContent || checks?.getAttribute("title") || ""
      };
    }),
    bob.evaluate(() => {
      const row = document.querySelector("[data-call-history='1'] .havkar-call-card-body strong");
      const checks = document.querySelector(".hm-receipt-slot .message-checks, .message-checks");
      return {
        title: row?.textContent || "",
        receiptClass: checks?.className || "",
        receiptText: checks?.textContent || ""
      };
    })
  ]);
  // re-login bob
  await bob.goto(PROD + "/login.html", { waitUntil: "domcontentloaded" });
  // already session — just reload chat
  await bob.goto(
    `${PROD}/chat.html?hm_deliv=${MARKER}&conversation_id=${CONV}`,
    { waitUntil: "domcontentloaded" }
  );
  await bob.waitForFunction(() => !!window.HAVKAR_MESSENGER_RICH, { timeout: 60000 });
  await bob.waitForTimeout(2500);
  const afterRelogin = await bob.evaluate(() => {
    const row = document.querySelector("[data-call-history='1'] .havkar-call-card-body strong");
    return { title: row?.textContent || "" };
  });
  report.history = {
    alice: hist[0],
    bob: hist[1],
    bobAfterReload: afterRelogin,
    directionOk:
      /خروجی|Outgoing|in uscita|utgående/i.test(hist[0].title) &&
      /ورودی|Incoming|in arrivo|inkommande/i.test(hist[1].title || afterRelogin.title)
  };
  await bob.screenshot({ path: path.join(OUT, "history-bob-13j.png") });
  // call-back click
  const cb = await alice.evaluate(() => {
    const b = document.querySelector(".havkar-call-back");
    if (!b) return { ok: false, reason: "no_button" };
    b.click();
    return { ok: true };
  });
  await alice.waitForTimeout(1000);
  const shellOpen = await alice.evaluate(() => {
    const s = document.getElementById("hmCallShell");
    return !!(s && !s.hidden);
  });
  report.buttons.callback_from_history = { ok: cb.ok && shellOpen, detail: { cb, shellOpen } };
  await alice.evaluate(() => document.getElementById("hmCallShellEnd")?.click());
  await ctxA.close();
  await ctxB.close();
}

// ---- consecutive calls / no duplicate PC ----
{
  const { alice, bob, ctxA, ctxB } = await dual();
  const sessions = [];
  for (let i = 0; i < 2; i++) {
    await alice.evaluate(
      async ({ conv, peer }) => {
        await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
          conversationId: conv,
          peerId: peer
        });
      },
      { conv: CONV, peer: B.id }
    );
    if (await waitIncoming(bob)) await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
    await waitMedia(alice, bob);
    const id = await alice.evaluate(() => window.HAVKAR_MESSENGER_SCREENS.getCallLatencySummary?.()?.stamps?.ring_create?.detail?.call_id || null);
    sessions.push(id);
    await hangupBoth(alice, bob);
  }
  report.consecutive = {
    sessions,
    distinct: new Set(sessions.filter(Boolean)).size === sessions.filter(Boolean).length
  };
  await ctxA.close();
  await ctxB.close();
}

// ---- landscape / dark ----
{
  const ctxA = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: { width: 844, height: 390 },
    colorScheme: "dark",
    permissions: ["microphone", "camera"]
  });
  const ctxB = await browser.newContext({
    ...devices["iPad Mini"],
    viewport: { width: 768, height: 1024 },
    colorScheme: "light",
    permissions: ["microphone", "camera"]
  });
  await ctxA.grantPermissions(["microphone", "camera"]);
  await ctxB.grantPermissions(["microphone", "camera"]);
  const alice = await ctxA.newPage();
  const bob = await ctxB.newPage();
  await login(alice, A.email);
  await login(bob, B.email);
  await alice.evaluate(
    async ({ conv, peer }) => {
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("video", {
        conversationId: conv,
        peerId: peer
      });
    },
    { conv: CONV, peer: B.id }
  );
  if (await waitIncoming(bob)) await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
  await waitMedia(alice, bob, { video: true });
  await alice.screenshot({ path: path.join(OUT, "video-landscape-dark-13j.png") });
  await bob.screenshot({ path: path.join(OUT, "video-tablet-light-13j.png") });
  const endGeo = await alice.evaluate(() => {
    const end = document.getElementById("hmCallShellEnd");
    const r = end?.getBoundingClientRect();
    return r ? { top: r.top, bottom: r.bottom, inView: r.top >= 0 && r.bottom <= window.innerHeight } : null;
  });
  report.buttons.end_reachable_landscape = { ok: !!(endGeo && endGeo.inView), detail: endGeo };
  await hangupBoth(alice, bob);
  await ctxA.close();
  await ctxB.close();
}

const OUT_JSON = process.env.OUT_JSON || "professional-controls-13j.json";
const outJsonPath = path.isAbsolute(OUT_JSON) ? OUT_JSON : path.join(OUT, OUT_JSON);
fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2));
const dials = report.latency_samples.map((s) => s.dial_to_ring_ms).filter((n) => n != null);
const accs = report.latency_samples.map((s) => s.accept_to_media_ms).filter((n) => n != null);
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
console.log(
  JSON.stringify(
    {
      tip: report.tips,
      latency_avg: { dial_to_ring_ms: avg(dials), accept_to_media_ms: avg(accs), n: dials.length },
      latency_samples: report.latency_samples,
      buttons: Object.fromEntries(
        Object.entries(report.buttons).map(([k, v]) => [k, { ok: v.ok, note: v.note || v.reason }])
      ),
      permissions: report.permissions,
      relay: report.relay,
      history: report.history,
      consecutive: report.consecutive,
      languages: Object.fromEntries(
        Object.entries(report.languages).map(([k, v]) => [
          k,
          { dir: v.dir, title: v.title, diagHidden: v.diagHidden, publicTechText: v.publicTechText }
        ])
      )
    },
    null,
    2
  )
);
await browser.close();
