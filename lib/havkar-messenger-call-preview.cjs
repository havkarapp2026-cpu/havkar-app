/**
 * Shared human call-preview strings for list / search / Web Push.
 * Mirrors havkar-messenger-rich.js formatCallPreview (keep in sync).
 * Never returns raw [havkar-call] JSON or call_id.
 */

const CALL_PREFIX = "[havkar-call]";

const CALL_PREVIEW_I18N = {
  fa: {
    voice: "صوتی",
    video: "تصویری",
    inbound: "ورودی",
    outbound: "خروجی",
    callPrefix: "تماس",
    missed: "تماس ازدست‌رفته",
    rejected: "تماس ردشده",
    cancelled: "تماس لغو شده",
    failed: "تماس ناموفق",
    ringing: "در حال زنگ",
    accepted: "در حال تماس",
    fallback: "تماس"
  },
  en: {
    voice: "voice",
    video: "video",
    inbound: "incoming",
    outbound: "outgoing",
    callPrefix: "Call",
    missed: "Missed call",
    rejected: "Rejected call",
    cancelled: "Cancelled call",
    failed: "Failed call",
    ringing: "Ringing",
    accepted: "In call",
    fallback: "Call"
  },
  it: {
    voice: "vocale",
    video: "video",
    inbound: "in arrivo",
    outbound: "in uscita",
    callPrefix: "Chiamata",
    missed: "Chiamata persa",
    rejected: "Chiamata rifiutata",
    cancelled: "Chiamata annullata",
    failed: "Chiamata non riuscita",
    ringing: "In squillo",
    accepted: "In chiamata",
    fallback: "Chiamata"
  }
};

function trim(v) {
  return String(v == null ? "" : v).trim();
}

function resolvePreviewLang(lang) {
  const raw = String(lang == null ? "fa" : lang).toLowerCase();
  if (raw.indexOf("it") === 0) return "it";
  if (raw.indexOf("en") === 0) return "en";
  return "fa";
}

function formatCallDuration(sec) {
  const n = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(n / 60);
  const s = n % 60;
  return m + ":" + String(s).padStart(2, "0");
}

function normalizeCallPreviewStatus(status) {
  const st = trim(status).toLowerCase();
  if (st === "answered" || st === "completed" || st === "complete") return "ended";
  if (st === "decline" || st === "declined") return "rejected";
  if (st === "cancel" || st === "canceled") return "cancelled";
  if (st === "miss" || st === "no_answer" || st === "no-answer") return "missed";
  if (st === "error") return "failed";
  return st || "ended";
}

function parseCall(text) {
  const raw = trim(text);
  if (raw.indexOf(CALL_PREFIX) !== 0) return null;
  try {
    const obj = JSON.parse(raw.slice(CALL_PREFIX.length));
    if (!obj || !obj.call_id) return null;
    return {
      call_id: trim(obj.call_id),
      modality: obj.modality === "video" ? "video" : "voice",
      direction: obj.direction === "in" ? "in" : "out",
      status: normalizeCallPreviewStatus(obj.status),
      duration_sec: Math.max(0, Math.floor(Number(obj.duration_sec) || 0)),
      media_live: Boolean(obj.media_live)
    };
  } catch (_e) {
    return null;
  }
}

function formatCallPreview(input, lang) {
  const code = resolvePreviewLang(lang);
  const pack = CALL_PREVIEW_I18N[code] || CALL_PREVIEW_I18N.fa;
  let call = null;
  if (input && typeof input === "object" && input.call_id) {
    call = {
      call_id: trim(input.call_id),
      modality: input.modality === "video" ? "video" : "voice",
      direction: input.direction === "in" ? "in" : "out",
      status: normalizeCallPreviewStatus(input.status),
      duration_sec: Math.max(0, Math.floor(Number(input.duration_sec) || 0)),
      media_live: Boolean(input.media_live)
    };
  } else {
    call = parseCall(input);
  }
  if (!call) {
    if (typeof input === "string" && trim(input).indexOf(CALL_PREFIX) === 0) {
      return pack.fallback;
    }
    return null;
  }
  const status = normalizeCallPreviewStatus(call.status);
  const mod = call.modality === "video" ? pack.video : pack.voice;
  const dir = call.direction === "in" ? pack.inbound : pack.outbound;
  let base;
  if (status === "missed") {
    base = pack.missed;
  } else if (status === "rejected") {
    base = pack.rejected;
  } else if (status === "cancelled") {
    base = pack.cancelled;
  } else if (status === "failed") {
    base = pack.failed;
  } else if (status === "ringing") {
    base = pack.callPrefix + " " + mod + " " + dir + " · " + pack.ringing;
  } else if (status === "accepted" || status === "media_live") {
    base = pack.callPrefix + " " + mod + " " + dir + " · " + pack.accepted;
  } else {
    base = pack.callPrefix + " " + mod + " " + dir;
  }
  if (status === "ended" && call.media_live && call.duration_sec > 0) {
    base += " · " + formatCallDuration(call.duration_sec);
  }
  return base;
}

function isCallPayload(text) {
  return trim(text).indexOf(CALL_PREFIX) === 0;
}

module.exports = {
  CALL_PREFIX,
  parseCall,
  formatCallPreview,
  formatCallDuration,
  resolvePreviewLang,
  isCallPayload
};
