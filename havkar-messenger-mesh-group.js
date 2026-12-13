/**
 * HAVKAR — staging small full-mesh call helper (≤4 participants).
 * Each member holds one RTCPeerConnection per remote peer (voice-first).
 */
(function (root) {
  "use strict";

  var BUILD = "hm-mesh-group-20261213w";
  var MAX = 4;

  function MeshRoom(opts) {
    this.localUserId = String(opts.localUserId || "");
    this.memberIds = (opts.memberIds || []).map(String).slice(0, MAX);
    this.iceServers = opts.iceServers || [];
    this.signal = opts.signalFn;
    this.onRemoteStream = opts.onRemoteStream || function () {};
    this.pcs = new Map();
    this.localStream = null;
    this.sessionId = String(opts.sessionId || "");
  }

  MeshRoom.prototype.expectedPcCount = function () {
    return Math.max(0, this.memberIds.filter((id) => id !== this.localUserId).length);
  };

  MeshRoom.prototype.attachLocal = async function (stream) {
    this.localStream = stream;
    for (const [, pc] of this.pcs) {
      if (this.localStream) {
        this.localStream.getTracks().forEach(function (t) {
          pc.addTrack(t, this.localStream);
        }, this);
      }
    }
  };

  MeshRoom.prototype.ensurePeer = function (remoteUserId) {
    const rid = String(remoteUserId);
    if (rid === this.localUserId) return null;
    if (this.pcs.has(rid)) return this.pcs.get(rid);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const self = this;
    pc.ontrack = function (ev) {
      self.onRemoteStream(rid, ev.streams && ev.streams[0] ? ev.streams[0] : null);
    };
    pc.onicecandidate = function (ev) {
      if (ev.candidate && typeof self.signal === "function") {
        self.signal({
          kind: "mesh_ice",
          to_user_id: rid,
          candidate: ev.candidate
        });
      }
    };
    if (this.localStream) {
      this.localStream.getTracks().forEach(function (t) {
        pc.addTrack(t, self.localStream);
      });
    }
    this.pcs.set(rid, pc);
    return pc;
  };

  MeshRoom.prototype.shouldInitiate = function (remoteUserId) {
    return String(this.localUserId).localeCompare(String(remoteUserId)) < 0;
  };

  MeshRoom.prototype.createOffersToAll = async function () {
    const out = [];
    for (const mid of this.memberIds) {
      if (mid === this.localUserId) continue;
      if (!this.shouldInitiate(mid)) continue;
      const pc = this.ensurePeer(mid);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      out.push({ to_user_id: mid, sdp: offer });
      if (typeof this.signal === "function") {
        await this.signal({ kind: "mesh_offer", to_user_id: mid, sdp: offer });
      }
    }
    return out;
  };

  MeshRoom.prototype.handleRemoteOffer = async function (fromUserId, sdp) {
    if (this.shouldInitiate(fromUserId)) return false;
    const pc = this.ensurePeer(fromUserId);
    if (pc.signalingState !== "stable" && pc.signalingState !== "have-remote-offer") {
      return false;
    }
    await pc.setRemoteDescription(sdp);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    if (typeof this.signal === "function") {
      await this.signal({
        kind: "mesh_answer",
        to_user_id: fromUserId,
        sdp: answer
      });
    }
    return answer;
  };

  MeshRoom.prototype.handleRemoteAnswer = async function (fromUserId, sdp) {
    const pc = this.pcs.get(String(fromUserId));
    if (!pc) return false;
    if (pc.signalingState !== "have-local-offer") return false;
    try {
      await pc.setRemoteDescription(sdp);
      return true;
    } catch (_e) {
      return false;
    }
  };

  MeshRoom.prototype.handleIce = async function (fromUserId, candidate) {
    const pc = this.pcs.get(String(fromUserId));
    if (!pc || !candidate) return false;
    try {
      await pc.addIceCandidate(candidate);
      return true;
    } catch (_e) {
      return false;
    }
  };

  MeshRoom.prototype.statsSnapshot = function () {
    return {
      build: BUILD,
      localUserId: this.localUserId,
      members: this.memberIds.slice(),
      pcs: this.pcs.size,
      expected_pcs: this.expectedPcCount()
    };
  };

  MeshRoom.prototype.close = function () {
    for (const [, pc] of this.pcs) {
      try {
        pc.close();
      } catch (_e) {}
    }
    this.pcs.clear();
    if (this.localStream) {
      this.localStream.getTracks().forEach(function (t) {
        t.stop();
      });
    }
    this.localStream = null;
  };

  MeshRoom.prototype.setMuted = function (muted) {
    if (!this.localStream) return false;
    this.localStream.getAudioTracks().forEach(function (t) {
      t.enabled = !muted;
    });
    return true;
  };

  MeshRoom.prototype.setCameraEnabled = function (on) {
    if (!this.localStream) return false;
    var tracks = this.localStream.getVideoTracks();
    if (!tracks.length) return false;
    tracks.forEach(function (t) {
      t.enabled = !!on;
    });
    return true;
  };

  MeshRoom.prototype.restartIce = async function () {
    for (const [, pc] of this.pcs) {
      try {
        if (typeof pc.restartIce === "function") pc.restartIce();
      } catch (_e) {}
    }
  };

  function capacityNote() {
    return (
      "Group mesh max " +
      MAX +
      " participants (voice/video). Over that limit the call is blocked."
    );
  }

  root.HAVKAR_MESSENGER_MESH_GROUP = {
    BUILD: BUILD,
    MAX: MAX,
    MeshRoom: MeshRoom,
    capacityNote: capacityNote
  };
})(typeof window !== "undefined" ? window : globalThis);