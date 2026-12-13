#!/usr/bin/env node
/**
 * Real multi-browser mesh voice test (3 and 4 participants) on Preview + Staging DB.
 * Node relays mesh_* signals between contexts. Secrets in E2E_PASS_FILE only.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const PREVIEW = (process.env.PREVIEW_URL || "").replace(/\/$/, "");
const PASS_FILE = process.env.E2E_PASS_FILE || "/tmp/havkar-round3/e2e.pass";
const OUT_DIR =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-group-mesh-e2e";
const MARKER = process.env.HM_MARKER || "hm-wa-20261213q";

const USERS = [
  { label: "a", email: "dualinbox.preview.a@havkar.test" },
  { label: "b", email: "dualinbox.preview.b@havkar.test" },
  { label: "c", email: "dualinbox.preview.c@havkar.test" },
  { label: "d", email: "dualinbox.preview.d@havkar.test" }
];

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function chatUrl() {
  const u = new URL(PREVIEW + "/chat.html");
  u.searchParams.set("havkar_db", "staging");
  u.searchParams.set("hm_deliv", MARKER);
  return u.toString();
}

async function uiLogin(page, email, password) {
  const next = "/chat.html?havkar_db=staging&hm_deliv=" + MARKER;
  await page.goto(
    `${PREVIEW}/login.html?havkar_db=staging&next=${encodeURIComponent(next)}`,
    { waitUntil: "domcontentloaded", timeout: 120000 }
  );
  await page.waitForTimeout(800);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("#loginBtn");
  await page.waitForTimeout(9000);
  if (!/chat\.html/.test(page.url())) {
    await page.goto(chatUrl(), { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForTimeout(3000);
  }
  await page.waitForFunction(
    () =>
      !!(window.supabaseClient && window.supabaseClient.auth),
    { timeout: 45000 }
  ).catch(() => {});
}

/** Node-side signal bus keyed by user label. */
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
              await window.__hmMeshRoom.handleRemoteOffer(
                msg.from_user_id,
                msg.sdp
              );
            } else if (msg.kind === "mesh_answer") {
              await window.__hmMeshRoom.handleRemoteAnswer(
                msg.from_user_id,
                msg.sdp
              );
            } else if (msg.kind === "mesh_ice") {
              await window.__hmMeshRoom.handleIce(
                msg.from_user_id,
                msg.candidate
              );
            }
          }
        },
        { batch, localUserId }
      );
      return batch.length;
    }
  };
}

async function bootMeshPeer(page, { label, userId, memberIds, bus, userIdToLabel }) {
  await page.exposeFunction("__hmMeshEmit", async (payload) => {
    const targetLabel = userIdToLabel[payload.to_user_id];
    if (targetLabel) {
      bus.push(targetLabel, {
        ...payload,
        from_user_id: userId,
        from_label: label
      });
    }
  });

  const started = Date.now();
  const snap = await page.evaluate(
    async ({ userId, memberIds }) => {
      if (!window.HAVKAR_MESSENGER_MESH_GROUP) {
        return { error: "mesh_module_missing" };
      }
      const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
      const room = new window.HAVKAR_MESSENGER_MESH_GROUP.MeshRoom({
        localUserId: userId,
        memberIds,
        iceServers,
        sessionId: "mesh-e2e-" + Date.now(),
        signalFn: async (payload) => {
          const peerId = payload.to_user_id;
          await window.__hmMeshEmit({
            kind: payload.kind,
            to_user_id: peerId,
            sdp: payload.sdp,
            candidate: payload.candidate
          });
        }
      });
      window.__hmMeshRoom = room;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false
      });
      await room.attachLocal(stream);
      await room.createOffersToAll();
      return room.statsSnapshot();
    },
    { userId, memberIds }
  );
  return { started, initial: snap };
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
          if (r.type === "outbound-rtp" && r.kind === "audio") {
            bytesOut += r.bytesSent || 0;
          }
          if (r.type === "inbound-rtp" && r.kind === "audio") {
            bytesIn += r.bytesReceived || 0;
          }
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
      ? {
          jsHeap: performance.memory.usedJSHeapSize,
          total: performance.memory.totalJSHeapSize
        }
      : null;
    return { pcs: stats, mem, snapshot: room.statsSnapshot() };
  });
}

async function runMeshScenario(browser, password, count) {
  const cohort = USERS.slice(0, count);
  const bus = createSignalBus();
  const memberEmails = cohort.map((u) => u.email);
  const contexts = [];
  const pages = [];
  const ids = {};

  for (const u of cohort) {
    const ctx = await browser.newContext({
      permissions: ["microphone"],
      locale: "en-US"
    });
    await ctx.grantPermissions(["microphone"]);
    const page = await ctx.newPage();
    await uiLogin(page, u.email, password);
    const uid = await page.evaluate(async () => {
      const c = window.supabaseClient;
      const s = c && (await c.auth.getUser());
      return s && s.data && s.data.user && s.data.user.id;
    });
    must(uid, "missing_user_id:" + u.email);
    ids[u.label] = uid;
    contexts.push(ctx);
    pages.push({ page, label: u.label, email: u.email, userId: uid });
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
      userIdToLabel
    });
  }

  let allConnected = false;
  let joinMs = null;
  for (let round = 0; round < 40; round++) {
    for (const p of pages) {
      await bus.drain(p.page, p.label, p.userId);
    }
    await new Promise((r) => setTimeout(r, 500));
    const states = await Promise.all(pages.map((p) => meshStats(p.page)));
    const connected = states.every((st) =>
      (st.pcs || []).every(
        (pc) => pc.connectionState === "connected" || pc.iceState === "connected"
      )
    );
    const anyPc = states.some((st) => (st.pcs || []).length > 0);
    if (anyPc && connected) {
      allConnected = true;
      joinMs = Date.now() - joinStarted;
      break;
    }
  }

  await new Promise((r) => setTimeout(r, 4000));
  const finalStats = await Promise.all(pages.map((p) => meshStats(p.page)));

  for (const ctx of contexts) await ctx.close();

  return {
    participants: count,
    memberIds,
    joinMs,
    allConnected,
    finalStats
  };
}

async function main() {
  must(PREVIEW, "PREVIEW_URL required");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  must(password.length >= 8, "E2E_PASS_FILE missing");

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required"
    ]
  });

  const report = {
    when: new Date().toISOString(),
    preview: PREVIEW,
    marker: MARKER,
    scenarios: []
  };

  try {
    report.scenarios.push({
      name: "mesh_3",
      ...(await runMeshScenario(browser, password, 3))
    });
    report.scenarios.push({
      name: "mesh_4",
      ...(await runMeshScenario(browser, password, 4))
    });
    report.ok = report.scenarios.every(
      (s) => s.allConnected === true && s.joinMs != null && s.joinMs < 45000
    );
  } finally {
    await browser.close();
  }

  const outFile = path.join(OUT_DIR, "mesh-e2e-report.json");
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: report.ok, outFile }));
  if (!report.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});