/**
 * One-shot: Production fingerprint+mint + voice→video upgrade with dialog.accept
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PROD = "https://havkar.online";
const MARKER = "hm-wa-20261213e";
const OUT =
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-final-calls";
const PASS = fs.readFileSync("/tmp/havkar-final-calls/e2e.pass", "utf8").trim();
const SUPA = "https://gispovnciifgikvgpzck.supabase.co";
const KEY = "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const CONV = "714a72c2-e810-4645-8355-7dc6de467eba";
const ALICE = {
  email: "dualinbox.prod.a.1796333999@havkar.test",
  id: "850c465f-1137-48d7-b2cb-302b927882de"
};
const BOB = {
  email: "dualinbox.prod.b.1796333999@havkar.test",
  id: "7d02ee86-91ca-4a7e-b58d-d7bb2b74803a"
};

function iceKinds(servers) {
  const kinds = { stun: 0, turn: 0, turns: 0 };
  for (const s of servers || []) {
    for (const u of [].concat(s.urls || s.url || [])) {
      const x = String(u).split(":")[0].toLowerCase();
      if (x === "stun") kinds.stun++;
      else if (x === "turns") kinds.turns++;
      else if (x === "turn") kinds.turn++;
    }
  }
  return kinds;
}

async function passwordLogin(email) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASS })
  });
  const body = await res.json();
  if (!body.access_token) {
    throw new Error(`login_failed:${email}:${body.error_code || body.msg || res.status}`);
  }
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

function chatUrl() {
  const u = new URL(PROD + "/chat.html");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV);
  return u.toString();
}

async function uiLogin(page, email) {
  await page.goto(PROD + "/login.html", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(600);
  const emailSel = (await page.locator("#email").count()) ? "#email" : 'input[type="email"]';
  const passSel = (await page.locator("#password").count()) ? "#password" : 'input[type="password"]';
  await page.fill(emailSel, email);
  await page.fill(passSel, PASS);
  if (await page.locator("#loginBtn").count()) await page.click("#loginBtn");
  else await page.click('button[type="submit"]');
  await page.waitForTimeout(4500);
  const stillLogin = page.url().includes("login.html");
  if (stillLogin) throw new Error(`ui_login_stuck:${email}`);
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(
    () => !!(window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_CALLS),
    { timeout: 60000 }
  );
  await page.waitForTimeout(800);
}

async function waitIncoming(bob, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await bob.evaluate(() => {
      const el = document.getElementById("hmIncomingCall");
      return { banner: el && !el.hidden };
    });
    if (v.banner) return true;
    await bob.waitForTimeout(350);
  }
  return false;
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

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = { when: new Date().toISOString(), prod: PROD, marker: MARKER };

  // --- mint/fingerprint ---
  const tokenA = await passwordLogin(ALICE.email);
  const tokenB = await passwordLogin(BOB.email);
  const fp = await api(tokenA, { action: "messenger_calls_runtime_turn_fingerprint" });
  const aliceSess = await api(tokenA, {
    action: "messenger_calls_session_create",
    conversation_id: CONV,
    caller_id: ALICE.id,
    callee_id: BOB.id,
    modality: "voice"
  });
  const bobSess = await api(tokenB, {
    action: "messenger_calls_session_create",
    conversation_id: CONV,
    caller_id: BOB.id,
    callee_id: ALICE.id,
    modality: "video"
  });

  const aIce = aliceSess.body.iceServers || aliceSess.body.session?.iceServers || [];
  const bIce = bobSess.body.iceServers || bobSess.body.session?.iceServers || [];
  report.fingerprint = {
    ok: fp.body.ok,
    diagnosis: fp.body.diagnosis,
    api_secret: fp.body.api_secret,
    credential: fp.body.credential,
    equal: fp.body.equal,
    auth_probe: fp.body.auth_probe,
    api_base_host: fp.body.api_base_host,
    vercel_env: fp.body.vercel_env
  };
  report.alice_voice = {
    http: aliceSess.status,
    ok: aliceSess.body.ok === true,
    error: aliceSess.body.error || null,
    keys: Object.keys(aliceSess.body || {}),
    ice_count: aIce.length,
    ice_kinds: iceKinds(aIce),
    has_username: aIce.some((s) => s.username)
  };
  report.bob_video = {
    http: bobSess.status,
    ok: bobSess.body.ok === true,
    error: bobSess.body.error || null,
    keys: Object.keys(bobSess.body || {}),
    ice_count: bIce.length,
    ice_kinds: iceKinds(bIce),
    has_username: bIce.some((s) => s.username)
  };
  console.log(
    JSON.stringify(
      {
        phase: "mint",
        diagnosis: report.fingerprint.diagnosis,
        auth_ok: report.fingerprint.auth_probe?.auth_ok,
        alice: report.alice_voice,
        bob: report.bob_video
      },
      null,
      2
    )
  );

  // --- UI tip + upgrade ---
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });
  try {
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

    // Auto-accept modality consent on Bob
    bob.on("dialog", async (d) => {
      try {
        await d.accept();
      } catch (_e) {}
    });

    await uiLogin(bob, BOB.email);
    await bob.evaluate(async () => window.HAVKAR_MESSENGER_SCREENS.ensureIncomingListener(true));
    await uiLogin(alice, ALICE.email);

    const tip = await alice.evaluate(
      () => document.getElementById("hmBuildBadge")?.getAttribute("data-hm-build") || ""
    );
    report.tip = { tip, ok: tip === MARKER };
    console.log(JSON.stringify({ phase: "tip", ...report.tip }));

    const start = await alice.evaluate(
      async ({ convId, peerId }) => {
        await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
          conversationId: convId,
          peerId,
          peerName: "Bob"
        });
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 300));
          if (window.__HM_RING_CREATE_CALL_ID) break;
        }
        return {
          callId: window.__HM_RING_CREATE_CALL_ID || null,
          tip: document.getElementById("hmBuildBadge")?.getAttribute("data-hm-build") || null
        };
      },
      { convId: CONV, peerId: BOB.id }
    );

    const ring = await waitIncoming(bob, 18000);
    if (!ring) throw new Error("no_incoming_for_upgrade");
    await bob.click("#hmIncomingAccept");

    const voice = await pollStats(
      alice,
      bob,
      22,
      (a, b) => a.iceConnected && b.iceConnected && a.inboundAudioBytes > 0 && b.inboundAudioBytes > 0
    );

    const upgradeClick = await alice.evaluate(async () => {
      const btn = document.getElementById("hmCallUpgrade");
      if (!btn || btn.hidden) return { clicked: false, hidden: !!btn?.hidden };
      btn.click();
      await new Promise((r) => setTimeout(r, 2500));
      return {
        clicked: true,
        mode: document.getElementById("hmCallShell")?.getAttribute("data-mode") || null
      };
    });

    // Give Bob time to receive modality_request + auto-accept dialog
    await bob.waitForTimeout(3000);

    const afterUpgrade = await pollStats(
      alice,
      bob,
      25,
      (a, b) =>
        a.iceConnected &&
        b.iceConnected &&
        (a.inboundVideoBytes > 0 || b.inboundVideoBytes > 0 || a.outboundVideoBytes > 0)
    );

    const modeAfter = await Promise.all([
      alice.evaluate(() => document.getElementById("hmCallShell")?.getAttribute("data-mode")),
      bob.evaluate(() => document.getElementById("hmCallShell")?.getAttribute("data-mode"))
    ]);

    const camSwitch = await alice.evaluate(async () => {
      const sw = document.getElementById("hmCallSwitch");
      if (sw && !sw.hidden) {
        const before = sw.getAttribute("aria-pressed") || sw.className;
        sw.click();
        await new Promise((r) => setTimeout(r, 1000));
        return {
          present: true,
          clicked: true,
          hidden: false,
          before,
          after: sw.getAttribute("aria-pressed") || sw.className
        };
      }
      return { present: !!sw, clicked: false, hidden: sw?.hidden ?? null };
    });

    report.upgrade = {
      callId: start.callId,
      ring,
      voice_ok: voice.ok,
      voice_at: voice.at,
      voice_stats: voice.stats,
      upgradeClick,
      afterUpgrade_ok: afterUpgrade.ok,
      afterUpgrade_at: afterUpgrade.at,
      afterUpgrade_stats: afterUpgrade.stats,
      modeAfter,
      camSwitch,
      ok: voice.ok === true && afterUpgrade.ok === true && camSwitch.clicked === true
    };

    await alice.evaluate(() => document.getElementById("hmCallShellEnd")?.click());
    await alice.screenshot({ path: path.join(OUT, "upgrade-alice.png"), fullPage: true });
    await bob.screenshot({ path: path.join(OUT, "upgrade-bob.png"), fullPage: true });
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(OUT, "prod-mint-and-upgrade.json"), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        phase: "done",
        tip_ok: report.tip?.ok,
        auth_ok: report.fingerprint?.auth_probe?.auth_ok,
        alice_mint: report.alice_voice?.ok,
        bob_mint: report.bob_video?.ok,
        upgrade_ok: report.upgrade?.ok,
        cam: report.upgrade?.camSwitch
      },
      null,
      2
    )
  );
  if (
    !(
      report.fingerprint?.auth_probe?.auth_ok &&
      report.alice_voice?.ok &&
      report.bob_video?.ok &&
      report.tip?.ok &&
      report.upgrade?.ok
    )
  ) {
    process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error("MINT_UPGRADE_FAIL", err && err.stack ? err.stack : err);
  process.exit(1);
});
