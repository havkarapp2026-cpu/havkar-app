/**
 * Two independent Chromium contexts — real WebRTC + fake media devices.
 * Mints Metered ICE via ensureWarmMeteredSlot (no secrets printed).
 * Modes: iceTransportPolicy=all (direct preferred) and relay (forced TURN).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  ensureWarmMeteredSlot,
  publicIceMintResult,
  clearEphemeralIceCache
} = require("../lib/messenger-turn-ephemeral.cjs");

const OUT =
  process.env.OUT_DIR ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/call-media-root-cause";
const HOLD_MS = Number(process.env.HOLD_MS || 12000);
const TIP = process.env.HM_MARKER || "hm-wa-20261212g";

function countKinds(iceServers) {
  const kinds = { stun: 0, turn: 0, turns: 0, tcp: 0, tls443: 0, total: 0 };
  for (const s of iceServers || []) {
    const urls = Array.isArray(s.urls) ? s.urls : s.urls ? [s.urls] : [];
    for (const u of urls) {
      const x = String(u || "").toLowerCase();
      kinds.total += 1;
      if (x.startsWith("stun:")) kinds.stun += 1;
      if (x.startsWith("turn:")) kinds.turn += 1;
      if (x.startsWith("turns:")) kinds.turns += 1;
      if (x.includes("transport=tcp")) kinds.tcp += 1;
      if (x.includes(":443")) kinds.tls443 += 1;
    }
  }
  return kinds;
}

function redactIce(iceServers) {
  return (iceServers || []).map((s) => ({
    urls: s.urls,
    hasUsername: Boolean(s.username),
    hasCredential: Boolean(s.credential)
  }));
}

function startHarnessServer() {
  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<!doctype html><html><body><script>window.__havkarProof=1</script></body></html>"
      );
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        origin: `http://127.0.0.1:${port}/`
      });
    });
  });
}

async function runMode(browser, iceServers, policy, pageOrigin) {
  const originBase = new URL(pageOrigin).origin;
  const ctxA = await browser.newContext({
    permissions: ["microphone", "camera"]
  });
  const ctxB = await browser.newContext({
    permissions: ["microphone", "camera"]
  });
  await ctxA.grantPermissions(["microphone", "camera"], { origin: originBase });
  await ctxB.grantPermissions(["microphone", "camera"], { origin: originBase });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  async function setup(page) {
    await page.goto(pageOrigin, {
      waitUntil: "domcontentloaded",
      timeout: 60000
    });
  }
  await setup(pageA);
  await setup(pageB);

  // Alice creates offer
  const offerBundle = await pageA.evaluate(
    async ({ iceServers, policy }) => {
      const pc = new RTCPeerConnection({
        iceServers,
        iceTransportPolicy: policy
      });
      window.__pc = pc;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true
      });
      window.__local = stream;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await new Promise((resolve) => {
        if (pc.iceGatheringState === "complete") return resolve();
        const t = setTimeout(resolve, 8000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(t);
            resolve();
          }
        };
      });
      return {
        sdp: pc.localDescription.sdp,
        type: pc.localDescription.type,
        candidates: []
      };
    },
    { iceServers, policy }
  );

  const answerBundle = await pageB.evaluate(
    async ({ iceServers, policy, offer }) => {
      const pc = new RTCPeerConnection({
        iceServers,
        iceTransportPolicy: policy
      });
      window.__pc = pc;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true
      });
      window.__local = stream;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.ontrack = (ev) => {
        window.__remote = ev.streams[0] || null;
      };
      await pc.setRemoteDescription(offer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await new Promise((resolve) => {
        if (pc.iceGatheringState === "complete") return resolve();
        const t = setTimeout(resolve, 8000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(t);
            resolve();
          }
        };
      });
      return { sdp: pc.localDescription.sdp, type: pc.localDescription.type };
    },
    { iceServers, policy, offer: offerBundle }
  );

  await pageA.evaluate(async (answer) => {
    const pc = window.__pc;
    pc.ontrack = (ev) => {
      window.__remote = ev.streams[0] || null;
    };
    await pc.setRemoteDescription(answer);
  }, answerBundle);

  const started = Date.now();
  let last = null;
  while (Date.now() - started < HOLD_MS) {
    await pageA.waitForTimeout(1000);
    last = await Promise.all([
      pageA.evaluate(async () => {
        const pc = window.__pc;
        const stats = await pc.getStats();
        let inboundAudioBytes = 0;
        let outboundAudioBytes = 0;
        let inboundVideoBytes = 0;
        let outboundVideoBytes = 0;
        let inboundAudioPackets = 0;
        let outboundAudioPackets = 0;
        let inboundVideoPackets = 0;
        let outboundVideoPackets = 0;
        let selectedLocalCandidateType = null;
        let selectedRemoteCandidateType = null;
        let selectedPairRelay = false;
        let rtt = null;
        const cand = {};
        stats.forEach((r) => {
          if (r.type === "local-candidate" || r.type === "remote-candidate") {
            cand[r.id] = r;
          }
        });
        stats.forEach((r) => {
          if (r.type === "inbound-rtp" && !r.isRemote) {
            if (r.kind === "audio" || r.mediaType === "audio") {
              inboundAudioBytes += r.bytesReceived || 0;
              inboundAudioPackets += r.packetsReceived || 0;
            }
            if (r.kind === "video" || r.mediaType === "video") {
              inboundVideoBytes += r.bytesReceived || 0;
              inboundVideoPackets += r.packetsReceived || 0;
            }
          }
          if (r.type === "outbound-rtp" && !r.isRemote) {
            if (r.kind === "audio" || r.mediaType === "audio") {
              outboundAudioBytes += r.bytesSent || 0;
              outboundAudioPackets += r.packetsSent || 0;
            }
            if (r.kind === "video" || r.mediaType === "video") {
              outboundVideoBytes += r.bytesSent || 0;
              outboundVideoPackets += r.packetsSent || 0;
            }
          }
          if (r.type === "candidate-pair" && r.selected) {
            rtt = r.currentRoundTripTime != null ? r.currentRoundTripTime * 1000 : rtt;
            const loc = cand[r.localCandidateId];
            const rem = cand[r.remoteCandidateId];
            selectedLocalCandidateType = loc && loc.candidateType;
            selectedRemoteCandidateType = rem && rem.candidateType;
            selectedPairRelay =
              selectedLocalCandidateType === "relay" ||
              selectedRemoteCandidateType === "relay";
          }
          if (r.type === "transport" && r.selectedCandidatePairId && !selectedLocalCandidateType) {
            const pair = stats.get(r.selectedCandidatePairId);
            if (pair) {
              const loc = cand[pair.localCandidateId];
              const rem = cand[pair.remoteCandidateId];
              selectedLocalCandidateType = loc && loc.candidateType;
              selectedRemoteCandidateType = rem && rem.candidateType;
              selectedPairRelay =
                selectedLocalCandidateType === "relay" ||
                selectedRemoteCandidateType === "relay";
              rtt =
                pair.currentRoundTripTime != null
                  ? pair.currentRoundTripTime * 1000
                  : rtt;
            }
          }
        });
        return {
          ice: pc.iceConnectionState,
          connection: pc.connectionState,
          policy: pc.getConfiguration().iceTransportPolicy,
          inboundAudioBytes,
          outboundAudioBytes,
          inboundVideoBytes,
          outboundVideoBytes,
          inboundAudioPackets,
          outboundAudioPackets,
          inboundVideoPackets,
          outboundVideoPackets,
          selectedLocalCandidateType,
          selectedRemoteCandidateType,
          selectedPairRelay,
          rttMs: rtt
        };
      }),
      pageB.evaluate(async () => {
        const pc = window.__pc;
        const stats = await pc.getStats();
        let inboundAudioBytes = 0;
        let outboundAudioBytes = 0;
        let inboundVideoBytes = 0;
        let outboundVideoBytes = 0;
        let inboundAudioPackets = 0;
        let outboundAudioPackets = 0;
        let inboundVideoPackets = 0;
        let outboundVideoPackets = 0;
        let selectedLocalCandidateType = null;
        let selectedRemoteCandidateType = null;
        let selectedPairRelay = false;
        let rtt = null;
        const cand = {};
        stats.forEach((r) => {
          if (r.type === "local-candidate" || r.type === "remote-candidate") {
            cand[r.id] = r;
          }
        });
        stats.forEach((r) => {
          if (r.type === "inbound-rtp" && !r.isRemote) {
            if (r.kind === "audio" || r.mediaType === "audio") {
              inboundAudioBytes += r.bytesReceived || 0;
              inboundAudioPackets += r.packetsReceived || 0;
            }
            if (r.kind === "video" || r.mediaType === "video") {
              inboundVideoBytes += r.bytesReceived || 0;
              inboundVideoPackets += r.packetsReceived || 0;
            }
          }
          if (r.type === "outbound-rtp" && !r.isRemote) {
            if (r.kind === "audio" || r.mediaType === "audio") {
              outboundAudioBytes += r.bytesSent || 0;
              outboundAudioPackets += r.packetsSent || 0;
            }
            if (r.kind === "video" || r.mediaType === "video") {
              outboundVideoBytes += r.bytesSent || 0;
              outboundVideoPackets += r.packetsSent || 0;
            }
          }
          if (r.type === "candidate-pair" && r.selected) {
            rtt = r.currentRoundTripTime != null ? r.currentRoundTripTime * 1000 : rtt;
            const loc = cand[r.localCandidateId];
            const rem = cand[r.remoteCandidateId];
            selectedLocalCandidateType = loc && loc.candidateType;
            selectedRemoteCandidateType = rem && rem.candidateType;
            selectedPairRelay =
              selectedLocalCandidateType === "relay" ||
              selectedRemoteCandidateType === "relay";
          }
          if (r.type === "transport" && r.selectedCandidatePairId && !selectedLocalCandidateType) {
            const pair = stats.get(r.selectedCandidatePairId);
            if (pair) {
              const loc = cand[pair.localCandidateId];
              const rem = cand[pair.remoteCandidateId];
              selectedLocalCandidateType = loc && loc.candidateType;
              selectedRemoteCandidateType = rem && rem.candidateType;
              selectedPairRelay =
                selectedLocalCandidateType === "relay" ||
                selectedRemoteCandidateType === "relay";
              rtt =
                pair.currentRoundTripTime != null
                  ? pair.currentRoundTripTime * 1000
                  : rtt;
            }
          }
        });
        return {
          ice: pc.iceConnectionState,
          connection: pc.connectionState,
          policy: pc.getConfiguration().iceTransportPolicy,
          inboundAudioBytes,
          outboundAudioBytes,
          inboundVideoBytes,
          outboundVideoBytes,
          inboundAudioPackets,
          outboundAudioPackets,
          inboundVideoPackets,
          outboundVideoPackets,
          selectedLocalCandidateType,
          selectedRemoteCandidateType,
          selectedPairRelay,
          rttMs: rtt
        };
      })
    ]);
  }

  await ctxA.close();
  await ctxB.close();
  const [a, b] = last || [{}, {}];
  const mediaOk =
    a.inboundAudioBytes > 0 &&
    a.outboundAudioBytes > 0 &&
    b.inboundAudioBytes > 0 &&
    b.outboundAudioBytes > 0 &&
    a.inboundVideoBytes > 0 &&
    b.inboundVideoBytes > 0;
  const relayOk =
    policy !== "relay" ||
    (a.selectedPairRelay === true && b.selectedPairRelay === true);
  return {
    policy,
    ok: mediaOk && (policy !== "relay" || relayOk) && a.ice === "connected" && b.ice === "connected",
    mediaOk,
    relayOk,
    alice: a,
    bob: b
  };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  clearEphemeralIceCache();
  process.env.VERCEL_ENV = process.env.VERCEL_ENV || "production";
  const warmed = await ensureWarmMeteredSlot(process.env, {
    label: "havkar-prod-pool-0"
  });
  const pub = publicIceMintResult(warmed);
  if (!pub.ok || !pub.iceServers || !pub.iceServers.length) {
    const fail = {
      ok: false,
      tip: TIP,
      error: pub.error || warmed.error || "mint_failed",
      mint_http_status: warmed.mint_http_status || warmed.status || null
    };
    fs.writeFileSync(path.join(OUT, "dual-media-proof.json"), JSON.stringify(fail, null, 2));
    console.log(JSON.stringify(fail));
    process.exit(2);
  }
  const kinds = countKinds(pub.iceServers);
  const harness = await startHarnessServer();
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      "--allow-file-access-from-files"
    ]
  });
  let direct;
  let relay;
  try {
    direct = await runMode(browser, pub.iceServers, "all", harness.origin);
    relay = await runMode(browser, pub.iceServers, "relay", harness.origin);
  } finally {
    await browser.close();
    harness.server.close();
  }
  const out = {
    ok: direct.ok === true && relay.ok === true && kinds.turn + kinds.turns > 0,
    tip: TIP,
    pageOrigin: harness.origin,
    ice: {
      mode: pub.mode || warmed.mode || null,
      label: warmed.label || null,
      source: warmed.source || null,
      count: kinds.total,
      kinds,
      redacted: redactIce(pub.iceServers)
    },
    direct,
    relay,
    hold_ms: HOLD_MS
  };
  fs.writeFileSync(path.join(OUT, "dual-media-proof.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 3);
}

main().catch((err) => {
  console.error(String(err && err.stack ? err.stack : err));
  process.exit(1);
});
