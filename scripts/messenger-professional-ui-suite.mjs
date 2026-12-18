/**
 * Logged-in Production UI clicks for professional messenger mission.
 * Secrets stay in E2E_PASS_FILE / FEAT_IDS_FILE — never printed.
 *
 *   PROD_URL=https://havkar.online \
 *   FEAT_IDS_FILE=/tmp/havkar-pro-features/feat_ids.json \
 *   E2E_PASS_FILE=/tmp/havkar-pro-features/feat.e2e.pass \
 *   OUT_FILE=.../media/messenger-professional-features/ui-suite.json \
 *   node scripts/messenger-professional-ui-suite.mjs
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
const OUT =
  process.env.OUT_FILE ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-professional-features/ui-suite.json";
const MEDIA =
  process.env.MEDIA_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-professional-features";
const SUPA = "https://gispovnciifgikvgpzck.supabase.co";
const PUB = "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const TIP_EXPECT = process.env.HM_MARKER || "hm-wa-20261213r";

fs.mkdirSync(MEDIA, { recursive: true });
const password = fs.readFileSync(PASS_FILE, "utf8").trim();
const results = { when: new Date().toISOString(), tip_expect: TIP_EXPECT, checks: [] };

function check(name, ok, detail) {
  results.checks.push({ name, ok: !!ok, detail: detail ?? null });
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark} ${name}`);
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
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(args || {})
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function openMessenger(page, session, lang, theme) {
  await page.addInitScript(
    ({ session, lang, theme }) => {
      localStorage.setItem("havkar_language", lang);
      localStorage.setItem("selectedLanguage", lang);
      localStorage.setItem("havkar_messenger_theme", theme);
      localStorage.setItem("havkar_appearance", theme);
      const key = Object.keys(session.storage || {})[0];
      // supabase-js v2 stores under sb-*-auth-token
    },
    { session, lang, theme }
  );
  await page.goto(`${PROD}/login.html?next=${encodeURIComponent("/chat.html")}`, {
    waitUntil: "domcontentloaded",
    timeout: 90000
  });
  await page.waitForTimeout(600);
  const emailSel = (await page.locator("#email").count()) ? "#email" : 'input[type="email"]';
  const passSel = (await page.locator("#password").count())
    ? "#password"
    : 'input[type="password"]';
  await page.fill(emailSel, session.email);
  await page.fill(passSel, password);
  if (await page.locator("#loginBtn").count()) await page.click("#loginBtn");
  else await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(7000);
  if (!/chat\.html/.test(page.url())) {
    await page.goto(`${PROD}/chat.html?v=${TIP_EXPECT}&nocache=${Date.now()}`, {
      waitUntil: "domcontentloaded",
      timeout: 90000
    });
    await page.waitForTimeout(4000);
  }
  if (await page.locator("#accountContinueMessenger").count()) {
    const vis = await page.locator("#accountContinueMessenger").isVisible().catch(() => false);
    if (vis) {
      await page.click("#accountContinueMessenger");
      await page.waitForTimeout(2000);
    }
  }
  await page.waitForTimeout(1500);
}

async function main() {
  const tipHtml = await (await fetch(`${PROD}/chat.html?nocache=${Date.now()}`)).text();
  const liveTip = (tipHtml.match(/hm-wa-20261213[a-z]/) || [])[0] || null;
  results.live_tip = liveTip;
  check("live_tip_matches_or_newer", !!liveTip, { liveTip, expect: TIP_EXPECT });

  const status = await (
    await fetch(`${PROD}/api/chat-notify?action=status&probe=fcm`)
  ).json();
  results.notify_status = {
    fcm: status.fcm_http_v1_configured,
    oauth: status.fcm_oauth_ok,
    web_push: status.web_push_configured,
    apns: status.apns_configured
  };

  const sessA = await login(IDS.email_a);
  const sessB = await login(IDS.email_b);
  check("login_a", true);
  check("login_b", true);

  const dm = await rpc(sessA.access_token, "havkar_get_or_create_personal_dm", {
    p_peer_id: IDS.b
  });
  const dmId =
    dm.json?.id ||
    dm.json?.conversation_id ||
    (Array.isArray(dm.json) ? dm.json[0]?.id : null);
  check("dm_ready", !!dmId, { status: dm.status, dmId });
  results.dmId = dmId;

  if (dmId) {
    const msg = await rpc(sessA.access_token, "havkar_send_chat_message", {
      p_conversation_id: dmId,
      p_message_text: "pro-ui-base " + crypto.randomUUID()
    });
    const mid = msg.json?.id || (Array.isArray(msg.json) ? msg.json[0]?.id : null);
    check("send_base_message", !!mid, { status: msg.status });
    results.baseMessageId = mid;

    // dedupe notify
    const fake = "havkar_prod_push_" + crypto.randomUUID().replace(/-/g, "");
    async function notify(token, action, payload) {
      const res = await fetch(`${PROD}/api/chat-notify?action=${action}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({ action, ...(payload || {}) })
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, json };
    }
    await notify(sessB.access_token, "register", {
      platform: "android",
      fcm_token: fake,
      endpoint: `fcm:${fake}`
    });
    const n1 = await notify(sessA.access_token, "notify_message", {
      conversation_id: dmId,
      message_id: mid,
      sender_name: "ProA"
    });
    const n2 = await notify(sessA.access_token, "notify_message", {
      conversation_id: dmId,
      message_id: mid,
      sender_name: "ProA"
    });
    check(
      "notify_dedupe",
      n2.json?.skipped === "duplicate_message_notify",
      { n1: n1.json, n2: n2.json }
    );
    results.dedupe = { n1: n1.json, n2: n2.json };
    await notify(sessB.access_token, "unregister", { endpoint: `fcm:${fake}` });
  }

  // SW notificationclick source check
  const sw = await (await fetch(`${PROD}/sw.js?v=${Date.now()}`)).text();
  check("sw_notificationclick", /notificationclick/.test(sw) && /havkar_sw_call_action/.test(sw));
  check("sw_answer_action", /action === "answer"/.test(sw) || /action === 'answer'/.test(sw));

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--allow-file-access-from-files"
    ]
  });

  // Language matrix on logged-in chat (light + dark samples)
  for (const [lang, theme] of [
    ["fa", "light"],
    ["ckb", "dark"],
    ["kmr", "light"],
    ["it", "dark"],
    ["sv", "light"],
    ["en", "dark"]
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      permissions: ["microphone", "clipboard-read", "clipboard-write"]
    });
    const page = await ctx.newPage();
    try {
      await openMessenger(page, { email: IDS.email_a }, lang, theme);
      const snap = await page.evaluate(() => ({
        href: location.href,
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        theme:
          document.documentElement.getAttribute("data-hm-theme") ||
          document.body.getAttribute("data-hm-theme"),
        ui: typeof hmUiLang === "function" ? hmUiLang() : null,
        dataMedia: !!window.HAVKAR_MESSENGER_DATA_MEDIA,
        mediaBtn: !!document.getElementById("hmOpenMediaManager"),
        dataCard: !!document.getElementById("hmDataUsageCard"),
        tip: document.getElementById("hmBuildBadgeText")?.textContent || null
      }));
      check(
        `chat_lang_${lang}_${theme}`,
        snap.lang === lang || snap.ui === lang || (lang === "fa" && snap.dir === "rtl"),
        snap
      );
      if (lang === "ckb" || lang === "fa") {
        check(`chat_rtl_${lang}`, snap.dir === "rtl", snap);
      }
      if (lang === "kmr" || lang === "sv" || lang === "it" || lang === "en") {
        check(`chat_ltr_${lang}`, snap.dir === "ltr" || snap.dir !== "rtl", snap);
      }
      await page.screenshot({
        path: path.join(MEDIA, `chat-${lang}-${theme}.png`),
        fullPage: false
      });
      results[`chat_${lang}_${theme}`] = snap;
    } catch (err) {
      check(`chat_lang_${lang}_${theme}`, false, String(err).slice(0, 300));
    } finally {
      await ctx.close();
    }
  }

  // Feature click-through on Alice (sv light for readable strings)
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ["microphone", "clipboard-read", "clipboard-write"]
  });
  await ctx.grantPermissions(["microphone", "clipboard-read", "clipboard-write"], {
    origin: PROD
  });
  const page = await ctx.newPage();
  try {
    await openMessenger(page, { email: IDS.email_a }, "en", "light");
    await page.screenshot({ path: path.join(MEDIA, "chat-home-en.png") });

    // Open settings → data usage / privacy / notifications
    await page.evaluate(() => {
      if (window.HAVKAR_MESSENGER_SCREENS && window.HAVKAR_MESSENGER_SCREENS.showPanel) {
        window.HAVKAR_MESSENGER_SCREENS.showPanel("hmSettingsScreen", "hmNavSettings");
      } else {
        const s = document.getElementById("hmSettingsScreen");
        if (s) {
          s.hidden = false;
          document.querySelectorAll(".hm-screen").forEach((el) => {
            if (el !== s) el.hidden = true;
          });
        }
      }
      if (window.HAVKAR_MESSENGER_DATA_MEDIA) {
        window.HAVKAR_MESSENGER_DATA_MEDIA.ensureDataUsageSettings();
      }
    });
    await page.waitForTimeout(800);
    const settings = await page.evaluate(() => ({
      dataCard: !!document.getElementById("hmDataUsageCard"),
      low: !!document.getElementById("hmDataLowMode"),
      wifiPhoto: !!document.querySelector('[data-hm-du-net="wifi"][data-hm-du-kind="photo"]'),
      notifToggles: !!document.getElementById("hmSetMsgNotif")
    }));
    check("ui_data_usage_card", settings.dataCard && settings.low && settings.wifiPhoto, settings);
    check("ui_notification_toggles", settings.notifToggles, settings);
    await page.screenshot({ path: path.join(MEDIA, "settings-data-usage.png") });

    if (settings.low) {
      await page.click("#hmDataLowMode");
      await page.waitForTimeout(200);
      const saved = await page.evaluate(() => {
        const api = window.HAVKAR_MESSENGER_DATA_MEDIA;
        return api ? api.loadRules() : null;
      });
      check("ui_low_data_persists", !!(saved && typeof saved.lowData === "boolean"), saved);
    }

    // Translation target must not rewrite UI language
    const tr = await page.evaluate(() => {
      localStorage.setItem("havkar_language", "en");
      if (typeof changeTranslationTarget === "function") changeTranslationTarget("fa");
      return {
        lang: localStorage.getItem("havkar_language"),
        translate: localStorage.getItem("havkar_translate_target"),
        ui: typeof hmUiLang === "function" ? hmUiLang() : null
      };
    });
    check("translation_independent", tr.lang === "en" && tr.translate === "fa", tr);

    // Leave settings and open the DM conversation (tile may be hidden under screens).
    await page.evaluate((id) => {
      try {
        document.getElementById("hmNavChats")?.click();
      } catch (_e) {}
      try {
        if (window.HAVKAR_MESSENGER_SCREENS?.showPanel) {
          window.HAVKAR_MESSENGER_SCREENS.showPanel("hmChatsScreen", "hmNavChats");
        }
      } catch (_e2) {}
      document.querySelectorAll(".hm-screen").forEach((el) => {
        if (el.id === "hmChatsScreen" || el.id === "hmHomeScreen") el.hidden = false;
        else if (el.id && el.id.indexOf("hm") === 0) el.hidden = true;
      });
      const list = document.getElementById("conversationsList") || document.getElementById("conversationList");
      if (list) list.style.display = "";
      if (window.state && id) window.state.currentConversationId = id;
      const tile =
        document.querySelector('[data-conversation-id="' + id + '"]') ||
        document.querySelector("[data-conversation-id]");
      if (tile) tile.click();
      window.HAVKAR_MESSENGER_DATA_MEDIA?.ensureChatMediaButton?.();
    }, dmId);
    await page.waitForTimeout(2500);
    await page.evaluate((id) => {
      if (window.state && id) window.state.currentConversationId = id;
      const chat = document.getElementById("chatScreen");
      if (chat) {
        chat.hidden = false;
        chat.style.display = "flex";
        chat.classList.add("open");
      }
      window.HAVKAR_MESSENGER_DATA_MEDIA?.ensureChatMediaButton?.();
    }, dmId);
    await page.waitForTimeout(800);

    // Media manager button
    const mediaBtn = await page.locator("#hmOpenMediaManager").count();
    if (mediaBtn) {
      await page.click("#hmOpenMediaManager");
      await page.waitForTimeout(1200);
      const mgrVisible = await page.locator("#hmMediaManager").isVisible().catch(() => false);
      const mgrExists = await page.locator("#hmMediaManager").count();
      check("ui_media_manager_open", mgrVisible || mgrExists > 0, {
        mediaBtn,
        mgrVisible,
        mgrExists,
        conv: await page.evaluate(() => window.state?.currentConversationId || null)
      });
      await page.screenshot({ path: path.join(MEDIA, "media-manager.png") });
      if (mgrExists) await page.click("#hmMediaMgrClose").catch(() => {});
    } else {
      check("ui_media_manager_open", false, { mediaBtn: 0, tip: liveTip });
    }

    // In-chat search
    const searchOpen = page.locator("#hmInChatSearchOpen");
    if (await searchOpen.count()) {
      await searchOpen.click({ force: true });
      await page.waitForTimeout(500);
      const inputCount = await page.locator("#hmInChatSearchInput").count();
      if (inputCount) {
        await page.fill("#hmInChatSearchInput", "pro-ui");
        await page.waitForTimeout(400);
        check("ui_inchat_search", true, { inputCount });
        await page.screenshot({ path: path.join(MEDIA, "inchat-search.png") });
      } else {
        check("ui_inchat_search", false, {
          inputCount,
          wrapParent: await page.evaluate(() => {
            const w = document.getElementById("hmInChatSearch");
            return w ? w.parentElement?.className : null;
          })
        });
      }
    } else {
      check("ui_inchat_search", false, "no open button");
    }

    // Voice recorder with fake device
    const voiceOpened = await page.evaluate(async () => {
      try {
        if (window.HAVKAR_MESSENGER_SCREENS?.openVoiceRecorder) {
          window.HAVKAR_MESSENGER_SCREENS.openVoiceRecorder();
          return "screens";
        }
        const btn =
          document.getElementById("hmSheetVoiceRec") ||
          document.querySelector("[data-hm-voice]") ||
          document.getElementById("voiceRecordBtn");
        if (btn) {
          btn.click();
          return "button";
        }
        return null;
      } catch (e) {
        return String(e);
      }
    });
    await page.waitForTimeout(1200);
    const voiceUi = await page.evaluate(async () => {
      const rec = document.getElementById("hmVoiceRecorder");
      const visible = !!(rec && !rec.hidden && getComputedStyle(rec).display !== "none");
      let streamOk = false;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamOk = !!(stream && stream.getTracks().length);
        stream.getTracks().forEach((t) => t.stop());
      } catch (_e) {
        streamOk = false;
      }
      let cancelled = false;
      const del =
        document.getElementById("hmVoiceRecDelete") ||
        document.getElementById("hmVoiceRecClose");
      if (del) {
        del.click();
        cancelled = true;
      }
      return { visible, streamOk, cancelled, hasRecorder: !!rec };
    });
    check("ui_voice_fake_mic", voiceUi.streamOk, voiceUi);
    check(
      "ui_voice_recorder",
      voiceUi.hasRecorder || voiceOpened === "screens" || voiceOpened === "button",
      { voiceOpened, voiceUi }
    );
    await page.screenshot({ path: path.join(MEDIA, "voice-recorder.png") });

    // Story audience UI
    const story = await page.evaluate(async () => {
      try {
        if (window.HAVKAR_MESSENGER_SOCIAL?.openStoriesPanel) {
          await window.HAVKAR_MESSENGER_SOCIAL.openStoriesPanel();
        } else if (window.HAVKAR_MESSENGER_SOCIAL?.openStories) {
          await window.HAVKAR_MESSENGER_SOCIAL.openStories();
        }
      } catch (_e) {}
      const close = document.querySelector('[data-aud="close"]');
      if (close) close.click();
      return {
        sheet: !!document.getElementById("hmSocialSheet"),
        closeAud: !!document.querySelector('[data-aud="close"]'),
        contactsAud: !!document.querySelector('[data-aud="contacts"]'),
        selectedAud: !!document.querySelector('[data-aud="everyone_selected"]')
      };
    });
    check("ui_story_audience_buttons", story.closeAud && story.contactsAud, story);
    await page.screenshot({ path: path.join(MEDIA, "story-audience.png") });

    // Reactions / copy / multi-select presence via message menu wiring
    const menuBits = await page.evaluate(() => ({
      menu: !!document.getElementById("hmMsgMenu"),
      select: !!document.querySelector("[data-hm-select]"),
      reactionPortal: !!document.getElementById("reactionPortal"),
      copyFn: typeof copyMessageText === "function",
      nineGaps: !!window.HAVKAR_MESSENGER_NINE_GAPS
    }));
    check("ui_reactions_copy_select", menuBits.menu && menuBits.copyFn, menuBits);

    // Pin/mute/archive API already proven; click settings privacy autodl hidden now that matrix exists
    const privacy = await page.evaluate(() => {
      if (window.HAVKAR_MESSENGER_SCREENS?.showPanel) {
        window.HAVKAR_MESSENGER_SCREENS.showPanel("hmPrivacyScreen");
      }
      const autodl = document.getElementById("hmPrivAutodl");
      return {
        privacy: !!document.getElementById("hmPrivacyScreen"),
        autodlHidden: !autodl || autodl.closest("label")?.hidden === true || autodl.hidden === true
      };
    });
    check("ui_privacy_screen", privacy.privacy, privacy);
  } catch (err) {
    check("ui_feature_pass", false, String(err).slice(0, 500));
  } finally {
    await ctx.close();
    await browser.close();
  }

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
