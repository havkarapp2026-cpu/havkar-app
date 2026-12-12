/**
 * Round-4 Playwright: composer send/mic visibility + LTR/RTL dir across
 * phone/tablet widths, Italian + Persian, keyboard-height simulation.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261212b";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-round4";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const SHARE = process.env.VERCEL_SHARE || "";
const CONV_ID =
  process.env.ROUND3_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";

const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";

const WIDTHS = [
  { name: "w320", width: 320, height: 640 },
  { name: "w360", width: 360, height: 740 },
  { name: "w390", width: 390, height: 844 },
  { name: "w412", width: 412, height: 915 },
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "w1024", width: 1024, height: 768 }
];

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl() {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("conversation_id", CONV_ID);
  if (SHARE) u.searchParams.set("_vercel_share", SHARE);
  return u.toString();
}

async function uiLogin(page, email, password) {
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(1500);
  if (await page.locator("#email").count()) {
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click("#loginBtn");
    await page.waitForTimeout(5000);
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
    localStorage.setItem(
      "havkar_chat_translation_v3",
      JSON.stringify({ autoTranslate: true, target: code })
    );
    localStorage.removeItem("havkar_chat_translation_v2");
    document.documentElement.setAttribute("lang", code);
    document.documentElement.setAttribute(
      "dir",
      code === "fa" || code === "ar" ? "rtl" : "ltr"
    );
    if (document.body) {
      document.body.setAttribute(
        "dir",
        code === "fa" || code === "ar" ? "rtl" : "ltr"
      );
    }
    if (typeof window.applyHmChatChromeI18n === "function") {
      window.applyHmChatChromeI18n();
    }
    if (typeof window.hmSyncTranslationTargetToUiLang === "function") {
      window.hmSyncTranslationTargetToUiLang(true);
    }
    if (typeof window.hmBindComposerViewport === "function") {
      window.hmBindComposerViewport();
    }
  }, lang);
  await page.waitForTimeout(500);
}

async function openConv(page) {
  await page.waitForTimeout(3500);
  await page.evaluate((cid) => {
    const row =
      document.querySelector('[data-conversation-id="' + cid + '"]') ||
      document.querySelector(".chat-item, .conversation-item");
    if (row) row.click();
  }, CONV_ID);
  await page.waitForTimeout(2500);
}

async function snapComposer(page, label) {
  return page.evaluate((tag) => {
    const area = document.querySelector(".message-input-area");
    const input = document.getElementById("messageInput");
    const send = document.getElementById("sendButton");
    const mic = document.getElementById("hmMicButton");
    const htmlDir = document.documentElement.getAttribute("dir");
    const bodyDir = document.body && document.body.getAttribute("dir");
    const cssDir = getComputedStyle(document.body).direction;
    function box(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return {
        w: Math.round(r.width),
        h: Math.round(r.height),
        x: Math.round(r.x),
        y: Math.round(r.y),
        visible:
          st.display !== "none" &&
          st.visibility !== "hidden" &&
          r.width > 8 &&
          r.height > 8 &&
          r.right > 0 &&
          r.left < window.innerWidth &&
          r.bottom > 0 &&
          r.top < window.innerHeight
      };
    }
    const areaBox = box(area);
    const sendBox = box(send);
    const micBox = box(mic);
    const inputBox = box(input);
    const overflow =
      area &&
      Math.ceil(area.scrollWidth) > Math.ceil(area.clientWidth) + 1;
    return {
      tag,
      htmlDir,
      bodyDir,
      cssDir,
      inputDir: input && input.getAttribute("dir"),
      placeholder: input && input.getAttribute("placeholder"),
      area: areaBox,
      send: sendBox,
      mic: micBox,
      input: inputBox,
      overflow: !!overflow,
      marker:
        (document.getElementById("hmBuildBadgeText") || {}).textContent ||
        ""
    };
  }, label);
}

async function simulateKeyboard(page, shrinkTo) {
  await page.evaluate((h) => {
    const height = h || Math.round(window.innerHeight * 0.55);
    document.documentElement.style.setProperty("--hm-app-height", height + "px");
    document.documentElement.style.setProperty("--hm-app-offset-top", "0px");
    if (typeof window.hmSyncComposerViewport === "function") {
      // Keep binder, but force shrunk height like soft keyboard.
      document.documentElement.style.setProperty("--hm-app-height", height + "px");
    }
    const screen = document.getElementById("chatScreen");
    if (screen) {
      screen.style.height = height + "px";
      screen.style.maxHeight = height + "px";
    }
    const input = document.getElementById("messageInput");
    if (input) input.focus();
  }, shrinkTo);
  await page.waitForTimeout(400);
}

async function measureDirs(page) {
  return page.evaluate(() => {
    const sample = "Come stai?";
    const dirFn =
      typeof window.hmTextDir === "function"
        ? window.hmTextDir
        : function () {
            return "auto";
          };
    const bubbles = Array.from(
      document.querySelectorAll(
        ".message-text, .message-text-translated, .hk-chat-auto-body"
      )
    ).slice(0, 8);
    return {
      sampleIt: dirFn("it", sample),
      sampleFa: dirFn("fa", "خوبی؟"),
      chromeDir: document.documentElement.getAttribute("dir"),
      inputDir: (document.getElementById("messageInput") || {}).getAttribute
        ? document.getElementById("messageInput").getAttribute("dir")
        : null,
      bubbleDirs: bubbles.map((el) => ({
        cls: el.className,
        dir: el.getAttribute("dir"),
        text: String(el.textContent || "").slice(0, 40)
      }))
    };
  });
}

async function run() {
  must(PREVIEW, "PREVIEW_URL required");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password, "missing e2e password file");

  const browser = await chromium.launch({ headless: true });
  const results = [];

  try {
    for (const account of [
      { email: BOB, lang: "it", name: "bob-it" },
      { email: ALICE, lang: "fa", name: "alice-fa" }
    ]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: account.lang === "it" ? "it-IT" : "fa-IR"
      });
      const page = await context.newPage();
      await uiLogin(page, account.email, password);
      await forceLang(page, account.lang);
      // Staging boot forces FA on preview — re-apply after boot.
      await page.waitForTimeout(2000);
      await forceLang(page, account.lang);
      await openConv(page);
      await forceLang(page, account.lang);

      for (const vp of WIDTHS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(300);
        if (typeof page.evaluate === "function") {
          await page.evaluate(() => {
            if (typeof window.hmBindComposerViewport === "function") {
              window.hmBindComposerViewport();
            }
            if (typeof window.hmSyncComposerViewport === "function") {
              window.hmSyncComposerViewport();
            }
            if (typeof window.applyHmChatChromeI18n === "function") {
              window.applyHmChatChromeI18n();
            }
          });
        }
        await page.fill("#messageInput", account.lang === "it" ? "Ciao, prova?" : "سلام؟");
        await page.waitForTimeout(200);
        let snap = await snapComposer(page, vp.name);
        must(snap.send && snap.send.visible, `${account.name} ${vp.name}: send missing`);
        must(snap.mic && snap.mic.visible, `${account.name} ${vp.name}: mic missing`);
        must(snap.input && snap.input.w >= 80, `${account.name} ${vp.name}: input too narrow ${snap.input && snap.input.w}`);
        must(!snap.overflow, `${account.name} ${vp.name}: composer overflow`);
        if (account.lang === "it") {
          must(snap.cssDir === "ltr", `${account.name} ${vp.name}: cssDir=${snap.cssDir}`);
          must(snap.htmlDir === "ltr", `${account.name} ${vp.name}: htmlDir=${snap.htmlDir}`);
        } else {
          must(snap.cssDir === "rtl", `${account.name} ${vp.name}: cssDir=${snap.cssDir}`);
        }

        // Keyboard-open simulation
        await simulateKeyboard(page, Math.round(vp.height * 0.52));
        snap = await snapComposer(page, vp.name + "-kb");
        must(snap.send && snap.send.visible, `${account.name} ${vp.name}-kb: send missing`);
        must(snap.mic && snap.mic.visible, `${account.name} ${vp.name}-kb: mic missing`);

        const shot = path.join(
          OUT_DIR,
          `round4-${account.name}-${vp.name}.png`
        );
        await page.screenshot({ path: shot, fullPage: false });
        results.push({ account: account.name, vp: vp.name, snap, shot });
      }

      const dirs = await measureDirs(page);
      if (account.lang === "it") {
        must(dirs.sampleIt === "ltr", "Italian sample must be ltr");
        must(dirs.inputDir === "auto", "composer dir=auto");
      }
      results.push({ account: account.name, dirs });

      // Send a short probe message both ways
      const stamp = `R4 ${account.lang} ${Date.now() % 100000}`;
      await page.fill("#messageInput", stamp);
      await page.click("#sendButton");
      await page.waitForTimeout(2500);

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const out = { ok: true, marker: MARKER, preview: PREVIEW, results };
  fs.writeFileSync(
    path.join(OUT_DIR, "round4-results.json"),
    JSON.stringify(out, null, 2)
  );
  console.log(JSON.stringify({ ok: true, count: results.length, out: OUT_DIR }, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
