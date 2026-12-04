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
    iceConnected: false,
    lastIceState: "new",
    lastConnectionState: "new",
    handlers: null
  };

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

  function iceFromSession(session) {
    return {
      iceServers: session.iceServers,
      iceCandidatePoolSize: 2
    };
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
          "مرورگر اجازهٔ میکروفون/دوربین را نداد. در Chrome اندروید: قفل کنار نوار آدرس → مجوزها → میکروفون و دوربین → اجازه، سپس صفحه را تازه کنید. بدون نصب نرم‌افزار اضافه."
      };
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return {
        code: "device_not_found",
        message: msg,
        fa: "میکروفون یا دوربین روی این دستگاه پیدا نشد."
      };
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return {
        code: "device_busy",
        message: msg,
        fa: "دستگاه رسانه مشغول است. برنامهٔ دیگری که میکروفون/دوربین را گرفته ببندید."
      };
    }
    if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
      return {
        code: "overconstrained",
        message: msg,
        fa: "تنظیمات دوربین روی این دستگاه پشتیبانی نمی‌شود."
      };
    }
    if (name === "SecurityError" || /secure|https|insecure/i.test(msg)) {
      return {
        code: "insecure_context",
        message: msg,
        fa: "getUserMedia فقط روی HTTPS یا localhost کار می‌کند."
      };
    }
    return { code: "media_error", message: msg, fa: "دسترسی به رسانه ممکن نشد: " + msg };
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
      // Last resort: audio-only so voice still works if camera fails mid-video call.
      try {
        var audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        var soft = new Error("video_fallback_audio_only");
        soft.havkarMedia = {
          code: "video_fallback_audio_only",
          message: (lastErr && lastErr.message) || "video_unavailable",
          fa: "دوربین در دسترس نبود؛ تماس با صدا ادامه یافت.",
          stream: audioOnly
        };
        // Caller may prefer throwing; we return audio and annotate.
        audioOnly.__havkarNote = soft.havkarMedia;
        return audioOnly;
      } catch (audioErr) {
        lastErr = audioErr;
      }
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
      });
      if (state.handlers.onRemoteStream) state.handlers.onRemoteStream(state.remoteStream);
    };
    pc.onconnectionstatechange = function () {
      state.lastConnectionState = pc.connectionState;
      if (state.handlers.onConnectionState) state.handlers.onConnectionState(pc.connectionState);
    };
    pc.oniceconnectionstatechange = function () {
      state.lastIceState = pc.iceConnectionState;
      if (
        pc.iceConnectionState === "connected" ||
        pc.iceConnectionState === "completed"
      ) {
        state.iceConnected = true;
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
    state.pendingIce = [];
    state.remoteDescriptionSet = false;
    state.iceConnected = false;
    state.lastIceState = "new";
    state.lastConnectionState = "new";
    if (handlers.onLocalStream) handlers.onLocalStream(local);

    var pc = new RTCPeerConnection(iceFromSession(session));
    state.pc = pc;
    state.remoteStream = new MediaStream();
    wirePeerHandlers(pc, handlers);

    local.getTracks().forEach(function (track) {
      pc.addTrack(track, local);
    });

    return pc;
  }

  async function createOffer(options) {
    if (!state.pc) throw new Error("peer_not_started");
    var offer = await state.pc.createOffer(options || {});
    await state.pc.setLocalDescription(offer);
    return offer;
  }

  async function acceptRemoteDescription(desc) {
    if (!state.pc) throw new Error("peer_not_started");
    await state.pc.setRemoteDescription(desc);
    state.remoteDescriptionSet = true;
    await flushPendingIce();
  }

  async function createAnswer() {
    if (!state.pc) throw new Error("peer_not_started");
    var answer = await state.pc.createAnswer();
    await state.pc.setLocalDescription(answer);
    return answer;
  }

  async function addIceCandidate(candidate) {
    if (!state.pc || !candidate) return;
    if (!state.remoteDescriptionSet) {
      state.pendingIce.push(candidate);
      return;
    }
    try {
      await state.pc.addIceCandidate(candidate);
    } catch (_e) {
      state.pendingIce.push(candidate);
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
   * Soft ICE restart / renegotiation for Preview reconnect.
   */
  async function restartIce() {
    if (!state.pc) throw new Error("peer_not_started");
    if (typeof state.pc.restartIce === "function") {
      state.pc.restartIce();
    }
    var offer = await state.pc.createOffer({ iceRestart: true });
    await state.pc.setLocalDescription(offer);
    state.iceConnected = false;
    return offer;
  }

  async function getMediaStatsSummary() {
    if (!state.pc) {
      return {
        ice: state.lastIceState,
        connection: state.lastConnectionState,
        iceConnected: state.iceConnected,
        inboundAudioBytes: 0,
        inboundVideoBytes: 0,
        outboundAudioBytes: 0,
        outboundVideoBytes: 0
      };
    }
    var summary = {
      ice: state.pc.iceConnectionState,
      connection: state.pc.connectionState,
      iceConnected:
        state.iceConnected ||
        state.pc.iceConnectionState === "connected" ||
        state.pc.iceConnectionState === "completed",
      inboundAudioBytes: 0,
      inboundVideoBytes: 0,
      outboundAudioBytes: 0,
      outboundVideoBytes: 0
    };
    try {
      var stats = await state.pc.getStats();
      stats.forEach(function (report) {
        if (report.type === "inbound-rtp" && !report.isRemote) {
          if (report.kind === "audio" || report.mediaType === "audio") {
            summary.inboundAudioBytes += Number(report.bytesReceived || 0);
          }
          if (report.kind === "video" || report.mediaType === "video") {
            summary.inboundVideoBytes += Number(report.bytesReceived || 0);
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
    } catch (_e) {}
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
    state.iceConnected = false;
    state.lastIceState = "closed";
    state.lastConnectionState = "closed";
    state.handlers = null;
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
    listVideoDevices: listVideoDevices,
    getMediaStatsSummary: getMediaStatsSummary,
    classifyMediaError: classifyMediaError,
    endCall: endCall,
    fetchStatus: fetchStatus,
    assertAuthorizedSession: assertAuthorizedSession,
    getState: function () {
      return {
        muted: state.muted,
        cameraOff: state.cameraOff,
        hasSession: Boolean(state.session),
        connectionState: state.pc ? state.pc.connectionState : state.lastConnectionState,
        iceConnectionState: state.pc ? state.pc.iceConnectionState : state.lastIceState,
        iceConnected: state.iceConnected,
        pendingIceCount: state.pendingIce.length,
        remoteDescriptionSet: state.remoteDescriptionSet,
        hasLocalStream: Boolean(state.localStream),
        hasRemoteStream: Boolean(
          state.remoteStream && state.remoteStream.getTracks().length
        )
      };
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
