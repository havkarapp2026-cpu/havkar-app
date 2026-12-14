/**
 * Production-equivalent call latency: >=30 dial samples + weak-network + TURN relay.
 *   HM_MARKER=hm-wa-20261213r SAMPLES=30 node scripts/messenger-call-latency-30x-probe.mjs
 */
import { chromium, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261214e";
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
const SAMPLES = Math.max(1, Number(process.env.SAMPLES || 30));
const GOOD_N =
  process.env.SKIP_GOOD === "1"
    ? 0
    : Math.max(1, Number(process.env.GOOD_N || SAMPLES));
const WEAK_N = Math.max(0, Number(process.env.WEAK_N || Math.min(4, SAMPLES)));
const TURN_N = Math.max(0, Number(process.env.TURN_N || Math.min(4, SAMPLES)));
const SUPA = "https://gispovnciifgikvgpzck.supabase.co";
const PUB = "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const AUTH_STORAGE_KEY = "sb-gispovnciifgikvgpzck-auth-token";
const SESSION_CACHE_DIR =
  process.env.SESSION_CACHE_DIR || "/tmp/havkar-physical-failure";

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SESSION_CACHE_DIR, { recursive: true });

const sessionCache = new Map();

function stats(nums) {
  const a = nums.filter((n) => typeof n === "number" && n >= 0).sort((x, y) => x - y);
  if (!a.length) return { n: 0, mean: null, median: null, p95: null, min: null, max: null };
  const sum = a.reduce((s, v) => s + v, 0);
  const median = a[Math.floor(a.length / 2)];
  const p95 = a[Math.min(a.length - 1, Math.ceil(a.length * 0.95) - 1)];
  return {
    n: a.length,
    mean: Math.round(sum / a.length),
    median,
    p95,
    min: a[0],
    max: a[a.length - 1]
  };
}

function readCachedSession(email) {
  const cached = sessionCache.get(email);
  if (cached && cached.expires_at && cached.expires_at * 1000 > Date.now() + 120000) {
    return cached;
  }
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
      sessionCache.set(email, body);
      return body;
    }
  } catch (_e) {}
  return null;
}

function writeCachedSession(email, body) {
  sessionCache.set(email, body);
  const who = email.includes(".a.") ? "session-a.json" : "session-b.json";
  fs.writeFileSync(path.join(SESSION_CACHE_DIR, who), JSON.stringify(body));
}

async function apiLogin(email) {
  const hit = readCachedSession(email);
  if (hit) return hit;
  let lastBody = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500 * attempt));
    const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: PASS })
    });
    const body = await res.json();
    if (body.access_token) {
      writeCachedSession(email, body);
      return body;
    }
    lastBody = body;
  }
  throw new Error(
    "login_failed:" + email + ":" + JSON.stringify(lastBody || {}).slice(0, 160)
  );
}

async function login(page, email) {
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
  if (process.env.VERCEL_SHARE) {
    u.searchParams.set("_vercel_share", process.env.VERCEL_SHARE);
  }
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV);
  if (/\.vercel\.app$/i.test(u.hostname)) {
    u.searchParams.set("havkar_db", "production");
  }
  await page.goto(u.toString(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(
    () => !!(window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_CALLS),
    { timeout: 90000 }
  );
  await page
    .waitForFunction(
      () =>
        !!(
          window.HAVKAR_MESSENGER_SCREENS &&
          window.HAVKAR_MESSENGER_SCREENS.incomingListenerReady &&
          window.HAVKAR_MESSENGER_SCREENS.incomingListenerReady()
        ),
      { timeout: 20000 }
    )
    .catch(() => null);
  await page.evaluate(() => {
    return fetch("/api/messenger-calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "messenger_calls_warm_turn" })
    }).catch(() => null);
  });
  return page.evaluate(() => window.HAVKAR_MESSENGER_BUILD_ID);
}

async function waitIncoming(bob, ms = 20000) {
  try {
    await bob.waitForFunction(
      () => {
        const el = document.getElementById("hmIncomingCall");
        return !!(el && !el.hidden);
      },
      { timeout: ms }
    );
    return await bob.evaluate(() => window.__HM_INCOMING_UI_AT || Date.now());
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

async function waitMedia(alice, bob, ms = 16000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    last = await Promise.all([
      alice.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()),
      bob.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary())
    ]);
    const ok =
      (last[0]?.inboundAudioBytes || 0) > 0 && (last[1]?.inboundAudioBytes || 0) > 0;
    if (ok) return { at: Date.now(), stats: last };
    await bob.waitForTimeout(200);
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
  await bob.waitForTimeout(200);
}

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

async function runSuite(label, { ctxBExtra, forceRelay } = {}) {
  const ctxA = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: { width: 390, height: 844 },
    permissions: ["microphone", "camera"]
  });
  const ctxB = await browser.newContext({
    ...devices["Pixel 7"],
    viewport: { width: 390, height: 844 },
    permissions: ["microphone", "camera"],
    ...(ctxBExtra || {})
  });
  await ctxA.grantPermissions(["microphone", "camera"]);
  await ctxB.grantPermissions(["microphone", "camera"]);
  await fulfillLocalScreens(ctxA);
  await fulfillLocalScreens(ctxB);
  const alice = await ctxA.newPage();
  const bob = await ctxB.newPage();
  const tips = { alice: await login(alice, A.email), bob: await login(bob, B.email) };
  const buildProbe = await Promise.all([
    alice.evaluate(() => {
      const src =
        document.querySelector('script[src*="havkar-messenger-screens"]')?.src ||
        "";
      const api = window.HAVKAR_MESSENGER_SCREENS || {};
      return {
        chatTip: window.HAVKAR_MESSENGER_BUILD_ID || null,
        screensSrc: src,
        hasApi: typeof api.openCallShell === "function",
        screensBuild: api.BUILD_ID || api.buildId || null
      };
    }),
    bob.evaluate(() => ({
      chatTip: window.HAVKAR_MESSENGER_BUILD_ID || null,
      screensSrc:
        document.querySelector('script[src*="havkar-messenger-screens"]')?.src ||
        null
    }))
  ]);
  console.error("build_probe", label, JSON.stringify(buildProbe));
  await alice.evaluate((peerId) => {
    window.HAVKAR_MESSENGER_SCREENS?.prewarmOutboundUserChannel?.(peerId);
  }, B.id);
  await alice
    .waitForFunction(
      (peerId) => window.HAVKAR_MESSENGER_SCREENS?.outboundUserChannelReady?.(peerId),
      B.id,
      { timeout: 15000 }
    )
    .catch(() => null);
  if (forceRelay) {
    await Promise.all([
      alice.evaluate(() => {
        window.__HM_FORCE_RELAY = true;
        if (window.HAVKAR_MESSENGER_CALLS?.setPreferRelay) {
          window.HAVKAR_MESSENGER_CALLS.setPreferRelay(true);
        }
      }),
      bob.evaluate(() => {
        window.__HM_FORCE_RELAY = true;
        if (window.HAVKAR_MESSENGER_CALLS?.setPreferRelay) {
          window.HAVKAR_MESSENGER_CALLS.setPreferRelay(true);
        }
      })
    ]);
  }
  const dialRing = [];
  const acceptMedia = [];
  const traceDial = [];
  for (let i = 0; i < (label === "turn_relay" ? TURN_N : GOOD_N); i++) {
    const t0 = Date.now();
    await alice.evaluate(
      ({ conv, peer }) => {
        void window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
          conversationId: conv,
          peerId: peer
        });
      },
      { conv: CONV, peer: B.id }
    );
    const ringAt = await waitIncoming(bob, label === "turn_relay" ? 25000 : 18000);
    if (!ringAt && label === "turn_relay") {
      const ph = await alice.evaluate(() =>
        (window.__HM_DIAL_PHASES || []).map((p) => p.step + ":" + p.rel_ms).join(" ")
      );
      console.error("turn_no_ring", ph);
    }
    let offerReady = false;
    if (ringAt) {
      try {
        await waitOfferReady(alice, bob, label === "turn_relay" ? 45000 : 22000);
        offerReady = true;
      } catch (err) {
        if (label === "turn_relay") {
          const ph = await alice.evaluate(() =>
            (window.__HM_DIAL_PHASES || []).map((p) => p.step + ":" + p.rel_ms).join(" ")
          );
          console.error("turn_no_offer", String((err && err.message) || err).slice(0, 140), ph);
        }
      }
    }
    const acceptAt = Date.now();
    if (offerReady) await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
    const media = await waitMedia(alice, bob, label === "turn_relay" ? 28000 : 16000);
    console.error(
      label,
      JSON.stringify({
        dial: ringAt ? ringAt - t0 : null,
        offerReady,
        accept: media.at ? media.at - acceptAt : null,
        relay: (media.stats || []).map((s) => (s ? s.selectedPairRelay : null))
      })
    );
    const lat = await alice.evaluate(() =>
      window.HAVKAR_MESSENGER_SCREENS.getCallLatencySummary
        ? window.HAVKAR_MESSENGER_SCREENS.getCallLatencySummary()
        : null
    );
    dialRing.push(ringAt ? ringAt - t0 : null);
    acceptMedia.push(media.at ? media.at - acceptAt : null);
    if (lat) traceDial.push(lat);
    await hangupBoth(alice, bob);
    await bob.waitForTimeout(300);
  }
  await ctxA.close();
  await ctxB.close();
  return {
    label,
    tips,
    dial_to_ring_ms: stats(dialRing.filter((n) => n != null)),
    accept_to_media_ms: stats(acceptMedia.filter((n) => n != null)),
    trace_dial_to_ring_ms: stats(
      traceDial.map((t) => t.dial_to_ring_ms).filter((n) => n != null)
    ),
    trace_accept_to_media_ms: stats(
      traceDial.map((t) => t.accept_to_media_ms).filter((n) => n != null)
    )
  };
}

const browser = await chromium.launch({
  headless: true,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required"
  ]
});

const report = {
  marker: MARKER,
  prod: PROD,
  simulated: true,
  samples_per_suite: SAMPLES,
  suites: {}
};

if (GOOD_N > 0) {
  report.suites.good_network = await runSuite("good_network");
}

// Weak network: extra latency on bob's fetch/realtime
if (WEAK_N > 0) {
  const ctxA = await browser.newContext({
    ...devices["Pixel 7"],
    permissions: ["microphone", "camera"]
  });
  const ctxB = await browser.newContext({
    ...devices["Pixel 7"],
    permissions: ["microphone", "camera"]
  });
  await ctxB.route("**/*", async (route) => {
    await new Promise((r) => setTimeout(r, 120));
    await route.continue();
  });
  await fulfillLocalScreens(ctxA);
  await fulfillLocalScreens(ctxB);
  await ctxA.grantPermissions(["microphone", "camera"]);
  await ctxB.grantPermissions(["microphone", "camera"]);
  const alice = await ctxA.newPage();
  const bob = await ctxB.newPage();
  await login(alice, A.email);
  await login(bob, B.email);
  const dialRing = [];
  const acceptMedia = [];
  const n = WEAK_N;
  for (let i = 0; i < n; i++) {
    const t0 = Date.now();
    await alice.evaluate(
      ({ conv, peer }) => {
        void window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
          conversationId: conv,
          peerId: peer
        });
      },
      { conv: CONV, peer: B.id }
    );
    const ringAt = await waitIncoming(bob, 28000);
    let offerReady = false;
    if (ringAt) {
      try {
        await waitOfferReady(alice, bob);
        offerReady = true;
      } catch (_e) {}
    }
    const acceptAt = Date.now();
    if (offerReady) await bob.evaluate(() => document.getElementById("hmIncomingAccept")?.click());
    const media = await waitMedia(alice, bob, 22000);
    dialRing.push(ringAt ? ringAt - t0 : null);
    acceptMedia.push(media.at ? media.at - acceptAt : null);
    await hangupBoth(alice, bob);
  }
  await ctxA.close();
  await ctxB.close();
  report.suites.weak_network = {
    label: "weak_network_bob_throttle_120ms",
    dial_to_ring_ms: stats(dialRing.filter((n) => n != null)),
    accept_to_media_ms: stats(acceptMedia.filter((n) => n != null)),
    n
  };
}

if (TURN_N > 0) {
  report.suites.turn_relay = await runSuite("turn_relay", { forceRelay: true });
}

const outFile = path.join(OUT, `latency-30x-${MARKER}.json`);
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ outFile, report }, null, 2));
await browser.close();