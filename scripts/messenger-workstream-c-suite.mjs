/**
 * Workstream C Playwright: Alice/Bob messaging + RTL/LTR + search surface.
 * Cloud browser only — not a physical device claim.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-workstream-c/e2e.pass";
const SHARE = process.env.VERCEL_SHARE || "";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/workstream-c";
const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";
const CONV_ID =
  process.env.MSG_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl(extra) {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("conversation_id", CONV_ID);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  if (extra) {
    Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v));
  }
  return u.toString();
}

async function uiLogin(page, email, password) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1800);
  if (await page.locator("#email").count()) {
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click("#loginBtn");
    await page.waitForTimeout(5500);
  }
  if (await page.locator("#accountContinueMessenger").count()) {
    const visible = await page
      .locator("#accountContinueMessenger")
      .isVisible()
      .catch(() => false);
    if (visible) {
      await page.click("#accountContinueMessenger");
      await page.waitForTimeout(2500);
    }
  }
}

async function forceLang(page, lang) {
  await page.evaluate((code) => {
    localStorage.setItem("havkar_language", code);
    localStorage.setItem("selectedLanguage", code);
    localStorage.setItem("language", code);
    sessionStorage.setItem("havkar_language", code);
    document.documentElement.setAttribute("lang", code);
    const rtl = ["fa", "ar", "ckb", "ur"].includes(code);
    document.documentElement.setAttribute("dir", rtl ? "rtl" : "ltr");
  }, lang);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  must(fs.existsSync(PASS_FILE), "E2E_PASS_FILE missing");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password.length >= 16, "password too short");
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const aliceCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "fa-IR"
  });
  const bobCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-US"
  });
  const alice = await aliceCtx.newPage();
  const bob = await bobCtx.newPage();
  const report = {
    preview: PREVIEW,
    alice_login: false,
    bob_login: false,
    messaging_js: false,
    send_alice: false,
    recv_bob: false,
    receipt_slot: false,
    inchat_search: false,
    settings_panel: false,
    notes_btn: false,
    sticker_btn: false,
    rtl_fa: false,
    ltr_en: false,
    ltr_kmr: false,
    rtl_ckb: false,
    errors: []
  };

  try {
    await uiLogin(alice, ALICE, password);
    await uiLogin(bob, BOB, password);

    report.alice_login = !(await alice.locator("#email").count());
    report.bob_login = !(await bob.locator("#email").count());

    report.messaging_js = await alice.evaluate(
      () => !!(window.HAVKAR_MESSENGER_MESSAGING && window.HAVKAR_MESSENGER_MESSAGING.openNotesToSelf)
    );

    await forceLang(alice, "fa");
    report.rtl_fa =
      (await alice.evaluate(() => document.documentElement.getAttribute("dir"))) ===
      "rtl";
    await forceLang(alice, "en");
    report.ltr_en =
      (await alice.evaluate(() => document.documentElement.getAttribute("dir"))) ===
      "ltr";
    await forceLang(alice, "kmr");
    report.ltr_kmr =
      (await alice.evaluate(() => document.documentElement.getAttribute("dir"))) ===
      "ltr";
    await forceLang(alice, "ckb");
    report.rtl_ckb =
      (await alice.evaluate(() => document.documentElement.getAttribute("dir"))) ===
      "rtl";
    await forceLang(alice, "fa");

    // Ensure conversation open
    await alice.goto(chatUrl(), { waitUntil: "domcontentloaded" });
    await bob.goto(chatUrl(), { waitUntil: "domcontentloaded" });
    await alice.waitForTimeout(3000);
    await bob.waitForTimeout(3000);

    report.inchat_search = (await alice.locator("#hmInChatSearchOpen").count()) > 0;
    report.notes_btn = (await alice.locator("#hmNotesToSelfBtn").count()) > 0;
    report.sticker_btn = (await alice.locator("#hmStickerButton").count()) > 0;

    // Settings deep link
    await alice.goto(chatUrl({ hm_panel: "settings" }) + "#hm-settings", {
      waitUntil: "domcontentloaded"
    });
    await alice.waitForTimeout(3500);
    report.settings_panel = await alice
      .locator("#hmSettingsScreen")
      .isVisible()
      .catch(() => false);

    // Back to conversation and send
    await alice.goto(chatUrl(), { waitUntil: "domcontentloaded" });
    await bob.goto(chatUrl(), { waitUntil: "domcontentloaded" });
    await alice.waitForTimeout(3500);
    await bob.waitForTimeout(3500);

    const token = "C-MSG-" + Date.now();
    const input = alice.locator("#messageInput");
    if (await input.count()) {
      await input.fill(token);
      await alice.locator("#sendButton").click();
      await alice.waitForTimeout(4000);
      report.send_alice = (await alice.locator(`text=${token}`).count()) > 0;
      await bob.waitForTimeout(5000);
      report.recv_bob = (await bob.locator(`text=${token}`).count()) > 0;
    }

    report.receipt_slot =
      (await alice.locator(".hm-receipt-slot, .hm-read-ring, .message-checks").count()) > 0;

    await alice.screenshot({
      path: path.join(OUT_DIR, "alice-fa.png"),
      fullPage: true
    });
    await bob.screenshot({
      path: path.join(OUT_DIR, "bob-recv.png"),
      fullPage: true
    });
  } catch (err) {
    report.errors.push(String(err && err.message ? err.message : err));
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "workstream-c-report.json"),
    JSON.stringify(report, null, 2)
  );
  console.log(JSON.stringify(report, null, 2));
  await browser.close();

  const critical =
    report.alice_login &&
    report.bob_login &&
    report.messaging_js &&
    report.send_alice &&
    report.recv_bob;
  if (!critical) process.exit(2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
