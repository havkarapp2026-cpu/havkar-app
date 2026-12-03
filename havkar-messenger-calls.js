/**
 * HAVKAR Messenger WebRTC client (1:1 voice/video prep).
 * Refuses to open RTCPeerConnection without an authorized server session.
 * Does not invent TURN credentials. Production stays gated by server flags.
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
    currentVideoDeviceId: null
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
    return { iceServers: session.iceServers };
  }

  async function listVideoDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    var devices = await navigator.mediaDevices.enumerateDevices();
    state.videoDevices = devices.filter(function (d) {
      return d.kind === "videoinput";
    });
    return state.videoDevices;
  }

  async function getLocalMedia(modality) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("media_devices_unavailable");
    }
    var constraints = {
      audio: true,
      video:
        modality === "video"
          ? {
              facingMode: "user",
              width: { ideal: 1280 },
              height: { ideal: 720 }
            }
          : false
    };
    if (state.currentVideoDeviceId && modality === "video") {
      constraints.video = { deviceId: { exact: state.currentVideoDeviceId } };
    }
    state.localStream = await navigator.mediaDevices.getUserMedia(constraints);
    await listVideoDevices();
    return state.localStream;
  }

  async function startPeer(session, handlers) {
    handlers = handlers || {};
    assertAuthorizedSession(session);
    if (state.pc) await endCall();
    state.session = session;
    var modality = String(session.modality || "voice");
    var local = await getLocalMedia(modality);
    if (handlers.onLocalStream) handlers.onLocalStream(local);

    var pc = new RTCPeerConnection(iceFromSession(session));
    state.pc = pc;
    state.remoteStream = new MediaStream();

    local.getTracks().forEach(function (track) {
      pc.addTrack(track, local);
    });

    pc.ontrack = function (ev) {
      if (!ev.streams || !ev.streams[0]) return;
      ev.streams[0].getTracks().forEach(function (t) {
        state.remoteStream.addTrack(t);
      });
      if (handlers.onRemoteStream) handlers.onRemoteStream(state.remoteStream);
    };
    pc.onconnectionstatechange = function () {
      if (handlers.onConnectionState) handlers.onConnectionState(pc.connectionState);
    };
    pc.oniceconnectionstatechange = function () {
      if (handlers.onIceState) handlers.onIceState(pc.iceConnectionState);
    };
    pc.onicecandidate = function (ev) {
      if (handlers.onIceCandidate) handlers.onIceCandidate(ev.candidate || null);
    };

    return pc;
  }

  async function createOffer() {
    if (!state.pc) throw new Error("peer_not_started");
    var offer = await state.pc.createOffer();
    await state.pc.setLocalDescription(offer);
    return offer;
  }

  async function acceptRemoteDescription(desc) {
    if (!state.pc) throw new Error("peer_not_started");
    await state.pc.setRemoteDescription(desc);
  }

  async function createAnswer() {
    if (!state.pc) throw new Error("peer_not_started");
    var answer = await state.pc.createAnswer();
    await state.pc.setLocalDescription(answer);
    return answer;
  }

  async function addIceCandidate(candidate) {
    if (!state.pc || !candidate) return;
    await state.pc.addIceCandidate(candidate);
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

  async function endCall() {
    if (state.localStream) {
      state.localStream.getTracks().forEach(function (t) {
        t.stop();
      });
    }
    if (state.pc) {
      try {
        state.pc.close();
      } catch (_e) {}
    }
    state.pc = null;
    state.localStream = null;
    state.remoteStream = null;
    state.session = null;
    state.muted = false;
    state.cameraOff = false;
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
    createOffer: createOffer,
    createAnswer: createAnswer,
    acceptRemoteDescription: acceptRemoteDescription,
    addIceCandidate: addIceCandidate,
    toggleMute: toggleMute,
    setMuted: setMuted,
    toggleCamera: toggleCamera,
    setCameraOff: setCameraOff,
    listVideoDevices: listVideoDevices,
    endCall: endCall,
    fetchStatus: fetchStatus,
    assertAuthorizedSession: assertAuthorizedSession,
    getState: function () {
      return {
        muted: state.muted,
        cameraOff: state.cameraOff,
        hasSession: Boolean(state.session),
        connectionState: state.pc ? state.pc.connectionState : "new"
      };
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
