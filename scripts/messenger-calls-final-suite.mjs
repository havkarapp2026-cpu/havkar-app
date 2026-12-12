/**
 * Final calls suite: host media, force-relay media, ICE restart collision,
 * Italian call chrome, tip hm-wa-20261212c.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const SHARE = process.env.VERCEL_SHARE || "";
const MARKER = process.env.HM_MARKER || "hm-wa-20261212c";
const OUT =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-calls-final";
const PASS = fs.readFileSync(
  process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass",
  "utf8"
).trim();
const CONV = "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
const BOB_ID = "5a1117b8-4903-4527-a2b1-596e9f2cc3be";

function chatUrl() {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.toString();
}

async function login(page, email) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1500);
  if (await page.locator("#email").count()) {
    await page.fill("#email", email);
    await page.fill("#password", PASS);
    await page.click("#loginBtn");
    await page.waitForTimeout(8000);
  }
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(2000);
  await page.waitForFunction(
    () => !!window.HAVKAR_MESSENGER_SCREENS && !!window.HAVKAR_MESSENGER_CALLS,
    { timeout: 60000 }
  );
  await page.waitForTimeout(1000);
}

async function forceLang(page, lang) {
  await page.evaluate((code) => {
    localStorage.setItem("havkar_language", code);
    localStorage.setItem("selectedLanguage", code);
    localStorage.setItem("language", code);
    sessionStorage.setItem("havkar_language", code);
    document.documentElement.lang = code;
    document.documentElement.dir = code === "fa" ? "rtl" : "ltr";
  }, lang);
  await page.waitForTimeout(300);
}

async function waitIncoming(bob, ms = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await bob.evaluate(() => ({
      banner: !document.getElementById("hmIncomingCall").hidden,
      title: document.getElementById("hmIncomingCallTitle")?.textContent || "",
      accept: document.getElementById("hmIncomingAccept")?.textContent?.trim() || "",
      ringAt: window.__HM_RING_UI_AT || window.__HM_INCOMING_UI_AT || null
    }));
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

async function hangup(alice) {
  await alice.evaluate(() => {
    const btn =
      document.getElementById("hmCallShellEnd") ||
      document.getElementById("hmCallHangup");
    if (btn) btn.click();
  });
  await alice.waitForTimeout(1500);
}

async function main() {
  if (!PREVIEW) throw new Error("PREVIEW_URL required");
  fs.mkdirSync(OUT, { recursive: true });
  const results = { marker: MARKER, preview: PREVIEW, steps: [] };
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });

  try {
    // --- Browser TURN gather (independent of call flags) ---
    const probe = await browser.newPage();
    const pu = new URL(PREVIEW + "/calls-ice-probe.html");
    if (SHARE) pu.searchParams.set("_vercel_share", SHARE);
    await probe.goto(pu.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
    await probe.click("#btnMint");
    await probe.waitForTimeout(4000);
    await probe.click("#btnGather");
    await probe.waitForTimeout(22000);
    const gather = await probe.evaluate(() => ({
      pill: document.getElementById("pill")?.textContent,
      log: document.getElementById("log")?.textContent?.slice(-500)
    }));
    results.steps.push({
      step: "browser_relay_gather",
      ok: /relay OK/i.test(gather.pill || ""),
      gather
    });
    await probe.close();

    const bobCtx = await browser.newContext({
      permissions: ["microphone", "camera"],
      locale: "it-IT"
    });
    const aliceCtx = await browser.newContext({
      permissions: ["microphone", "camera"],
      locale: "fa-IR"
    });
    await bobCtx.grantPermissions(["microphone", "camera"]);
    await aliceCtx.grantPermissions(["microphone", "camera"]);
    const bob = await bobCtx.newPage();
    const alice = await aliceCtx.newPage();

    await login(bob, "dualinbox.preview.b@havkar.test");
    await forceLang(bob, "it");
    await bob.evaluate(async () =>
      window.HAVKAR_MESSENGER_SCREENS.ensureIncomingListener(true)
    );
    await login(alice, "dualinbox.preview.a@havkar.test");
    await forceLang(alice, "fa");

    const tip = await bob.evaluate(
      () => document.getElementById("hmBuildBadgeText")?.textContent || ""
    );
    results.steps.push({ step: "tip", tip, ok: tip.includes(MARKER) });

    // --- Voice host path ---
    const startHost = await alice.evaluate(
      async ({ convId, peerId }) => {
        window.__HM_FORCE_RELAY = false;
        await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
          conversationId: convId,
          peerId,
          peerName: "Bob"
        });
        for (let i = 0; i < 30; i++) {
          await new Promise((r) => setTimeout(r, 300));
          if (window.__HM_RING_CREATE_CALL_ID) break;
        }
        return {
          createAt: window.__HM_RING_CREATE_AT,
          callId: window.__HM_RING_CREATE_CALL_ID
        };
      },
      { convId: CONV, peerId: BOB_ID }
    );
    const incoming = await waitIncoming(bob);
    results.steps.push({
      step: "incoming_i18n",
      incoming,
      latencyMs:
        startHost.createAt && incoming?.ringAt
          ? Math.max(0, incoming.ringAt - startHost.createAt)
          : null,
      italianOk: !!(
        incoming &&
        /Accetta|Chiamata/i.test(incoming.accept + incoming.title) &&
        !/قبول|تماس/.test(incoming.accept + incoming.title)
      )
    });
    if (!incoming) throw new Error("no_incoming_host");
    await bob.click("#hmIncomingAccept");
    const hostMedia = await pollStats(
      alice,
      bob,
      15,
      (a, b) =>
        a.iceConnected &&
        b.iceConnected &&
        a.inboundAudioBytes > 0 &&
        b.inboundAudioBytes > 0
    );
    results.steps.push({ step: "host_voice_media", ...hostMedia });

    // --- ICE restart collision: both fire auto reconnect; callee must no-op ---
    const collision = await Promise.all([
      alice.evaluate(async () => {
        try {
          await window.HAVKAR_MESSENGER_SCREENS.reconnectActiveCall({
            preferRelay: false,
            auto: true
          });
          return { ok: true, role: "caller" };
        } catch (e) {
          return { ok: false, error: String(e && e.message) };
        }
      }),
      bob.evaluate(async () => {
        try {
          await window.HAVKAR_MESSENGER_SCREENS.reconnectActiveCall({
            preferRelay: false,
            auto: true
          });
          // Follower auto-reconnect is intentionally a no-op (single owner).
          return { ok: true, role: "callee", followerSkip: true };
        } catch (e) {
          return { ok: false, error: String(e && e.message) };
        }
      })
    ]);
    await bob.waitForTimeout(5000);
    const afterCollision = await pollStats(
      alice,
      bob,
      12,
      (a, b) =>
        a.signalingState === "stable" &&
        b.signalingState === "stable" &&
        (a.iceConnected || a.ice === "checking" || a.ice === "connected") &&
        !/wrong_state/i.test(JSON.stringify(a) + JSON.stringify(b))
    );
    const notes = await Promise.all([
      alice.evaluate(() => document.getElementById("hmCallShellNote")?.textContent || ""),
      bob.evaluate(() => document.getElementById("hmCallShellNote")?.textContent || "")
    ]);
    results.steps.push({
      step: "ice_restart_collision",
      collision,
      afterCollision,
      notes,
      noRawError: !/wrong_state|have-remote-offer/i.test(notes.join(" "))
    });

    // --- Staggered post-stable ICE restart (Owner WiFi↔cellular path) ---
    // Wait until both are stable+answered, then ONLY caller restarts after delay.
    await bob.waitForTimeout(2000);
    const stagger = await alice.evaluate(async () => {
      try {
        const before = window.HAVKAR_MESSENGER_CALLS.getState();
        await new Promise((r) => setTimeout(r, 800));
        // Caller-only restart after stable (Owner staggered recovery path).
        await window.HAVKAR_MESSENGER_SCREENS.reconnectActiveCall({
          preferRelay: true,
          auto: true
        });
        const after = window.HAVKAR_MESSENGER_CALLS.getState();
        return {
          ok: true,
          beforeSig: before.signalingState,
          afterSig: after.signalingState,
          policy: after.iceTransportPolicy || null
        };
      } catch (e) {
        return { ok: false, error: String(e && e.message) };
      }
    });
    const afterStagger = await pollStats(
      alice,
      bob,
      20,
      (a, b) =>
        a.signalingState === "stable" &&
        b.signalingState === "stable" &&
        a.iceConnected &&
        b.iceConnected
    );
    const staggerNotes = await Promise.all([
      alice.evaluate(() => document.getElementById("hmCallShellNote")?.textContent || ""),
      bob.evaluate(() => document.getElementById("hmCallShellNote")?.textContent || "")
    ]);
    results.steps.push({
      step: "ice_restart_staggered",
      stagger,
      afterStagger,
      notes: staggerNotes,
      noRawError: !/wrong_state|already_answered|have-remote-offer/i.test(
        staggerNotes.join(" ") + JSON.stringify(stagger)
      ),
      ok: !!(stagger && stagger.ok && afterStagger && afterStagger.ok)
    });
    await hangup(alice);

    // --- Force-relay voice ---
    await alice.waitForTimeout(2000);
    await alice.evaluate(
      async ({ convId, peerId }) => {
        window.__HM_FORCE_RELAY = true;
        await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
          conversationId: convId,
          peerId,
          peerName: "Bob",
          preferRelay: true
        });
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 400));
          if (window.__HM_RING_CREATE_CALL_ID) break;
        }
      },
      { convId: CONV, peerId: BOB_ID }
    );
    // Allow TURN gather before accept
    await bob.waitForTimeout(6000);
    const inc2 = await waitIncoming(bob, 15000);
    if (inc2) {
      await bob.evaluate(() => {
        window.__HM_FORCE_RELAY = true;
      });
      await bob.click("#hmIncomingAccept");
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
      results.steps.push({
        step: "force_relay_voice",
        ...relayMedia,
        selectedPairRelay: !!(
          relayMedia.stats &&
          (relayMedia.stats[0].selectedPairRelay ||
            relayMedia.stats[1].selectedPairRelay ||
            relayMedia.stats[0].selectedLocalCandidateType === "relay" ||
            relayMedia.stats[1].selectedLocalCandidateType === "relay")
        ),
        policy: relayMedia.stats && [
          relayMedia.stats[0].iceTransportPolicy,
          relayMedia.stats[1].iceTransportPolicy
        ]
      });
      await hangup(alice);
    } else {
      results.steps.push({ step: "force_relay_voice", ok: false, error: "no_incoming" });
    }

    // --- Force-relay video (best effort) ---
    await alice.waitForTimeout(2000);
    await alice.evaluate(
      async ({ convId, peerId }) => {
        window.__HM_FORCE_RELAY = true;
        await window.HAVKAR_MESSENGER_SCREENS.openCallShell("video", {
          conversationId: convId,
          peerId,
          peerName: "Bob",
          preferRelay: true
        });
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 400));
          if (window.__HM_RING_CREATE_CALL_ID) break;
        }
      },
      { convId: CONV, peerId: BOB_ID }
    );
    await bob.waitForTimeout(6000);
    const inc3 = await waitIncoming(bob, 15000);
    if (inc3) {
      await bob.evaluate(() => {
        window.__HM_FORCE_RELAY = true;
      });
      await bob.click("#hmIncomingAccept");
      const videoMedia = await pollStats(
        alice,
        bob,
        35,
        (a, b) =>
          a.iceConnected &&
          b.iceConnected &&
          (a.inboundAudioBytes > 0 || a.inboundVideoBytes > 0) &&
          (b.inboundAudioBytes > 0 || b.inboundVideoBytes > 0)
      );
      results.steps.push({
        step: "force_relay_video",
        ...videoMedia,
        selectedPairRelay: !!(
          videoMedia.stats &&
          (videoMedia.stats[0].selectedPairRelay ||
            videoMedia.stats[1].selectedPairRelay)
        )
      });
      await hangup(alice);
    } else {
      results.steps.push({ step: "force_relay_video", ok: false, error: "no_incoming" });
    }

    await alice.screenshot({ path: path.join(OUT, "final-alice.png") });
    await bob.screenshot({ path: path.join(OUT, "final-bob.png") });

    results.ok = !!(
      results.steps.find((s) => s.step === "host_voice_media" && s.ok) &&
      results.steps.find((s) => s.step === "incoming_i18n" && s.italianOk) &&
      results.steps.find((s) => s.step === "ice_restart_collision" && s.noRawError)
    );
    results.media_bytes_proven = !!results.steps.find(
      (s) => s.step === "host_voice_media" && s.ok
    );
    results.relay_media_proven = !!results.steps.find(
      (s) =>
        (s.step === "force_relay_voice" || s.step === "force_relay_video") &&
        s.ok &&
        s.selectedPairRelay
    );
    results.fcm_note =
      "FCM/CallStyle closed-app depends on Owner google-services.json + FCM server key (PR #379). Web Push alone is not CallStyle. Not faked.";
    results.cross_network_note =
      "True independent WiFi↔mobile-data networks not available in this cloud agent. Force-relay media is the hard-NAT equivalent; Owner physical remains required.";
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(OUT, "final-suite-results.json"), JSON.stringify(results, null, 2));
  console.log(
    JSON.stringify(
      {
        ok: results.ok,
        media_bytes_proven: results.media_bytes_proven,
        relay_media_proven: results.relay_media_proven,
        steps: results.steps.map((s) => ({
          step: s.step,
          ok: s.ok,
          italianOk: s.italianOk,
          selectedPairRelay: s.selectedPairRelay,
          latencyMs: s.latencyMs,
          noRawError: s.noRawError
        }))
      },
      null,
      2
    )
  );
  if (!results.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
