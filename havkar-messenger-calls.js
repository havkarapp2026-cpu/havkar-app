/**
 * HAVKAR Messenger WebRTC client (1:1 voice/video).
 * Refuses to open RTCPeerConnection without an authorized server session.
 * Does not invent TURN credentials. Production stays gated by server flags.
 *
 * Call flow contract (Preview allowlist):
 * 1) Ring/signal channel may start before getUserMedia
 * 2) Local media is acquired with Android-friendly constraint fallbacks
 * 3) ICE candidates are queued until remote description is set
 */
(function (root) {
  "use strict";

  var state = {
    pc: null,
    localStream: null,
    remoteStream: null,
    session: null,
    muted: false,
    cameraOff: false,
    videoDevices: [],
    currentVideoDeviceId: null,
    pendingIce: [],
    remoteDescriptionSet: false,
    remoteAnswerApplied: false,
    localOfferApplied: false,
    localAnswerApplied: false,
    remoteOfferSdp: null,
    iceConnected: false,
    lastIceState: "new",
    lastConnectionState: "new",
    iceTransportPolicy: "all",
    handlers: null,
    negotiationGen: 0,
    iceRestartSeq: 0,
    peerStartedAtMs: 0,
    lastFailReason: null
  };

  function signalingState() {
    return state.pc ? state.pc.signalingState : "closed";
  }

  function sdpFingerprint(desc) {
    if (!desc) return "";
    return String(desc.type || "") + ":" + String(desc.sdp || "").slice(0, 120);
  }

  function assertAuthorizedSession(session) {
    if (!session || typeof session !== "object") {
      throw new Error("session_required");
    }
    if (!session.id) {
      throw new Error("session_id_required");
    }
    if (!Array.isArray(session.iceServers) || !session.iceServers.length) {
      throw new Error("ice_servers_required");
    }
    if (session.mode !== "production" && session.mode !== "authorized_test") {
      throw new Error("session_not_authorized");
    }
  }

  function iceFromSession(session, options) {
    options = options || {};
    var forceRelay = false;
    try {
      forceRelay =
        options.preferRelay === true ||
        root.__HM_FORCE_RELAY === true ||
        (typeof window !== "undefined" && window.__HM_FORCE_RELAY === true);
    } catch (_e) {
      forceRelay = options.preferRelay === true;
    }
    var policy =
      options.iceTransportPolicy ||
      (forceRelay ? "relay" : null) ||
      session.iceTransportPolicy ||
      state.iceTransportPolicy ||
      "all";
    var cfg = {
      iceServers: enrichIceServers(session.iceServers),
      iceCandidatePoolSize:
        typeof options.iceCandidatePoolSize === "number"
          ? options.iceCandidatePoolSize
          : 4,
      iceTransportPolicy: policy === "relay" ? "relay" : "all"
    };
    state.iceTransportPolicy = cfg.iceTransportPolicy;
    return cfg;
  }

  /**
   * Ensure Metered-style UDP + TCP + TLS 443 TURN URLs exist when credentials
   * are present. Does not invent usernames/credentials — only expands urls.
   */
  function enrichIceServers(servers) {
    if (!Array.isArray(servers) || !servers.length) return servers;
    var out = [];
    var seen = Object.create(null);
    function pushEntry(entry) {
      if (!entry || !entry.urls) return;
      var urls = Array.isArray(entry.urls) ? entry.urls : [entry.urls];
      var cleaned = [];
      for (var i = 0; i < urls.length; i++) {
        var u = String(urls[i] || "").trim();
        if (!u || seen[u]) continue;
        seen[u] = true;
        cleaned.push(u);
      }
      if (!cleaned.length) return;
      var item = { urls: cleaned.length === 1 ? cleaned[0] : cleaned };
      if (entry.username) item.username = String(entry.username);
      if (entry.credential) item.credential = String(entry.credential);
      out.push(item);
    }
    for (var s = 0; s < servers.length; s++) pushEntry(servers[s]);

    var turnWithCred = null;
    for (var t = 0; t < out.length; t++) {
      var e = out[t];
      if (!e.username || !e.credential) continue;
      var eu = Array.isArray(e.urls) ? e.urls : [e.urls];
      for (var j = 0; j < eu.length; j++) {
        if (/^turns?:/i.test(eu[j])) {
          turnWithCred = e;
          break;
        }
      }
      if (turnWithCred) break;
    }
    if (turnWithCred) {
      var host = "global.relay.metered.ca";
      try {
        var sample = Array.isArray(turnWithCred.urls)
          ? turnWithCred.urls[0]
          : turnWithCred.urls;
        var m = String(sample).match(/^turns?:([^:?/]+)/i);
        if (m && m[1]) host = m[1];
      } catch (_h) {}
      var extras = [
        "turn:" + host + ":80",
        "turn:" + host + ":80?transport=tcp",
        "turn:" + host + ":443",
        "turns:" + host + ":443?transport=tcp"
      ];
      var extraUrls = [];
      for (var x = 0; x < extras.length; x++) {
        if (!seen[extras[x]]) {
          seen[extras[x]] = true;
          extraUrls.push(extras[x]);
        }
      }
      if (extraUrls.length) {
        out.push({
          urls: extraUrls,
          username: turnWithCred.username,
          credential: turnWithCred.credential
        });
      }
    }
    return out;
  }

  function classifyMediaError(err) {
    var name = (err && (err.name || err.code)) || "";
    var msg = String((err && err.message) || name || "media_error");
    if (
      name === "NotAllowedError" ||
      name === "PermissionDeniedError" ||
      /permission|denied|notallowed/i.test(msg)
    ) {
      return {
        code: "permission_denied",
        message: msg,
        fa:
          "مرورگر اجازهٔ میکروفون/دوربین را نداد. در Chrome اندروید: قفل کنار نوار آدرس → مجوزها → میکروفون و دوربین → اجازه، سپس صفحه را تازه کنید. بدون نصب نرم‌افزار اضافه.",
        it:
          "Il browser ha negato microfono/fotocamera. Tocca il lucchetto → Autorizzazioni → Consenti, poi aggiorna.",
        en:
          "Browser denied mic/camera. Use the site lock → Permissions → Allow, then reload."
      };
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return {
        code: "device_not_found",
        message: msg,
        fa: "میکروفون یا دوربین روی این دستگاه پیدا نشد.",
        it: "Microfono o fotocamera non trovati su questo dispositivo.",
        en: "Microphone or camera was not found on this device."
      };
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return {
        code: "device_busy",
        message: msg,
        fa: "دستگاه رسانه مشغول است. برنامهٔ دیگری که میکروفون/دوربین را گرفته ببندید.",
        it: "Dispositivo media occupato. Chiudi l’altra app che usa microfono/fotocamera.",
        en: "Media device busy. Close the other app using the mic/camera."
      };
    }
    if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
      return {
        code: "overconstrained",
        message: msg,
        fa: "تنظیمات دوربین روی این دستگاه پشتیبانی نمی‌شود.",
        it: "Impostazioni fotocamera non supportate su questo dispositivo.",
        en: "Camera constraints are not supported on this device."
      };
    }
    if (name === "SecurityError" || /secure|https|insecure/i.test(msg)) {
      return {
        code: "insecure_context",
        message: msg,
        fa: "getUserMedia فقط روی HTTPS یا localhost کار می‌کند.",
        it: "getUserMedia funziona solo su HTTPS o localhost.",
        en: "getUserMedia only works on HTTPS or localhost."
      };
    }
    return {
      code: "media_error",
      message: msg,
      fa: "دسترسی به رسانه ممکن نشد: " + msg,
      it: "Accesso media non riuscito: " + msg,
      en: "Media access failed: " + msg
    };
  }

  async function listVideoDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    var devices = await navigator.mediaDevices.enumerateDevices();
    state.videoDevices = devices.filter(function (d) {
      return d.kind === "videoinput";
    });
    return state.videoDevices;
  }

  function videoConstraintAttempts(preferredDeviceId) {
    if (preferredDeviceId) {
      return [
        { deviceId: { exact: preferredDeviceId } },
        { deviceId: preferredDeviceId },
        { facingMode: "user" },
        true
      ];
    }
    return [
      {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      { facingMode: "user" },
      { width: { ideal: 640 }, height: { ideal: 480 } },
      true
    ];
  }

  async function getUserMediaWithFallback(modality) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      var unavailable = new Error("media_devices_unavailable");
      unavailable.havkarMedia = {
        code: "media_devices_unavailable",
        message: "media_devices_unavailable",
        fa: "این مرورگر getUserMedia را پشتیبانی نمی‌کند."
      };
      throw unavailable;
    }
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      var insecure = new Error("insecure_context");
      insecure.havkarMedia = classifyMediaError({ name: "SecurityError", message: "insecure_context" });
      throw insecure;
    }

    var lastErr = null;
    if (modality === "video") {
      var attempts = videoConstraintAttempts(state.currentVideoDeviceId);
      for (var i = 0; i < attempts.length; i += 1) {
        try {
          return await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            },
            video: attempts[i]
          });
        } catch (err) {
          lastErr = err;
          if (classifyMediaError(err).code === "permission_denied") break;
        }
      }
      // Do NOT silently downgrade a video call to audio-only.
      // Owner rejected identical voice/video UIs and fake "camera" paths.
      var camFail = lastErr || new Error("camera_unavailable");
      camFail.havkarMedia = classifyMediaError(camFail);
      if (camFail.havkarMedia.code !== "permission_denied") {
        camFail.havkarMedia = {
          code: "camera_unavailable",
          message: (lastErr && lastErr.message) || "camera_unavailable",
          fa:
            "دوربین در دسترس نیست — تماس تصویری بدون تصویر جعلی شروع نمی‌شود. مجوز Camera را Allow کنید یا تماس صوتی بگیرید."
        };
      }
      throw camFail;
    } else {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: false
        });
      } catch (err) {
        try {
          return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } catch (err2) {
          lastErr = err2;
        }
      }
    }

    var wrapped = lastErr || new Error("media_error");
    wrapped.havkarMedia = classifyMediaError(wrapped);
    throw wrapped;
  }

  async function getLocalMedia(modality) {
    var stream = await getUserMediaWithFallback(modality);
    state.localStream = stream;
    try {
      await listVideoDevices();
    } catch (_e) {}
    return stream;
  }

  /** Public: acquire mic/cam without starting RTCPeerConnection (ring-first flow). */
  async function acquireLocalMedia(modality) {
    return getLocalMedia(modality === "video" ? "video" : "voice");
  }

  async function flushPendingIce() {
    if (!state.pc || !state.remoteDescriptionSet) return;
    var queued = state.pendingIce.splice(0, state.pendingIce.length);
    for (var i = 0; i < queued.length; i += 1) {
      try {
        await state.pc.addIceCandidate(queued[i]);
      } catch (_e) {}
    }
  }

  function wirePeerHandlers(pc, handlers) {
    state.handlers = handlers || {};
    pc.ontrack = function (ev) {
      if (!state.remoteStream) state.remoteStream = new MediaStream();
      var tracks =
        ev.streams && ev.streams[0]
          ? ev.streams[0].getTracks()
          : ev.track
            ? [ev.track]
            : [];
      tracks.forEach(function (t) {
        var exists = state.remoteStream.getTracks().some(function (x) {
          return x.id === t.id;
        });
        if (!exists) state.remoteStream.addTrack(t);
        // Recover black/silent after remote mute/unmute/ended (tip-o).
        try {
          t.onmute = function () {
            if (state.handlers.onRemoteTrackMute) {
              state.handlers.onRemoteTrackMute(t, true);
            }
          };
          t.onunmute = function () {
            try {
              t.enabled = true;
            } catch (_en) {}
            if (state.handlers.onRemoteTrackMute) {
              state.handlers.onRemoteTrackMute(t, false);
            }
            if (state.handlers.onRemoteStream) {
              state.handlers.onRemoteStream(state.remoteStream);
            }
          };
          t.onended = function () {
            if (state.handlers.onRemoteTrackEnded) {
              state.handlers.onRemoteTrackEnded(t);
            }
          };
        } catch (_te) {}
      });
      if (state.handlers.onRemoteStream) state.handlers.onRemoteStream(state.remoteStream);
    };
    pc.onconnectionstatechange = function () {
      state.lastConnectionState = pc.connectionState;
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        state.iceConnected = false;
      }
      if (state.handlers.onConnectionState) state.handlers.onConnectionState(pc.connectionState);
    };
    pc.oniceconnectionstatechange = function () {
      state.lastIceState = pc.iceConnectionState;
      if (
        pc.iceConnectionState === "connected" ||
        pc.iceConnectionState === "completed"
      ) {
        state.iceConnected = true;
      } else if (
        pc.iceConnectionState === "failed" ||
        pc.iceConnectionState === "disconnected" ||
        pc.iceConnectionState === "closed"
      ) {
        state.iceConnected = false;
      }
      if (state.handlers.onIceState) state.handlers.onIceState(pc.iceConnectionState);
    };
    pc.onicecandidate = function (ev) {
      if (state.handlers.onIceCandidate) {
        state.handlers.onIceCandidate(ev.candidate || null);
      }
    };
    pc.onicegatheringstatechange = function () {
      if (state.handlers.onIceGatheringState) {
        state.handlers.onIceGatheringState(pc.iceGatheringState);
      }
    };
  }

  /**
   * Start peer. Pass existingLocalStream when media was acquired before ring/offer.
   */
  async function startPeer(session, handlers, options) {
    handlers = handlers || {};
    options = options || {};
    assertAuthorizedSession(session);
    if (state.pc) await endCall({ keepLocalStream: Boolean(options.existingLocalStream) });

    var modality = String(session.modality || "voice");
    var local = options.existingLocalStream || state.localStream;
    if (!local) {
      local = await getLocalMedia(modality);
    } else {
      state.localStream = local;
    }
    state.session = session;
    // Keep ICE that arrived while pc was null (Accept race: caller flushed on
    // accepted before callee startPeer). Flush after remoteDescription.
    var earlyIce = state.pendingIce.splice(0, state.pendingIce.length);
    state.remoteDescriptionSet = false;
    state.remoteAnswerApplied = false;
    state.localOfferApplied = false;
    state.localAnswerApplied = false;
    state.remoteOfferSdp = null;
    state.iceConnected = false;
    state.lastIceState = "new";
    state.lastConnectionState = "new";
    if (handlers.onLocalStream) handlers.onLocalStream(local);

    var pc = new RTCPeerConnection(iceFromSession(session, options));
    state.pc = pc;
    state.peerStartedAtMs = Date.now();
    state.negotiationGen = 0;
    state.iceRestartSeq = 0;
    state.lastFailReason = null;
    state.remoteStream = new MediaStream();
    state.pendingIce = earlyIce;
    wirePeerHandlers(pc, handlers);

    local.getTracks().forEach(function (track) {
      pc.addTrack(track, local);
    });

    // Voice path hardening: ensure a sendrecv audio transceiver exists.
    // Owner physical: video ICE/media worked; voice hit ice_failed — keep audio m-line explicit.
    try {
      var hasAudioSender = pc.getSenders().some(function (s) {
        return s.track && s.track.kind === "audio";
      });
      if (!hasAudioSender && typeof pc.addTransceiver === "function") {
        pc.addTransceiver("audio", { direction: "sendrecv" });
      } else if (typeof pc.getTransceivers === "function") {
        pc.getTransceivers().forEach(function (tr) {
          if (tr.receiver && tr.receiver.track && tr.receiver.track.kind === "audio") {
            try {
              tr.direction = "sendrecv";
            } catch (_dir) {}
          }
        });
      }
    } catch (_tx) {}

    return pc;
  }

  async function createOffer(options) {
    if (!state.pc) throw new Error("peer_not_started");
    var sig = state.pc.signalingState;
    // Allow initial offer (stable) or ICE restart / renegotiation from stable/have-local-offer.
    if (sig !== "stable" && sig !== "have-local-offer") {
      throw new Error("wrong_state_for_offer:" + sig);
    }
    var offer = await state.pc.createOffer(options || {});
    await state.pc.setLocalDescription(offer);
    state.localOfferApplied = true;
    state.localAnswerApplied = false;
    state.remoteAnswerApplied = false;
    return offer;
  }

  async function acceptRemoteDescription(desc) {
    if (!state.pc) throw new Error("peer_not_started");
    if (!desc || !desc.type || !desc.sdp) {
      throw new Error("remote_description_required");
    }
    var type = String(desc.type);
    var sig = state.pc.signalingState;
    var fp = sdpFingerprint(desc);

    // Idempotent guards — duplicate offer/answer must not call setLocal/Remote again.
    if (type === "answer") {
      if (state.remoteAnswerApplied || sig === "stable") {
        return { ok: true, ignored: true, reason: "answer_already_applied", signalingState: sig };
      }
      if (sig !== "have-local-offer") {
        throw new Error("wrong_state_for_remote_answer:" + sig);
      }
    }
    if (type === "offer") {
      // Idempotent only for exact duplicate SDP — never block ICE-restart /
      // renegotiation offers while stable (Owner WiFi↔cellular: already_answered_stable stall).
      if (state.remoteOfferSdp && state.remoteOfferSdp === fp) {
        return { ok: true, ignored: true, reason: "duplicate_offer", signalingState: sig };
      }
      if (sig !== "stable" && sig !== "have-local-offer") {
        // have-remote-offer with different SDP: ignore older duplicate from dual-channel fanout.
        if (sig === "have-remote-offer") {
          return { ok: true, ignored: true, reason: "offer_inflight", signalingState: sig };
        }
        throw new Error("wrong_state_for_remote_offer:" + sig);
      }
      // Perfect negotiation: roll back local offer on glare before applying remote.
      if (sig === "have-local-offer" && typeof state.pc.setLocalDescription === "function") {
        try {
          await state.pc.setLocalDescription({ type: "rollback" });
        } catch (_rb) {
          return {
            ok: false,
            ignored: true,
            reason: "glare_rollback_failed",
            signalingState: state.pc.signalingState
          };
        }
      }
      // New negotiation generation for post-answer restart / renegotiation.
      if (state.localAnswerApplied || state.remoteAnswerApplied) {
        state.negotiationGen += 1;
      }
    }

    await state.pc.setRemoteDescription(desc);
    state.remoteDescriptionSet = true;
    if (type === "answer") {
      state.remoteAnswerApplied = true;
      state.localOfferApplied = true;
    }
    if (type === "offer") {
      state.remoteOfferSdp = fp;
      state.localAnswerApplied = false;
    }
    await flushPendingIce();
    return { ok: true, ignored: false, signalingState: state.pc.signalingState };
  }

  async function createAnswer() {
    if (!state.pc) throw new Error("peer_not_started");
    var sig = state.pc.signalingState;
    if (sig !== "have-remote-offer") {
      // Duplicate answer after dual-channel offer fanout — safe no-op for callers that check.
      if (sig === "stable" && state.localAnswerApplied) {
        var local = state.pc.localDescription;
        return {
          type: local && local.type,
          sdp: local && local.sdp,
          ignored: true,
          reason: "answer_already_local"
        };
      }
      throw new Error("wrong_state_for_answer:" + sig);
    }
    var answer = await state.pc.createAnswer();
    await state.pc.setLocalDescription(answer);
    state.localAnswerApplied = true;
    return answer;
  }

  async function addIceCandidate(candidate) {
    if (!candidate) return { ok: true, queued: false };
    // Queue until PC exists AND remote SDP is applied.
    // Previously !pc silently dropped caller ICE flushed on "accepted" before callee startPeer.
    if (!state.pc || !state.remoteDescriptionSet) {
      state.pendingIce.push(candidate);
      return { ok: true, queued: true, reason: state.pc ? "await_remote_desc" : "await_pc" };
    }
    try {
      await state.pc.addIceCandidate(candidate);
      return { ok: true, queued: false };
    } catch (_e) {
      state.pendingIce.push(candidate);
      return { ok: false, queued: true, error: "add_ice_deferred" };
    }
  }

  function setMuted(muted) {
    state.muted = Boolean(muted);
    if (!state.localStream) return state.muted;
    state.localStream.getAudioTracks().forEach(function (t) {
      t.enabled = !state.muted;
    });
    return state.muted;
  }

  function toggleMute() {
    return setMuted(!state.muted);
  }

  function setCameraOff(off) {
    state.cameraOff = Boolean(off);
    if (!state.localStream) return state.cameraOff;
    state.localStream.getVideoTracks().forEach(function (t) {
      t.enabled = !state.cameraOff;
    });
    return state.cameraOff;
  }

  function toggleCamera() {
    return setCameraOff(!state.cameraOff);
  }

  async function switchCamera() {
    if (!state.pc || !state.localStream) throw new Error("peer_not_started");
    var modality = String((state.session && state.session.modality) || "voice");
    if (modality !== "video") throw new Error("video_only");
    await listVideoDevices();
    if (!state.videoDevices.length) throw new Error("no_video_devices");
    var ids = state.videoDevices.map(function (d) {
      return d.deviceId;
    });
    var current =
      state.currentVideoDeviceId ||
      (state.localStream.getVideoTracks()[0] &&
        state.localStream.getVideoTracks()[0].getSettings &&
        state.localStream.getVideoTracks()[0].getSettings().deviceId) ||
      ids[0];
    var idx = ids.indexOf(current);
    var nextId = ids[(idx + 1) % ids.length];
    state.currentVideoDeviceId = nextId;
    var nextStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { deviceId: { exact: nextId } }
    });
    var nextTrack = nextStream.getVideoTracks()[0];
    var sender = state.pc.getSenders().find(function (s) {
      return s.track && s.track.kind === "video";
    });
    if (sender && nextTrack) await sender.replaceTrack(nextTrack);
    state.localStream.getVideoTracks().forEach(function (t) {
      t.stop();
      state.localStream.removeTrack(t);
    });
    if (nextTrack) state.localStream.addTrack(nextTrack);
    nextStream.getAudioTracks().forEach(function (t) {
      t.stop();
    });
    if (state.cameraOff && nextTrack) nextTrack.enabled = false;
    return state.localStream;
  }

  /**
   * Recreate RTCPeerConnection with a new ICE policy while keeping local tracks.
   * Required because iceTransportPolicy is fixed at construction — preferRelay
   * must not be a no-op flag (Owner hard-NAT recovery).
   */
  async function rebuildPeerKeepingTracks(options) {
    options = options || {};
    if (!state.session) {
      var noSess = new Error("session_required");
      noSess.code = "session_required";
      throw noSess;
    }
    var local = state.localStream;
    var handlers = state.handlers || {};
    // Drop prior-generation candidates — they are invalid after PC rebuild.
    state.pendingIce = [];
    if (state.pc) {
      try {
        state.pc.onicecandidate = null;
        state.pc.ontrack = null;
        state.pc.onconnectionstatechange = null;
        state.pc.oniceconnectionstatechange = null;
        state.pc.close();
      } catch (_c) {}
    }
    state.pc = null;
    state.remoteDescriptionSet = false;
    state.remoteAnswerApplied = false;
    state.localOfferApplied = false;
    state.localAnswerApplied = false;
    state.remoteOfferSdp = null;
    state.iceConnected = false;
    state.lastIceState = "new";
    state.lastConnectionState = "new";
    state.negotiationGen += 1;

    var pc = new RTCPeerConnection(
      iceFromSession(state.session, {
        preferRelay: !!options.preferRelay,
        iceTransportPolicy: options.preferRelay ? "relay" : options.iceTransportPolicy
      })
    );
    state.pc = pc;
    state.remoteStream = new MediaStream();
    wirePeerHandlers(pc, handlers);
    if (local) {
      local.getTracks().forEach(function (track) {
        pc.addTrack(track, local);
      });
    }
    try {
      var hasAudioSender = pc.getSenders().some(function (s) {
        return s.track && s.track.kind === "audio";
      });
      if (!hasAudioSender && typeof pc.addTransceiver === "function") {
        pc.addTransceiver("audio", { direction: "sendrecv" });
      }
    } catch (_tx) {}
    return pc;
  }

  /**
   * Soft ICE restart / renegotiation.
   * Never throws raw signalingState strings to callers — uses code negotiation_busy /
   * answered_remote_restart so UI can show friendly localized text.
   *
   * Glare: if we already have a remote restart offer (have-remote-offer), answer it
   * instead of createOffer (Owner fail: wrong_state_for_ice_restart:have-remote-offer).
   * preferRelay rebuilds the PC so policy=relay actually applies.
   */
  async function restartIce(options) {
    options = options || {};
    if (!state.pc && !state.session) {
      var noPc = new Error("peer_not_started");
      noPc.code = "peer_not_started";
      throw noPc;
    }
    if (state.pc) {
      var sig0 = state.pc.signalingState;
      if (sig0 === "have-remote-offer") {
        var answer = await createAnswer();
        state.iceConnected = false;
        return {
          type: answer.type,
          sdp: answer.sdp,
          answeredRemoteRestart: true,
          ignored: !!answer.ignored
        };
      }
    }
    var needRelayRebuild =
      !!options.preferRelay && state.iceTransportPolicy !== "relay";
    if (needRelayRebuild) {
      await rebuildPeerKeepingTracks({ preferRelay: true });
    } else if (!state.pc) {
      var noPc2 = new Error("peer_not_started");
      noPc2.code = "peer_not_started";
      throw noPc2;
    } else {
      var sig = state.pc.signalingState;
      if (sig !== "stable" && sig !== "have-local-offer") {
        var busy = new Error("negotiation_busy");
        busy.code = "negotiation_busy";
        busy.signalingState = sig;
        throw busy;
      }
      // Drop stale queued candidates from prior ICE generation.
      state.pendingIce = [];
      if (typeof state.pc.restartIce === "function") {
        state.pc.restartIce();
      }
    }
    state.iceRestartSeq += 1;
    state.negotiationGen += 1;
    var offer = await state.pc.createOffer(
      needRelayRebuild ? { iceRestart: true } : { iceRestart: true }
    );
    await state.pc.setLocalDescription(offer);
    state.localOfferApplied = true;
    state.localAnswerApplied = false;
    state.remoteAnswerApplied = false;
    // After soft restartIce() remote SDP remains; after rebuild it does not.
    state.remoteDescriptionSet = !needRelayRebuild;
    state.iceConnected = false;
    state.lastFailReason = null;
    return {
      type: offer.type,
      sdp: offer.sdp,
      iceRestart: true,
      negotiationGen: state.negotiationGen,
      seq: state.iceRestartSeq,
      rebuiltRelay: needRelayRebuild
    };
  }

  function getDiagnosticsSnapshot(extra) {
    extra = extra || {};
    var iceServers = (state.session && state.session.iceServers) || [];
    var urlKinds = { stun: 0, turn: 0, turns: 0, tcp: 0, tls443: 0 };
    try {
      iceServers.forEach(function (entry) {
        var urls = entry && entry.urls;
        var list = Array.isArray(urls) ? urls : urls ? [urls] : [];
        list.forEach(function (u) {
          var s = String(u || "").toLowerCase();
          if (s.indexOf("stun:") === 0) urlKinds.stun += 1;
          if (s.indexOf("turn:") === 0) urlKinds.turn += 1;
          if (s.indexOf("turns:") === 0) urlKinds.turns += 1;
          if (s.indexOf("transport=tcp") >= 0) urlKinds.tcp += 1;
          if (s.indexOf(":443") >= 0) urlKinds.tls443 += 1;
        });
      });
    } catch (_u) {}
    return {
      tip: extra.tip || null,
      sw: extra.sw || null,
      role: extra.role || null,
      callId: state.session && state.session.id ? String(state.session.id).slice(0, 8) : null,
      signalingState: state.pc ? state.pc.signalingState : "closed",
      iceConnectionState: state.pc ? state.pc.iceConnectionState : state.lastIceState,
      connectionState: state.pc ? state.pc.connectionState : state.lastConnectionState,
      iceTransportPolicy: state.iceTransportPolicy,
      negotiationGen: state.negotiationGen,
      iceRestartSeq: state.iceRestartSeq,
      iceServerCount: iceServers.length,
      iceUrlKinds: urlKinds,
      hasPc: Boolean(state.pc),
      hasLocalStream: Boolean(state.localStream),
      hasRemoteStream: Boolean(
        state.remoteStream && state.remoteStream.getTracks().length
      ),
      pendingIceCount: state.pendingIce.length,
      peerAgeMs: state.peerStartedAtMs ? Date.now() - state.peerStartedAtMs : null,
      lastFailReason: state.lastFailReason,
      // Never include username/credential values.
      secretsShown: false
    };
  }

  async function getMediaStatsSummary() {
    if (!state._prevInbound) {
      state._prevInbound = { audio: 0, video: 0, at: 0 };
    }
    if (!state.pc) {
      return {
        ice: state.lastIceState,
        connection: state.lastConnectionState,
        iceConnected: state.iceConnected,
        iceTransportPolicy: state.iceTransportPolicy,
        signalingState: "closed",
        inboundAudioBytes: 0,
        inboundVideoBytes: 0,
        outboundAudioBytes: 0,
        outboundVideoBytes: 0,
        inboundAudioDelta: 0,
        inboundVideoDelta: 0,
        packetsLost: 0,
        mediaStalled: false,
        selectedLocalCandidateType: null,
        selectedRemoteCandidateType: null,
        selectedPairRelay: false
      };
    }
    var summary = {
      ice: state.pc.iceConnectionState,
      connection: state.pc.connectionState,
      iceGathering: state.pc.iceGatheringState,
      iceConnected:
        state.iceConnected ||
        state.pc.iceConnectionState === "connected" ||
        state.pc.iceConnectionState === "completed",
      iceTransportPolicy: state.iceTransportPolicy,
      signalingState: state.pc.signalingState,
      iceServerCount: Array.isArray(state.session && state.session.iceServers)
        ? state.session.iceServers.length
        : 0,
      localCandidateCount: 0,
      remoteCandidateCount: 0,
      candidatePairCount: 0,
      pendingIceCount: state.pendingIce.length,
      inboundAudioBytes: 0,
      inboundVideoBytes: 0,
      outboundAudioBytes: 0,
      outboundVideoBytes: 0,
      inboundAudioDelta: 0,
      inboundVideoDelta: 0,
      packetsLost: 0,
      mediaStalled: false,
      selectedLocalCandidateType: null,
      selectedRemoteCandidateType: null,
      selectedPairRelay: false
    };
    try {
      var stats = await state.pc.getStats();
      var byId = {};
      stats.forEach(function (report) {
        byId[report.id] = report;
        if (report.type === "local-candidate") {
          summary.localCandidateCount += 1;
        }
        if (report.type === "remote-candidate") {
          summary.remoteCandidateCount += 1;
        }
        if (report.type === "candidate-pair") {
          summary.candidatePairCount += 1;
        }
        if (report.type === "inbound-rtp" && !report.isRemote) {
          if (report.kind === "audio" || report.mediaType === "audio") {
            summary.inboundAudioBytes += Number(report.bytesReceived || 0);
            summary.packetsLost += Number(report.packetsLost || 0);
          }
          if (report.kind === "video" || report.mediaType === "video") {
            summary.inboundVideoBytes += Number(report.bytesReceived || 0);
            summary.packetsLost += Number(report.packetsLost || 0);
          }
        }
        if (report.type === "outbound-rtp" && !report.isRemote) {
          if (report.kind === "audio" || report.mediaType === "audio") {
            summary.outboundAudioBytes += Number(report.bytesSent || 0);
          }
          if (report.kind === "video" || report.mediaType === "video") {
            summary.outboundVideoBytes += Number(report.bytesSent || 0);
          }
        }
      });
      stats.forEach(function (report) {
        if (report.type !== "candidate-pair") return;
        if (!(report.selected || report.nominated) && report.state !== "succeeded") return;
        if (report.state && report.state !== "succeeded" && !report.selected) return;
        var local = byId[report.localCandidateId];
        var remote = byId[report.remoteCandidateId];
        if (local && local.candidateType) {
          summary.selectedLocalCandidateType = local.candidateType;
        }
        if (remote && remote.candidateType) {
          summary.selectedRemoteCandidateType = remote.candidateType;
        }
        summary.selectedPairRelay =
          summary.selectedLocalCandidateType === "relay" ||
          summary.selectedRemoteCandidateType === "relay";
      });
    } catch (_e) {}
    var prev = state._prevInbound;
    summary.inboundAudioDelta = Math.max(
      0,
      summary.inboundAudioBytes - Number(prev.audio || 0)
    );
    summary.inboundVideoDelta = Math.max(
      0,
      summary.inboundVideoBytes - Number(prev.video || 0)
    );
    var now = Date.now();
    if (prev.at && now - prev.at >= 1000) {
      summary.mediaStalled =
        summary.iceConnected &&
        summary.inboundAudioBytes + summary.inboundVideoBytes > 0 &&
        summary.inboundAudioDelta === 0 &&
        summary.inboundVideoDelta === 0;
    }
    state._prevInbound = {
      audio: summary.inboundAudioBytes,
      video: summary.inboundVideoBytes,
      at: now
    };
    return summary;
  }

  async function endCall(options) {
    options = options || {};
    if (state.localStream && !options.keepLocalStream) {
      state.localStream.getTracks().forEach(function (t) {
        t.stop();
      });
      state.localStream = null;
    }
    if (state.pc) {
      try {
        state.pc.onicecandidate = null;
        state.pc.ontrack = null;
        state.pc.onconnectionstatechange = null;
        state.pc.oniceconnectionstatechange = null;
        state.pc.close();
      } catch (_e) {}
    }
    state.pc = null;
    state.remoteStream = null;
    state.session = null;
    state.muted = false;
    state.cameraOff = false;
    state.pendingIce = [];
    state.remoteDescriptionSet = false;
    state.remoteAnswerApplied = false;
    state.localOfferApplied = false;
    state.localAnswerApplied = false;
    state.remoteOfferSdp = null;
    state.iceConnected = false;
    state.lastIceState = "closed";
    state.lastConnectionState = "closed";
    state.iceTransportPolicy = "all";
    state.handlers = null;
    state.negotiationGen = 0;
    state.iceRestartSeq = 0;
    state.peerStartedAtMs = 0;
    state.lastFailReason = null;
  }

  /**
   * Fetch public readiness. Never starts a peer from this alone.
   */
  async function fetchStatus() {
    var res = await fetch("/api/messenger-calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "messenger_calls_status" })
    });
    return res.json();
  }

  root.HAVKAR_MESSENGER_CALLS = {
    startPeer: startPeer,
    acquireLocalMedia: acquireLocalMedia,
    createOffer: createOffer,
    createAnswer: createAnswer,
    acceptRemoteDescription: acceptRemoteDescription,
    addIceCandidate: addIceCandidate,
    toggleMute: toggleMute,
    setMuted: setMuted,
    toggleCamera: toggleCamera,
    setCameraOff: setCameraOff,
    switchCamera: switchCamera,
    restartIce: restartIce,
    rebuildPeerKeepingTracks: rebuildPeerKeepingTracks,
    enrichIceServers: enrichIceServers,
    listVideoDevices: listVideoDevices,
    getMediaStatsSummary: getMediaStatsSummary,
    getDiagnosticsSnapshot: getDiagnosticsSnapshot,
    classifyMediaError: classifyMediaError,
    endCall: endCall,
    fetchStatus: fetchStatus,
    assertAuthorizedSession: assertAuthorizedSession,
    getState: function () {
      var audioTrack =
        state.localStream &&
        state.localStream.getAudioTracks &&
        state.localStream.getAudioTracks()[0];
      var videoTrack =
        state.localStream &&
        state.localStream.getVideoTracks &&
        state.localStream.getVideoTracks()[0];
      return {
        muted: state.muted,
        cameraOff: state.cameraOff,
        audioTrackEnabled: audioTrack ? audioTrack.enabled !== false : null,
        videoTrackEnabled: videoTrack ? videoTrack.enabled !== false : null,
        hasSession: Boolean(state.session),
        hasPc: Boolean(state.pc),
        connectionState: state.pc ? state.pc.connectionState : state.lastConnectionState,
        iceConnectionState: state.pc ? state.pc.iceConnectionState : state.lastIceState,
        iceConnected: state.iceConnected,
        pendingIceCount: state.pendingIce.length,
        remoteDescriptionSet: state.remoteDescriptionSet,
        remoteAnswerApplied: state.remoteAnswerApplied,
        localOfferApplied: state.localOfferApplied,
        localAnswerApplied: state.localAnswerApplied,
        signalingState: state.pc ? state.pc.signalingState : "closed",
        iceTransportPolicy: state.iceTransportPolicy,
        negotiationGen: state.negotiationGen,
        iceRestartSeq: state.iceRestartSeq,
        hasLocalStream: Boolean(state.localStream),
        hasRemoteStream: Boolean(
          state.remoteStream && state.remoteStream.getTracks().length
        )
      };
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
