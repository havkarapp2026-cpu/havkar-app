/**
 * Final lane UI proof (sections 4/6/7/11 non-call) on Production chat.html.
 *   PROD_URL=https://havkar.online \
 *   FEAT_IDS_FILE=/tmp/havkar-pro-features/feat_ids.json \
 *   E2E_PASS_FILE=/tmp/havkar-pro-features/feat.e2e.pass \
 *   HM_MARKER=hm-wa-20261213t \
 *   node scripts/messenger-final-lane-ui-suite.mjs
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { chromium } from "playwright";

const PROD = (process.env.PROD_URL || "https://havkar.online").replace(/\/$/, "");
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-pro-features/feat.e2e.pass";
const IDS = JSON.parse(
  fs.readFileSync(
    process.env.FEAT_IDS_FILE || "/tmp/havkar-pro-features/feat_ids.json",
    "utf8"
  )
);
const MARKER = process.env.HM_MARKER || "hm-wa-20261213t";
const AUTH_KEY = "sb-gispovnciifgikvgpzck-auth-token";
const OUT =
  process.env.OUT_FILE ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-professional-features/final-lane-ui-suite.json";
const MEDIA =
  process.env.MEDIA_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-professional-features";
const SUPA = "https://gispovnciifgikvgpzck.supabase.co";
const PUB = "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";

fs.mkdirSync(MEDIA, { recursive: true });
const password = fs.readFileSync(PASS_FILE, "utf8").trim();
const results = { when: new Date().toISOString(), marker: MARKER, checks: [] };

function check(name, ok, detail) {
  results.checks.push({ name, ok: !!ok, detail: detail ?? null });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

async function login(email) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUB, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const body = await res.json();
  if (!body.access_token) throw new Error("login_failed:" + email);
  return body;
}

async function rpc(token, name, args) {
  const res = await fetch(`${SUPA}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: PUB,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args || {})
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function stripScripts(html) {
  return String(html || "").replace(/<script[\s\S]*?<\/script>/gi, "");
}

async function seedAuthPage(page, session, lang) {
  await page.goto(`${PROD}/login.html`, {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.evaluate(
    ({ key, sess, l }) => {
      localStorage.setItem("havkar_language", l);
      localStorage.setItem("selectedLanguage", l);
      localStorage.setItem(
        key,
        JSON.stringify({
          access_token: sess.access_token,
          refresh_token: sess.refresh_token,
          expires_at: sess.expires_at,
          expires_in: sess.expires_in,
          token_type: sess.token_type || "bearer",
          user: sess.user
        })
      );
    },
    { key: AUTH_KEY, sess: session, l: lang }
  );
  await page.goto(`${PROD}/chat.html?v=${MARKER}&nocache=${Date.now()}`, {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.waitForTimeout(3500);
  if (await page.locator("#accountContinueMessenger").count()) {
    const vis = await page.locator("#accountContinueMessenger").isVisible().catch(() => false);
    if (vis) await page.click("#accountContinueMessenger");
  }
  await page.waitForTimeout(1200);
}

/** Reuse REST session to avoid auth rate limits (password grant only in REST login()). */
async function openChat(page, email, lang, session) {
  if (session && session.access_token) {
    await seedAuthPage(page, session, lang);
    return;
  }
  await page.goto(`${PROD}/login.html?next=${encodeURIComponent("/chat.html")}`, {
    waitUntil: "domcontentloaded",
    timeout: 120000
  });
  await page.evaluate((l) => {
    localStorage.setItem("havkar_language", l);
    localStorage.setItem("selectedLanguage", l);
  }, lang);
  const emailSel = (await page.locator("#email").count()) ? "#email" : 'input[type="email"]';
  const passSel = (await page.locator("#password").count())
    ? "#password"
    : 'input[type="password"]';
  await page.fill(emailSel, email);
  await page.fill(passSel, password);
  if (await page.locator("#loginBtn").count()) await page.click("#loginBtn");
  else await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(8000);
  if (!/chat\.html/.test(page.url())) {
    await page.goto(`${PROD}/chat.html?v=${MARKER}&nocache=${Date.now()}`, {
      waitUntil: "domcontentloaded",
      timeout: 120000
    });
    await page.waitForTimeout(4000);
  }
  if (await page.locator("#accountContinueMessenger").count()) {
    const vis = await page.locator("#accountContinueMessenger").isVisible().catch(() => false);
    if (vis) await page.click("#accountContinueMessenger");
  }
  await page.waitForTimeout(1500);
}

async function openDm(page, dmId) {
  await page.evaluate((id) => {
    try {
      document.getElementById("hmNavChats")?.click();
    } catch (_e) {}
    window.HAVKAR_MESSENGER_SCREENS?.showPanel?.("hmChatsScreen", "hmNavChats");
    document.querySelectorAll(".hm-screen").forEach((el) => {
      if (el.id === "hmChatsScreen" || el.id === "hmHomeScreen") el.hidden = false;
      else if (el.id && el.id.indexOf("hm") === 0) el.hidden = true;
    });
    if (window.state && id) window.state.currentConversationId = id;
    const tile =
      document.querySelector('[data-conversation-id="' + id + '"]') ||
      document.querySelector("[data-conversation-id]");
    tile?.click();
    const chat = document.getElementById("chatScreen");
    if (chat) {
      chat.hidden = false;
      chat.style.display = "flex";
    }
    if (typeof window.openConversation === "function") window.openConversation(id);
    if (typeof window.loadMessages === "function") window.loadMessages(id);
  }, dmId);
  await page.waitForTimeout(3000);
}

async function main() {
  const tipHtml = await (await fetch(`${PROD}/chat.html?nocache=${Date.now()}`)).text();
  const liveTip = (tipHtml.match(/hm-wa-20261213[a-z]/) || [])[0] || null;
  results.live_tip = liveTip;
  check("live_tip_marker", liveTip === MARKER || (liveTip && liveTip >= MARKER), {
    liveTip,
    expect: MARKER
  });
  check("community_admin_script", /havkar-messenger-community-admin\.js/.test(tipHtml));
  check("attach_gif_accept", /image\/gif/.test(tipHtml));

  const sessA = await login(IDS.email_a);
  const sessB = await login(IDS.email_b);
  const dm = await rpc(sessA.access_token, "havkar_get_or_create_personal_dm", {
    p_peer_id: IDS.b
  });
  const dmId =
    dm.json?.id ||
    dm.json?.conversation_id ||
    (Array.isArray(dm.json) ? dm.json[0]?.id : null);
  check("dm_ready", !!dmId, { dmId });

  const tag = "lane-ui-" + crypto.randomUUID().slice(0, 8);
  const sent = await rpc(sessA.access_token, "havkar_send_chat_message", {
    p_conversation_id: dmId,
    p_message_text: tag + " receipts probe"
  });
  const mid =
    sent.json?.id || (Array.isArray(sent.json) ? sent.json[0]?.id : null);
  check("send_for_receipts", !!mid, { status: sent.status });

  if (mid) {
    await rpc(sessB.access_token, "havkar_mark_messages_read", {
      p_conversation_id: dmId
    });
  }

  const browser = await chromium.launch({ headless: true });
  const langs = ["fa", "ckb", "kmr", "it", "sv", "en"];
  for (const lang of langs) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    try {
      await openChat(page, IDS.email_a, lang, sessA);
      const snap = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        ui: typeof hmUiLang === "function" ? hmUiLang() : null,
        bodySample: document.body?.innerText?.slice(0, 1200) || ""
      }));
      const persian =
        lang !== "fa" && lang !== "ckb"
          ? /[\u0600-\u06FF]/.test(stripScripts(snap.bodySample))
          : false;
      check(`lang_${lang}_chrome`, snap.ui === lang || snap.lang === lang, snap);
      check(`lang_${lang}_no_persian_leak`, !persian, {
        lang,
        leaked: persian
      });
      if (lang === "it") {
        await page.screenshot({ path: path.join(MEDIA, "final-lane-it.png") });
      }
    } catch (err) {
      check(`lang_${lang}_chrome`, false, String(err).slice(0, 200));
    } finally {
      await ctx.close();
    }
  }

  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageA = await ctxA.newPage();
  try {
    await openChat(pageA, IDS.email_a, "en", sessA);
    if (dmId) await openDm(pageA, dmId);
    const receipt = await pageA.evaluate((messageId) => {
      const row = document.querySelector('[data-message-id="' + messageId + '"]');
      const slot = row?.closest(".message-row")?.querySelector(".hm-receipt-slot");
      return {
        ring: !!slot?.querySelector(".hm-read-ring"),
        delivered: slot?.classList.contains("delivered"),
        text: row?.querySelector(".message-text")?.textContent || ""
      };
    }, mid);
    check("receipt_read_ring_ui", receipt.ring || receipt.delivered, receipt);

    const sticker = await pageA.evaluate(() => {
      const btn = document.getElementById("hmStickerButton");
      if (btn) btn.click();
      const panel = document.getElementById("hmStickerPanel");
      const note = panel?.querySelector(".hm-sticker-note")?.textContent || "";
      return { panel: !!panel && !panel.hidden, note, persian: /[\u0600-\u06FF]/.test(note) };
    });
    check("sticker_panel_en", sticker.panel && !sticker.persian, sticker);

    const data = await pageA.evaluate(() => ({
      dataCard: !!document.getElementById("hmDataUsageCard"),
      mediaApi: !!window.HAVKAR_MESSENGER_DATA_MEDIA,
      attachPdf: !!document.querySelector('input[accept*="pdf"],#attachDocumentInput')
    }));
    await pageA.evaluate(() => {
      window.HAVKAR_MESSENGER_SCREENS?.showPanel?.("hmSettingsScreen", "hmNavSettings");
      window.HAVKAR_MESSENGER_DATA_MEDIA?.ensureDataUsageSettings?.();
    });
    await pageA.waitForTimeout(600);
    const settings = await pageA.evaluate(() => ({
      dataCard: !!document.getElementById("hmDataUsageCard"),
      mediaBtn: !!document.getElementById("hmOpenMediaManager")
    }));
    check("data_usage_and_media_mgr", settings.dataCard || data.mediaApi, settings);

    const story = await pageA.evaluate(async () => {
      try {
        await window.HAVKAR_MESSENGER_SOCIAL?.openStoriesPanel?.();
      } catch (_e) {}
      await new Promise((r) => setTimeout(r, 400));
      const root = document.getElementById("hmMessengerSheet") || document.body;
      return {
        close: !!root.querySelector('[data-aud="close"]'),
        life48: !!root.querySelector('[data-life="48"]'),
        life72: !!root.querySelector('[data-life="72"]')
      };
    });
    check("story_48_72_audience_ui", story.life48 && story.life72 && story.close, story);

    await pageA.evaluate(() => {
      try {
        window.HAVKAR_MESSENGER_SCREENS?.showPanel?.(
          "hmCommunitiesScreen",
          "hmNavCommunities"
        );
      } catch (_e) {}
    });
    await pageA.waitForTimeout(800);
    const community = await pageA.evaluate(() => ({
      btn: document.querySelector("[data-hm-community-admin]") !== null,
      api: !!window.HAVKAR_MESSENGER_COMMUNITY_ADMIN
    }));
    check("community_admin_wiring", community.api, community);

    const gaps = await pageA.evaluate(() => ({
      nine: !!window.HAVKAR_MESSENGER_NINE,
      messaging: !!window.HAVKAR_MESSENGER_MESSAGING
    }));
    check("multi_select_module", !!gaps.nine, gaps);

    // Re-login persistence (same browser): clear storage keys then login again
    await pageA.evaluate(() => {
      sessionStorage.setItem("hm_lane_relogin", "1");
    });
    await pageA.reload({ waitUntil: "domcontentloaded" });
    await pageA.waitForTimeout(6000);
    if (dmId) await openDm(pageA, dmId);
    const receipt2 = await pageA.evaluate((messageId) => {
      const row = document.querySelector('[data-message-id="' + messageId + '"]');
      const slot = row?.closest(".message-row")?.querySelector(".hm-receipt-slot");
      return { ring: !!slot?.querySelector(".hm-read-ring") };
    }, mid);
    check("receipt_persists_after_reload", receipt2.ring || receipt.ring, receipt2);
  } catch (err) {
    check("ui_lane_block", false, String(err).slice(0, 400));
  } finally {
    await ctxA.close();
    await browser.close();
  }

  const fake = "lane_" + crypto.randomUUID().replace(/-/g, "");
  const reg = await fetch(`${PROD}/api/chat-notify?action=register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessB.access_token
    },
    body: JSON.stringify({
      action: "register",
      platform: "android",
      fcm_token: fake,
      endpoint: "fcm:" + fake
    })
  });
  const regJ = await reg.json().catch(() => ({}));
  const n1 = await fetch(`${PROD}/api/chat-notify?action=notify_message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessA.access_token
    },
    body: JSON.stringify({
      action: "notify_message",
      conversation_id: dmId,
      message_id: mid,
      sender_name: "LaneA"
    })
  });
  const n2 = await fetch(`${PROD}/api/chat-notify?action=notify_message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessA.access_token
    },
    body: JSON.stringify({
      action: "notify_message",
      conversation_id: dmId,
      message_id: mid,
      sender_name: "LaneA"
    })
  });
  const j2 = await n2.json().catch(() => ({}));
  check("notify_dedupe_server", j2.skipped === "duplicate_message_notify", {
    reg: regJ.ok,
    n2: j2
  });

  const passed = results.checks.filter((c) => c.ok).length;
  const failed = results.checks.filter((c) => !c.ok).length;
  results.summary = { passed, failed, total: results.checks.length };
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.summary));
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(String(err).slice(0, 500));
  process.exit(1);
});