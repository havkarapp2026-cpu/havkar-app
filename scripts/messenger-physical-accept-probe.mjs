/**
 * Focused Production probe: accept → durable answer → media bytes.
 * Two Android-UA contexts, optional force TURN relay.
 *
 *   PROD_URL=https://havkar.online \
 *   E2E_PASS_FILE=/tmp/havkar-physical-failure/e2e.pass \
 *   OUT_DIR=.../media/messenger-physical-failure \
 *   node scripts/messenger-physical-accept-probe.mjs
 */
import { chromium, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261213q";
const OUT =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-physical-failure";
const PASS = fs
  .readFileSync(process.env.E2E_PASS_FILE || "/tmp/havkar-physical-failure/e2e.pass", "utf8")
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
const FORCE_RELAY = process.env.FORCE_RELAY === "1";

fs.mkdirSync(OUT, { recursive: true });

function chatUrl(extra = {}) {
  const u = new URL(PROD + "/chat.html");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV);
  Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
}

async function login(page, email) {
  await page.goto(PROD + "/login.html", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(700);
  const emailSel = (await page.locator("#email").count()) ? "#email" : 'input[type="email"]';
  const passSel = (await page.locator("#password").count()) ? "#password" : 'input[type="password"]';
  await page.fill(emailSel, email);
  await page.fill(passSel, PASS);
  if (await page.locator("#loginBtn").count()) await page.click("#loginBtn");
  else await page.click('button[type="submit"]');
  await page.waitForTimeout(4500);
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(
    () => !!(window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_CALLS),
    { timeout: 60000 }
  );
  const tip = await page.evaluate(() => window.HAVKAR_MESSENGER_BUILD_ID || null);
  return tip;
}

async function waitIncoming(bob, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await bob.evaluate(() => {
      const el = document.getElementById("hmIncomingCall");
      return el && !el.hidden;
    });
    if (v) return true;
    await bob.waitForTimeout(350);
  }
  return false;
}

async function snap(page, name) {
  const p = path.join(OUT, name);
  await page.screenshot({ path: p, fullPage: false });
  return p;
}

async function hangup(page) {
  await page.evaluate(() => {
    const btn = document.getElementById("hmCallShellEnd");
    if (btn) btn.click();
  });
}

async function runVoice(browser) {
  const pixel = devices["Pixel 7"];
  const tablet = {
    ...devices["Galaxy Tab S4"],
    viewport: { width: 820, height: 1180 },
    isMobile: true,
    hasTouch: true
  };
  const ctxA = await browser.newContext({
    ...tablet,
    permissions: ["microphone", "camera"],
    locale: "fa-IR"
  });
  const ctxB = await browser.newContext({
    ...pixel,
    permissions: ["microphone", "camera"],
    locale: "it-IT"
  });
  await ctxA.grantPermissions(["microphone", "camera"]);
  await ctxB.grantPermissions(["microphone", "camera"]);
  const alice = await ctxA.newPage();
  const bob = await ctxB.newPage();

  const tipA = await login(alice, ALICE.email);
  const tipB = await login(bob, BOB.email);

  await alice.evaluate((relay) => {
    if (relay && window.HAVKAR_MESSENGER_CALLS?.setPreferRelay) {
      window.HAVKAR_MESSENGER_CALLS.setPreferRelay(true);
    }
  }, FORCE_RELAY);

  // Layout checks while idle shell can be opened briefly after call.
  const open = await alice.evaluate(async (conv) => {
    const api = window.HAVKAR_MESSENGER_SCREENS;
    if (!api?.openCallShell) return { ok: false, err: "no_openCallShell" };
    await api.openCallShell("voice", { conversationId: conv, peerId: "7d02ee86-91ca-4a7e-b58d-d7bb2b74803a" });
    return { ok: true };
  }, CONV);

  const ring = await waitIncoming(bob, 22000);
  let hangupVisibleDial = null;
  if (open.ok) {
    hangupVisibleDial = await alice.evaluate(() => {
      const btn = document.getElementById("hmCallShellEnd");
      const ctrl = document.querySelector(".hm-call-controls");
      if (!btn || !ctrl) return null;
      const br = btn.getBoundingClientRect();
      const cr = ctrl.getBoundingClientRect();
      return {
        btnVisible: br.width > 0 && br.height > 0 && br.bottom <= (window.innerHeight + 2),
        ctrlBottom: Math.round(cr.bottom),
        vh: window.innerHeight,
        diagWrapHidden: !!document.getElementById("hmOwnerCallDiagWrap")?.hidden
      };
    });
  }

  if (ring) {
    await bob.evaluate(() => {
      const btn = document.getElementById("hmIncomingAccept");
      if (btn) btn.click();
      else if (window.HAVKAR_MESSENGER_SCREENS?.acceptIncomingCall) {
        window.HAVKAR_MESSENGER_SCREENS.acceptIncomingCall();
      }
    });
  }

  let media = { ok: false, stats: null, at: 0, notes: {}, sigs: null };
  for (let i = 0; i < 25; i++) {
    await bob.waitForTimeout(1000);
    const [sa, sb, na, nb] = await Promise.all([
      alice.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()),
      bob.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()),
      alice.evaluate(() => document.getElementById("hmCallShellNote")?.textContent || ""),
      bob.evaluate(() => document.getElementById("hmCallShellNote")?.textContent || "")
    ]);
    media = {
      ok: (sa?.inboundAudioBytes || 0) > 0 && (sb?.inboundAudioBytes || 0) > 0,
      stats: [sa, sb],
      at: i + 1,
      notes: { alice: na, bob: nb }
    };
    if (media.ok) break;
  }

  const hangupLayout = await Promise.all([
    alice.evaluate(() => {
      const btn = document.getElementById("hmCallShellEnd");
      const r = btn?.getBoundingClientRect();
      return r
        ? { visible: r.width > 0 && r.bottom <= window.innerHeight + 2, bottom: Math.round(r.bottom), vh: window.innerHeight }
        : null;
    }),
    bob.evaluate(() => {
      const btn = document.getElementById("hmCallShellEnd");
      const r = btn?.getBoundingClientRect();
      return r
        ? { visible: r.width > 0 && r.bottom <= window.innerHeight + 2, bottom: Math.round(r.bottom), vh: window.innerHeight }
        : null;
    })
  ]);

  await snap(alice, "probe-alice-tablet-820.png");
  await snap(bob, "probe-bob-phone-390.png");

  // Landscape tablet hangup visibility
  await alice.setViewportSize({ width: 1180, height: 820 });
  await alice.waitForTimeout(400);
  const landHangup = await alice.evaluate(() => {
    const btn = document.getElementById("hmCallShellEnd");
    const r = btn?.getBoundingClientRect();
    return r
      ? { visible: r.width > 0 && r.bottom <= window.innerHeight + 2, bottom: Math.round(r.bottom), vh: window.innerHeight }
      : null;
  });
  await snap(alice, "probe-alice-tablet-landscape.png");

  await hangup(alice);
  await bob.waitForTimeout(800);
  await hangup(bob);

  // History contrast / single datetime (fa RTL light + it LTR dark)
  await alice.evaluate(() => {
    localStorage.setItem("havkar_language", "fa");
    document.documentElement.lang = "fa";
    document.documentElement.dir = "rtl";
    document.documentElement.setAttribute("data-hm-theme", "light");
    document.body?.setAttribute("data-hm-theme", "light");
  });
  await bob.evaluate(() => {
    localStorage.setItem("havkar_language", "it");
    document.documentElement.lang = "it";
    document.documentElement.dir = "ltr";
    document.documentElement.setAttribute("data-hm-theme", "dark");
    document.body?.setAttribute("data-hm-theme", "dark");
  });
  await alice.reload({ waitUntil: "domcontentloaded" });
  await bob.reload({ waitUntil: "domcontentloaded" });
  await alice.waitForTimeout(2500);
  await bob.waitForTimeout(2500);
  await snap(alice, "history-light-rtl-fa.png");
  await snap(bob, "history-dark-ltr-it.png");

  const historyCheck = await alice.evaluate(() => {
    const cards = [...document.querySelectorAll(".havkar-call-card, .hm-call-row")].slice(0, 5);
    return cards.map((c) => ({
      title: c.querySelector("strong")?.textContent || "",
      meta: c.querySelector(".havkar-call-card-meta, .hm-call-row-meta")?.textContent || "",
      status: c.querySelector(".havkar-call-card-status, .hm-call-row-status")?.textContent || "",
      hasStatusBadge: !!c.querySelector(".havkar-call-card-status, .hm-call-row-status")
    }));
  });

  await ctxA.close();
  await ctxB.close();

  return {
    tips: { alice: tipA, bob: tipB },
    open,
    ring,
    hangupVisibleDial,
    hangupLayout,
    landHangup,
    media,
    forceRelay: FORCE_RELAY,
    historyCheck,
    simulation_note:
      "Browser dual-context Android UA — NOT equal to physical Owner tablet ↔ Agata phone"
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
  when: new Date().toISOString(),
  prod: PROD,
  marker: MARKER,
  forceRelay: FORCE_RELAY
};
try {
  report.voice = await runVoice(browser);
} catch (err) {
  report.error = String(err && err.message ? err.message : err);
}
await browser.close();

const outPath = path.join(OUT, FORCE_RELAY ? "prod-accept-probe-relay.json" : "prod-accept-probe.json");
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ wrote: outPath, ok: !report.error && report.voice?.media?.ok, tips: report.voice?.tips }, null, 2));
process.exit(report.error || !report.voice?.media?.ok ? 1 : 0);
