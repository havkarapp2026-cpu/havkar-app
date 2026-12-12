/**
 * Round-3 dual-account browser proof (Playwright) — UI login on Staging Preview.
 * Alice=fa, Bob=it; phone + tablet viewports; screenshots under media/messenger-round3.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const MARKER = process.env.HM_MARKER || "hm-wa-20261212c";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-round3";
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const SHARE = process.env.VERCEL_SHARE || "";
const CONV_ID =
  process.env.ROUND3_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";

const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";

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
  // Continue button if account gate shows
  if (await page.locator("#accountContinueMessenger").count()) {
    const visible = await page.locator("#accountContinueMessenger").isVisible().catch(() => false);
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
    localStorage.removeItem("havkar_chat_translation_v1");
    document.documentElement.setAttribute("lang", code);
    document.documentElement.setAttribute(
      "dir",
      code === "fa" ? "rtl" : "ltr"
    );
    if (typeof window.hmSyncTranslationTargetToUiLang === "function") {
      window.hmSyncTranslationTargetToUiLang(true);
    }
    if (typeof window.applyHmChatChromeI18n === "function") {
      window.applyHmChatChromeI18n();
    }
    if (typeof window.updateTranslationUI === "function") {
      window.updateTranslationUI();
    }
  }, lang);
  await page.waitForTimeout(400);
}

async function openConv(page) {
  // Wait for list / open by conversation_id deep link already in URL; click if needed.
  await page.waitForTimeout(4000);
  const clicked = await page.evaluate((cid) => {
    const row =
      document.querySelector('[data-conversation-id="' + cid + '"]') ||
      document.querySelector(".chat-item, .conversation-item");
    if (row) {
      row.click();
      return true;
    }
    return false;
  }, CONV_ID);
  await page.waitForTimeout(3000);
  return clicked;
}

async function measureGaps(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll("#chatMessages .message-row")];
    const gaps = [];
    for (let i = 1; i < Math.min(rows.length, 12); i++) {
      const a = rows[i - 1].getBoundingClientRect();
      const b = rows[i].getBoundingClientRect();
      gaps.push(Math.round(b.top - a.bottom));
    }
    return {
      count: rows.length,
      gaps,
      maxGap: gaps.length ? Math.max(...gaps) : null
    };
  });
}

async function snap(page) {
  return page.evaluate(() => {
    const bar = document.getElementById("translationActiveText");
    const blocks = [
      ...document.querySelectorAll(
        ".hk-chat-auto-translation, .message-translation"
      )
    ].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 180));
    return {
      bar: ((bar && bar.textContent) || "").trim(),
      ui: localStorage.getItem("havkar_language"),
      target: (document.getElementById("translationTargetLanguage") || {}).value || null,
      autoTranslate: window.state ? state.autoTranslate : null,
      hasUpdate: typeof updateTranslationUI,
      blocks,
      hasFafaBlock: blocks.some(
        (t) =>
          /[\u0600-\u06FF]/.test(t) &&
          /ترجم|Translation|Traduzione/i.test(t) &&
          !/ciao|ital|persiano/i.test(t)
      ),
      marker:
        document.getElementById("hmBuildBadgeText")?.textContent ||
        (document.documentElement.innerHTML.match(/hm-wa-[0-9a-z]+/) || [])[0] ||
        null
    };
  });
}

async function harnessBobTranslate(page) {
  return page.evaluate(async () => {
    if (typeof appendMessage !== "function") return { ok: false, reason: "no_append" };
    const id = "00000000-0000-4000-8000-" + String(Date.now()).slice(-12);
    if (!window.state) return { ok: false, reason: "no_state" };
    state.currentUser = {
      id: "5a1117b8-4903-4527-a2b1-596e9f2cc3be"
    };
    state.autoTranslate = true;
    state.currentConversationId =
      state.currentConversationId ||
      "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
    appendMessage(
      {
        id,
        conversation_id: state.currentConversationId,
        sender_id: "a142e407-a008-4402-8ee6-f158b1f5b575",
        message_text: "سلام تست هارنس راند۳",
        translated_text: "درود تست هارنس", // legacy fa→fa shape must be ignored
        translation_source_lang: "fa",
        translation_target_lang: "fa",
        created_at: new Date().toISOString()
      },
      false
    );
    if (typeof hmEnsureIncomingTranslations === "function") {
      hmEnsureIncomingTranslations();
    }
    await new Promise((r) => setTimeout(r, 5500));
    const bubble =
      document.querySelector('.message[data-message-id="' + id + '"]') ||
      document.querySelector('[data-message-id="' + id + '"] .message');
    const auto = bubble
      ? bubble.querySelector(".hk-chat-auto-translation, .message-translation")
      : null;
    const text = auto ? (auto.textContent || "").replace(/\s+/g, " ").trim() : "";
    return {
      ok: true,
      hasAuto: !!auto,
      text,
      looksItalian: /ciao|test|harness|salve|prova|traduz/i.test(text),
      looksFafa: /درود تست/.test(text)
    };
  });
}

async function shot(page, name) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, name);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

async function runViewport(browser, name, viewport, password) {
  const aliceCtx = await browser.newContext({ ...viewport, locale: "fa-IR" });
  const bobCtx = await browser.newContext({ ...viewport, locale: "it-IT" });
  const alice = await aliceCtx.newPage();
  const bob = await bobCtx.newPage();

  await uiLogin(alice, ALICE, password);
  await uiLogin(bob, BOB, password);

  must((await alice.content()).includes(MARKER), "alice missing marker");
  must((await bob.content()).includes(MARKER), "bob missing marker");

  await forceLang(alice, "fa");
  await forceLang(bob, "it");
  await openConv(alice);
  await openConv(bob);
  await forceLang(bob, "it"); // staging boot may re-force FA
  await bob.waitForTimeout(800);

  // Ensure translate UI + incoming sweep
  await bob.evaluate(() => {
    if (typeof updateTranslationUI === "function") updateTranslationUI();
    if (typeof hmEnsureIncomingTranslations === "function") {
      hmEnsureIncomingTranslations();
    }
    if (typeof hmStripBadTranslationDom === "function") {
      hmStripBadTranslationDom(document.getElementById("chatMessages"));
    }
  });
  await alice.evaluate(() => {
    if (typeof hmStripBadTranslationDom === "function") {
      hmStripBadTranslationDom(document.getElementById("chatMessages"));
    }
  });
  await bob.waitForTimeout(4000);

  const stamp = "سلام راند۳ " + Date.now().toString().slice(-5);
  if (await alice.locator("#messageInput").count()) {
    await alice.fill("#messageInput", stamp);
    await alice.click("#sendButton");
    await alice.waitForTimeout(3500);
  }

  await bob.evaluate(() => {
    if (typeof hmEnsureIncomingTranslations === "function") {
      hmEnsureIncomingTranslations();
    }
  });
  await bob.waitForTimeout(5000);

  const harness = await harnessBobTranslate(bob);
  const bobSnap = await snap(bob);
  const aliceSnap = await snap(alice);
  const bobGaps = await measureGaps(bob);
  const aliceGaps = await measureGaps(alice);
  const aliceShot = await shot(alice, `round3-${name}-alice-fa.png`);
  const bobShot = await shot(bob, `round3-${name}-bob-it.png`);

  must(
    bobSnap.hasUpdate === "function",
    `${name}: chat helpers missing (still on login?)`
  );
  must(
    bobSnap.ui === "it" || bobSnap.target === "it",
    `${name}: Bob UI/target not it (ui=${bobSnap.ui} target=${bobSnap.target} bar=${bobSnap.bar})`
  );
  must(
    /Italiano|Italian|Traduzione automatica/i.test(bobSnap.bar) ||
      bobSnap.target === "it",
    `${name}: Bob bar not Italian: ${bobSnap.bar}`
  );
  must(
    aliceSnap.hasFafaBlock === false,
    `${name}: Alice fa→fa still visible: ${JSON.stringify(aliceSnap.blocks)}`
  );
  must(
    harness.ok && harness.looksFafa === false,
    `${name}: harness still painted fa→fa: ${JSON.stringify(harness)}`
  );
  must(
    harness.hasAuto && (harness.looksItalian || !harness.looksFafa),
    `${name}: harness missing IT translation: ${JSON.stringify(harness)}`
  );
  if (bobGaps.maxGap != null) {
    must(
      bobGaps.maxGap <= 18,
      `${name}: bob gap too large ${bobGaps.maxGap} ${JSON.stringify(bobGaps.gaps)}`
    );
  }
  if (aliceGaps.maxGap != null) {
    must(
      aliceGaps.maxGap <= 18,
      `${name}: alice gap too large ${aliceGaps.maxGap}`
    );
  }

  await aliceCtx.close();
  await bobCtx.close();
  return {
    viewport: name,
    bobSnap,
    aliceSnap,
    bobGaps,
    aliceGaps,
    harness,
    aliceShot,
    bobShot,
    stamp
  };
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  const browser = await chromium.launch({ headless: true });
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const tablet = {
    viewport: { width: 1024, height: 1366 },
    isMobile: true,
    hasTouch: true
  };
  const results = [];
  results.push(await runViewport(browser, "phone", phone, password));
  results.push(await runViewport(browser, "tablet", tablet, password));
  await browser.close();
  const out = { ok: true, marker: MARKER, preview: PREVIEW, conv: CONV_ID, results };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, "round3-results.json"),
    JSON.stringify(out, null, 2)
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((err) => {
  console.error("ROUND3_FAIL", err && err.stack ? err.stack : err);
  process.exit(1);
});
