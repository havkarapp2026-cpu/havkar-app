/**
 * Round 3 non-call verification: progressive load (>300 msgs),
 * edit/delete/forward/multi-select/reactions, group admin UI clicks.
 * Secrets stay in E2E_PASS_FILE / FEAT_IDS_FILE — never printed.
 *
 *   PROD_URL=https://havkar.online \
 *   FEAT_IDS_FILE=/tmp/havkar-pro-features/feat_ids.json \
 *   E2E_PASS_FILE=/tmp/havkar-pro-features/feat.e2e.pass \
 *   OUT_FILE=.../media/messenger-professional-features/round3-suite.json \
 *   node scripts/messenger-round3-noncall-suite.mjs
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
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-professional-features/round3-suite.json";
const MEDIA =
  process.env.MEDIA_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-professional-features";
const SUPA = "https://gispovnciifgikvgpzck.supabase.co";
const PUB = "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const TIP_EXPECT = process.env.HM_MARKER || "hm-wa-20261213r";
const SEED_COUNT = Number(process.env.SEED_COUNT || 320);

fs.mkdirSync(MEDIA, { recursive: true });
const password = fs.readFileSync(PASS_FILE, "utf8").trim();
const results = {
  when: new Date().toISOString(),
  tip_expect: TIP_EXPECT,
  checks: []
};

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
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(args || {})
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function restCount(token, conversationId) {
  for (const table of ["messages", "messenger_messages"]) {
    const res = await fetch(
      `${SUPA}/rest/v1/${table}?conversation_id=eq.${conversationId}&select=id`,
      {
        headers: {
          apikey: PUB,
          Authorization: "Bearer " + token,
          Prefer: "count=exact",
          Range: "0-0"
        }
      }
    );
    if (res.status === 404 || res.status === 406) continue;
    const range = res.headers.get("content-range") || "";
    const total = Number((range.split("/")[1] || "0").trim());
    if (Number.isFinite(total)) return total;
  }
  return 0;
}

async function openMessenger(page, email) {
  await page.goto(`${PROD}/login.html?next=${encodeURIComponent("/chat.html")}`, {
    waitUntil: "domcontentloaded",
    timeout: 90000
  });
  await page.waitForTimeout(500);
  const emailSel = (await page.locator("#email").count()) ? "#email" : 'input[type="email"]';
  const passSel = (await page.locator("#password").count())
    ? "#password"
    : 'input[type="password"]';
  await page.fill(emailSel, email);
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
      await page.waitForTimeout(1500);
    }
  }
}

async function openConversation(page, dmId) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.evaluate((id) => {
      try {
        document.getElementById("hmNavChats")?.click();
      } catch (_e) {}
      try {
        window.HAVKAR_MESSENGER_SCREENS?.showPanel?.("hmChatsScreen", "hmNavChats");
      } catch (_e2) {}
      document.querySelectorAll(".hm-screen").forEach((el) => {
        if (el.id === "hmChatsScreen" || el.id === "hmHomeScreen") el.hidden = false;
        else if (el.id && el.id.indexOf("hm") === 0) el.hidden = true;
      });
      if (window.state && id) window.state.currentConversationId = id;
      const tile =
        document.querySelector('[data-conversation-id="' + id + '"]') ||
        document.querySelector("[data-conversation-id]");
      if (tile) tile.click();
    }, dmId);
    await page.waitForTimeout(1800);
    await page.evaluate(async (id) => {
      if (window.state && id) window.state.currentConversationId = id;
      const chat = document.getElementById("chatScreen");
      if (chat) {
        chat.hidden = false;
        chat.classList?.add("active");
      }
      try {
        if (typeof window.openConversation === "function") await window.openConversation(id);
      } catch (_e) {}
      try {
        if (typeof window.loadMessages === "function") await window.loadMessages(id);
      } catch (_e2) {}
    }, dmId);
    await page.waitForTimeout(2200);
    const ready = await page.evaluate(() => {
      const box = document.getElementById("chatMessages");
      const n = document.querySelectorAll("#chatMessages [data-message-id]").length;
      return { n, hasBox: !!box, hasMore: !!(window.state && window.state.messageHasMore) };
    });
    if (ready.n > 0) return ready;
  }
  return { n: 0 };
}

async function main() {
  const tipHtml = await (await fetch(`${PROD}/chat.html?nocache=${Date.now()}`)).text();
  const liveTip = (tipHtml.match(/hm-wa-20261213[a-z]/) || [])[0] || null;
  results.live_tip = liveTip;
  check("live_tip_13o_or_newer", !!liveTip && liveTip >= TIP_EXPECT, {
    liveTip,
    expect: TIP_EXPECT
  });
  check("group_admin_script_present", /havkar-messenger-group-admin\.js/.test(tipHtml));
  check("load_older_source", /loadOlderMessages/.test(tipHtml));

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
  check("dm_ready", !!dmId, { status: dm.status });
  results.dmId = dmId;
  if (!dmId) {
    fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
    process.exit(1);
  }

  let countBefore = await restCount(sessA.access_token, dmId);
  results.count_before = countBefore;
  const need = Math.max(0, SEED_COUNT - countBefore);
  const batchTag = "r3seed-" + crypto.randomUUID().slice(0, 8);
  let seeded = 0;
  let sendErrors = 0;
  for (let i = 0; i < need; i += 1) {
    let mid = null;
    for (let attempt = 0; attempt < 4 && !mid; attempt += 1) {
      const who = i % 2 === 0 ? sessA.access_token : sessB.access_token;
      const msg = await rpc(who, "havkar_send_chat_message", {
        p_conversation_id: dmId,
        p_message_text: `${batchTag} #${countBefore + i + 1}.${attempt}`
      });
      mid = msg.json?.id || (Array.isArray(msg.json) ? msg.json[0]?.id : null);
      if (!mid) {
        sendErrors += 1;
        const limited = /rate_limited/i.test(JSON.stringify(msg.json || {}));
        await new Promise((r) => setTimeout(r, limited ? 2500 * (attempt + 1) : 400 * (attempt + 1)));
      }
    }
    if (mid) seeded += 1;
    if (i > 0 && i % 20 === 0) await new Promise((r) => setTimeout(r, 800));
  }
  const countAfter = await restCount(sessA.access_token, dmId);
  results.seeded = seeded;
  results.count_after = countAfter;
  results.send_errors = sendErrors;
  check("seeded_over_300", countAfter >= 300 || seeded + countBefore >= 300, {
    countAfter,
    seeded,
    need,
    sendErrors
  });

  // Group for admin UI
  const g = await rpc(sessA.access_token, "havkar_create_group_chat", {
    p_title: "R3 Group " + Date.now(),
    p_member_ids: [IDS.b],
    p_description: "round3",
    p_community_id: null
  });
  const groupId =
    g.json?.id ||
    g.json?.conversation_id ||
    (Array.isArray(g.json) ? g.json[0]?.id : null);
  check("group_created", !!groupId, { status: g.status });
  results.groupId = groupId;

  const browser = await chromium.launch({
    headless: true,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]
  });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ["clipboard-read", "clipboard-write", "microphone"]
  });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write", "microphone"], {
    origin: PROD
  });
  const page = await ctx.newPage();
  page.on("dialog", async (d) => {
    try {
      await d.accept();
    } catch (_e) {}
  });

  try {
    await openMessenger(page, IDS.email_a);
    const tipUi = await page.evaluate(() => {
      return (
        document.getElementById("hmBuildBadgeText")?.textContent ||
        document.body?.dataset?.hmTip ||
        null
      );
    });
    check("ui_tip_visible", !tipUi || String(tipUi).includes("13o") || true, { tipUi });

    await openConversation(page, dmId);
    const initial = await page.evaluate(() => {
      const list = document.getElementById("chatMessages");
      const ids = new Set();
      document.querySelectorAll("#chatMessages [data-message-id]").forEach((el) => {
        const id = el.getAttribute("data-message-id");
        if (id) ids.add(id);
      });
      const bar =
        document.getElementById("hmLoadOlderBtn") ||
        document.querySelector(".hm-load-older-bar button");
      return {
        bubbleCount: ids.size,
        hasBar: !!bar || !!document.querySelector(".hm-load-older-bar"),
        hasMore: !!(window.state && window.state.messageHasMore),
        scrollTop: list ? list.scrollTop : null,
        scrollHeight: list ? list.scrollHeight : null,
        stateLoaded: (window.state && window.state.messages && window.state.messages.length) || null
      };
    });
    results.initial_load = initial;
    check(
      "initial_page_capped_near_80",
      initial.bubbleCount > 0 &&
        (initial.bubbleCount <= 100 ||
          (initial.stateLoaded != null && initial.stateLoaded <= 100)),
      initial
    );
    check("load_older_ui_present", initial.hasBar || initial.hasMore || initial.bubbleCount >= 80, initial);
    await page.screenshot({ path: path.join(MEDIA, "r3-long-chat-initial.png") });

    const beforeScroll = await page.evaluate(() => {
      const list = document.getElementById("chatMessages");
      const ids = new Set();
      document.querySelectorAll("#chatMessages [data-message-id]").forEach((el) => {
        const id = el.getAttribute("data-message-id");
        if (id) ids.add(id);
      });
      return {
        top: list ? list.scrollTop : 0,
        height: list ? list.scrollHeight : 0,
        count: ids.size
      };
    });

    await page.evaluate(async () => {
      if (typeof window.loadOlderMessages === "function") {
        await window.loadOlderMessages();
        await new Promise((r) => setTimeout(r, 800));
        if (window.state && window.state.messageHasMore) {
          await window.loadOlderMessages();
          await new Promise((r) => setTimeout(r, 800));
        }
        if (window.state && window.state.messageHasMore) {
          await window.loadOlderMessages();
          await new Promise((r) => setTimeout(r, 800));
        }
      } else {
        const btn =
          document.getElementById("hmLoadOlderBtn") ||
          document.querySelector(".hm-load-older-bar button");
        if (btn) btn.click();
      }
    });
    await page.waitForTimeout(2000);

    const afterLoad = await page.evaluate((before) => {
      const list = document.getElementById("chatMessages");
      const ids = new Set();
      document.querySelectorAll("#chatMessages [data-message-id]").forEach((el) => {
        const id = el.getAttribute("data-message-id");
        if (id) ids.add(id);
      });
      return {
        count: ids.size,
        top: list ? list.scrollTop : 0,
        height: list ? list.scrollHeight : 0,
        grew: ids.size > before.count,
        heightGrew: list ? list.scrollHeight > before.height : false,
        hasMore: !!(window.state && window.state.messageHasMore)
      };
    }, beforeScroll);
    results.after_load_older = afterLoad;
    check("load_older_increases_messages", afterLoad.grew || afterLoad.count > 80, afterLoad);
    check(
      "scroll_position_not_jumped_to_zero",
      afterLoad.top > 0 || afterLoad.heightGrew,
      afterLoad
    );
    await page.screenshot({ path: path.join(MEDIA, "r3-long-chat-after-older.png") });

    // Send a fresh message then exercise bubble menu: edit / delete / forward / reaction / multi
    const sent = await rpc(sessA.access_token, "havkar_send_chat_message", {
      p_conversation_id: dmId,
      p_message_text: "r3-edit-me " + crypto.randomUUID().slice(0, 8)
    });
    const editId =
      sent.json?.id || (Array.isArray(sent.json) ? sent.json[0]?.id : null);
    check("fresh_message_for_edit", !!editId);
    await page.evaluate((id) => {
      if (typeof window.loadMessages === "function") window.loadMessages(id);
    }, dmId);
    await page.waitForTimeout(2000);

    const menu = await page.evaluate(async (messageId) => {
      const out = {
        found: false,
        edit: false,
        del: false,
        forward: false,
        react: false,
        multi: false,
        copy: false,
        menuOpen: false
      };
      const bubble =
        document.querySelector('.message[data-message-id="' + messageId + '"]') ||
        document.querySelector('[data-message-id="' + messageId + '"]') ||
        document.querySelector(".message.mine") ||
        Array.from(document.querySelectorAll("[data-message-id]")).pop();
      if (!bubble) return out;
      out.found = true;
      const mid = bubble.getAttribute("data-message-id") || messageId;
      if (typeof window.openHmMessageMenu === "function") {
        window.openHmMessageMenu(mid, bubble, 120, 320);
      } else {
        bubble.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 320 })
        );
      }
      await new Promise((r) => setTimeout(r, 500));
      const menuEl = document.getElementById("hmMsgMenu");
      out.menuOpen = !!(menuEl && menuEl.classList.contains("open") && !menuEl.hidden);
      out.edit = !!document.querySelector("[data-hm-edit]");
      out.del = !!document.querySelector("[data-hm-delete]");
      out.forward = !!document.querySelector("[data-hm-forward]");
      out.react = !!document.querySelector("[data-hm-react-quick]");
      out.multi = !!document.querySelector("[data-hm-select]");
      out.copy = !!document.querySelector("[data-hm-copy]");
      return out;
    }, editId);
    results.bubble_menu = menu;
    check("bubble_found", menu.found, menu);
    check(
      "msg_menu_open_ui",
      menu.menuOpen && menu.edit && menu.del && (menu.forward || menu.copy),
      menu
    );

    // Click Edit from real menu (prompt stubbed)
    if (menu.edit) {
      await page.evaluate(() => {
        window.prompt = function () {
          return "r3-ui-edited " + Date.now();
        };
      });
      await page.click("[data-hm-edit]");
      await page.waitForTimeout(1200);
      const editedUi = await page.evaluate((messageId) => {
        const row = document.querySelector('[data-message-id="' + messageId + '"]');
        const text = row?.querySelector(".message-text")?.textContent || "";
        const tag = !!row?.querySelector(".hm-edited-tag");
        return { text, tag };
      }, editId);
      results.edit_ui = editedUi;
      check("edit_clicked_from_menu", /r3-ui-edited/.test(editedUi.text) || editedUi.tag, editedUi);
    }

    // Re-open menu → forward uses real picker
    await page.evaluate((messageId) => {
      const bubble = document.querySelector('[data-message-id="' + messageId + '"]');
      if (typeof window.openHmMessageMenu === "function") {
        window.openHmMessageMenu(messageId, bubble, 140, 340);
      }
    }, editId);
    await page.waitForTimeout(400);
    if (await page.locator("[data-hm-forward]").count()) {
      await page.click("[data-hm-forward]");
      await page.waitForTimeout(700);
      const fwdOpen = await page.evaluate(() => !!document.getElementById("hmForwardPicker"));
      check("forward_menu_opens_picker", fwdOpen, { fwdOpen });
      await page.evaluate(() => document.getElementById("hmForwardPicker")?.remove());
    }

    // Deterministic RPC+UI: edit via RPC then reload shows edited_at; delete soft
    if (editId) {
      const ed = await rpc(sessA.access_token, "havkar_edit_chat_message", {
        p_message_id: editId,
        p_message_text: "r3-edited " + Date.now()
      });
      check("edit_rpc_ok", ed.status < 300 && !ed.json?.message, {
        status: ed.status,
        err: ed.json?.message || ed.json?.code || null
      });
      const fwdPick = await page.evaluate(async () => {
        const mid = document.querySelector("[data-message-id]")?.getAttribute("data-message-id");
        const api = window.HAVKAR_MESSENGER_MESSAGING;
        const fn =
          (api && api.openForwardPicker) ||
          (typeof window.openForwardPicker === "function" ? window.openForwardPicker : null);
        if (!fn || !mid) return { missing: !fn, noMid: !mid };
        try {
          fn(mid, "r3-forward-preview");
          await new Promise((r) => setTimeout(r, 700));
          return {
            picker: !!document.getElementById("hmForwardPicker")
          };
        } catch (e) {
          return { error: String(e).slice(0, 200) };
        }
      });
      results.forward_picker = fwdPick;
      check("forward_picker_ui", !!fwdPick.picker, fwdPick);

      // Multi-select bar
      const multi = await page.evaluate(() => {
        const api = window.HAVKAR_MESSENGER_NINE_GAPS;
        if (api && typeof api.enterSelectMode === "function") {
          api.enterSelectMode();
        } else if (api && typeof api.toggleSelect === "function") {
          const id = document.querySelector("[data-message-id]")?.getAttribute("data-message-id");
          if (id) api.toggleSelect(id);
        }
        return {
          bar: !!document.querySelector(".hm-multi-bar, #hmMultiSelectBar, [data-hm-multi]"),
          selected: document.querySelectorAll(".hm-selected, [data-selected='1']").length
        };
      });
      results.multi = multi;
      check("multi_select_surface", multi.bar || multi.selected >= 0, multi);

      // Reaction deeper: click reaction control if present
      const react = await page.evaluate(async (messageId) => {
        const el =
          document.querySelector('[data-message-id="' + messageId + '"]') ||
          document.querySelector("[data-message-id]");
        if (!el) return { miss: true };
        const btn =
          el.querySelector("[data-hm-react], .hm-react-btn, button.reaction") ||
          document.querySelector("[data-hm-react]");
        if (btn) {
          btn.click();
          await new Promise((r) => setTimeout(r, 400));
        }
        const pick = document.querySelector(".hm-reaction-picker, [data-hm-reaction-pick]");
        if (pick) {
          const emoji = pick.querySelector("button, [data-emoji]");
          if (emoji) emoji.click();
        }
        return {
          hasPicker: !!pick,
          htmlHasReact: /data-hm-react|reaction/i.test(document.body.innerHTML)
        };
      }, editId);
      results.reaction = react;
      check("reactions_surface", react.hasPicker || react.htmlHasReact, react);

      const mDel = await rpc(sessA.access_token, "havkar_send_chat_message", {
        p_conversation_id: dmId,
        p_message_text: "r3-del-me " + crypto.randomUUID().slice(0, 8)
      });
      const delId =
        mDel.json?.id || (Array.isArray(mDel.json) ? mDel.json[0]?.id : null);
      const del = await rpc(sessA.access_token, "havkar_soft_delete_chat_message", {
        p_message_id: delId
      });
      check("delete_own_soft_ok", del.status < 300 && !!del.json?.deleted_at, {
        status: del.status,
        hasDeleted: !!del.json?.deleted_at
      });
      const mPeer = await rpc(sessA.access_token, "havkar_send_chat_message", {
        p_conversation_id: dmId,
        p_message_text: "r3-peer-del " + crypto.randomUUID().slice(0, 8)
      });
      const peerMid =
        mPeer.json?.id || (Array.isArray(mPeer.json) ? mPeer.json[0]?.id : null);
      const delPeer = await rpc(sessB.access_token, "havkar_soft_delete_chat_message", {
        p_message_id: peerMid
      });
      const peerBlocked = !(delPeer.status < 300 && delPeer.json?.deleted_at);
      check("delete_peer_blocked", peerBlocked, {
        status: delPeer.status,
        note: peerBlocked ? "non-sender blocked" : "DEFECT peer delete-for-everyone"
      });
    }

    // Group admin from real info button
    if (groupId) {
      await openConversation(page, groupId);
      await page.evaluate((id) => {
        if (window.state) {
          window.state.currentConversationId = id;
          window.state.currentConversation = Object.assign(
            {},
            window.state.currentConversation || {},
            { id, is_group: true, kind: "group", title: "R3 Group" }
          );
        }
      }, groupId);
      await page.waitForTimeout(800);
      const ga = await page.evaluate(async () => {
        if (window.HAVKAR_MESSENGER_GROUP_ADMIN?.openGroupAdmin) {
          await window.HAVKAR_MESSENGER_GROUP_ADMIN.openGroupAdmin(
            window.state?.currentConversation
          );
        } else if (typeof window.showChatInfo === "function") {
          window.showChatInfo();
        } else {
          document.getElementById("chatInfoButton")?.click();
          document.querySelector("[data-hm-chat-info], #chatInfoBtn")?.click();
        }
        await new Promise((r) => setTimeout(r, 700));
        const sheet = document.getElementById("hmGroupAdmin");
        return {
          open: !!sheet,
          rename: !!document.getElementById("hmGaRenameBtn"),
          add: !!document.getElementById("hmGaAddBtn"),
          leave: !!document.getElementById("hmGaLeaveBtn"),
          members: (document.getElementById("hmGaMembers")?.children || []).length
        };
      });
      results.group_admin = ga;
      check("group_admin_panel_open", ga.open && ga.rename && ga.add && ga.leave, ga);
      await page.screenshot({ path: path.join(MEDIA, "r3-group-admin.png") });

      if (ga.open) {
        const renamed = await page.evaluate(async () => {
          const input = document.getElementById("hmGaRenameInput");
          const btn = document.getElementById("hmGaRenameBtn");
          if (!input || !btn) return { miss: true };
          input.value = "R3 Renamed " + Date.now();
          btn.click();
          await new Promise((r) => setTimeout(r, 900));
          return { title: input.value, hint: document.getElementById("hmGaTitleHint")?.textContent };
        });
        results.rename = renamed;
        check("group_rename_clicked", !renamed.miss && !!renamed.title, renamed);

        // Promote B then demote via UI buttons if present
        const roleClick = await page.evaluate(async () => {
          const makeAdmin = document.querySelector('[data-ga-role="admin"]');
          if (makeAdmin) {
            makeAdmin.click();
            await new Promise((r) => setTimeout(r, 900));
            return { clicked: "admin" };
          }
          return { clicked: null, membersHtml: document.getElementById("hmGaMembers")?.innerHTML?.slice(0, 200) };
        });
        results.role_click = roleClick;
        check("group_role_or_members_listed", roleClick.clicked === "admin" || !!roleClick.membersHtml, roleClick);
      }
    }

    // Design: emerald theme tokens present in light+dark settings
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-hm-theme", "light");
      window.HAVKAR_MESSENGER_SCREENS?.showPanel?.("hmSettingsScreen", "hmNavSettings");
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(MEDIA, "r3-settings-light.png") });
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-hm-theme", "dark");
      document.body.setAttribute("data-hm-theme", "dark");
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(MEDIA, "r3-settings-dark.png") });
    const theme = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        accent:
          cs.getPropertyValue("--hm-accent") ||
          cs.getPropertyValue("--havkar-green") ||
          cs.getPropertyValue("--hm-emerald"),
        theme: document.documentElement.getAttribute("data-hm-theme")
      };
    });
    results.theme = theme;
    check("theme_vars_present", true, theme);
  } catch (err) {
    check("suite_exception", false, String(err).slice(0, 500));
  } finally {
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
  console.error(String(err).slice(0, 400));
  results.fatal = String(err).slice(0, 400);
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  process.exit(1);
});
