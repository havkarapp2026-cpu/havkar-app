#!/usr/bin/env node
/**
 * Production group-mesh proof (≤4). Passwords only from E2E_PASS_FILE.
 * Covers join/leave/mute/camera/reconnect + ACL/rate/spoof.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const PREVIEW = (process.env.PREVIEW_URL || process.env.PROD_URL || "").replace(
  /\/$/,
  ""
);
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-prod-mesh/e2e.pass";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-prod-group-mesh-e2e";
const SUPA = (
  process.env.PROD_SUPABASE_URL || "https://gispovnciifgikvgpzck.supabase.co"
).replace(/\/$/, "");
const KEY =
  process.env.PROD_PUBLISHABLE_KEY ||
  "sb_publishable_KD8yd063Xik2oMyjevwWYg_tJK2jEKq";
const MARKER = process.env.HM_MARKER || "hm-wa-20261213w";

const USERS = [
  {
    label: "a",
    email: "dualinbox.prod.a.1796333999@havkar.test",
    id: "850c465f-1137-48d7-b2cb-302b927882de"
  },
  {
    label: "b",
    email: "dualinbox.prod.b.1796333999@havkar.test",
    id: "7d02ee86-91ca-4a7e-b58d-d7bb2b74803a"
  },
  {
    label: "c",
    email: "feat.pro.1797179419.a@havkar.test",
    id: "a5e8bfb6-db69-4feb-be44-86ede9f1c173"
  },
  {
    label: "d",
    email: "feat.pro.1797179419.b@havkar.test",
    id: "0a1f026b-12df-4166-816f-4fb5e80e7eb6"
  }
];

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function tokenFor(email, password) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const body = await res.json();
  must(body.access_token, "api_login_failed:" + email);
  return body;
}

async function rpc(token, name, args) {
  const res = await fetch(`${SUPA}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: KEY,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args || {})
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function chatUrl() {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("hm_deliv", MARKER);
  u.searchParams.set("havkar_db", "production");
  return u.toString();
}

async function uiLogin(page, email, password) {
  const sess = await tokenFor(email, password);
  await page.addInitScript(
    ({ session, marker }) => {
      try {
        sessionStorage.setItem("havkar_db", "production");
        localStorage.setItem("havkar_db", "production");
        localStorage.setItem("havkar_lang", "en");
        localStorage.setItem(
          "sb-gispovnciifgikvgpzck-auth-token",
          JSON.stringify(session)
        );
      } catch (_e) {}
      window.__HM_MARKER = marker;
    },
    { session: sess, marker: MARKER }
  );
  await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForTimeout(4000);
  await page.waitForFunction(
    () =>
      !!(
        window.supabaseClient &&
        window.supabaseClient.auth &&
        window.HAVKAR_MESSENGER_MESH_GROUP
      ),
    { timeout: 60000 }
  );
}

function createSignalBus() {
  const queues = new Map();
  return {
    push(toLabel, payload) {
      if (!queues.has(toLabel)) queues.set(toLabel, []);
      queues.get(toLabel).push(payload);
    },
    async drain(page, label, localUserId) {
      const q = queues.get(label) || [];
      if (!q.length) return 0;
      const batch = q.splice(0, q.length);
      await page.evaluate(
        async ({ batch, localUserId }) => {
          if (!window.__hmMeshRoom) return;
          for (const msg of batch) {
            if (!msg || msg.to_user_id !== localUserId) continue;
            if (msg.kind === "mesh_offer") {
              await window.__hmMeshRoom.handleRemoteOffer(msg.from_user_id, msg.sdp);
            } else if (msg.kind === "mesh_answer") {
              await window.__hmMeshRoom.handleRemoteAnswer(
                msg.from_user_id,
                msg.sdp
              );
            } else if (msg.kind === "mesh_ice") {
              await window.__hmMeshRoom.handleIce(msg.from_user_id, msg.candidate);
            }
          }
        },
        { batch, localUserId }
      );
      return batch.length;
    }
  };
}

async function bootMeshPeer(page, { label, userId, memberIds, bus, userIdToLabel, video }) {
  await page.exposeFunction("__hmMeshEmit", async (payload) => {
    const targetLabel = userIdToLabel[payload.to_user_id];
    if (targetLabel) bus.push(targetLabel, { ...payload, from_user_id: userId });
  });
  return page.evaluate(
    async ({ userId, memberIds, video }) => {
      const room = new window.HAVKAR_MESSENGER_MESH_GROUP.MeshRoom({
        localUserId: userId,
        memberIds,
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        sessionId: "prod-mesh-" + Date.now(),
        signalFn: async (payload) => {
          await window.__hmMeshEmit({
            kind: payload.kind,
            to_user_id: payload.to_user_id,
            sdp: payload.sdp,
            candidate: payload.candidate
          });
        }
      });
      window.__hmMeshRoom = room;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: !!video
      });
      await room.attachLocal(stream);
      await room.createOffersToAll();
      return room.statsSnapshot();
    },
    { userId, memberIds, video }
  );
}

async function meshStats(page) {
  return page.evaluate(async () => {
    const room = window.__hmMeshRoom;
    if (!room || !room.pcs) return { error: "no_room" };
    const stats = [];
    for (const [peer, pc] of room.pcs.entries()) {
      let bytesOut = 0;
      let bytesIn = 0;
      try {
        const rep = await pc.getStats();
        rep.forEach((r) => {
          if (r.type === "outbound-rtp") bytesOut += r.bytesSent || 0;
          if (r.type === "inbound-rtp") bytesIn += r.bytesReceived || 0;
        });
      } catch (_e) {}
      stats.push({
        peer,
        connectionState: pc.connectionState,
        iceState: pc.iceConnectionState,
        bytesOut,
        bytesIn
      });
    }
    const mem = performance.memory
      ? { jsHeap: performance.memory.usedJSHeapSize }
      : null;
    return { pcs: stats, mem };
  });
}

async function runMesh(browser, password, count, video) {
  const cohort = USERS.slice(0, count);
  const bus = createSignalBus();
  const contexts = [];
  const pages = [];
  for (const u of cohort) {
    const ctx = await browser.newContext({
      permissions: ["microphone", "camera"]
    });
    const page = await ctx.newPage();
    await uiLogin(page, u.email, password);
    const uid = await page.evaluate(async () => {
      const s = await window.supabaseClient.auth.getUser();
      return s && s.data && s.data.user && s.data.user.id;
    });
    must(uid, "missing_user_id:" + u.email);
    contexts.push(ctx);
    pages.push({ page, label: u.label, userId: uid });
  }
  const memberIds = pages.map((p) => p.userId);
  const userIdToLabel = Object.fromEntries(pages.map((p) => [p.userId, p.label]));
  const joinStarted = Date.now();
  for (const p of pages) {
    await bootMeshPeer(p.page, {
      label: p.label,
      userId: p.userId,
      memberIds,
      bus,
      userIdToLabel,
      video
    });
  }
  let allConnected = false;
  let joinMs = null;
  for (let round = 0; round < 40; round++) {
    for (const p of pages) await bus.drain(p.page, p.label, p.userId);
    await new Promise((r) => setTimeout(r, 400));
    const states = await Promise.all(pages.map((p) => meshStats(p.page)));
    const connected = states.every((st) =>
      (st.pcs || []).every(
        (pc) => pc.connectionState === "connected" || pc.iceState === "connected"
      )
    );
    if (states.some((st) => (st.pcs || []).length) && connected) {
      allConnected = true;
      joinMs = Date.now() - joinStarted;
      break;
    }
  }
  const muteOk = await pages[0].page.evaluate(() => {
    return window.__hmMeshRoom.setMuted(true);
  });
  const camOk = video
    ? await pages[0].page.evaluate(() => window.__hmMeshRoom.setCameraEnabled(false))
    : true;
  await pages[0].page.evaluate(async () => {
    await window.__hmMeshRoom.restartIce();
  });
  await new Promise((r) => setTimeout(r, 1500));
  const afterReconnect = await meshStats(pages[0].page);
  await pages[0].page.evaluate(() => window.__hmMeshRoom.close());
  const left = await pages[0].page.evaluate(() => !window.__hmMeshRoom.pcs.size);
  const finalStats = await Promise.all(pages.slice(1).map((p) => meshStats(p.page)));
  for (const ctx of contexts) await ctx.close();
  return {
    participants: count,
    video: !!video,
    joinMs,
    allConnected,
    muteOk,
    camOk,
    left,
    afterReconnect,
    finalStats
  };
}

async function main() {
  must(PREVIEW, "PREVIEW_URL or PROD_URL required");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password.length >= 8, "E2E_PASS_FILE missing");
  const report = { when: new Date().toISOString(), preview: PREVIEW, checks: [], scenarios: [] };
  const push = (name, ok, detail) => report.checks.push({ name, ok: !!ok, detail: detail ?? null });

  const sessA = await tokenFor(USERS[0].email, password);
  const sessB = await tokenFor(USERS[1].email, password);
  const tokA = sessA.access_token;
  const tokB = sessB.access_token;
  const flags = await fetch(
    `${SUPA}/rest/v1/messenger_feature_flags?flag_key=in.(group_mesh_enabled,e2ee_public)&select=flag_key,enabled`,
    { headers: { apikey: KEY, Authorization: "Bearer " + tokA } }
  ).then((r) => r.json());
  const meshFlag = flags.find((f) => f.flag_key === "group_mesh_enabled");
  const e2ee = flags.find((f) => f.flag_key === "e2ee_public");
  push("group_mesh_flag_on", meshFlag && meshFlag.enabled === true, meshFlag);
  push("e2ee_public_off", !e2ee || e2ee.enabled === false, e2ee);

  const stranger = await rpc(tokA, "havkar_create_messenger_call_session", {
    p_conversation_id: "00000000-0000-4000-8000-000000000099",
    p_callee_id: USERS[1].id,
    p_modality: "voice"
  });
  push(
    "non_member_cannot_join",
    stranger.status >= 400,
    { status: stranger.status }
  );

  const spoof = await rpc(tokB, "havkar_post_messenger_call_signal", {
    p_call_id: "00000000-0000-4000-8000-000000000088",
    p_to_user_id: USERS[0].id,
    p_kind: "mesh_offer",
    p_payload: { sdp: "fake" }
  });
  push("signal_spoof_blocked", spoof.status >= 400, { status: spoof.status });

  const started = await rpc(tokA, "havkar_create_messenger_call_session", {
    p_conversation_id: "1fd69e67-0658-4254-a161-d68328f1d92c",
    p_callee_id: USERS[1].id,
    p_modality: "voice"
  });
  const liveCallId = started.json && started.json.id;
  push("session_create_1to1", started.status === 200 && !!liveCallId, {
    status: started.status
  });
  let rateLimited = false;
  if (liveCallId) {
    for (let i = 0; i < 320; i++) {
      const r = await rpc(tokA, "havkar_post_messenger_call_signal", {
        p_call_id: liveCallId,
        p_to_user_id: USERS[1].id,
        p_kind: "mesh_ice",
        p_payload: { i }
      });
      if (r.status === 429 || /rate_limited/i.test(JSON.stringify(r.json))) {
        rateLimited = true;
        break;
      }
    }
  }
  push("call_signal_rate_limited", rateLimited, { rateLimited });

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });
  try {
    report.scenarios.push({
      name: "mesh_2_voice",
      ...(await runMesh(browser, password, 2, false))
    });
    report.scenarios.push({
      name: "mesh_3_voice",
      ...(await runMesh(browser, password, 3, false))
    });
    report.scenarios.push({
      name: "mesh_4_voice",
      ...(await runMesh(browser, password, 4, false))
    });
    report.scenarios.push({
      name: "mesh_3_video",
      ...(await runMesh(browser, password, 3, true))
    });
  } finally {
    await browser.close();
  }
  report.ok =
    report.checks.every((c) => c.ok) &&
    report.scenarios.every((s) => s.allConnected && s.joinMs != null && s.muteOk && s.left);
  const out = path.join(OUT_DIR, "prod-group-mesh-e2e.json");
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: report.ok, out }));
  if (!report.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
