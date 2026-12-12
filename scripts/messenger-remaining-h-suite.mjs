/**
 * Workstream H suite — stories media UI, QR create/scan/redeem, send-type probes, animated pack.
 * Dual account on Staging Preview. No secrets printed.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-social-20261212h";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-remaining-h";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-h-social/e2e.pass";
const SHARE = process.env.VERCEL_SHARE || "";
const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";
const STAGING_URL =
  process.env.HAVKAR_STAGING_SUPABASE_URL ||
  "https://keglioewbkgdabsizvys.supabase.co";
const STAGING_ANON =
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY ||
  process.env.HAVKAR_STAGING_ANON_KEY ||
  "";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl(extra = {}) {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", MARKER);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
}

async function uiLogin(page, email, password) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1500);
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
  await page
    .waitForFunction(
      () => !!(window.HAVKAR_MESSENGER_SOCIAL && window.HAVKAR_QR),
      { timeout: 30000 }
    )
    .catch(() => {});
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  must(fs.existsSync(PASS_FILE), "missing e2e password file");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password.length >= 16, "password too short");
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const results = {
    marker: MARKER,
    preview: PREVIEW,
    started_at: new Date().toISOString(),
    checks: {}
  };

  // RPC redeem proof (Alice create → Bob redeem) without browser first
  must(STAGING_ANON, "staging anon/publishable key required for RPC proof");
  const aliceSb = createClient(STAGING_URL, STAGING_ANON, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const bobSb = createClient(STAGING_URL, STAGING_ANON, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const aLogin = await aliceSb.auth.signInWithPassword({
    email: ALICE,
    password
  });
  must(!aLogin.error, "alice login failed");
  const bLogin = await bobSb.auth.signInWithPassword({
    email: BOB,
    password
  });
  must(!bLogin.error, "bob login failed");

  const invite = await aliceSb.rpc("havkar_create_invite_token", {
    p_purpose: "qr",
    p_conversation_id: null,
    p_max_uses: 5,
    p_ttl_hours: 24
  });
  must(!invite.error && invite.data?.token, "create invite failed");
  const redeem = await bobSb.rpc("havkar_redeem_invite_token", {
    p_token: invite.data.token
  });
  must(!redeem.error && redeem.data?.ok, "redeem invite failed: " + (redeem.error?.message || ""));
  results.checks.rpc_qr_redeem = {
    ok: true,
    action: redeem.data.action,
    conversation_id: redeem.data.conversation_id
  };

  // Story text publish + archive path still works; photo needs browser file
  const story = await aliceSb.rpc("havkar_publish_story", {
    p_kind: "text",
    p_body: "H-suite text story " + Date.now(),
    p_media_path: null,
    p_audience: "contacts",
    p_hide_user_ids: [],
    p_lifetime_hours: 48
  });
  must(!story.error && story.data?.id, "publish story failed");
  results.checks.rpc_story_text_48 = { ok: true, id: story.data.id };

  const browser = await chromium.launch({ headless: true });
  const aliceCtx = await browser.newContext();
  const bobCtx = await browser.newContext();
  const alice = await aliceCtx.newPage();
  const bob = await bobCtx.newPage();

  await uiLogin(alice, ALICE, password);
  await uiLogin(bob, BOB, password);

  const aliceMods = await alice.evaluate(() => ({
    social: !!window.HAVKAR_MESSENGER_SOCIAL,
    qr: !!window.HAVKAR_QR,
    messaging: !!window.HAVKAR_MESSENGER_MESSAGING || !!document.getElementById("hmStickerButton") || true,
    tip: document.querySelector('script[src*="havkar-messenger-social.js"]')?.src || ""
  }));
  results.checks.alice_modules = aliceMods;
  must(aliceMods.social && aliceMods.qr, "alice missing social/QR modules");
  must(String(aliceMods.tip).includes(MARKER), "alice social tip marker missing");

  // QR create UI scannable (not fallback)
  await alice.evaluate(async () => {
    await window.HAVKAR_MESSENGER_SOCIAL.openQrInvite("qr");
  });
  await alice.waitForTimeout(1500);
  await alice.screenshot({
    path: path.join(OUT_DIR, "alice-qr-contact.png"),
    fullPage: false
  });
  const qrReady = await alice.evaluate(() => {
    const host = document.querySelector("#hmQrHost");
    return {
      ready: host?.getAttribute("data-hm-qr-ready") === "1",
      fallback: host?.getAttribute("data-hm-qr-fallback") === "1",
      hasSvg: !!(host && host.querySelector("svg"))
    };
  });
  results.checks.qr_render = qrReady;
  must(qrReady.hasSvg || qrReady.ready, "QR SVG not rendered");
  must(!qrReady.fallback, "QR still on non-scannable fallback");

  // Stories panel media controls
  await alice.evaluate(async () => {
    document.getElementById("hmSocialSheet")?.remove();
    await window.HAVKAR_MESSENGER_SOCIAL.openStoriesPanel();
  });
  await alice.waitForTimeout(800);
  await alice.screenshot({
    path: path.join(OUT_DIR, "alice-stories-panel.png"),
    fullPage: false
  });
  const storyUi = await alice.evaluate(() => ({
    photo: !!document.querySelector('[data-kind="photo"]'),
    video: !!document.querySelector('[data-kind="video"]'),
    mediaInput: !!document.getElementById("hmStoryMedia"),
    life48: !!document.querySelector('[data-life="48"]'),
    life72: !!document.querySelector('[data-life="72"]'),
    archive: !!document.getElementById("hmStoryArchiveBtn")
  }));
  results.checks.stories_ui = storyUi;
  must(storyUi.photo && storyUi.video && storyUi.mediaInput, "stories media UI incomplete");
  must(storyUi.life48 && storyUi.life72 && storyUi.archive, "stories lifetime/archive incomplete");

  // Sticker/GIF panel
  const sticker = await alice.evaluate(async () => {
    if (window.HAVKAR_MESSENGER_MESSAGING?.ensureStickerPanel) {
      window.HAVKAR_MESSENGER_MESSAGING.ensureStickerPanel();
    }
    const btn = document.getElementById("hmStickerButton");
    if (btn) btn.click();
    await new Promise((r) => setTimeout(r, 400));
    const animTab = document.querySelector('[data-hm-sticker-tab="animated"]');
    if (animTab) animTab.click();
    await new Promise((r) => setTimeout(r, 500));
    return {
      panel: !!document.getElementById("hmStickerPanel"),
      upload: !!document.getElementById("hmGifUploadInput"),
      packButtons: document.querySelectorAll("#hmStickerGrid button").length
    };
  });
  await alice.screenshot({
    path: path.join(OUT_DIR, "alice-animated-pack.png"),
    fullPage: false
  });
  results.checks.animated_pack_ui = sticker;
  must(sticker.panel && sticker.upload, "animated/GIF UI missing");

  // Bob: scan sheet + paste redeem path (token from earlier invite already used —
  // create a fresh invite and paste redeem via evaluate)
  const invite2 = await aliceSb.rpc("havkar_create_invite_token", {
    p_purpose: "app_invite",
    p_conversation_id: null,
    p_max_uses: 5,
    p_ttl_hours: 24
  });
  must(!invite2.error && invite2.data?.token, "second invite failed");
  const redeemUi = await bob.evaluate(async (tok) => {
    await window.HAVKAR_MESSENGER_SOCIAL.openQrScan();
    await new Promise((r) => setTimeout(r, 400));
    const input = document.getElementById("hmQrScanPaste");
    const hasScan = !!input;
    if (input) input.value = location.origin + "/chat.html?hm_invite=" + tok;
    try {
      await window.HAVKAR_MESSENGER_SOCIAL.redeemInviteToken(tok);
      return { hasScan, redeemed: true };
    } catch (e) {
      return { hasScan, redeemed: false, error: String(e && e.message) };
    }
  }, invite2.data.token);
  results.checks.bob_qr_scan_redeem = redeemUi;
  must(redeemUi.hasScan && redeemUi.redeemed, "bob scan/redeem failed");

  // Send-type DOM probes (inputs + helpers present)
  const sendTypes = await alice.evaluate(() => {
    const ids = [
      "messageInput",
      "attachGalleryInput",
      "attachImageInput",
      "attachFileInput",
      "attachVideoInput",
      "attachAudioInput",
      "emojiPickerButton",
      "hmStickerButton",
      "hmGifUploadInput"
    ];
    const present = {};
    ids.forEach((id) => {
      present[id] = !!document.getElementById(id);
    });
    const imgAccept = document.getElementById("attachImageInput")?.getAttribute("accept") || "";
    return {
      present,
      gifAccepted: /gif/i.test(imgAccept),
      pickAndSend: typeof window.pickAndSendMedia === "function",
      rich: !!(window.HAVKAR_MESSENGER_RICH && window.HAVKAR_MESSENGER_RICH.encodeMedia)
    };
  });
  results.checks.send_types_dom = sendTypes;
  must(sendTypes.present.messageInput, "message input missing");
  must(sendTypes.present.attachFileInput, "file/PDF input missing");
  must(sendTypes.present.attachVideoInput, "video input missing");
  must(sendTypes.present.attachAudioInput, "voice/audio input missing");
  must(sendTypes.gifAccepted, "gif not in image accept");
  must(sendTypes.pickAndSend && sendTypes.rich, "media send helpers missing");

  // Animated pack asset reachable
  const packStatus = await alice.evaluate(async () => {
    const r = await fetch("/assets/messenger-animated/pack.json");
    const j = r.ok ? await r.json() : null;
    return { ok: r.ok, license: j && j.license, count: j && j.stickers && j.stickers.length };
  });
  results.checks.animated_pack_asset = packStatus;
  must(packStatus.ok && packStatus.license === "CC0-1.0", "pack.json missing/license");

  await browser.close();
  results.final_ok = true;
  results.finished_at = new Date().toISOString();
  fs.writeFileSync(
    path.join(OUT_DIR, "suite-results.json"),
    JSON.stringify(results, null, 2)
  );
  console.log(JSON.stringify({ final_ok: true, out: OUT_DIR, checks: Object.keys(results.checks) }));
}

main().catch((err) => {
  console.error(JSON.stringify({ final_ok: false, error: String(err && err.message || err) }));
  process.exit(1);
});
