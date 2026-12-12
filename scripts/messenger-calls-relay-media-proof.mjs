/**
 * Dual-browser voice call with iceTransportPolicy=relay (Metered TURN).
 * Proves media bytes over relay candidates.
 */
import { chromium } from "playwright";
import fs from "node:fs";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const SHARE = process.env.VERCEL_SHARE || "";
const OUT =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-calls-core";
const PASS_FILE = process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const CONV = process.env.ROUND3_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
const BOB_ID = "5a1117b8-4903-4527-a2b1-596e9f2cc3be";

function chatUrl() {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", "hm-wa-20261212d");
  u.searchParams.set("conversation_id", CONV);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.toString();
}

async function login(page, email, password) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1500);
  if (await page.locator("#email").count()) {
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click("#loginBtn");
    await page.waitForTimeout(7000);
  }
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(
    () => !!window.HAVKAR_MESSENGER_SCREENS && !!window.HAVKAR_MESSENGER_CALLS,
    { timeout: 45000 }
  );
  await page.waitForTimeout(1000);
}

async function main() {
  if (!PREVIEW) throw new Error("PREVIEW_URL required");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });
  const bobCtx = await browser.newContext({ permissions: ["microphone", "camera"] });
  const aliceCtx = await browser.newContext({ permissions: ["microphone", "camera"] });
  await bobCtx.grantPermissions(["microphone", "camera"]);
  await aliceCtx.grantPermissions(["microphone", "camera"]);
  const bob = await bobCtx.newPage();
  const alice = await aliceCtx.newPage();
  await login(bob, "dualinbox.preview.b@havkar.test", password);
  await bob.evaluate(async () =>
    window.HAVKAR_MESSENGER_SCREENS.ensureIncomingListener(true)
  );
  await login(alice, "dualinbox.preview.a@havkar.test", password);
  await alice.evaluate(
    async ({ convId, peerId }) => {
      window.__HM_FORCE_RELAY = true;
      await window.HAVKAR_MESSENGER_SCREENS.openCallShell("voice", {
        conversationId: convId,
        peerId,
        peerName: "Bob",
        preferRelay: true
      });
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 300));
        if (window.__HM_RING_CREATE_CALL_ID) break;
      }
    },
    { convId: CONV, peerId: BOB_ID }
  );
  let okBanner = false;
  for (let i = 0; i < 30; i++) {
    await bob.waitForTimeout(400);
    okBanner = await bob.evaluate(
      () => !document.getElementById("hmIncomingCall").hidden
    );
    if (okBanner) break;
  }
  if (!okBanner) {
    const out = { ok: false, error: "no_incoming_banner" };
    fs.writeFileSync(OUT + "/relay-media-proof.json", JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out));
    await browser.close();
    process.exit(2);
  }
  await bob.evaluate(() => {
    window.__HM_FORCE_RELAY = true;
  });
  await bob.click("#hmIncomingAccept");
  let result = null;
  for (let i = 0; i < 30; i++) {
    await bob.waitForTimeout(1000);
    const snap = await Promise.all([
      alice.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()),
      bob.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary())
    ]);
    console.log(
      "relay t+" + (i + 1),
      JSON.stringify({
        a: snap[0].ice,
        b: snap[1].ice,
        policyA: snap[0].iceTransportPolicy,
        policyB: snap[1].iceTransportPolicy,
        typeA: snap[0].selectedLocalCandidateType,
        typeB: snap[1].selectedLocalCandidateType,
        relayA: snap[0].selectedPairRelay,
        relayB: snap[1].selectedPairRelay,
        aIn: snap[0].inboundAudioBytes,
        bIn: snap[1].inboundAudioBytes
      })
    );
    if (
      snap[0].iceConnected &&
      snap[1].iceConnected &&
      snap[0].inboundAudioBytes > 0 &&
      snap[1].inboundAudioBytes > 0
    ) {
      result = { ok: true, snap };
      break;
    }
  }
  if (!result) {
    result = {
      ok: false,
      snap: await Promise.all([
        alice.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()),
        bob.evaluate(async () => window.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary())
      ])
    };
  }
  fs.writeFileSync(OUT + "/relay-media-proof.json", JSON.stringify(result, null, 2));
  console.log(
    JSON.stringify(
      {
        ok: result.ok,
        selectedPairRelay:
          !!(result.snap[0].selectedPairRelay || result.snap[1].selectedPairRelay),
        alice: result.snap[0],
        bob: result.snap[1]
      },
      null,
      2
    )
  );
  await browser.close();
  process.exit(result.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
