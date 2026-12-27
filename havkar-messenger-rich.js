/**
 * HAVKAR Messenger rich payloads: location cards, media links, soft-delete markers.
 * Encoded inside messages.message_text (no fake coordinates / routes).
 */
(function (global) {
  "use strict";

  var LOC_PREFIX = "[havkar-location]";
  var MEDIA_PREFIX = "[havkar-media]";
  var DELETED_MARKER = "[havkar-deleted]";
  var LIVE_PREFIX = "[havkar-live-location]";
  var CALL_PREFIX = "[havkar-call]";

  function trim(v) {
    return String(v == null ? "" : v).trim();
  }

  function isFiniteNumber(n) {
    return typeof n === "number" && Number.isFinite(n);
  }

  function encodeLocation(item) {
    var lat = Number(item && item.lat);
    var lng = Number(item && item.lng);
    if (!isFiniteNumber(lat) || !isFiniteNumber(lng)) {
      throw new Error("Invalid coordinates");
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new Error("Coordinates out of range");
    }
    var payload = {
      v: 1,
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      name: trim(item.name).slice(0, 120),
      address: trim(item.address).slice(0, 200),
      note: trim(item.note).slice(0, 280),
      live: false
    };
    return LOC_PREFIX + JSON.stringify(payload);
  }

  function encodeLiveLocation(item) {
    var base = encodeLocation(item).slice(LOC_PREFIX.length);
    var obj = JSON.parse(base);
    obj.live = true;
    obj.expiresAt = item.expiresAt || null;
    obj.sessionId = trim(item.sessionId).slice(0, 64);
    return LIVE_PREFIX + JSON.stringify(obj);
  }

  function parseLocation(text) {
    var raw = trim(text);
    var live = false;
    var json = null;
    if (raw.indexOf(LIVE_PREFIX) === 0) {
      live = true;
      json = raw.slice(LIVE_PREFIX.length);
    } else if (raw.indexOf(LOC_PREFIX) === 0) {
      json = raw.slice(LOC_PREFIX.length);
    } else {
      return null;
    }
    try {
      var obj = JSON.parse(json);
      if (!obj || !isFiniteNumber(Number(obj.lat)) || !isFiniteNumber(Number(obj.lng))) {
        return null;
      }
      return {
        lat: Number(obj.lat),
        lng: Number(obj.lng),
        name: trim(obj.name),
        address: trim(obj.address),
        note: trim(obj.note),
        live: live || !!obj.live,
        expiresAt: obj.expiresAt || null,
        sessionId: trim(obj.sessionId)
      };
    } catch (_e) {
      return null;
    }
  }

  function encodeMedia(item) {
    var url = trim(item && item.url);
    var path = trim(item && item.path);
    var kind = trim(item && item.kind) || "file";
    var bucket = trim(item && item.bucket) || "marketplace-media";
    if (!url && !path) throw new Error("Missing media url or path");
    if (url) {
      // Only allow HAVKAR storage or data:image small previews already hosted.
      var ok =
        /^https:\/\/[a-z0-9.-]+\.supabase\.co\/storage\//i.test(url) ||
        /^https:\/\/havkar\.online\//i.test(url) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app\//i.test(url);
      if (!ok) throw new Error("Media URL not allowed");
    }
    if (path) {
      if (path.indexOf("..") >= 0 || path.charAt(0) === "/") {
        throw new Error("Media path not allowed");
      }
    }
    var payload = {
      v: path ? 2 : 1,
      kind: kind.slice(0, 24),
      name: trim(item.name).slice(0, 160),
      mime: trim(item.mime).slice(0, 80)
    };
    if (path) {
      payload.path = path.slice(0, 400);
      payload.bucket = bucket.slice(0, 64);
    }
    if (url) {
      // Short-lived bootstrap URL optional; path is source of truth for refresh.
      payload.url = url.slice(0, 2400);
    }
    return MEDIA_PREFIX + JSON.stringify(payload);
  }

  function parseMedia(text) {
    var raw = trim(text);
    if (raw.indexOf(MEDIA_PREFIX) !== 0) return null;
    try {
      var obj = JSON.parse(raw.slice(MEDIA_PREFIX.length));
      if (!obj) return null;
      if (!obj.url && !obj.path) return null;
      return obj;
    } catch (_e) {
      return null;
    }
  }

  /** Optional async resolver(path, bucket) → signedUrl for members. */
  var signedUrlResolver = null;
  function setSignedUrlResolver(fn) {
    signedUrlResolver = typeof fn === "function" ? fn : null;
  }

  function applyMediaSrc(el, url) {
    if (!el || !url) return;
    if ("src" in el) el.src = url;
    if (el.tagName === "A") el.href = url;
  }

  function pathFromSignedUrl(url) {
    var s = String(url || "");
    var m = s.match(/\/object\/(?:sign|authenticated)\/[^/]+\/([^?]+)/i);
    if (m && m[1]) {
      try {
        return decodeURIComponent(m[1]);
      } catch (_e) {
        return m[1];
      }
    }
    return "";
  }

  function mediaStoragePath(media) {
    if (!media) return "";
    if (media.path) return String(media.path);
    return pathFromSignedUrl(media.url);
  }

  function bindRefreshableMedia(el, media) {
    if (!el || !media) return;
    var path = mediaStoragePath(media);
    var bucket = media.bucket || "marketplace-media";
    function applyFresh() {
      if (!path || !signedUrlResolver) return Promise.resolve(null);
      return Promise.resolve()
        .then(function () {
          return signedUrlResolver(path, bucket);
        })
        .then(function (fresh) {
          if (fresh) applyMediaSrc(el, fresh);
          return fresh || null;
        });
    }
    var initial = media.url || "";
    if (initial) applyMediaSrc(el, initial);
    applyFresh().catch(function () {});
    if (el.tagName === "A") {
      el.addEventListener("click", function (ev) {
        ev.preventDefault();
        applyFresh()
          .then(function (fresh) {
            var url = fresh || el.getAttribute("href") || "";
            if (!url) throw new Error("missing");
            window.open(url, "_blank", "noopener,noreferrer");
          })
          .catch(function () {
            var fail = document.createElement("div");
            fail.className = "havkar-media-fail";
            fail.textContent =
              (global.hmUiText && hmUiText("mediaOpenFailed", "This file could not be opened.")) ||
              "This file could not be opened.";
            if (el.parentNode) el.parentNode.appendChild(fail);
          });
      });
    }
    el.addEventListener("error", function onMediaErr() {
      applyFresh()
        .then(function (fresh) {
          if (fresh) return;
          var fail = document.createElement("div");
          fail.className = "havkar-media-fail";
          fail.style.fontWeight = "700";
          fail.style.fontSize = ".82rem";
          fail.textContent =
            (global.hmUiText && hmUiText("mediaOpenFailed", "This file could not be opened.")) ||
            "This file could not be opened.";
          if (el.parentNode) el.replaceWith(fail);
        })
        .catch(function () {
          var fail = document.createElement("div");
          fail.className = "havkar-media-fail";
          fail.textContent =
            (global.hmUiText && hmUiText("mediaOpenFailed", "This file could not be opened.")) ||
            "This file could not be opened.";
          if (el.parentNode) el.replaceWith(fail);
        });
    });
  }

  function isDeleted(text) {
    return trim(text) === DELETED_MARKER;
  }

  function encodeCall(item) {
    var callId = trim(item && item.call_id);
    var modality = trim(item && item.modality) === "video" ? "video" : "voice";
    var status = trim(item && item.status) || "ended";
    var allowed = {
      ended: 1,
      rejected: 1,
      failed: 1,
      cancelled: 1,
      missed: 1
    };
    if (!callId) throw new Error("call_id_required");
    if (!allowed[status]) status = "ended";
    var mediaLive = Boolean(item && item.media_live);
    // Talk duration only when media actually went live; otherwise 0 (ring time ≠ talk).
    var durationSec =
      status === "ended" && mediaLive
        ? Math.max(0, Math.floor(Number(item && item.duration_sec) || 0))
        : 0;
    return (
      CALL_PREFIX +
      JSON.stringify({
        v: 1,
        call_id: callId.slice(0, 64),
        modality: modality,
        direction: trim(item.direction) === "in" ? "in" : "out",
        status: status,
        duration_sec: durationSec,
        media_live: mediaLive,
        started_at: trim(item.started_at).slice(0, 40),
        ended_at: trim(item.ended_at).slice(0, 40),
        peer_name: trim(item.peer_name).slice(0, 80),
        caller_id: trim(item.caller_id).slice(0, 64),
        callee_id: trim(item.callee_id).slice(0, 64)
      })
    );
  }

  /** Viewer-relative direction. New rows use caller_id. Old rows store the poster's own direction.
   * Single-poster cards: sender is always the caller → viewer===sender means outgoing. */
  function directionForViewer(call, viewerId, senderId) {
    var viewer = trim(viewerId);
    var caller = trim(call && call.caller_id);
    var callee = trim(call && call.callee_id);
    var sender = trim(senderId);
    if (viewer && caller) return viewer === caller ? "out" : "in";
    if (viewer && callee) return viewer === callee ? "in" : "out";
    /* New durable cards are posted only by the caller. */
    if (viewer && sender) return viewer === sender ? "out" : "in";
    var stored = call && call.direction === "in" ? "in" : "out";
    return stored;
  }

  function parseCall(text) {
    var raw = trim(text);
    if (raw.indexOf(CALL_PREFIX) !== 0) return null;
    try {
      var obj = JSON.parse(raw.slice(CALL_PREFIX.length));
      if (!obj || !obj.call_id) return null;
      return {
        call_id: trim(obj.call_id),
        modality: obj.modality === "video" ? "video" : "voice",
        direction: obj.direction === "in" ? "in" : "out",
        status: trim(obj.status) || "ended",
        duration_sec: Math.max(0, Math.floor(Number(obj.duration_sec) || 0)),
        media_live: Boolean(obj.media_live),
        started_at: trim(obj.started_at),
        ended_at: trim(obj.ended_at),
        peer_name: trim(obj.peer_name),
        caller_id: trim(obj.caller_id),
        callee_id: trim(obj.callee_id)
      };
    } catch (_e) {
      return null;
    }
  }

  function formatCallDuration(sec) {
    var n = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(n / 60);
    var s = n % 60;
    return m + ":" + String(s).padStart(2, "0");
  }

  function resolvePreviewLang(lang) {
    var raw = String(lang == null ? "" : lang).toLowerCase();
    if (!raw) {
      try {
        raw = String(
          (typeof localStorage !== "undefined" &&
            (localStorage.getItem("havkar_language") ||
              localStorage.getItem("selectedLanguage") ||
              localStorage.getItem("language"))) ||
            (typeof document !== "undefined" && document.documentElement && document.documentElement.lang) ||
            "fa"
        ).toLowerCase();
      } catch (_e) {
        raw = "fa";
      }
    }
    if (raw.indexOf("it") === 0) return "it";
    if (raw.indexOf("en") === 0) return "en";
    if (raw.indexOf("ckb") === 0) return "ckb";
    if (raw.indexOf("kmr") === 0 || raw === "ku") return "kmr";
    if (raw.indexOf("sv") === 0) return "sv";
    return "fa";
  }

  var CALL_PREVIEW_I18N = {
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
      answered: "پاسخ‌داده‌شده",
      fallback: "تماس",
      details: "جزئیات"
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
      answered: "Answered",
      fallback: "Call",
      details: "Details"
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
      answered: "Risposta",
      fallback: "Chiamata",
      details: "Dettagli"
    },
    ckb: {
      voice: "دەنگ",
      video: "ڤیدیۆ",
      inbound: "هاتوو",
      outbound: "چوو",
      callPrefix: "پەیوەندی",
      missed: "پەیوەندی لەدەستچوو",
      rejected: "پەیوەندی ڕەتکرایەوە",
      cancelled: "پەیوەندی هەڵوەشێنرایەوە",
      failed: "پەیوەندی سەرکەوتوو نەبوو",
      ringing: "لە زەنگدان",
      accepted: "لە پەیوەندیدا",
      answered: "وەڵامدراو",
      fallback: "پەیوەندی",
      details: "وردەکاری"
    },
    kmr: {
      voice: "deng",
      video: "video",
      inbound: "hatin",
      outbound: "derketî",
      callPrefix: "Bang",
      missed: "Bang windabû",
      rejected: "Bang red kirin",
      cancelled: "Bang betal kirin",
      failed: "Bang bi ser neket",
      ringing: "Di zengilê de",
      accepted: "Di bangê de",
      answered: "Bersiv dayî",
      fallback: "Bang",
      details: "Hûragahî"
    },
    sv: {
      voice: "röst",
      video: "video",
      inbound: "inkommande",
      outbound: "utgående",
      callPrefix: "Samtal",
      missed: "Missat samtal",
      rejected: "Avvisat samtal",
      cancelled: "Avbrutet samtal",
      failed: "Misslyckat samtal",
      ringing: "Ringer",
      accepted: "I samtal",
      answered: "Besvarat",
      fallback: "Samtal",
      details: "Detaljer"
    }
  };

  function normalizeCallPreviewStatus(status) {
    var st = trim(status).toLowerCase();
    if (st === "answered" || st === "completed" || st === "complete") return "ended";
    if (st === "decline" || st === "declined") return "rejected";
    if (st === "cancel" || st === "canceled") return "cancelled";
    if (st === "miss" || st === "no_answer" || st === "no-answer") return "missed";
    if (st === "error") return "failed";
    return st || "ended";
  }

  /**
   * Human list/search/notification preview for call payloads.
   * Never returns raw [havkar-call] JSON / call_id.
   */
  function formatCallPreview(input, lang) {
    var code = resolvePreviewLang(lang);
    var pack = CALL_PREVIEW_I18N[code] || CALL_PREVIEW_I18N.fa;
    var call =
      input && typeof input === "object" && input.call_id
        ? {
            call_id: trim(input.call_id),
            modality: input.modality === "video" ? "video" : "voice",
            direction: input.direction === "in" ? "in" : "out",
            status: normalizeCallPreviewStatus(input.status),
            duration_sec: Math.max(0, Math.floor(Number(input.duration_sec) || 0)),
            media_live: Boolean(input.media_live)
          }
        : parseCall(input);
    if (!call) {
      if (typeof input === "string" && trim(input).indexOf(CALL_PREFIX) === 0) {
        return pack.fallback;
      }
      return null;
    }
    var status = normalizeCallPreviewStatus(call.status);
    var mod = call.modality === "video" ? pack.video : pack.voice;
    var dir = call.direction === "in" ? pack.inbound : pack.outbound;
    var base;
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
      // ended / answered — Owner examples: تماس صوتی ورودی / تماس تصویری خروجی
      base = pack.callPrefix + " " + mod + " " + dir;
    }
    if (
      status === "ended" &&
      call.media_live &&
      call.duration_sec > 0
    ) {
      base += " · " + formatCallDuration(call.duration_sec);
    }
    return base;
  }

  function buildCallCard(call) {
    ensureStyles();
    var card = document.createElement("div");
    card.className = "havkar-call-card havkar-call-card-compact havkar-call-row";
    card.setAttribute("data-modality", call.modality);
    var status = normalizeCallPreviewStatus(call.status);
    card.setAttribute("data-status", status);
    card.setAttribute("data-direction", call.direction);
    var icon = document.createElement("div");
    icon.className = "havkar-call-card-icon";
    icon.setAttribute("aria-hidden", "true");
    // Compact professional glyph — not emoji letter-cards; not a read-receipt ring.
    icon.textContent =
      call.modality === "video"
        ? call.direction === "in"
          ? "↙"
          : "↗"
        : call.direction === "in"
          ? "↓"
          : "↑";
    var body = document.createElement("div");
    body.className = "havkar-call-card-body";
    var title = document.createElement("strong");
    var previewLang = resolvePreviewLang();
    var pack = CALL_PREVIEW_I18N[previewLang] || CALL_PREVIEW_I18N.fa;
    // Title = modality + direction only; status lives in the badge (no duplicate).
    var mod = call.modality === "video" ? pack.video : pack.voice;
    var dir = call.direction === "in" ? pack.inbound : pack.outbound;
    title.textContent = pack.callPrefix + " " + mod + " " + dir;
    var meta = document.createElement("div");
    meta.className = "havkar-call-card-meta";
    var when = call.ended_at || call.started_at || "";
    var whenShort = "";
    try {
      var ts = when ? Date.parse(String(when)) : NaN;
      if (Number.isFinite(ts)) {
        var loc =
          previewLang === "it" ? "it-IT" : previewLang === "en" ? "en-GB" : "fa-IR";
        var d = new Date(ts);
        whenShort =
          d.toLocaleDateString(loc, { month: "short", day: "numeric" }) +
          " · " +
          d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
      }
    } catch (_tz) {
      whenShort = when ? String(when).replace("T", " ").slice(0, 16) : "";
    }
    var unknownWhen =
      previewLang === "en"
        ? "Unknown time"
        : previewLang === "it"
          ? "Ora sconosciuta"
          : "زمان نامشخص";
    var dur =
      call.media_live && status === "ended" && call.duration_sec > 0
        ? formatCallDuration(call.duration_sec)
        : "";
    // Single datetime here — bubble .message-time is hidden for call-history rows.
    meta.textContent =
      (whenShort || unknownWhen) + (dur ? " · " + dur : "");
    var statusLine = document.createElement("div");
    statusLine.className = "havkar-call-card-status";
    statusLine.setAttribute("data-status", status);
    var statusLabel =
      status === "missed"
        ? pack.missed
        : status === "rejected"
          ? pack.rejected
          : status === "cancelled"
            ? pack.cancelled
            : status === "failed"
              ? pack.failed
              : status === "ringing"
                ? pack.ringing
                : status === "accepted" || status === "media_live"
                  ? pack.accepted
                  : status === "ended"
                    ? previewLang === "en"
                      ? "Completed"
                      : previewLang === "it"
                        ? "Completata"
                        : "پایان‌یافته"
                    : String(status || "");
    statusLine.textContent = statusLabel;
    var back = document.createElement("button");
    back.type = "button";
    back.className = "havkar-call-back";
    back.textContent =
      previewLang === "it" ? "Richiama" : previewLang === "en" ? "Call back" : "تماس مجدد";
    back.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        document.dispatchEvent(
          new CustomEvent("havkar-call-back", {
            detail: {
              modality: call.modality,
              caller_id: call.caller_id || "",
              callee_id: call.callee_id || ""
            }
          })
        );
      } catch (_cb) {}
    });
    // UUID / tech ids only inside details — never in the chat list row text.
    var details = document.createElement("details");
    details.className = "havkar-call-card-details";
    var sum = document.createElement("summary");
    sum.textContent = pack.details;
    var idLine = document.createElement("div");
    idLine.className = "havkar-call-card-id";
    var idFull = String(call.call_id || "");
    var idLabel = document.createElement("span");
    idLabel.textContent =
      (previewLang === "en" ? "ID: " : previewLang === "it" ? "ID: " : "شناسه: ") +
      idFull;
    idLabel.style.wordBreak = "break-all";
    var copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "havkar-call-id-copy";
    var copyLabel =
      previewLang === "en" ? "Copy" : previewLang === "it" ? "Copia" : "کپی";
    var copiedLabel =
      previewLang === "en"
        ? "Copied"
        : previewLang === "it"
          ? "Copiato"
          : "کپی شد";
    copyBtn.textContent = copyLabel;
    copyBtn.setAttribute(
      "aria-label",
      previewLang === "en"
        ? "Copy call ID"
        : previewLang === "it"
          ? "Copia ID chiamata"
          : "کپی شناسه تماس"
    );
    copyBtn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var done = function () {
        copyBtn.textContent = copiedLabel;
        setTimeout(function () {
          copyBtn.textContent = copyLabel;
        }, 1200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(idFull).then(done).catch(function () {
          try {
            var ta = document.createElement("textarea");
            ta.value = idFull;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
            done();
          } catch (_e) {}
        });
      }
    });
    idLine.appendChild(idLabel);
    idLine.appendChild(copyBtn);
    details.appendChild(sum);
    details.appendChild(idLine);
    body.appendChild(title);
    body.appendChild(meta);
    body.appendChild(statusLine);
    body.appendChild(back);
    body.appendChild(details);
    card.appendChild(icon);
    card.appendChild(body);
    return card;
  }

  function osmEmbedUrl(lat, lng) {
    var d = 0.01;
    return (
      "https://www.openstreetmap.org/export/embed.html?bbox=" +
      encodeURIComponent(
        lng - d + "%2C" + (lat - d) + "%2C" + (lng + d) + "%2C" + (lat + d)
      ).replace(/%252C/g, "%2C") +
      "&layer=mapnik&marker=" +
      encodeURIComponent(lat + "%2C" + lng).replace(/%252C/g, "%2C")
    );
  }

  function directionsUrl(lat, lng, mode) {
    // OpenStreetMap directions (no invented ETA). Mode hint only.
    var m = mode === "foot" || mode === "bike" || mode === "car" ? mode : "car";
    return (
      "https://www.openstreetmap.org/directions?engine=fossgis_osrm_" +
      (m === "foot" ? "foot" : m === "bike" ? "bike" : "car") +
      "&route=%3B" +
      encodeURIComponent(lat + "," + lng)
    );
  }

  function ensureStyles() {
    if (document.getElementById("havkar-messenger-rich-css")) return;
    var style = document.createElement("style");
    style.id = "havkar-messenger-rich-css";
    style.textContent =
      ".havkar-loc-card{border:1px solid #cfe0d3;border-radius:14px;overflow:hidden;background:#f7fbf7;max-width:min(100%,320px)}" +
      ".havkar-loc-card iframe{display:block;width:100%;height:140px;border:0;background:#e8f5e9}" +
      ".havkar-loc-card .meta{padding:10px 12px}" +
      ".havkar-loc-card strong{display:block;color:#1b5e20;font-size:.92rem}" +
      ".havkar-loc-card span{display:block;color:#456;font-size:.8rem;margin-top:2px;line-height:1.35}" +
      ".havkar-loc-card .actions{display:flex;flex-wrap:wrap;gap:6px;padding:0 12px 12px}" +
      ".havkar-loc-card .actions a,.havkar-loc-card .actions button{min-height:36px;border-radius:10px;border:1px solid #2e7d32;background:#fff;color:#1b5e20;font-weight:700;padding:0 10px;text-decoration:none;font-size:.78rem;cursor:pointer}" +
      ".havkar-media-card{border:1px solid #cfe0d3;border-radius:14px;padding:4px;background:#f7fbf7;width:fit-content;max-width:min(100%,280px)}" +
      ".havkar-media-card img,.havkar-media-card video{max-width:100%;border-radius:10px;display:block}" +
      ".havkar-media-card img{width:auto;max-width:100%;height:auto;max-height:360px;min-height:0;object-fit:contain;background:transparent}" +
      ".havkar-media-card img:not([src]),.havkar-media-card img[src='']{min-height:80px;background:#eef5ef}" +
      ".havkar-media-card a{display:block;margin-top:6px;padding:7px 8px;border-radius:8px;background:#0f3d24;color:#fff;font-weight:800;text-align:center;text-decoration:none}" +
      ".havkar-deleted-msg{font-style:italic;color:#789;opacity:.85}" +
      ".havkar-attach-tray{display:flex;flex-wrap:wrap;gap:8px;padding:8px 10px;background:#f3faf4;border-top:1px solid #d7e6db}" +
      ".havkar-attach-tray button{min-height:40px;border-radius:10px;border:1px solid #cfe0d3;background:#fff;color:#1b5e20;font-weight:700;padding:0 12px;cursor:pointer}" +
      ".havkar-call-blocked{padding:14px;border-radius:14px;background:#fff8e1;border:1px solid #ffe082;color:#e65100;line-height:1.45;font-size:.9rem}" +
      ".havkar-live-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;background:#e8f5e9;border-top:1px solid #c8e6c9;color:#1b5e20;font-weight:700;font-size:.82rem}" +
      ".havkar-live-bar[hidden]{display:none!important}" +
      ".havkar-live-bar button{min-height:36px;border:0;border-radius:10px;background:#c62828;color:#fff;font-weight:800;padding:0 12px;cursor:pointer}" +
      ".havkar-loc-card.is-expired{opacity:.72;filter:grayscale(.15)}" +
      ".havkar-call-card,.havkar-call-row{display:flex;gap:8px;align-items:flex-start;border:0;border-bottom:1px solid rgba(46,125,50,.28);border-radius:0;padding:6px 2px;background:transparent;max-width:min(100%,300px);min-height:0;box-shadow:none}" +
      ".havkar-call-card-compact{min-height:0}" +
      ".havkar-call-card[data-modality=video]{background:transparent;border-color:rgba(46,125,50,.28)}" +
      ".havkar-call-card-icon{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(46,229,77,.2);color:#0d3b1e;font-size:.82rem;font-weight:800;flex:0 0 auto}" +
      ".havkar-call-card[data-status=failed] .havkar-call-card-icon,.havkar-call-card[data-status=missed] .havkar-call-card-icon,.havkar-call-card[data-status=rejected] .havkar-call-card-icon{background:rgba(198,40,40,.14);color:#b71c1c}" +
      ".havkar-call-card[data-status=cancelled] .havkar-call-card-icon{background:rgba(84,110,122,.16);color:#37474f}" +
      ".havkar-call-card-body{flex:1;min-width:0}" +
      ".havkar-call-card-body strong{display:block;font-size:.84rem;color:#0a2f18;line-height:1.25;font-weight:800}" +
      ".havkar-call-card-meta{margin-top:2px;font-size:.72rem;color:#1b4332;line-height:1.25;font-weight:650}" +
      ".havkar-call-back{display:inline-block;margin:4px 0 0 6px;border:1px solid #1b5e20;background:#e8f5e9;color:#0d3b1e;border-radius:999px;padding:2px 8px;font-size:.66rem;font-weight:800;cursor:pointer}" +
      "html[data-hm-theme=dark] .havkar-call-back,body[data-hm-theme=dark] .havkar-call-back{background:#14321c;color:#e8f5e9;border-color:#2ee54d}" +
      ".havkar-call-card-status{display:inline-block;margin-top:3px;padding:1px 8px;border-radius:999px;font-size:.66rem;font-weight:800;letter-spacing:.01em;background:rgba(46,125,50,.16);color:#0d3b1e}" +
      ".havkar-call-card-status[data-status=failed],.havkar-call-card-status[data-status=missed],.havkar-call-card-status[data-status=rejected]{background:rgba(198,40,40,.14);color:#b71c1c}" +
      ".havkar-call-card-status[data-status=cancelled]{background:rgba(84,110,122,.16);color:#37474f}" +
      ".havkar-call-card-status[data-status=ended]{background:rgba(46,125,50,.18);color:#0d3b1e}" +
      ".havkar-call-card-details{margin-top:2px}" +
      ".havkar-call-card-details>summary{cursor:pointer;font-size:.64rem;color:#1b5e20;font-weight:700;list-style:none}" +
      ".havkar-call-card-details>summary::-webkit-details-marker{display:none}" +
      ".havkar-call-card-id{margin-top:4px;font-size:.62rem;color:#455a64;font-family:ui-monospace,monospace;display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}" +
      ".havkar-call-id-copy{border:1px solid #2e7d32;background:#e8f5e9;color:#1b5e20;border-radius:8px;padding:2px 8px;font-size:.68rem;cursor:pointer}" +
      "html[data-hm-theme=dark] .havkar-call-card-body strong,body[data-hm-theme=dark] .havkar-call-card-body strong,.message-row .havkar-call-card-body strong{color:#e8f5e9}" +
      "html[data-hm-theme=dark] .havkar-call-card-meta,body[data-hm-theme=dark] .havkar-call-card-meta{color:#b9f6ca}" +
      "html[data-hm-theme=dark] .havkar-call-card-icon,body[data-hm-theme=dark] .havkar-call-card-icon{color:#e8f5e9;background:rgba(46,229,77,.22)}" +
      "html[data-hm-theme=dark] .havkar-call-card-status,body[data-hm-theme=dark] .havkar-call-card-status{background:rgba(46,125,50,.28);color:#e8f5e9}" +
      "html[data-hm-theme=dark] .havkar-call-id-copy,body[data-hm-theme=dark] .havkar-call-id-copy{background:#14321c;color:#c8e6c9;border-color:#2ee54d}" +
      "html[data-hm-theme=light] .havkar-call-card-body strong,body[data-hm-theme=light] .havkar-call-card-body strong{color:#0a2f18}" +
      "html[data-hm-theme=light] .havkar-call-card-meta,body[data-hm-theme=light] .havkar-call-card-meta{color:#1b4332}" +
      "html[data-hm-theme=light] .message-row .havkar-call-card-body strong,body[data-hm-theme=light] .message-row .havkar-call-card-body strong{color:#0a2f18}" +
      ".message-row[data-call-history='1'] .message-time,.message-row .bubble[data-call-history='1'] .message-time{display:none!important}" +
      ".havkar-voice-note{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:14px;background:#e8f5e9;max-width:min(100%,240px)}" +
      ".havkar-voice-note audio{width:160px;height:32px}" +
      ".havkar-voice-note-label{font-size:.75rem;font-weight:700;color:#1b5e20;white-space:nowrap}";
    document.head.appendChild(style);
  }

  function buildLocationCard(loc) {
    ensureStyles();
    var card = document.createElement("div");
    card.className = "havkar-loc-card";
    var iframe = document.createElement("iframe");
    iframe.title = "Map preview";
    iframe.loading = "lazy";
    iframe.referrerPolicy = "no-referrer";
    iframe.src = osmEmbedUrl(loc.lat, loc.lng);
    card.appendChild(iframe);
    var meta = document.createElement("div");
    meta.className = "meta";
    var title = document.createElement("strong");
    title.textContent = loc.name || (loc.live ? "Live location" : "Shared location");
    meta.appendChild(title);
    if (loc.address) {
      var addr = document.createElement("span");
      addr.textContent = loc.address;
      meta.appendChild(addr);
    }
    var coords = document.createElement("span");
    coords.textContent = loc.lat.toFixed(5) + ", " + loc.lng.toFixed(5);
    meta.appendChild(coords);
    if (loc.note) {
      var note = document.createElement("span");
      note.textContent = loc.note;
      meta.appendChild(note);
    }
    if (loc.live && loc.expiresAt) {
      var exp = document.createElement("span");
      var expired =
        Date.parse(String(loc.expiresAt)) &&
        Date.parse(String(loc.expiresAt)) < Date.now();
      exp.textContent = expired
        ? "Live sharing ended · expired " + String(loc.expiresAt)
        : "Live until " + String(loc.expiresAt);
      meta.appendChild(exp);
      if (expired) {
        card.classList.add("is-expired");
      }
    }
    card.appendChild(meta);
    var actions = document.createElement("div");
    actions.className = "actions";
    function addLink(label, href) {
      var a = document.createElement("a");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = label;
      actions.appendChild(a);
    }
    addLink("Open map", "https://www.openstreetmap.org/?mlat=" + loc.lat + "&mlon=" + loc.lng + "#map=16/" + loc.lat + "/" + loc.lng);
    addLink("Walk", directionsUrl(loc.lat, loc.lng, "foot"));
    addLink("Drive", directionsUrl(loc.lat, loc.lng, "car"));
    addLink("Bike", directionsUrl(loc.lat, loc.lng, "bike"));
    card.appendChild(actions);
    return card;
  }

  function renderIntoMessageText(textEl, messageText) {
    if (!textEl) return false;
    ensureStyles();
    if (isDeleted(messageText)) {
      textEl.textContent = "";
      var d = document.createElement("span");
      d.className = "havkar-deleted-msg";
      d.textContent = "This message was deleted.";
      textEl.appendChild(d);
      return true;
    }
    var loc = parseLocation(messageText);
    if (loc) {
      textEl.textContent = "";
      textEl.appendChild(buildLocationCard(loc));
      return true;
    }
    var call = parseCall(messageText);
    if (call) {
      textEl.textContent = "";
      textEl.appendChild(buildCallCard(call));
      return true;
    }
    var media = parseMedia(messageText);
    if (media) {
      textEl.textContent = "";
      var card = document.createElement("div");
      card.className = "havkar-media-card";
      var kind = String(media.kind || "file").toLowerCase();
      var mime = String(media.mime || "").toLowerCase();
      var isPdf =
        kind === "pdf" ||
        mime === "application/pdf" ||
        /\.pdf(?:$|\?)/i.test(String(media.name || "")) ||
        /\.pdf(?:$|\?)/i.test(String(media.url || "")) ||
        /\.pdf(?:$|\?)/i.test(String(media.path || ""));
      var isGifLoop =
        kind === "gif" ||
        kind === "sticker" ||
        mime === "image/gif" ||
        mime === "image/webp" ||
        mime === "image/svg+xml" ||
        /\.(gif|webp|svg)(?:$|\?)/i.test(String(media.name || "")) ||
        /\.(gif|webp|svg)(?:$|\?)/i.test(String(media.url || ""));
      var isLoopVideo =
        (kind === "gif" || kind === "sticker") &&
        (/^video\//.test(mime) || /\.(mp4|webm)(?:$|\?)/i.test(String(media.name || "")));
      if (isPdf) {
        var pdfLabelEarly = document.createElement("div");
        pdfLabelEarly.style.fontWeight = "800";
        pdfLabelEarly.style.color = "#1b5e20";
        pdfLabelEarly.style.marginBottom = "6px";
        pdfLabelEarly.textContent =
          (global.hmUiText && hmUiText("previewPdf", "PDF")) || "PDF";
        card.appendChild(pdfLabelEarly);
        var pdfNameEarly = document.createElement("div");
        pdfNameEarly.style.fontSize = ".86rem";
        pdfNameEarly.textContent = media.name || "PDF";
        card.appendChild(pdfNameEarly);
      } else if (isLoopVideo) {
        var loopVid = document.createElement("video");
        loopVid.autoplay = true;
        loopVid.loop = true;
        loopVid.muted = true;
        loopVid.playsInline = true;
        loopVid.controls = true;
        loopVid.setAttribute("data-hm-gif-loop", "1");
        bindRefreshableMedia(loopVid, media);
        card.appendChild(loopVid);
      } else if (kind === "image" || isGifLoop || /^image\//.test(mime)) {
        var img = document.createElement("img");
        img.alt = media.name || (isGifLoop ? "GIF" : "عکس");
        img.loading = "lazy";
        img.decoding = "async";
        img.style.cursor = "zoom-in";
        img.setAttribute("data-hm-openable", "1");
        if (isGifLoop) img.setAttribute("data-hm-gif", "1");
        bindRefreshableMedia(img, media);
        card.appendChild(img);
      } else if (kind === "video" || /^video\//.test(mime)) {
        var vid = document.createElement("video");
        vid.controls = true;
        vid.playsInline = true;
        bindRefreshableMedia(vid, media);
        card.appendChild(vid);
      } else if (kind === "audio" || /^audio\//.test(mime)) {
        // Compact voice-note bubble — never show technical filenames.
        card.className = "havkar-media-card havkar-voice-note";
        var vLabel = document.createElement("span");
        vLabel.className = "havkar-voice-note-label";
        vLabel.textContent = "پیام صوتی";
        var aud = document.createElement("audio");
        aud.controls = true;
        aud.preload = "metadata";
        bindRefreshableMedia(aud, media);
        card.appendChild(vLabel);
        card.appendChild(aud);
      }
      if (!(kind === "audio" || /^audio\//.test(mime))) {
        var link = document.createElement("a");
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        bindRefreshableMedia(link, media);
        link.textContent =
          isPdf
            ? ((global.hmUiText && hmUiText("openPdf", "Open PDF")) || "Open PDF")
            : kind === "image" || isGifLoop || /^image\//.test(mime)
              ? ((global.hmUiText && hmUiText("openPhoto", "Open photo")) || "Open photo")
              : kind === "video"
                ? ((global.hmUiText && hmUiText("openFile", "Open file")) || "Open file")
                : media.name && !/\.(webm|ogg|mp3|m4a|wav)(?:$|\?)/i.test(media.name)
                  ? media.name
                  : ((global.hmUiText && hmUiText("openFile", "Open file")) || "Open file");
        if (isPdf) link.setAttribute("data-hm-pdf", "1");
        card.appendChild(link);
      }
      textEl.appendChild(card);
      return true;
    }
    return false;
  }

  global.HAVKAR_MESSENGER_RICH = {
    LOC_PREFIX: LOC_PREFIX,
    MEDIA_PREFIX: MEDIA_PREFIX,
    DELETED_MARKER: DELETED_MARKER,
    LIVE_PREFIX: LIVE_PREFIX,
    CALL_PREFIX: CALL_PREFIX,
    encodeLocation: encodeLocation,
    encodeLiveLocation: encodeLiveLocation,
    parseLocation: parseLocation,
    encodeMedia: encodeMedia,
    parseMedia: parseMedia,
    setSignedUrlResolver: setSignedUrlResolver,
    bindRefreshableMedia: bindRefreshableMedia,
    /* dark call detail contrast patched via theme CSS */
    encodeCall: encodeCall,
    parseCall: parseCall,
    formatCallPreview: formatCallPreview,
    directionForViewer: directionForViewer,
    formatCallDuration: formatCallDuration,
    resolvePreviewLang: resolvePreviewLang,
    buildCallCard: buildCallCard,
    isDeleted: isDeleted,
    renderIntoMessageText: renderIntoMessageText,
    buildLocationCard: buildLocationCard,
    ensureStyles: ensureStyles,
    directionsUrl: directionsUrl
  };
})(typeof window !== "undefined" ? window : globalThis);
