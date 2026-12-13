/**
 * Group call architecture evaluation — mesh ≤4 vs LiveKit Build free tier.
 * No external calls; numeric models + honest capacity statements only.
 */
"use strict";

const MESH_MAX = 4;

/** LiveKit Cloud Build free tier (docs, 2026): hard cap ~5000 WebRTC participant-minutes/month. */
const LIVEKIT_FREE = {
  vendor: "livekit_cloud_build",
  monthly_usd: 0,
  hard_cap_participant_minutes: 5000,
  secrets_required: [
    "LIVEKIT_URL",
    "LIVEKIT_API_KEY",
    "LIVEKIT_API_SECRET"
  ],
  owner_account_required: true,
  note:
    "Needs Owner-created cloud.livekit.io project. Not enabled without explicit secrets."
};

function meshLinkCount(n) {
  const participants = Math.max(2, Math.min(MESH_MAX, Number(n) || 2));
  return (participants * (participants - 1)) / 2;
}

function meshPeerConnectionsPerClient(n) {
  return Math.max(1, Math.min(MESH_MAX, Number(n) || 2) - 1);
}

/**
 * Rough uplink/downlink estimates (voice-primary, 40kbps/opus-ish per leg).
 * Video multiplies load — mesh video at 4 is usually impractical on phones.
 */
function estimateMeshBandwidthKbps(participants, modality) {
  const n = Math.max(2, Math.min(MESH_MAX, Number(participants) || 2));
  const perLeg = modality === "video" ? 600 : 40;
  const pcs = meshPeerConnectionsPerClient(n);
  return {
    participants: n,
    modality,
    per_pc_kbps: perLeg,
    uplink_kbps_approx: perLeg * pcs,
    downlink_kbps_approx: perLeg * pcs,
    total_mesh_links: meshLinkCount(n)
  };
}

/** Synthetic CPU score 0–100 (higher = heavier) for planning tests. */
function estimateMeshCpuScore(participants, modality) {
  const n = Math.max(2, Math.min(MESH_MAX, Number(participants) || 2));
  const base = modality === "video" ? 18 : 8;
  return Math.min(100, Math.round(base * meshPeerConnectionsPerClient(n)));
}

function compareOptions(participants, modality) {
  const n = Math.max(2, Math.min(MESH_MAX, Number(participants) || 2));
  const mesh = {
    architecture: "full_mesh_p2p",
    cost_usd_month: 0,
    max_participants_verified_target: MESH_MAX,
    bandwidth: estimateMeshBandwidthKbps(n, modality),
    cpu_score: estimateMeshCpuScore(n, modality),
    security_note:
      "DTLS-SRTP per hop; no SFU; signaling must be authenticated + rate-limited.",
    risks: [
      "NAT complexity at 3–4 without TURN",
      "CPU/battery on mobile for video mesh",
      "N·(N-1) signaling volume"
    ]
  };
  const livekit = {
    architecture: "sfu",
    cost_usd_month: LIVEKIT_FREE.monthly_usd,
    hard_cap_participant_minutes: LIVEKIT_FREE.hard_cap_participant_minutes,
    bandwidth: {
      participants: n,
      modality,
      uplink_kbps_approx: modality === "video" ? 800 : 50,
      downlink_kbps_approx: modality === "video" ? n * 400 : n * 35,
      note: "SFU fan-in/out — better for video groups but needs account + secrets."
    },
    secrets_required: LIVEKIT_FREE.secrets_required.slice(),
    enabled: false
  };
  let recommendation = "mesh_small_staging";
  let reason =
    "EUR/USD 0 without new account; fits ≤4 voice-first if measured stable on staging.";
  if (modality === "video" && n >= 3) {
    recommendation = "defer_video_mesh_owner_review";
    reason =
      "3–4 party video mesh often exceeds phone CPU; LiveKit free tier needs Owner account.";
  }
  return {
    compared_at: new Date().toISOString(),
    participants: n,
    modality,
    mesh,
    livekit,
    recommendation,
    reason,
    capacity_limit_statement:
      "Production: 1:1 only. Staging small mesh: max " +
      MESH_MAX +
      " participants voice-first after security+stability probes. No LiveKit until Owner supplies LIVEKIT_* secrets."
  };
}

module.exports = {
  MESH_MAX,
  LIVEKIT_FREE,
  meshLinkCount,
  meshPeerConnectionsPerClient,
  estimateMeshBandwidthKbps,
  estimateMeshCpuScore,
  compareOptions
};