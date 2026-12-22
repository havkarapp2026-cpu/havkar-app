/**
 * HAVKAR Messenger — full-screen panels (Contacts / Channels / Settings / Call shells)
 * Dual-Inbox list stays the Chats tab. No fake live E2E calling.
 */
(function (global) {
  "use strict";

  var LS_SETTINGS = "havkar_messenger_settings_v1";
  var LS_CHANNELS = "havkar_messenger_channel_ids_v1";

  function $(id) {
    return document.getElementById(id);
  }

  function readSettings() {
    try {
      return JSON.parse(localStorage.getItem(LS_SETTINGS) || "{}") || {};
    } catch (_e) {
      return {};
    }
  }

  function writeSettings(next) {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(next || {}));
    } catch (_e) {}
  }

  function readChannelIds() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_CHANNELS) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_e) {
      return [];
    }
  }

  function writeChannelIds(ids) {
    try {
      localStorage.setItem(LS_CHANNELS, JSON.stringify(ids || []));
    } catch (_e) {}
  }

  function markChannelConversation(id) {
    if (!id) return;
    var ids = readChannelIds();
    if (ids.indexOf(id) === -1) {
      ids.push(id);
      writeChannelIds(ids);
    }
  }

  function isChannelConversation(conv) {
    if (!conv) return false;
    if (String(conv.kind || "") === "channel") return true;
    var ids = readChannelIds();
    if (ids.indexOf(conv.id) !== -1) return true;
    var title = String(conv.title || "");
    return /^#/.test(title) || /\[channel\]/i.test(title);
  }

  var panels = [
    "messageList",
    "hmContactsScreen",
    "hmChannelsScreen",
    "hmSettingsScreen",
    "hmCallsScreen",
    "hmNotificationsScreen",
    "hmPrivacyScreen",
    "hmCommunitiesScreen"
  ];

  var callLocalStream = null;
  var callTimer = null;
  var callSeconds = 0;
  var callActive = null;
  var callUserChannel = null;
  var callSessionChannel = null;
  var callRemoteAudioEl = null;
  var pendingIncoming = null;
  var ringAudioCtx = null;
  var ringOsc = null;
  var callPeerName = "";
  var callAwaitingOffer = false;
  var callSpeakerOn = true;
  var callMediaConnected = false;
  var callMediaBytesLive = false;
  var callRemoteAnswered = false;
  var callStatsTimer = null;
  var lastLocalOffer = null;
  /** Per-call signaling state machine — prevents dual-channel offer/answer races. */
  var callLocalAnswerSent = false;
  var callRemoteAnswerApplied = false;
  var callPeerSessionReady = false;
  var pendingOutboundIce = [];
  var callSignalGeneration = 0;
  var callMediaLiveAtMs = 0;
  var callStartedAtIso = "";
  var callCardPosted = false;
  var voiceIceRestartAttempted = false;
  var mediaIceRestartAttempted = false;
  /** tip-o: budgeted ICE/PC recovery (not one-shot). */
  var mediaIceRestartCount = 0;
  var MEDIA_ICE_RESTART_MAX = 4;
  var mediaStallRecovered = false;
  var mediaIceGiveUpTouched = false;
  /** Single in-flight ICE renegotiation — prevents glare double-restart. */
  var iceRestartInFlight = false;
  var iceRestartQueued = false;
  var iceRestartTimer = null;
  var ringExpireTimer = null;
  var RING_TTL_MS = 45000;
  var ringPatternTimer = null;
  var ringGainNode = null;
  var ringKind = "outgoing";
  var incomingKeepaliveTimer = null;
  var ringCatchupTimer = null;
  var pendingOfferByCallId = Object.create(null);
  /** Early ICE (caller→callee) before callee PC/remoteDescription — must not drop. */
  var pendingIceByCallId = Object.create(null);
  /** Durable answer/accept/offer poll — Realtime alone missed Owner↔Agata 2026-12-13. */
  var activeCallSignalPollTimer = null;
  var activeCallSignalCatchupTimers = [];
  var lastPolledSignalIdByCall = Object.create(null);
  var ACTIVE_SIGNAL_POLL_MS = 1200;
  var callTraceLog = [];
  var CACHE_BUST = "hm-wa-20261214b";
  var BUILD_ID = "hm-wa-20261214b";
  var PRIMARY_OWNER_USER_ID = "9b34b0bb-271a-49ee-aeb7-a9d28be06a06";
  var callAcceptAtMs = 0;
  var callConnectMs = null;
  var ownerDiagTimer = null;
  var ownerMeteredDiagLines = [];
  var ownerMeteredDiagAt = 0;
  var callNetQualityTimer = null;
  var callLowDataOn = false;
  var lastAppliedRestartSeq = 0;
  var prewarmIceByCallId = Object.create(null);
  var warmTurnPromise = null;
  var warmTurnAtMs = 0;
  /** Reuse subscribed Realtime user channels — subscribe-per-send added ~1–3s to dial→ring. */
  var outboundUserChannels = Object.create(null);
  var OUTBOUND_USER_CH_TTL_MS = 5 * 60 * 1000;
  var callGateCache = { at: 0, result: null };
  var lastKnownUserId = null;
  /** Shared talk-clock: server media_live_at, not each device's local increment. */
  var callMediaLiveServerMs = 0;
  var lastOfferResendAt = 0;
  var acceptInFlight = false;
  var lastEndTapAt = 0;
  var lastAcceptTapAt = 0;
  var HM_CALL_I18N = {
    fa: {
      peerFallback: "مخاطب",
      voiceCall: "تماس صوتی",
      videoCall: "تماس تصویری",
      waitingSession: "در انتظار جلسه…",
      incoming: "تماس ورودی",
      incomingVoiceFrom: "تماس صوتی از ",
      incomingVideoFrom: "تماس تصویری از ",
      incomingVoiceHint: "صوتی · قبول یا رد",
      incomingVideoHint: "ویدیو · قبول یا رد",
      otherTabIncoming: "تماس ورودی در تب دیگر نمایش داده می‌شود",
      accept: "قبول",
      reject: "رد",
      connecting: "در حال برقراری ارتباط…",
      ringing: "در حال زنگ",
      connected: "متصل",
      ending: "در حال قطع…",
      failed: "تماس ناموفق",
      permissionDenied:
        "مرورگر اجازه میکروفون/دوربین نداد. از قفل کنار آدرس → مجوزها → اجازه، سپس تلاش دوباره.",
      permWhy: "برای تماس، یک‌بار اجازه میکروفون (و دوربین برای تصویر) لازم است.",
      cameraOffPeer: "دوربین مخاطب خاموش است",
      minimise: "کوچک‌کردن",
      returnToCall: "بازگشت به تماس",
      permTitle: "مجوز میکروفون / دوربین",
      permClose: "متوجه شدم",
      waitingMedia: "قبول شد · منتظر فعال شدن رسانه…",
      mediaReady: "رسانه آماده",
      reconnecting: "در حال اتصال مجدد…",
      reconnectSent: "درخواست اتصال مجدد ارسال شد",
      reconnectFailed: "اتصال مجدد ناموفق — در حال تلاش دوباره…",
      reconnectGiveUp: "ارتباط قطع شد",
      mediaRecovering: "رسانه متوقف شد · تلاش برای بازیابی…",
      networkLost: "ارتباط شبکه قطع شد — تلاش برای اتصال مجدد…",
      connectedLive: "متصل · رسانه فعال",
      answerReceived: "پاسخ دریافت شد · در حال برقراری ارتباط…",
      ringingTo: "در حال زنگ زدن",
      waitingAccept: "منتظر قبول",
      noCallToReconnect: "تماسی برای اتصال مجدد نیست",
      callRejected: "تماس رد شد",
      callCancelled: "تماس لغو شد",
      missedLogged: "تماس بی‌پاسخ به‌عنوان ازدست‌رفته ثبت شد",
      cancelled: "تماس لغو شد",
      rejectedByPeer: "طرف مقابل رد کرد",
      hungByPeer: "طرف مقابل قطع کرد",
      negotiationBusy: "در حال هم‌زمان‌سازی ارتباط…",
      mediaArrived: "رسانهٔ مخاطب رسید · منتظر فعال شدن…",
      peerMediaArrived: "رسانهٔ مخاطب رسید",
      waitingVideo: "صدا فعال · منتظر تصویر…",
      ownerDiagTitle: "تشخیص تماس (فقط مالک)",
      upgradeToVideo: "ارتقای تصویری",
      downgradeToAudio: "فقط صدا",
      waitingModalityConsent: "منتظر رضایت مخاطب برای ویدیو…",
      waitingAudioConsent: "منتظر رضایت مخاطب برای فقط‌صدا…",
      modalityRequested: "درخواست ویدیو ارسال شد — منتظر رضایت",
      audioRequested: "درخواست فقط‌صدا ارسال شد — منتظر رضایت",
      modalityConsentPrompt: "مخاطب می‌خواهد به ویدیو برود. دوربین اجازه داده شود؟",
      audioConsentPrompt: "مخاطب می‌خواهد فقط صدا باشد. بدون دوربین ادامه؟",
      modalityAccepted: "ارتقای تصویری پذیرفته شد",
      audioAccepted: "به فقط‌صدا تغییر کرد",
      modalityRejected: "مخاطب ارتقای تصویری را رد کرد",
      audioRejected: "مخاطب تغییر به فقط‌صدا را رد کرد"
    },
    it: {
      peerFallback: "Contatto",
      voiceCall: "Chiamata vocale",
      videoCall: "Videochiamata",
      waitingSession: "In attesa della sessione…",
      incoming: "Chiamata in arrivo",
      incomingVoiceFrom: "Chiamata vocale da ",
      incomingVideoFrom: "Videochiamata da ",
      incomingVoiceHint: "Audio · Accetta o rifiuta",
      incomingVideoHint: "Video · Accetta o rifiuta",
      otherTabIncoming: "La chiamata in arrivo è mostrata in un’altra scheda",
      accept: "Accetta",
      reject: "Rifiuta",
      connecting: "Connessione in corso…",
      ringing: "Squillo",
      connected: "Connesso",
      ending: "Chiusura…",
      failed: "Chiamata non riuscita",
      permissionDenied:
        "Il browser ha negato microfono/fotocamera. Tocca il lucchetto accanto all’indirizzo → Autorizzazioni → Consenti, poi riprova.",
      permTitle: "Autorizzazione microfono / fotocamera",
      permClose: "Ho capito",
      waitingMedia: "Accettata · in attesa dei media…",
      mediaReady: "Media pronti",
      reconnecting: "Riconnessione…",
      reconnectSent: "Richiesta di riconnessione inviata",
      reconnectFailed: "Riconnessione non riuscita — nuovo tentativo…",
      reconnectGiveUp: "Connessione persa",
      mediaRecovering: "Media interrotti · ripristino…",
      networkLost: "Rete interrotta — riconnessione…",
      connectedLive: "Connesso · media attivi",
      answerReceived: "Risposta ricevuta · connessione…",
      ringingTo: "Chiamata in corso",
      waitingAccept: "in attesa di accettazione",
      noCallToReconnect: "Nessuna chiamata da riconnettere",
      callRejected: "Chiamata rifiutata",
      callCancelled: "Chiamata annullata",
      missedLogged: "Chiamata persa registrata",
      cancelled: "Chiamata annullata",
      rejectedByPeer: "Rifiutata dall’altro",
      hungByPeer: "Chiusa dall’altro",
      negotiationBusy: "Sincronizzazione della connessione…",
      mediaArrived: "Media ricevuti · in attesa di attivazione…",
      peerMediaArrived: "Media dell’altro ricevuti",
      waitingVideo: "Audio attivo · in attesa del video…",
      ownerDiagTitle: "Diagnostica chiamata (solo Owner)",
      upgradeToVideo: "Passa a video",
      downgradeToAudio: "Solo audio",
      waitingModalityConsent: "In attesa del consenso video…",
      waitingAudioConsent: "In attesa del consenso solo-audio…",
      modalityRequested: "Richiesta video inviata — in attesa del consenso",
      audioRequested: "Richiesta solo-audio inviata — in attesa del consenso",
      modalityConsentPrompt: "Il peer vuole passare al video. Consentire la fotocamera?",
      audioConsentPrompt: "Il peer vuole passare solo all’audio. Continuare senza fotocamera?",
      modalityAccepted: "Upgrade video accettato",
      audioAccepted: "Passato a solo audio",
      modalityRejected: "Il peer ha rifiutato l’upgrade video",
      audioRejected: "Il peer ha rifiutato il passaggio a solo audio"
    },
    en: {
      peerFallback: "Contact",
      voiceCall: "Voice call",
      videoCall: "Video call",
      waitingSession: "Waiting for session…",
      incoming: "Incoming call",
      incomingVoiceFrom: "Voice call from ",
      incomingVideoFrom: "Video call from ",
      incomingVoiceHint: "Voice · Accept or decline",
      incomingVideoHint: "Video · Accept or decline",
      otherTabIncoming: "Incoming call is shown in another tab",
      accept: "Accept",
      reject: "Decline",
      connecting: "Connecting…",
      ringing: "Ringing",
      connected: "Connected",
      ending: "Ending…",
      failed: "Call failed",
      permissionDenied:
        "Browser denied mic/camera. Tap the lock beside the address → Permissions → Allow, then retry.",
      permTitle: "Mic / camera permission",
      permClose: "Got it",
      waitingMedia: "Accepted · waiting for media…",
      mediaReady: "Media ready",
      reconnecting: "Reconnecting…",
      reconnectSent: "Reconnect request sent",
      reconnectFailed: "Reconnect failed — retrying…",
      reconnectGiveUp: "Connection lost",
      mediaRecovering: "Media stalled · recovering…",
      networkLost: "Network dropped — reconnecting…",
      connectedLive: "Connected · media live",
      answerReceived: "Answer received · connecting…",
      ringingTo: "Calling",
      waitingAccept: "waiting for answer",
      noCallToReconnect: "No active call to reconnect",
      callRejected: "Call declined",
      callCancelled: "Call cancelled",
      missedLogged: "Missed call logged",
      cancelled: "Call cancelled",
      rejectedByPeer: "Declined by peer",
      hungByPeer: "Peer hung up",
      negotiationBusy: "Syncing connection…",
      mediaArrived: "Peer media arrived · waiting to activate…",
      peerMediaArrived: "Peer media arrived",
      waitingVideo: "Audio up · waiting for video…",
      ownerDiagTitle: "Call diagnostics (Owner only)",
      upgradeToVideo: "Upgrade to video",
      downgradeToAudio: "Switch to audio",
      waitingModalityConsent: "Waiting for peer to accept video…",
      waitingAudioConsent: "Waiting for peer to accept audio-only…",
      modalityRequested: "Video upgrade requested — waiting for consent",
      audioRequested: "Audio switch requested — waiting for consent",
      modalityConsentPrompt: "Peer wants to switch to video. Allow camera?",
      audioConsentPrompt: "Peer wants to switch to audio-only. Continue without camera?",
      modalityAccepted: "Video upgrade accepted",
      audioAccepted: "Switched to audio",
      modalityRejected: "Peer declined video upgrade",
      audioRejected: "Peer declined audio switch"
    }
  };

  function callUiLang() {
    try {
      if (typeof global.hmUiLang === "function") return global.hmUiLang();
    } catch (_e) {}
    return currentUiLang();
  }

  function isPrimaryOwnerUser(user) {
    var id = (user && (user.id || user.user_id)) || lastKnownUserId || null;
    if (!id) return false;
    var ownerId =
      (global.HAVKAR_OPERATOR && global.HAVKAR_OPERATOR.primaryOwnerUserId) ||
      PRIMARY_OWNER_USER_ID;
    return String(id) === String(ownerId);
  }

  /**
   * Warm Metered TURN slot on boot / before dial so session_create hits cache
   * instead of a cold Metered mint (~2.5s). Auth-gated; no secrets stored client-side.
   */
  async function warmTurnCredentialOnce(force) {
    var now = Date.now();
    if (!force && warmTurnPromise && now - warmTurnAtMs < 10 * 60 * 1000) {
      return warmTurnPromise;
    }
    warmTurnAtMs = now;
    warmTurnPromise = (async function () {
      try {
        var user = await currentUser();
        if (!user) return { ok: false, error: "no_user" };
        var sess = null;
        try {
          var client = await getClient();
          if (client && client.auth && client.auth.getSession) {
            sess = await client.auth.getSession();
          }
        } catch (_s) {}
        var token =
          sess &&
          sess.data &&
          sess.data.session &&
          sess.data.session.access_token;
        if (!token) return { ok: false, error: "no_token" };
        var res = await fetch("/api/messenger-calls", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token
          },
          body: JSON.stringify({ action: "messenger_calls_warm_turn" })
        });
        var body = await res.json().catch(function () {
          return null;
        });
        hmCallTrace("warm_turn", {
          ok: !!(body && body.ok),
          cache_hit: !!(body && body.cache_hit),
          ice: body && body.iceServers ? body.iceServers.length : 0
        });
        return body || { ok: false };
      } catch (err) {
        hmCallTrace("warm_turn_fail", {
          message: (err && err.message) || "warm"
        });
        return { ok: false, error: (err && err.message) || "warm" };
      }
    })();
    return warmTurnPromise;
  }

  async function prewarmIncomingCallIce(payload) {
    if (!payload || !payload.call_id) return;
    var callId = String(payload.call_id);
    if (prewarmIceByCallId[callId]) return;
    prewarmIceByCallId[callId] = { startedAt: Date.now(), iceServers: null };
    try {
      if (payload.iceServers && payload.iceServers.length) {
        var enriched =
          global.HAVKAR_MESSENGER_CALLS &&
          global.HAVKAR_MESSENGER_CALLS.enrichIceServers
            ? global.HAVKAR_MESSENGER_CALLS.enrichIceServers(payload.iceServers)
            : payload.iceServers;
        prewarmIceByCallId[callId].iceServers = enriched;
        payload.iceServers = enriched;
        if (pendingIncoming && String(pendingIncoming.call_id) === callId) {
          pendingIncoming.iceServers = enriched;
        }
        hmCallTrace("ice_prewarm_from_ring", {
          call_id: callId,
          iceServerCount: enriched.length
        });
      }
      // Optional fresher mint for callee — never blocks ring UI.
      var user = await currentUser();
      if (!user) return;
      var sess = null;
      try {
        var client = await getClient();
        if (client && client.auth && client.auth.getSession) {
          sess = await client.auth.getSession();
        }
      } catch (_s) {}
      var token =
        sess &&
        sess.data &&
        sess.data.session &&
        sess.data.session.access_token;
      if (!token) return;
      var res = await fetch("/api/messenger-calls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({ action: "messenger_calls_ephemeral_ice" })
      });
      var body = await res.json().catch(function () {
        return null;
      });
      if (
        body &&
        body.ok &&
        body.iceServers &&
        body.iceServers.length &&
        (!payload.iceServers || !payload.iceServers.length)
      ) {
        prewarmIceByCallId[callId].iceServers = body.iceServers;
        payload.iceServers = body.iceServers;
        if (pendingIncoming && String(pendingIncoming.call_id) === callId) {
          pendingIncoming.iceServers = body.iceServers;
        }
        hmCallTrace("ice_prewarm_mint", {
          call_id: callId,
          iceServerCount: body.iceServers.length
        });
      }
    } catch (err) {
      hmCallTrace("ice_prewarm_fail", {
        call_id: callId,
        error: (err && err.message) || "prewarm"
      });
    }
  }

  function stopOwnerCallDiagnostics() {
    if (ownerDiagTimer) {
      try {
        clearInterval(ownerDiagTimer);
      } catch (_e) {}
    }
    ownerDiagTimer = null;
    stopCallNetQualityMonitor();
    var el = $("hmOwnerCallDiag");
    if (el) {
      el.textContent = "";
    }
    var wrap = $("hmOwnerCallDiagWrap");
    if (wrap) {
      wrap.hidden = true;
      try {
        wrap.open = false;
      } catch (_o) {}
    }
  }

  function refreshOwnerCallDiagnostics(forceShow) {
    var el = $("hmOwnerCallDiag");
    var wrap = $("hmOwnerCallDiagWrap");
    if (!el) return;
    var userId = lastKnownUserId;
    var ownerId =
      (global.HAVKAR_OPERATOR && global.HAVKAR_OPERATOR.primaryOwnerUserId) ||
      PRIMARY_OWNER_USER_ID;
    if (!userId || String(userId) !== String(ownerId)) {
      el.textContent = "";
      if (wrap) wrap.hidden = true;
      return;
    }
    if (!callActive && !forceShow) {
      if (wrap) wrap.hidden = true;
      return;
    }
    var api = global.HAVKAR_MESSENGER_CALLS;
    var snap =
      api && api.getDiagnosticsSnapshot
        ? api.getDiagnosticsSnapshot({
            tip: BUILD_ID,
            sw: null,
            role: callActive && callActive.role
          })
        : {};
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        snap.sw = "controlled";
      }
    } catch (_sw) {}
    var tipShown =
      (global.HAVKAR_MESSENGER_BUILD_ID &&
        String(global.HAVKAR_MESSENGER_BUILD_ID)) ||
      BUILD_ID;
    var iceMode =
      (callActive && callActive.ice_mode) ||
      (callActive && callActive.session && callActive.session.ice_mode) ||
      "-";
    var hasTurn =
      snap.iceUrlKinds && Number(snap.iceUrlKinds.turn) + Number(snap.iceUrlKinds.turns) > 0
        ? "yes"
        : "no";
    var lines = [
      callT("ownerDiagTitle", "Call diagnostics (Owner only)"),
      "tip=" + tipShown,
      "asset_tip=" + BUILD_ID,
      "role=" + ((callActive && callActive.role) || "-"),
      "sig=" + (snap.signalingState || "-"),
      "ice=" + (snap.iceConnectionState || "-"),
      "pc=" + (snap.connectionState || "-"),
      "policy=" + (snap.iceTransportPolicy || "-"),
      "ice_mode=" + iceMode,
      "has_turn=" + hasTurn,
      "gen=" + (snap.negotiationGen != null ? snap.negotiationGen : "-"),
      "seq=" + (snap.iceRestartSeq != null ? snap.iceRestartSeq : "-"),
      "iceServers=" + (snap.iceServerCount != null ? snap.iceServerCount : "-"),
      "urls stun/turn/turns/tcp/443=" +
        ((snap.iceUrlKinds &&
          [
            snap.iceUrlKinds.stun,
            snap.iceUrlKinds.turn,
            snap.iceUrlKinds.turns,
            snap.iceUrlKinds.tcp,
            snap.iceUrlKinds.tls443
          ].join("/")) ||
          "-"),
      "connectMs=" + (callConnectMs != null ? callConnectMs : "-"),
      "mediaLive=" + (callMediaBytesLive ? "yes" : "no"),
      "pendingIce=" + (snap.pendingIceCount != null ? snap.pendingIceCount : "-"),
      "netQ=" + (snap.networkQuality || "-"),
      "rttMs=" + (snap.lastRttMs != null ? snap.lastRttMs : "-"),
      "bitrateKbps=" + (snap.adaptiveBitrateKbps != null ? snap.adaptiveBitrateKbps : "-"),
      "lowData=" + (snap.lowDataMode ? "on" : "off"),
      "screen=" + (snap.screenSharing ? "on" : "off"),
      "reconnecting=" + (snap.reconnecting ? "yes" : "no"),
      "groupCap=" +
        ((snap.groupCallCapacity && snap.groupCallCapacity.verified_participants) || 2) +
        " mesh (group UI hidden)"
    ];
    if (api && api.getMediaStatsSummary) {
      api.getMediaStatsSummary().then(function (sum) {
        if (!el || el.hidden) return;
        var path =
          ((sum && sum.selectedLocalCandidateType) || "-") +
          "/" +
          ((sum && sum.selectedRemoteCandidateType) || "-");
        var extra = [
          "path=" + path + (sum && sum.selectedPairRelay ? " (relay)" : ""),
          "Ain=" + ((sum && sum.inboundAudioBytes) || 0),
          "Aout=" + ((sum && sum.outboundAudioBytes) || 0),
          "Vin=" + ((sum && sum.inboundVideoBytes) || 0),
          "Vout=" + ((sum && sum.outboundVideoBytes) || 0),
          "rtt=" + ((sum && sum.currentRoundTripTimeMs) != null ? sum.currentRoundTripTimeMs : "-")
        ];
        el.textContent = lines.concat(extra).concat(ownerMeteredDiagLines || []).join("\n");
      });
    }
    el.textContent = lines.concat(ownerMeteredDiagLines || []).join("\n");
    if (wrap) {
      wrap.hidden = false;
      var sum = wrap.querySelector("summary");
      if (sum) {
        sum.textContent =
          "Diag · tip=" +
          tipShown +
          " · sig=" +
          (snap.signalingState || "-") +
          " · media=" +
          (callMediaBytesLive ? "yes" : "no");
      }
    } else {
      el.hidden = false;
    }
    maybeRefreshOwnerMeteredDiag();
  }

  function maybeRefreshOwnerMeteredDiag() {
    var now = Date.now();
    if (now - ownerMeteredDiagAt < 15000) return;
    ownerMeteredDiagAt = now;
    var headers = { "Content-Type": "application/json" };
    var tokenPromise = Promise.resolve(null);
    try {
      if (global.HAVKAR_SUPABASE_SESSION && global.HAVKAR_SUPABASE_SESSION.getAccessToken) {
        tokenPromise = global.HAVKAR_SUPABASE_SESSION.getAccessToken();
      }
    } catch (_t) {}
    tokenPromise
      .then(function (token) {
        if (token) headers.Authorization = "Bearer " + token;
        return fetch("/api/messenger-calls", {
          method: "POST",
          headers: headers,
          body: JSON.stringify({
            action: "messenger_calls_metered_diagnostics",
            include_charges: true
          })
        });
      })
      .then(function (res) {
        return res && res.json ? res.json() : null;
      })
      .then(function (body) {
        if (!body || body.ok !== true) {
          ownerMeteredDiagLines = [
            "metered=fetch_failed",
            "err=" +
              String(
                (body && (body.error || body.note)) || "empty_or_non_ok"
              ).slice(0, 80),
            "api_cannot_show=client_getStats_path,per_call_GB,dashboard_if_list_400"
          ];
          return;
        }
        var u = body.usage || {};
        var c = body.credentials || {};
        var w = body.warm_cache || {};
        var ch = body.usage_charges || {};
        ownerMeteredDiagLines = [
          "metered_usage_gb=" +
            (u.usage_in_gb != null ? u.usage_in_gb : "-") +
            "/" +
            (u.quota_in_gb != null ? u.quota_in_gb : "0.5"),
          "cap_warn=" + (u.cap_warning || (u.near_cap ? "NEAR_CAP" : "ok")),
          "cred_list_ok=" + (c.list_ok ? "yes" : "no"),
          "cred_listed_active=" +
            (c.listed_active != null ? c.listed_active : "-") +
            (c.zero_active_is_authoritative === false
              ? " (list_unreliable≠0)"
              : ""),
          "warm_cache=" +
            (w.valid ? "valid" : "none") +
            " src=" +
            (w.source || "-") +
            " exp=" +
            (w.expires_in_sec != null ? w.expires_in_sec : "-"),
          "slot=" + (body.slot_label || "-"),
          "pending_usd=" +
            (ch.pending_total_usd != null ? ch.pending_total_usd : "n/a") +
            " n=" +
            (ch.pending_count != null ? ch.pending_count : "-"),
          "api_cannot_show=" +
            ((body.api_cannot_show && body.api_cannot_show[0]) ||
              "see server list")
        ];
      })
      .catch(function () {
        ownerMeteredDiagLines = ["metered=network_error"];
      });
  }

  function startOwnerCallDiagnostics() {
    stopOwnerCallDiagnostics();
    var ownerId =
      (global.HAVKAR_OPERATOR && global.HAVKAR_OPERATOR.primaryOwnerUserId) ||
      PRIMARY_OWNER_USER_ID;
    if (!lastKnownUserId || String(lastKnownUserId) !== String(ownerId)) return;
    refreshOwnerCallDiagnostics(true);
    ownerDiagTimer = setInterval(function () {
      refreshOwnerCallDiagnostics(true);
    }, 1000);
  }

  function hmOwnerDiagEnabled() {
    try {
      return !!(
        global.__HM_OWNER_DIAG__ ||
        /hm_diag=1/i.test(String(location.search || ""))
      );
    } catch (_e) {
      return false;
    }
  }

  function updateCallNetQualityUi() {
    var el = $("hmCallNetQuality");
    if (!el || !callActive || !hmOwnerDiagEnabled()) {
      if (el) el.hidden = true;
      return;
    }
    var api = global.HAVKAR_MESSENGER_CALLS;
    if (!api || !api.refreshNetworkQuality) return;
    api.refreshNetworkQuality().then(function (q) {
      if (!el || !callActive || !hmOwnerDiagEnabled()) return;
      var label =
        (q && q.quality) ||
        "unknown";
      var rtt = q && q.rttMs != null ? q.rttMs + "ms" : "-";
      var relay = q && q.selectedPairRelay ? "TURN" : "direct";
      el.textContent =
        callT("netQuality", "Network") +
        ": " +
        label +
        " · " +
        rtt +
        " · " +
        relay +
        (callLowDataOn ? " · low-data" : "");
      el.hidden = false;
      el.setAttribute("data-quality", label);
    });
  }

  function startCallNetQualityMonitor() {
    stopCallNetQualityMonitor();
    updateCallNetQualityUi();
    callNetQualityTimer = setInterval(updateCallNetQualityUi, 2500);
  }

  function stopCallNetQualityMonitor() {
    if (callNetQualityTimer) {
      try {
        clearInterval(callNetQualityTimer);
      } catch (_e) {}
    }
    callNetQualityTimer = null;
    var el = $("hmCallNetQuality");
    if (el) el.hidden = true;
  }

  function callT(key, fallback) {
    var pack = HM_CALL_I18N[callUiLang()] || HM_CALL_I18N.en;
    return (pack && pack[key]) || fallback || key;
  }

  function applyCallShellI18n() {
    try {
      var shell = $("hmCallShell");
      if (shell) {
        shell.setAttribute("dir", hmDirForLang(callUiLang()));
      }
      var title = $("hmCallShellTitle");
      var mode = shell && shell.getAttribute("data-mode");
      if (title && (!callActive || !callRemoteAnswered)) {
        title.textContent =
          mode === "video" ? callT("videoCall", "Video call") : callT("voiceCall", "Voice call");
      }
      [
        ["hmIncomingAccept", "accept"],
        ["hmIncomingReject", "reject"],
        ["hmCallMute", "permissionDenied"],
        ["hmCallShellEnd", "ending"]
      ].forEach(function () {});
      function setBtnLabel(el, label) {
        if (!el) return;
        el.setAttribute("aria-label", label);
        var icon = el.querySelector("i");
        el.textContent = "";
        if (icon) el.appendChild(icon);
        el.appendChild(document.createTextNode(" " + label));
      }
      setBtnLabel($("hmIncomingAccept"), callT("accept", "Accept"));
      setBtnLabel($("hmIncomingReject"), callT("reject", "Decline"));
      var endBtn = $("hmCallShellEnd");
      if (endBtn) endBtn.setAttribute("aria-label", callT("ending", "End"));
      var incomingCard = document.querySelector("#hmIncomingCall .hm-incoming-card");
      if (incomingCard) {
        incomingCard.setAttribute("dir", hmDirForLang(callUiLang()));
      }
      var permTitle = $("hmMediaPermissionTitle");
      if (permTitle) permTitle.textContent = callT("permTitle", "Mic / camera permission");
      var permBody = $("hmMediaPermissionBody");
      if (permBody) permBody.textContent = callT("permissionDenied", "");
      var permClose = $("hmMediaPermissionClose");
      if (permClose) permClose.textContent = callT("permClose", "Got it");
      var permCard = document.querySelector("#hmMediaPermissionGuide .hm-media-permission-card");
      if (permCard) {
        permCard.setAttribute("dir", hmDirForLang(callUiLang()));
      }
    } catch (_i18n) {}
  }
  var lastIncomingUiAtMs = 0;
  var lastHangupLocalAtMs = 0;
  var lastHangupPeerUiAtMs = 0;
  var closeShellInFlight = null;

  /** Secure diagnostic gate — never show English tech under peer in normal UI. */
  function isSecureDiagEnabled() {
    try {
      var q = new URLSearchParams(String(location.search || ""));
      if (q.get("hm_diag") === "1" || q.get("hm_secure_diag") === "1") return true;
      if (String(localStorage.getItem("hm_secure_diag") || "") === "1") return true;
    } catch (_e) {}
    return false;
  }

  function markDialPhase(step, extra) {
    var now = Date.now();
    var pnow =
      typeof performance !== "undefined" && performance.now
        ? performance.now()
        : now;
    try {
      if (!global.__HM_DIAL_P0) {
        global.__HM_DIAL_T0 = now;
        global.__HM_DIAL_P0 = pnow;
        global.__HM_DIAL_PHASES = [];
      }
      var row = {
        step: String(step || ""),
        t: now,
        rel_ms: Math.round(pnow - global.__HM_DIAL_P0),
        extra: extra || null
      };
      global.__HM_DIAL_PHASES = (global.__HM_DIAL_PHASES || []).concat([row]);
    } catch (_ph) {}
    hmCallTrace("phase_" + String(step || ""), extra || null);
  }

  function markRingPhase(step, extra) {
    var now = Date.now();
    try {
      global.__HM_RING_PHASES = (global.__HM_RING_PHASES || []).concat([
        { step: String(step || ""), t: now, extra: extra || null }
      ]);
    } catch (_rp) {}
    hmCallTrace("ring_phase_" + String(step || ""), extra || null);
  }

  function resetDialPhases() {
    try {
      global.__HM_DIAL_T0 = 0;
      global.__HM_DIAL_P0 = 0;
      global.__HM_DIAL_PHASES = [];
    } catch (_rd) {}
  }

  function newCallUuid() {
    try {
      if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
    } catch (_u) {}
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  /** Full call pipeline instrumentation — console always; strip only with secure diag. */
  function hmCallTrace(step, detail) {
    var row = {
      t: Date.now(),
      step: String(step || ""),
      detail: detail || null
    };
    callTraceLog.push(row);
    if (callTraceLog.length > 80) callTraceLog.shift();
    try {
      global.__HM_CALL_TRACE = callTraceLog.slice();
    } catch (_e) {}
    try {
      console.log("[HM_CALL]", row.step, detail || "");
    } catch (_e2) {}
    var strip = $("hmCallTraceStrip");
    if (!strip) return;
    if (!isSecureDiagEnabled()) {
      strip.hidden = true;
      strip.textContent = "";
      return;
    }
    var msg =
      row.step +
      (detail && detail.code
        ? " · " + detail.code
        : detail && detail.message
          ? " · " + String(detail.message).slice(0, 60)
          : detail && typeof detail === "string"
            ? " · " + detail.slice(0, 60)
            : "");
    strip.textContent = msg;
    strip.hidden = false;
  }

  async function dispatchIncomingCallPush(opts) {
    var o = opts || {};
    if (!o.conversationId || !o.callId) return { ok: false, reason: "missing_ids" };
    var client = await getClient();
    var session = client && client.auth ? await client.auth.getSession() : null;
    var token =
      session &&
      session.data &&
      session.data.session &&
      session.data.session.access_token;
    if (!token) return { ok: false, reason: "no_session" };
    var res = await fetch("/api/chat-notify?action=notify_call", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token
      },
      body: JSON.stringify({
        conversation_id: o.conversationId,
        call_id: o.callId,
        modality: o.modality === "video" ? "video" : "voice",
        event: "incoming",
        caller_name: String(o.callerName || "HAVKAR").slice(0, 80)
      })
    });
    var body = await res.json().catch(function () {
      return {};
    });
    hmCallTrace("call_push_dispatch", {
      http: res.status,
      token_count: body.token_count,
      ok: body.ok
    });
    return { ok: res.ok && body.ok !== false, body: body };
  }

  function clearCallPushNotify(callId) {
    if (!callId || !navigator.serviceWorker || !navigator.serviceWorker.controller) {
      return;
    }
    try {
      navigator.serviceWorker.controller.postMessage({
        type: "havkar_clear_call_notify",
        call_id: String(callId)
      });
    } catch (_e) {}
  }

  async function dispatchMissedCallPush(opts) {
    var o = opts || {};
    if (!o.conversationId || !o.callId) return { ok: false, reason: "missing_ids" };
    var client = await getClient();
    var session = client && client.auth ? await client.auth.getSession() : null;
    var token =
      session &&
      session.data &&
      session.data.session &&
      session.data.session.access_token;
    if (!token) return { ok: false, reason: "no_session" };
    try {
      var res = await fetch("/api/chat-notify?action=notify_call", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({
          conversation_id: o.conversationId,
          call_id: o.callId,
          modality: o.modality === "video" ? "video" : "voice",
          event: "missed",
          caller_name: String(o.callerName || "HAVKAR").slice(0, 80)
        })
      });
      var body = await res.json().catch(function () {
        return {};
      });
      hmCallTrace("call_push_missed", {
        http: res.status,
        token_count: body.token_count,
        ok: body.ok
      });
      return { ok: res.ok && body.ok !== false, body: body };
    } catch (err) {
      return { ok: false, reason: String(err && err.message) };
    }
  }

  /** Closed-browser tray clear — peer gets call_clear push (same tag) so ring drops. */
  async function dispatchCallPushClear(opts) {
    var o = opts || {};
    if (!o.conversationId || !o.callId) return { ok: false, reason: "missing_ids" };
    var client = await getClient();
    var session = client && client.auth ? await client.auth.getSession() : null;
    var token =
      session &&
      session.data &&
      session.data.session &&
      session.data.session.access_token;
    if (!token) return { ok: false, reason: "no_session" };
    try {
      var res = await fetch("/api/chat-notify?action=notify_call", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({
          conversation_id: o.conversationId,
          call_id: o.callId,
          modality: o.modality === "video" ? "video" : "voice",
          event: o.event || "clear",
          caller_name: String(o.callerName || "HAVKAR").slice(0, 80)
        })
      });
      var body = await res.json().catch(function () {
        return {};
      });
      hmCallTrace("call_push_clear", {
        http: res.status,
        cleared: body.cleared,
        event: body.event || o.event,
        token_count: body.token_count
      });
      return { ok: res.ok && body.ok !== false, body: body };
    } catch (err) {
      hmCallTrace("call_push_clear_fail", {
        message: (err && err.message) || "clear_fail"
      });
      return { ok: false, reason: (err && err.message) || "clear_fail" };
    }
  }

  function hideAllPanels() {
    panels.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.hidden = true;
      if (id === "messageList") el.style.display = "none";
    });
    var chat = $("chatScreen");
    if (chat) {
      chat.style.display = "none";
      chat.hidden = true;
    }
    document.querySelectorAll(".hm-nav-item").forEach(function (btn) {
      btn.classList.remove("active");
      btn.setAttribute("aria-current", "false");
    });
    var fab = $("hmFabNewChat");
    if (fab) fab.style.display = "none";
  }

  var SETTINGS_SCROLL_KEY = "havkar_hm_settings_scroll_v1";
  var settingsScrollSaved = 0;

  function visiblePanelIdNow() {
    var i;
    for (i = 0; i < panels.length; i++) {
      var node = $(panels[i]);
      if (node && !node.hidden) return panels[i];
    }
    return "";
  }

  function currentWindowScroll() {
    try {
      return Math.max(
        window.scrollY || 0,
        (document.documentElement && document.documentElement.scrollTop) || 0,
        (document.body && document.body.scrollTop) || 0
      );
    } catch (_e) {
      return 0;
    }
  }

  function saveSettingsScroll() {
    var y = currentWindowScroll();
    settingsScrollSaved = y;
    try {
      sessionStorage.setItem(SETTINGS_SCROLL_KEY, String(y));
    } catch (_s) {}
  }

  function restoreSettingsScroll() {
    var y = settingsScrollSaved;
    try {
      var raw = sessionStorage.getItem(SETTINGS_SCROLL_KEY);
      if (raw != null && raw !== "") y = Number(raw) || y;
    } catch (_r) {}
    var apply = function () {
      try {
        window.scrollTo(0, y);
        if (document.documentElement) document.documentElement.scrollTop = y;
        if (document.body) document.body.scrollTop = y;
      } catch (_a) {}
    };
    apply();
    setTimeout(apply, 40);
    setTimeout(apply, 180);
  }

  function showPanel(panelId, navId) {
    var fromPanel = visiblePanelIdNow();
    if (fromPanel === "hmSettingsScreen" && panelId !== "hmSettingsScreen") {
      saveSettingsScroll();
    }
    hideAllPanels();
    var el = $(panelId);
    if (el) {
      el.hidden = false;
      if (panelId === "messageList") el.style.display = "";
      var restoreSettings =
        panelId === "hmSettingsScreen" &&
        (fromPanel === "hmPrivacyScreen" ||
          fromPanel === "hmNotificationsScreen" ||
          fromPanel === "hmCommunitiesScreen");
      try {
        if (restoreSettings) {
          restoreSettingsScroll();
        } else {
          el.scrollTop = 0;
          window.scrollTo(0, 0);
        }
      } catch (_sc) {}
    }
    var nav = $(navId);
    if (nav) {
      nav.classList.add("active");
      nav.setAttribute("aria-current", "page");
    }
    if (panelId === "hmContactsScreen") {
      if (typeof global.refreshContactsConsentCard === "function") {
        global.refreshContactsConsentCard();
      }
      refreshContacts();
    }
    if (panelId === "hmChannelsScreen") refreshChannels();
    if (panelId === "hmSettingsScreen") {
      refreshSettings();
      loadPrivacyPrefsFromServer()
        .then(function () {
          refreshSettings();
          if (restoreSettings) restoreSettingsScroll();
        })
        .catch(function () {
          if (restoreSettings) restoreSettingsScroll();
        });
      if (restoreSettings) restoreSettingsScroll();
    }
    if (panelId === "hmCallsScreen") refreshCallsHub();
    if (panelId === "hmNotificationsScreen") refreshNotifications();
    if (panelId === "hmPrivacyScreen") refreshPrivacy();
  }

  function ensureMarketBanner(on) {
    var list = $("messageList");
    if (!list) return;
    var banner = $("hmMarketBanner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "hmMarketBanner";
      banner.className = "hm-market-banner";
      var packB = HM_I18N[currentUiLang()] || HM_I18N.en || HM_I18N.fa;
      banner.textContent =
        packB.marketBanner ||
        packB.marketHint ||
        "Market · buy/sell, jobs and listing chats — separate from Personal";
      var switchEl = list.querySelector(".inbox-switch");
      if (switchEl && switchEl.parentNode) {
        switchEl.parentNode.insertBefore(banner, switchEl.nextSibling);
      } else {
        list.insertBefore(banner, list.firstChild);
      }
    }
    banner.hidden = !on;
  }

  function goChats(opts) {
    opts = opts || {};
    hideAllPanels();
    var chat = $("chatScreen");
    if (chat && !(global.state && global.state.currentConversationId)) {
      chat.style.display = "none";
      chat.hidden = true;
    }
    var list = $("messageList");
    if (list) {
      list.hidden = false;
      list.style.display = "";
    }
    var inbox = opts.inbox || "personal";
    if (global.state) {
      global.state.activeInbox = inbox;
      if (typeof syncInboxChrome === "function") syncInboxChrome();
      if (typeof renderConversationList === "function") renderConversationList();
      else if (typeof loadConversations === "function") loadConversations();
    }
    ensureMarketBanner(inbox === "market");
    try {
      window.scrollTo(0, 0);
      if (list) list.scrollTop = 0;
    } catch (_sc2) {}
    var navId = inbox === "market" ? "hmNavMarket" : "hmNavChats";
    var nav = $(navId);
    if (nav) {
      nav.classList.add("active");
      nav.setAttribute("aria-current", "page");
    }
    var fab = $("hmFabNewChat");
    if (fab) fab.style.display = "";
  }

  function goMarket() {
    goChats({ inbox: "market" });
  }

  async function getClient() {
    return global.supabaseClient || null;
  }

  /**
   * Prefer chat.html state.currentUser (from verified boot session).
   * Do NOT call auth.getUser() alone — it can fail/network-null while a real
   * local session exists, which previously forced Settings to show «مهمان».
   */
  async function currentUser() {
    if (global.state && global.state.currentUser && global.state.currentUser.id) {
      lastKnownUserId = String(global.state.currentUser.id);
      return global.state.currentUser;
    }
    var client = await getClient();
    if (!client) return null;
    try {
      var sess = await client.auth.getSession();
      var fromSession =
        sess && sess.data && sess.data.session && sess.data.session.user;
      if (fromSession) {
        lastKnownUserId = String(fromSession.id);
        if (global.state) global.state.currentUser = fromSession;
        return fromSession;
      }
    } catch (_e) {}
    return null;
  }

  function publicDisplayName(user) {
    if (!user) return "";
    var meta = user.user_metadata || {};
    return (
      meta.full_name ||
      meta.name ||
      meta.username ||
      user.email ||
      "کاربر HAVKAR"
    );
  }

  function avatarLetter(name) {
    var s = String(name || "?").trim();
    return (s.charAt(0) || "?").toUpperCase();
  }

  function contactRowHtml(item) {
    var name = item.name || item.email || "کاربر HAVKAR";
    var sub = item.subtitle || item.email || "";
    var uid = String(item.id || "");
    var online = item.online ? '<span class="hm-online-dot" title="آنلاین"></span>' : "";
    return (
      '<div class="hm-person-row" data-user-id="' +
      uid +
      '" data-display-name="' +
      String(name).replace(/"/g, "&quot;") +
      '">' +
      '<span class="hm-avatar">' +
      avatarLetter(name) +
      online +
      "</span>" +
      '<span class="hm-person-meta"><strong class="notranslate" translate="no" data-i18n-ignore>' +
      escapeHtml(name) +
      "</strong><span>" +
      escapeHtml(sub) +
      "</span></span>" +
      '<span class="hm-person-actions">' +
      '<button type="button" class="hm-person-act" data-contact-action="message" data-user-id="' +
      uid +
      '" aria-label="پیام"><i class="fas fa-comment-dots"></i></button>' +
      "</span></div>"
    );
  }

  async function openPersonalDmWithPeer(uid, opts) {
    opts = opts || {};
    var client = await getClient();
    var me = await currentUser();
    if (!client || !me) {
      if (typeof redirectToLogin === "function") redirectToLogin();
      return null;
    }
    var created = await client.rpc("havkar_get_or_create_personal_dm", {
      p_peer_id: uid
    });
    if (created.error) throw created.error;
    var rowOut = Array.isArray(created.data) ? created.data[0] : created.data;
    if (rowOut) {
      var knownName = String(opts.displayName || rowOut.peer_display_name || rowOut.peer_full_name || "").trim();
      if (knownName) {
        rowOut.peer_display_name = knownName;
        rowOut.peer_full_name = knownName;
      }
    }
    goChats({ inbox: "personal" });
    if (rowOut && typeof openConversation === "function") {
      await openConversation(rowOut);
    } else if (typeof loadConversations === "function") {
      await loadConversations();
    }
    if (
      opts.thenCall &&
      rowOut &&
      !(global.HAVKAR_MESSAGES_SIMPLE || global.HAVKAR_MESSAGES_ONLY)
    ) {
      var peerName =
        (opts.displayName ||
          rowOut.peer_display_name ||
          rowOut.title ||
          "مخاطب HAVKAR");
      stampCallTargetButtons(rowOut, uid);
      openCallShell(opts.thenCall === "video" ? "video" : "voice", {
        conversationId: rowOut.id,
        peerId: uid,
        conversation: rowOut,
        peerName: peerName
      });
    }
    return rowOut;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  var contactsLoadSeq = 0;
  async function refreshContacts() {
    var list = $("hmContactsList");
    var empty = $("hmContactsEmpty");
    if (!list) return;
    var seq = ++contactsLoadSeq;
    var contactsPack = HM_I18N[currentUiLang()] || HM_I18N.en || HM_I18N.fa;
    list.innerHTML = '<div class="hm-loading"><i class="fas fa-circle-notch fa-spin"></i> ' + escapeHtml(contactsPack.contactsLoading || "Loading contacts…") + "</div>";
    if (empty) empty.hidden = true;
    var user = await currentUser();
    if (seq !== contactsLoadSeq) return;
    if (!user) {
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent = contactsPack.contactsNeedLogin || "Sign in to see contacts.";
      }
      return;
    }

    var peers = [];
    var seen = {};
    function addPeer(item) {
      var id = String((item && item.id) || "");
      if (!id || id === String(user.id) || seen[id]) return;
      seen[id] = true;
      peers.push(item);
    }

    try {
      if (typeof global.loadConversations === "function") {
        await Promise.race([
          global.loadConversations(),
          new Promise(function (resolve) {
            setTimeout(resolve, 6000);
          })
        ]);
      }
    } catch (_load) {
      if (seq !== contactsLoadSeq) return;
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent = contactsPack.contactsLoadFail || "Could not load contacts. Try again.";
      }
      return;
    }
    if (seq !== contactsLoadSeq) return;

    try {
      var client0 = await getClient();
      if (client0) {
        var stored = await client0
          .from("messenger_contacts")
          .select("contact_user_id,display_name")
          .eq("owner_id", user.id)
          .order("display_name", { ascending: true })
          .limit(200);
        if (!stored.error && Array.isArray(stored.data)) {
          stored.data.forEach(function (row) {
            addPeer({
              id: row.contact_user_id,
              name: row.display_name || contactsPack.contactsHavkarUser || "HAVKAR user",
              subtitle: contactsPack.contactsSaved || "Saved contact",
              online: false
            });
          });
        }
      }
    } catch (_store) {}

    try {
      var convs =
        (global.state &&
          Array.isArray(global.state.allConversations) &&
          global.state.allConversations) ||
        (global.state && Array.isArray(global.state.conversations) && global.state.conversations) ||
        [];
      convs.forEach(function (c) {
        if (!c || c.is_group) return;
        var other =
          String(c.buyer_id) === String(user.id)
            ? c.seller_id
            : String(c.seller_id) === String(user.id)
              ? c.buyer_id
              : null;
        addPeer({
          id: other,
          name:
            c.peer_display_name ||
            c._peerName ||
            c.peer_full_name ||
            (c.inbox_kind === "personal" ? "" : c.title) ||
            contactsPack.contactsFallback || "Contact",
          subtitle: contactsPack.contactsRecent || "Recent chat · Personal/Market",
          online: false
        });
      });
    } catch (_e) {}

    try {
      var missing = peers.filter(function (p) {
        return !p.name || p.name === "مخاطب" || p.name === "کاربر HAVKAR" || p.name === (contactsPack.contactsFallback || "Contact") || p.name === (contactsPack.contactsHavkarUser || "HAVKAR user");
      });
      if (missing.length) {
        var nameClient = await getClient();
        if (nameClient) {
          var resolved = await nameClient.rpc("havkar_resolve_messenger_peer_names", {
            p_user_ids: missing.map(function (p) { return p.id; })
          });
          if (!resolved.error && Array.isArray(resolved.data)) {
            var nameMap = {};
            resolved.data.forEach(function (row) {
              if (row && row.id) nameMap[String(row.id)] = row.full_name || row.display_name || "";
            });
            peers.forEach(function (p) {
              var next = nameMap[String(p.id)];
              if (next && !/@/.test(next) && !/^\+?\d[\d\s-]{6,}$/.test(next)) p.name = next;
            });
            peers.forEach(function (p) {
              if (!p.name || p.name === "مخاطب" || p.name === (contactsPack.contactsFallback || "Contact") || /@/.test(p.name)) {
                p.name = contactsPack.contactsHavkarUser || "HAVKAR user";
              }
            });
          }
        }
      }
    } catch (_names) {}

    var q = ($("hmContactsSearch") && $("hmContactsSearch").value) || "";
    q = String(q).trim();
    if (q.length >= 2) {
      try {
        var client = await getClient();
        if (client) {
          var rpc = await client.rpc("havkar_search_messenger_users", { p_query: q });
          if (!rpc.error && Array.isArray(rpc.data)) {
            rpc.data.forEach(function (u) {
              addPeer({
                id: u.id || u.user_id,
                name: u.display_name || u.full_name || contactsPack.contactsHavkarUser || "HAVKAR user",
                subtitle: [u.city, u.country].filter(Boolean).join(" · ") || (contactsPack.contactsSearchHit || "Public name · search result"),
                online: !!u.is_online
              });
            });
          }
        }
      } catch (_e2) {
        if (seq !== contactsLoadSeq) return;
        list.innerHTML = "";
        if (empty) {
          empty.hidden = false;
          empty.querySelector("p").textContent = contactsPack.contactsSearchFail || "Contact search failed. Try again.";
        }
        return;
      }
    }

    if (seq !== contactsLoadSeq) return;
    if (!list.isConnected) return;
    if (!peers.length) {
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent =
          q.length >= 2
            ? (contactsPack.contactsSearchEmpty || "No results for this search.")
            : (contactsPack.contactsEmptyHint || "No contacts yet. Search or invite friends.");
      }
      return;
    }
    if (empty) empty.hidden = true;
    list.innerHTML = peers.map(contactRowHtml).join("");
  }

  async function refreshChannels() {
    var list = $("hmChannelsList");
    var empty = $("hmChannelsEmpty");
    if (!list) return;
    list.innerHTML = '<div class="hm-loading"><i class="fas fa-circle-notch fa-spin"></i> بارگذاری کانال‌ها…</div>';
    var user = await currentUser();
    var rows = [];
    try {
      var convs =
        (global.state && Array.isArray(global.state.conversations) && global.state.conversations) ||
        [];
      convs.forEach(function (c) {
        if (!c) return;
        if (isChannelConversation(c) || (c.is_group && /^#|کانال|channel/i.test(String(c.title || "")))) {
          rows.push({
            id: c.id,
            title: c.title || "کانال",
            members: "گروه/کانال شما",
            verified: false
          });
        }
      });
    } catch (_e) {}

    // Official discover entry — not ref demo data; opens create/follow flow
    rows.unshift({
      id: "__official__",
      title: "HAVKAR Official",
      members: "کانال رسمی · دنبال‌کردن با ساخت گفت‌وگوی کانال",
      verified: true
    });

    if (!user) {
      list.innerHTML =
        '<div class="hm-channel-card official"><div class="hm-channel-icon">H</div><div><strong>HAVKAR Official</strong><span>پس از ورود می‌توانید کانال بسازید یا دنبال کنید</span></div></div>';
      if (empty) empty.hidden = true;
      return;
    }

    list.innerHTML = rows
      .map(function (r) {
        return (
          '<button type="button" class="hm-channel-card' +
          (r.verified ? " official" : "") +
          '" data-channel-id="' +
          escapeHtml(r.id) +
          '">' +
          '<div class="hm-channel-icon">' +
          (r.verified ? "✓" : avatarLetter(r.title)) +
          "</div>" +
          "<div><strong>" +
          escapeHtml(r.title) +
          (r.verified ? ' <i class="fas fa-circle-check" style="color:var(--hm-accent)"></i>' : "") +
          "</strong><span>" +
          escapeHtml(r.members) +
          "</span></div></button>"
        );
      })
      .join("");
    if (empty) empty.hidden = rows.length > 1;
  }

  function currentUiLang() {
    try {
      var raw = String(
        localStorage.getItem("havkar_language") ||
          localStorage.getItem("selectedLanguage") ||
          localStorage.getItem("language") ||
          document.documentElement.lang ||
          "fa"
      ).toLowerCase();
      var code = raw.split(/[-_]/)[0];
      var known = {
        fa: 1,
        en: 1,
        it: 1,
        ar: 1,
        ckb: 1,
        kmr: 1,
        tr: 1,
        de: 1,
        fr: 1,
        es: 1,
        ru: 1,
        ur: 1,
        zh: 1,
        hi: 1,
        ja: 1,
        ko: 1,
        sv: 1,
        pt: 1,
        nl: 1,
        pl: 1,
        id: 1
      };
      if (known[code]) return code;
      if (raw.indexOf("fa") === 0) return "fa";
      if (raw.indexOf("it") === 0) return "it";
      if (raw.indexOf("en") === 0) return "en";
      if (raw.indexOf("sv") === 0) return "sv";
      if (raw.indexOf("kmr") === 0) return "kmr";
      if (raw.indexOf("ckb") === 0) return "ckb";
      return "en";
    } catch (_e) {
      return "fa";
    }
  }

  function hmDirForLang(code) {
    return code === "fa" || code === "ar" || code === "ckb" || code === "ur" || code === "he"
      ? "rtl"
      : "ltr";
  }

  var HM_I18N = {
    fa: {
      messengerTitle: "پیام‌ها",
      newConversation: "گفت‌وگوی جدید",
      conversations: "مکالمات",
      zeroChats: "۰ گفت‌وگو",
      conversationCountSuffix: "گفت‌وگو",
      inboxLoadingCount: "در حال بارگذاری…",
      share: "اشتراک",
      group: "گروه",
      contacts: "مخاطبان",
      voiceCall: "تماس صوتی",
      videoCall: "تماس تصویری",
      appearance: "پوسته",
      themeDark: "تیره زمردی",
      themeLight: "روشن زمردی",
      settings: "تنظیمات",
      chats: "گفت‌وگو",
      calls: "تماس‌ها",
      channels: "کانال‌ها",
      communities: "اجتماعات",
      personal: "شخصی",
      market: "بازار",
      all: "همه",
      unread: "خوانده‌نشده",
      groups: "گروه‌ها",
      noMessages: "هنوز پیامی نیست",
      retry: "تلاش دوباره",
      send: "ارسال",
      typeMessage: "پیام بنویسید…",
      personalMessage: "پیام شخصی",
      marketChat: "گفتگوی بازار",
      typing: "در حال نوشتن…",
      online: "آنلاین",
      personalInbox: "صندوق شخصی",
      marketInbox: "صندوق بازار",
      personalConversationsTitle: "گفت‌وگوهای شخصی",
      marketConversationsTitle: "گفت‌وگوهای بازار",
      sessionsTitle: "دستگاه‌های متصل",
      sessionsHint: "جلسه‌های فعال حساب شما. می‌توانید دستگاه‌های دیگر را قطع کنید.",
      sessionsRevokeOthers: "قطع نشست‌های آزمایشی",
      sessionsReal: "نشست‌های واقعی",
      sessionsTest: "نشست‌های آزمایشی",
      sessionsCurrent: "همین دستگاه",
      sessionsRevoke: "قطع",
      sessionsEmpty: "جلسه‌ای ثبت نشده",
      sessionsRevoked: "جلسه قطع شد",
      sessionsAutomated: "نشست خودکار / آزمایشی",
      sessionsBrowser: "مرورگر / دستگاه",
      sessionsUnknown: "کلاینت نامشخص",
      sessionsMore: "نشست‌های بیشتر"
    },
    it: {
      messengerTitle: "Messaggi",
      newConversation: "Nuova conversazione",
      conversations: "Conversazioni",
      zeroChats: "0 chat",
      conversationCountSuffix: "chat",
      inboxLoadingCount: "Caricamento…",
      share: "Condividi",
      group: "Gruppo",
      contacts: "Contatti",
      voiceCall: "Chiamata vocale",
      videoCall: "Videochiamata",
      appearance: "Aspetto",
      themeDark: "Smeraldo scuro",
      themeLight: "Smeraldo chiaro",
      settings: "Impostazioni",
      chats: "Chat",
      calls: "Chiamate",
      channels: "Canali",
      communities: "Community",
      personal: "Personale",
      market: "Mercato",
      all: "Tutti",
      unread: "Non letti",
      groups: "Gruppi",
      noMessages: "Ancora nessun messaggio",
      retry: "Riprova",
      send: "Invia",
      typeMessage: "Scrivi un messaggio…",
      personalMessage: "Messaggio personale",
      marketChat: "Chat mercato",
      typing: "Sta scrivendo…",
      online: "Online",
      personalInbox: "Posta personale",
      marketInbox: "Posta mercato",
      personalConversationsTitle: "Conversazioni personali",
      marketConversationsTitle: "Conversazioni mercato",
      sessionsTitle: "Dispositivi collegati",
      sessionsHint: "Sessioni attive del tuo account. Puoi disconnettere gli altri dispositivi.",
      sessionsRevokeOthers: "Disconnetti le sessioni di test",
      sessionsReal: "Sessioni reali",
      sessionsTest: "Sessioni di test",
      sessionsCurrent: "Questo dispositivo",
      sessionsRevoke: "Disconnetti",
      sessionsEmpty: "Nessuna sessione",
      sessionsRevoked: "Sessione revocata",
      sessionsAutomated: "Sessione automatica / di test",
      sessionsBrowser: "Browser / dispositivo",
      sessionsUnknown: "Client sconosciuto"
    },
    en: {
      messengerTitle: "Messages",
      newConversation: "New conversation",
      conversations: "Conversations",
      zeroChats: "0 chats",
      conversationCountSuffix: "chats",
      inboxLoadingCount: "Loading…",
      share: "Share",
      group: "Group",
      contacts: "Contacts",
      voiceCall: "Voice call",
      videoCall: "Video call",
      appearance: "Appearance",
      themeDark: "Dark emerald",
      themeLight: "Light emerald",
      settings: "Settings",
      chats: "Chats",
      calls: "Calls",
      channels: "Channels",
      communities: "Communities",
      personal: "Personal",
      market: "Market",
      all: "All",
      unread: "Unread",
      groups: "Groups",
      noMessages: "No messages yet",
      retry: "Try again",
      send: "Send",
      typeMessage: "Type a message…",
      personalMessage: "Personal message",
      marketChat: "Market chat",
      typing: "Typing…",
      online: "Online",
      personalInbox: "Personal inbox",
      marketInbox: "Market inbox",
      personalConversationsTitle: "Personal conversations",
      marketConversationsTitle: "Market conversations",
      sessionsTitle: "Connected devices",
      sessionsHint: "Active sessions for your account. You can revoke other devices.",
      sessionsRevokeOthers: "Sign out test sessions",
      sessionsReal: "Real sessions",
      sessionsTest: "Test sessions",
      sessionsCurrent: "This device",
      sessionsRevoke: "Revoke",
      sessionsEmpty: "No sessions listed",
      sessionsRevoked: "Session revoked",
      sessionsAutomated: "Automated / test session",
      sessionsBrowser: "Browser / device",
      sessionsUnknown: "Unknown client",
      sessionsMore: "More sessions"
    },
    sv: {
      messengerTitle: "Meddelanden",
      newConversation: "Ny konversation",
      conversations: "Konversationer",
      zeroChats: "0 chattar",
      conversationCountSuffix: "chattar",
      inboxLoadingCount: "Laddar…",
      share: "Dela",
      group: "Grupp",
      contacts: "Kontakter",
      voiceCall: "Röstsamtal",
      videoCall: "Videosamtal",
      appearance: "Utseende",
      themeDark: "Mörk smaragd",
      themeLight: "Ljus smaragd",
      settings: "Inställningar",
      chats: "Chattar",
      calls: "Samtal",
      channels: "Kanaler",
      communities: "Gemenskaper",
      personal: "Personligt",
      market: "Marknad",
      all: "Alla",
      unread: "Olästa",
      groups: "Grupper",
      noMessages: "Inga meddelanden ännu",
      retry: "Försök igen",
      send: "Skicka",
      typeMessage: "Skriv ett meddelande…",
      personalMessage: "Personligt meddelande",
      marketChat: "Marknadschatt",
      typing: "Skriver…",
      online: "Online",
      personalInbox: "Personlig inkorg",
      marketInbox: "Marknadsinkorg",
      personalConversationsTitle: "Personliga konversationer",
      marketConversationsTitle: "Marknadskonversationer",
      sessionsTitle: "Anslutna enheter",
      sessionsHint: "Aktiva sessioner för ditt konto. Du kan koppla från andra enheter.",
      sessionsRevokeOthers: "Logga ut andra enheter",
      sessionsCurrent: "Denna enhet",
      sessionsRevoke: "Koppla från",
      sessionsEmpty: "Inga sessioner",
      sessionsRevoked: "Session avslutad",
      sessionsAutomated: "Automatisk / testsession",
      sessionsBrowser: "Webbläsare / enhet",
      sessionsUnknown: "Okänd klient"
    },
    ckb: {
      messengerTitle: "پەیامەکان",
      newConversation: "گفتوگۆی نوێ",
      conversations: "گفتوگۆکان",
      zeroChats: "٠ گفتوگۆ",
      conversationCountSuffix: "گفتوگۆ",
      inboxLoadingCount: "بارکردن…",
      share: "هاوبەشکردن",
      group: "گرووپ",
      contacts: "پەیوەندییەکان",
      voiceCall: "پەیوەندی دەنگی",
      videoCall: "پەیوەندی ڤیدیۆ",
      appearance: "ڕووکار",
      themeDark: "زەمەردی تاریک",
      themeLight: "زەمەردی ڕووناک",
      settings: "ڕێکخستنەکان",
      chats: "گفتوگۆ",
      calls: "پەیوەندییەکان",
      channels: "کەناڵەکان",
      communities: "کۆمەڵگەکان",
      personal: "کەسی",
      market: "بازاڕ",
      all: "هەموو",
      unread: "نەخوێندراو",
      groups: "گرووپەکان",
      noMessages: "هێشتا پەیام نییە",
      retry: "دووبارە",
      send: "ناردن",
      typeMessage: "پەیام بنووسە…",
      personalMessage: "پەیامی کەسی",
      marketChat: "گفتوگۆی بازاڕ",
      typing: "دەنووسێت…",
      online: "سەرهێڵ",
      personalInbox: "سندووقی کەسی",
      marketInbox: "سندووقی بازاڕ",
      personalConversationsTitle: "گفتوگۆ کەسییەکان",
      marketConversationsTitle: "گفتوگۆکانی بازاڕ",
      sessionsTitle: "ئامێرە پەیوەندیدارەکان",
      sessionsHint: "دانیشتنە چالاکەکانی هەژمارەکەت. دەتوانیت ئامێرەکانی تر ببڕیت.",
      sessionsRevokeOthers: "بڕینی ئامێرەکانی تر",
      sessionsCurrent: "ئەم ئامێرە",
      sessionsRevoke: "بڕین",
      sessionsEmpty: "هیچ دانیشتنێک نییە",
      sessionsRevoked: "دانیشتن بڕا",
      sessionsAutomated: "دانیشتنی خۆکار / تاقیکردنەوە",
      sessionsBrowser: "وێبگەڕ / ئامێر",
      sessionsUnknown: "کلایەنتی نەناسراو"
    },
    kmr: {
      messengerTitle: "Peyam",
      newConversation: "Axaftina nû",
      conversations: "Axaftin",
      zeroChats: "0 axaftin",
      conversationCountSuffix: "axaftin",
      inboxLoadingCount: "Tê barkirin…",
      share: "Parve bike",
      group: "Kom",
      contacts: "Têkilî",
      voiceCall: "Bangê dengî",
      videoCall: "Bangê vîdyoyê",
      appearance: "Xuyanî",
      themeDark: "Zemerrê tarî",
      themeLight: "Zemerrê ronî",
      settings: "Mîheng",
      chats: "Axaftin",
      calls: "Bang",
      channels: "Kanal",
      communities: "Civak",
      personal: "Kesane",
      market: "Bazar",
      all: "Hemû",
      unread: "Nexwendî",
      groups: "Kom",
      noMessages: "Hê peyam tune",
      retry: "Dîsa biceribîne",
      send: "Bişîne",
      typeMessage: "Peyamê binivîse…",
      personalMessage: "Peyama kesane",
      marketChat: "Axaftina bazarê",
      typing: "Dinivîse…",
      online: "Serhêl",
      personalInbox: "Qutiya kesane",
      marketInbox: "Qutiya bazarê",
      personalConversationsTitle: "Axaftinên kesane",
      marketConversationsTitle: "Axaftinên bazarê",
      sessionsTitle: "Amûrên girêdayî",
      sessionsHint: "Danişînên çalak ên hesabê te. Tu dikarî amûrên din jê bikî.",
      sessionsRevokeOthers: "Amûrên din jê bike",
      sessionsCurrent: "Ev amûr",
      sessionsRevoke: "Jê bike",
      sessionsEmpty: "Danişîn tune",
      sessionsRevoked: "Danişîn hate jêbirin",
      sessionsAutomated: "Danişîna otomatîk / testê",
      sessionsBrowser: "Gerok / amûr",
      sessionsUnknown: "Xerîdarê nenas"
    },
    hi: {
      messengerTitle: "संदेश",
      newConversation: "नई बातचीत",
      conversations: "बातचीत",
      zeroChats: "0 चैट",
      conversationCountSuffix: "चैट",
      inboxLoadingCount: "लोड हो रहा है…",
      share: "साझा करें",
      group: "समूह",
      contacts: "संपर्क",
      voiceCall: "वॉइस कॉल",
      videoCall: "वीडियो कॉल",
      appearance: "दिखावट",
      themeDark: "गहरा पन्ना",
      themeLight: "हल्का पन्ना",
      themeDarkShort: "गहरा",
      themeLightShort: "हल्का",
      settings: "सेटिंग्स",
      chats: "चैट",
      calls: "कॉल",
      channels: "चैनल",
      communities: "समुदाय",
      personal: "व्यक्तिगत",
      market: "बाज़ार",
      marketHint: "खरीद-बिक्री, काम, सेवाएँ और अन्य व्यावसायिक चैट",
      all: "सभी",
      unread: "अपठित",
      groups: "समूह",
      noMessages: "अभी कोई संदेश नहीं",
      retry: "फिर कोशिश करें",
      send: "भेजें",
      typeMessage: "संदेश लिखें…",
      personalMessage: "व्यक्तिगत संदेश",
      marketChat: "बाज़ार चैट",
      typing: "लिख रहे हैं…",
      online: "ऑनलाइन",
      personalInbox: "व्यक्तिगत इनबॉक्स",
      marketInbox: "बाज़ार इनबॉक्स",
      personalConversationsTitle: "व्यक्तिगत बातचीत",
      marketConversationsTitle: "बाज़ार बातचीत",
      sessionsTitle: "जुड़े डिवाइस",
      sessionsHint: "आपके खाते के सक्रिय सत्र। आप अन्य डिवाइस काट सकते हैं।",
      sessionsRevokeOthers: "परीक्षण सत्र साइन आउट करें",
      sessionsReal: "वास्तविक सत्र",
      sessionsTest: "परीक्षण सत्र",
      sessionsCurrent: "यह डिवाइस",
      sessionsRevoke: "काटें",
      sessionsEmpty: "कोई सत्र नहीं",
      sessionsRevoked: "सत्र काट दिया गया",
      sessionsAutomated: "स्वचालित / परीक्षण सत्र",
      sessionsBrowser: "ब्राउज़र / डिवाइस",
      sessionsUnknown: "अज्ञात क्लाइंट",
      sessionsMore: "और सत्र",
      notifSection: "सूचनाएँ",
      notifMessage: "नया संदेश सूचित करें",
      notifGroup: "समूह सूचना",
      notifChannel: "चैनल सूचना",
      previewText: "संदेश पाठ पूर्वावलोकन",
      notifVibrate: "सूचना कंपन",
      pushStatusTitle: "ब्राउज़र सूचना स्थिति",
      pushEnable: "सूचनाएँ सक्षम करें",
      appLockLocal: "ऐप लॉक (स्थानीय अनुस्मारक)",
      privacySecurity: "गोपनीयता और सुरक्षा",
      privacySecurityHint: "ब्लॉक · अंतिम देखा · सत्र",
      notifInbox: "सूचना इनबॉक्स",
      notifInboxHint: "संदेश · समूह · चैनल",
      language: "भाषा",
      welcomePage: "स्वागत पृष्ठ",
      welcomePageHint: "लॉगिन / खाता बनाएँ",
      logout: "साइन आउट",
      logoutHint: "इस डिवाइस से साइन आउट"
    }
  };

  (function addInboxLanguagePacks() {
    var labels = {"it": {"personal": "Personale", "market": "Mercato", "personalInbox": "Posta personale", "marketInbox": "Posta del mercato", "personalConversationsTitle": "Conversazioni personali", "marketConversationsTitle": "Conversazioni del mercato"}, "de": {"personal": "Persönlich", "market": "Markt", "personalInbox": "Persönlicher Posteingang", "marketInbox": "Markt-Posteingang", "personalConversationsTitle": "Persönliche Unterhaltungen", "marketConversationsTitle": "Marktunterhaltungen"}, "fr": {"personal": "Personnel", "market": "Marché", "personalInbox": "Boîte personnelle", "marketInbox": "Boîte du marché", "personalConversationsTitle": "Conversations personnelles", "marketConversationsTitle": "Conversations du marché"}, "es": {"personal": "Personal", "market": "Mercado", "personalInbox": "Bandeja personal", "marketInbox": "Bandeja del mercado", "personalConversationsTitle": "Conversaciones personales", "marketConversationsTitle": "Conversaciones del mercado"}, "pt": {"personal": "Pessoal", "market": "Mercado", "personalInbox": "Caixa pessoal", "marketInbox": "Caixa do mercado", "personalConversationsTitle": "Conversas pessoais", "marketConversationsTitle": "Conversas do mercado"}, "nl": {"personal": "Persoonlijk", "market": "Markt", "personalInbox": "Persoonlijke inbox", "marketInbox": "Marktinbox", "personalConversationsTitle": "Persoonlijke gesprekken", "marketConversationsTitle": "Marktgesprekken"}, "sv": {"personal": "Personligt", "market": "Marknad", "personalInbox": "Personlig inkorg", "marketInbox": "Marknadsinkorg", "personalConversationsTitle": "Personliga konversationer", "marketConversationsTitle": "Marknadskonversationer"}, "pl": {"personal": "Osobiste", "market": "Rynek", "personalInbox": "Skrzynka osobista", "marketInbox": "Skrzynka rynku", "personalConversationsTitle": "Rozmowy osobiste", "marketConversationsTitle": "Rozmowy rynkowe"}, "id": {"personal": "Pribadi", "market": "Pasar", "personalInbox": "Kotak masuk pribadi", "marketInbox": "Kotak masuk pasar", "personalConversationsTitle": "Percakapan pribadi", "marketConversationsTitle": "Percakapan pasar"}, "zh": {"personal": "个人", "market": "市集", "personalInbox": "个人收件箱", "marketInbox": "市集收件箱", "personalConversationsTitle": "个人会话", "marketConversationsTitle": "市集会话"}, "ja": {"personal": "個人", "market": "マーケット", "personalInbox": "個人受信箱", "marketInbox": "マーケット受信箱", "personalConversationsTitle": "個人の会話", "marketConversationsTitle": "マーケットの会話"}, "ko": {"personal": "개인", "market": "마켓", "personalInbox": "개인 받은편지함", "marketInbox": "마켓 받은편지함", "personalConversationsTitle": "개인 대화", "marketConversationsTitle": "마켓 대화"}, "hi": {"personal": "व्यक्तिगत", "market": "बाज़ार", "personalInbox": "व्यक्तिगत इनबॉक्स", "marketInbox": "बाज़ार इनबॉक्स", "personalConversationsTitle": "व्यक्तिगत बातचीत", "marketConversationsTitle": "बाज़ार बातचीत"}, "ru": {"personal": "Личное", "market": "Рынок", "personalInbox": "Личные входящие", "marketInbox": "Входящие рынка", "personalConversationsTitle": "Личные беседы", "marketConversationsTitle": "Беседы рынка"}, "ckb": {"personal": "کەسی", "market": "بازاڕ", "personalInbox": "سندوقی کەسی", "marketInbox": "سندوقی بازاڕ", "personalConversationsTitle": "گفتوگۆ کەسییەکان", "marketConversationsTitle": "گفتوگۆکانی بازاڕ"}, "kmr": {"personal": "Kesane", "market": "Bazar", "personalInbox": "Qutiya kesane", "marketInbox": "Qutiya bazarê", "personalConversationsTitle": "Axaftinên kesane", "marketConversationsTitle": "Axaftinên bazarê"}, "tr": {"personal": "Kişisel", "market": "Pazar", "personalInbox": "Kişisel gelen kutusu", "marketInbox": "Pazar gelen kutusu", "personalConversationsTitle": "Kişisel konuşmalar", "marketConversationsTitle": "Pazar konuşmaları"}, "ar": {"personal": "شخصي", "market": "السوق", "personalInbox": "الصندوق الشخصي", "marketInbox": "صندوق السوق", "personalConversationsTitle": "المحادثات الشخصية", "marketConversationsTitle": "محادثات السوق"}, "fa": {"personal": "شخصی", "market": "بازار", "personalInbox": "صندوق شخصی", "marketInbox": "صندوق بازار", "personalConversationsTitle": "گفتگوهای شخصی", "marketConversationsTitle": "گفتگوهای بازار"}, "ur": {"personal": "ذاتی", "market": "مارکیٹ", "personalInbox": "ذاتی ان باکس", "marketInbox": "مارکیٹ ان باکس", "personalConversationsTitle": "ذاتی گفتگو", "marketConversationsTitle": "مارکیٹ گفتگو"}};
    Object.keys(labels).forEach(function (code) {
      if (!HM_I18N.en) return;
      if (!HM_I18N[code]) {
        HM_I18N[code] = {};
        Object.keys(HM_I18N.en).forEach(function (key) { HM_I18N[code][key] = HM_I18N.en[key]; });
      }
      Object.keys(labels[code]).forEach(function (key) { HM_I18N[code][key] = labels[code][key]; });
      var chrome = {
        de: { chats: "Unterhaltungen", contacts: "Kontakte", settings: "Einstellungen", inboxLoadingCount: "Laden…", conversationCountSuffix: "Unterhaltungen", all: "Alle", unread: "Ungelesen" },
        fr: { chats: "Discussions", contacts: "Contacts", settings: "Réglages", inboxLoadingCount: "Chargement…", all: "Tous", unread: "Non lus" },
        es: { chats: "Chats", contacts: "Contactos", settings: "Ajustes", inboxLoadingCount: "Cargando…", all: "Todos", unread: "No leídos" },
        pt: { chats: "Conversas", contacts: "Contactos", settings: "Definições", inboxLoadingCount: "A carregar…", all: "Todos", unread: "Não lidas" },
        nl: { chats: "Chats", contacts: "Contacten", settings: "Instellingen", inboxLoadingCount: "Laden…", all: "Alle", unread: "Ongelezen" },
        pl: { chats: "Czaty", contacts: "Kontakty", settings: "Ustawienia", inboxLoadingCount: "Ładowanie…", all: "Wszystkie", unread: "Nieprzeczytane" },
        id: { chats: "Obrolan", contacts: "Kontak", settings: "Pengaturan", inboxLoadingCount: "Memuat…", all: "Semua", unread: "Belum dibaca" },
        zh: { chats: "聊天", contacts: "联系人", settings: "设置", inboxLoadingCount: "加载中…", all: "全部", unread: "未读" },
        ja: { chats: "チャット", contacts: "連絡先", settings: "設定", inboxLoadingCount: "読み込み中…", all: "すべて", unread: "未読" },
        ko: { chats: "채팅", contacts: "연락처", settings: "설정", inboxLoadingCount: "불러오는 중…", all: "전체", unread: "읽지 않음" },
        ru: { chats: "Чаты", contacts: "Контакты", settings: "Настройки", inboxLoadingCount: "Загрузка…", all: "Все", unread: "Непрочитанные" },
        tr: { chats: "Sohbetler", contacts: "Kişiler", settings: "Ayarlar", inboxLoadingCount: "Yükleniyor…", all: "Tümü", unread: "Okunmamış" },
        ar: { chats: "المحادثات", contacts: "جهات الاتصال", settings: "الإعدادات", inboxLoadingCount: "جارٍ التحميل…", all: "الكل", unread: "غير مقروء" },
        ur: { chats: "چیٹس", contacts: "رابطے", settings: "ترتیبات", inboxLoadingCount: "لوڈ ہو رہا ہے…", all: "سب", unread: "نہ پڑھے گئے" }
      };
      if (chrome[code]) {
        Object.keys(chrome[code]).forEach(function (key) { HM_I18N[code][key] = chrome[code][key]; });
      }
    });
  })();

  /* Merge shared settings chrome keys into base packs */
  (function enrichHmSettingsKeys() {
    var shared = {
      en: {
        themeDarkShort: "Dark",
        themeLightShort: "Light",
        notifSection: "Notifications",
        notifMessage: "New message alerts",
        notifGroup: "Group alerts",
        notifChannel: "Channel alerts",
        previewText: "Message text preview",
        notifVibrate: "Notification vibration",
        pushStatusTitle: "Browser notification status",
        pushEnable: "Enable notifications",
        appLockLocal: "App lock (local reminder)",
        privacySecurity: "Privacy & security",
        privacySecurityHint: "Blocked · last seen · sessions",
        notifInbox: "Notification inbox",
        notifScreenTitle: "Notifications",
        notifEmpty: "No notifications",
        notifLoading: "Loading notifications…",
        notifNeedLogin: "Sign in to see notifications",
        notifReadFail: "Could not read notifications",
        notifInboxHint: "Messages · groups · channels",
        language: "Language",
        marketHint: "Buy & sell · work",
        welcomePage: "Welcome page",
        welcomePageHint: "Sign in / create account",
        logout: "Sign out",
        logoutHint: "Sign out on this device",
        marketBanner: "Market · buy/sell, jobs and listing chats — separate from Personal",
        privacyTitle: "Privacy",
        privacyLastSeen: "Last seen / online",
        privacyPhoto: "Profile photo for contacts",
        privacyReceipts: "Read receipts (for the other person)",
        blockedUsers: "Blocked users",
        blockedEmpty: "No blocked users",
        contactsTitle: "Contacts",
        searchMessages: "Search conversations…",
        contactsSearch: "Search HAVKAR contacts…",
        contactsConsentText: "Phonebook sync needs explicit consent. The web usually has no contacts API — search registered HAVKAR users.",
        contactsConsentAllow: "Allow",
        contactsConsentDeny: "Not now",
        inviteFriends: "Invite friends",
        contactsEmpty: "No contacts yet",
        contactsLoading: "Loading contacts…",
        contactsNeedLogin: "Sign in to see contacts.",
        contactsLoadFail: "Could not load contacts. Try again.",
        contactsSaved: "Saved contact",
        contactsRecent: "Recent chat · Personal/Market",
        contactsHavkarUser: "HAVKAR user",
        contactsFallback: "Contact",
        contactsSearchHit: "Public name · search result",
        contactsSearchFail: "Contact search failed. Try again.",
        contactsSearchEmpty: "No results for this search.",
        contactsEmptyHint: "No contacts yet. Search or invite friends.",
        blockUser: "Block",
        reportConversation: "Report",
        blockConfirmTitle: "Block this person?",
        blockConfirmBody: "Block {name}? Their chats will be hidden from your list. This needs your confirmation.",
        blockOwnerBody: "This is the HAVKAR Owner contact {name}. Blocking requires a second explicit confirmation.",
        blockNeedPeer: "Open a one-to-one conversation with a specific person before blocking.",
        blockDone: "User blocked.",
        blockFail: "Block failed.",
        reportTitle: "Report conversation",
        reportBody: "Describe the problem for HAVKAR support. A reason is required.",
        reportSubmit: "Submit report",
        reportNeedReason: "Please write the problem before sending.",
        reportNeedChat: "Open a conversation before reporting.",
        reportDone: "Report recorded. Support can follow up via support@havkar.online.",
        reportFail: "Could not store the report in-app. Email support@havkar.online instead.",
        modalCancel: "Cancel",
        modalConfirm: "Confirm"
      },
      fa: {
        themeDarkShort: "تیره",
        themeLightShort: "روشن",
        notifSection: "اعلان‌ها",
        notifMessage: "اعلان پیام جدید",
        notifGroup: "اعلان گروه",
        notifChannel: "اعلان کانال",
        previewText: "پیش‌نمایش متن پیام",
        notifVibrate: "لرزش اعلان",
        pushStatusTitle: "وضعیت اعلان مرورگر",
        pushEnable: "فعال‌سازی اعلان",
        appLockLocal: "قفل برنامه (یادآور محلی)",
        privacySecurity: "حریم خصوصی و امنیت",
        privacySecurityHint: "مسدودها · آخرین بازدید · جلسات",
        notifInbox: "صندوق اعلان‌ها",
        notifScreenTitle: "اعلان‌ها",
        notifEmpty: "اعلانی نیست",
        notifLoading: "بارگذاری اعلان‌ها…",
        notifNeedLogin: "برای دیدن اعلان‌ها وارد شوید",
        notifReadFail: "خواندن اعلان‌ها ممکن نشد",
        notifInboxHint: "پیام · گروه · کانال",
        language: "زبان",
        marketHint: "خرید و فروش · کار",
        welcomePage: "صفحه خوشامد",
        welcomePageHint: "ورود / ساخت حساب",
        logout: "خروج از حساب",
        logoutHint: "از این دستگاه خارج می‌شوید",
        marketBanner: "بازار · گفت‌وگوهای خرید/فروش و کار از آگهی‌ها (جدا از شخصی)",
        privacyTitle: "حریم خصوصی",
        privacyLastSeen: "آخرین بازدید / آنلاین",
        privacyPhoto: "عکس پروفایل برای مخاطبان",
        privacyReceipts: "تیک خوانده‌شدن (برای طرف مقابل)",
        blockedUsers: "کاربران مسدود",
        blockedEmpty: "مسدودی ثبت نشده",
        contactsTitle: "مخاطبان",
        searchMessages: "جست‌وجوی گفت‌وگوها…",
        contactsSearch: "جست‌وجوی مخاطب HAVKAR…",
        contactsConsentText: "همگام‌سازی دفترچه تلفن فقط با رضایت صریح. در وب معمولاً API مخاطبان نیست — کاربران ثبت‌نام‌شده HAVKAR را جست‌وجو کنید.",
        contactsConsentAllow: "اجازه",
        contactsConsentDeny: "الان نه",
        inviteFriends: "دعوت دوستان",
        contactsEmpty: "مخاطبی نیست",
        contactsLoading: "در حال بارگذاری مخاطبان…",
        contactsNeedLogin: "برای دیدن مخاطبان وارد شوید.",
        contactsLoadFail: "بارگذاری مخاطبان ممکن نشد. دوباره تلاش کنید.",
        contactsSaved: "مخاطب ذخیره‌شده",
        contactsRecent: "گفت‌وگوی اخیر · شخصی/بازار",
        contactsHavkarUser: "کاربر HAVKAR",
        contactsFallback: "مخاطب",
        contactsSearchHit: "نام عمومی · نتیجه جست‌وجو",
        contactsSearchFail: "جست‌وجوی مخاطب ممکن نشد. دوباره تلاش کنید.",
        contactsSearchEmpty: "نتیجه‌ای برای این جست‌وجو نیست.",
        contactsEmptyHint: "مخاطبی نیست. جست‌وجو کنید یا دوستان را دعوت کنید.",
        blockUser: "مسدود کردن",
        reportConversation: "گزارش",
        blockConfirmTitle: "این فرد مسدود شود؟",
        blockConfirmBody: "{name} مسدود شود؟ گفت‌وگوهای او از فهرست شما پنهان می‌شود. این کار فقط با تأیید شما انجام می‌شود.",
        blockOwnerBody: "این مخاطب مالک هاوکار است: {name}. مسدود کردن به تأیید صریح دوم نیاز دارد.",
        blockNeedPeer: "برای مسدود کردن، یک گفت‌وگوی دونفره با فرد مشخص باز کنید.",
        blockDone: "کاربر مسدود شد.",
        blockFail: "مسدود کردن انجام نشد.",
        reportTitle: "گزارش گفت‌وگو",
        reportBody: "مشکل را برای پشتیبانی هاوکار بنویسید. دلیل الزامی است.",
        reportSubmit: "ارسال گزارش",
        reportNeedReason: "قبل از ارسال، مشکل را بنویسید.",
        reportNeedChat: "قبل از گزارش، یک گفت‌وگو باز کنید.",
        reportDone: "گزارش ثبت شد. پشتیبانی از support@havkar.online پیگیری می‌کند.",
        reportFail: "گزارش داخل برنامه ذخیره نشد. به support@havkar.online ایمیل بزنید.",
        modalCancel: "انصراف",
        modalConfirm: "تأیید"
      }
    };
    Object.keys(shared).forEach(function (code) {
      if (!HM_I18N[code]) return;
      Object.keys(shared[code]).forEach(function (k) {
        if (HM_I18N[code][k] == null) HM_I18N[code][k] = shared[code][k];
      });
    });
    var extra = {
      it: {
        notifVibrate: "Vibrazione notifiche",
        notifScreenTitle: "Notifiche",
        notifEmpty: "Nessuna notifica",
        notifLoading: "Caricamento notifiche…",
        notifNeedLogin: "Accedi per vedere le notifiche",
        notifReadFail: "Impossibile leggere le notifiche",
        marketBanner: "Mercato · chat di acquisto/vendita, lavoro e annunci — separate dal Personale",
        privacyTitle: "Privacy",
        privacyLastSeen: "Ultimo accesso / online",
        privacyPhoto: "Foto profilo per i contatti",
        privacyReceipts: "Conferme di lettura (per l'altra persona)",
        blockedUsers: "Utenti bloccati",
        blockedEmpty: "Nessun utente bloccato",
        contactsTitle: "Contatti",
        searchMessages: "Cerca conversazioni…",
        blockUser: "Blocca",
        reportConversation: "Segnala",
        blockConfirmTitle: "Bloccare questa persona?",
        blockConfirmBody: "Bloccare {name}? Le chat saranno nascoste. Serve la tua conferma.",
        blockOwnerBody: "Questo è il contatto Owner HAVKAR {name}. Il blocco richiede una seconda conferma esplicita.",
        blockNeedPeer: "Apri una chat uno-a-uno con una persona specifica prima di bloccare.",
        blockDone: "Utente bloccato.",
        blockFail: "Blocco non riuscito.",
        reportTitle: "Segnala conversazione",
        reportBody: "Descrivi il problema per il supporto HAVKAR. Il motivo è obbligatorio.",
        reportSubmit: "Invia segnalazione",
        reportNeedReason: "Scrivi il problema prima di inviare.",
        reportNeedChat: "Apri una conversazione prima di segnalare.",
        reportDone: "Segnalazione registrata. Il supporto può rispondere da support@havkar.online.",
        reportFail: "Impossibile salvare la segnalazione. Scrivi a support@havkar.online.",
        modalCancel: "Annulla",
        modalConfirm: "Conferma"
      },
      ckb: {
        notifVibrate: "لەرینەوەی ئاگاداری",
        blockUser: "بلۆککردن",
        reportConversation: "ڕاپۆرت",
        blockConfirmTitle: "ئەم کەسە بلۆک بکرێت؟",
        blockConfirmBody: "{name} بلۆک بکرێت؟ گفتوگۆکانی لە لیستەکەت دەشاردرێنەوە. تەنها بە پشتڕاستکردنەوەی تۆ.",
        blockOwnerBody: "ئەمە پەیوەندی Owner ی HAVKAR ـە: {name}. بلۆککردن پێویستی بە پشتڕاستکردنەوەی دووەم هەیە.",
        blockNeedPeer: "پێش بلۆککردن گفتوگۆی دوو کەسی لەگەڵ کەسێکی دیاریکراو بکەرەوە.",
        blockDone: "بەکارهێنەر بلۆک کرا.",
        blockFail: "بلۆککردن سەرکەوتوو نەبوو.",
        reportTitle: "ڕاپۆرتی گفتوگۆ",
        reportBody: "کێشەکە بۆ پشتگیری HAVKAR بنووسە. هۆکار پێویستە.",
        reportSubmit: "ناردنی ڕاپۆرت",
        reportNeedReason: "پێش ناردن کێشەکە بنووسە.",
        reportNeedChat: "پێش ڕاپۆرت گفتوگۆیەک بکەرەوە.",
        reportDone: "ڕاپۆرت تۆمار کرا. پشتگیری لە support@havkar.online دەتوانێت بەدوادا بچێت.",
        reportFail: "ڕاپۆرت پاشەکەوت نەکرا. ئیمەیڵ بۆ support@havkar.online.",
        modalCancel: "هەڵوەشاندنەوە",
        modalConfirm: "پشتڕاستکردنەوە"
      },
      kmr: {
        notifVibrate: "Lerizîna agahdariyê",
        blockUser: "Asteng bike",
        reportConversation: "Rapor bike",
        blockConfirmTitle: "Ev kes bê astengkirin?",
        blockConfirmBody: "{name} bê astengkirin? Axaftinên wî ji lîsteya te tên veşartin. Ev tenê bi pejirandina te dibe.",
        blockOwnerBody: "Ev têkiliya Owner a HAVKAR e: {name}. Astengkirin pejirandina duyemîn dixwaze.",
        blockNeedPeer: "Berî astengkirinê axaftineke du kesî bi kesekî diyar veke.",
        blockDone: "Bikarhêner hate astengkirin.",
        blockFail: "Astengkirin bi ser neket.",
        reportTitle: "Rapora axaftinê",
        reportBody: "Pirsgirêkê ji bo piştgiriya HAVKAR binivîse. Sedem pêwîst e.",
        reportSubmit: "Raporê bişîne",
        reportNeedReason: "Berî şandinê pirsgirêkê binivîse.",
        reportNeedChat: "Berî raporê axaftinekê veke.",
        reportDone: "Rapor hate tomarkirin. Piştgirî dikare ji support@havkar.online bişopîne.",
        reportFail: "Rapor nehat tomarkirin. Ji support@havkar.online re e-name bişîne.",
        modalCancel: "Betal bike",
        modalConfirm: "Pejirîne"
      },
      hi: {
        notifScreenTitle: "सूचनाएँ",
        notifEmpty: "कोई सूचना नहीं",
        notifLoading: "सूचनाएँ लोड हो रही हैं…",
        notifNeedLogin: "सूचनाएँ देखने के लिए साइन इन करें",
        notifReadFail: "सूचनाएँ पढ़ी नहीं जा सकीं",
        marketBanner: "बाज़ार · खरीद-बिक्री, काम और लिस्टिंग चैट — व्यक्तिगत से अलग",
        privacyTitle: "गोपनीयता",
        privacyLastSeen: "अंतिम बार देखा / ऑनलाइन",
        privacyPhoto: "संपर्कों के लिए प्रोफ़ाइल फ़ोटो",
        privacyReceipts: "पढ़ने की रसीद (दूसरे व्यक्ति के लिए)",
        blockedUsers: "अवरुद्ध उपयोगकर्ता",
        blockedEmpty: "कोई अवरुद्ध उपयोगकर्ता नहीं",
        contactsTitle: "संपर्क",
        searchMessages: "बातचीत खोजें…",
        contactsSearch: "HAVKAR संपर्क खोजें…",
        contactsConsentText: "फ़ोनबुक सिंक के लिए स्पष्ट सहमति चाहिए। वेब पर आमतौर पर संपर्क API नहीं होता — पंजीकृत HAVKAR उपयोगकर्ता खोजें।",
        contactsConsentAllow: "अनुमति दें",
        contactsConsentDeny: "अभी नहीं",
        inviteFriends: "मित्रों को आमंत्रित करें",
        contactsEmpty: "अभी कोई संपर्क नहीं",
        contactsLoading: "संपर्क लोड हो रहे हैं…",
        contactsNeedLogin: "संपर्क देखने के लिए साइन इन करें।",
        contactsLoadFail: "संपर्क लोड नहीं हो सके। फिर कोशिश करें।",
        contactsSaved: "सहेजा गया संपर्क",
        contactsRecent: "हाल की चैट · व्यक्तिगत/बाज़ार",
        contactsHavkarUser: "HAVKAR उपयोगकर्ता",
        contactsFallback: "संपर्क",
        contactsSearchHit: "सार्वजनिक नाम · खोज परिणाम",
        contactsSearchFail: "संपर्क खोज असफल रही। फिर कोशिश करें।",
        contactsSearchEmpty: "इस खोज के लिए कोई परिणाम नहीं।",
        contactsEmptyHint: "अभी कोई संपर्क नहीं। खोजें या मित्रों को आमंत्रित करें।",
        themeDarkShort: "गहरा",
        themeLightShort: "हल्का",
        language: "भाषा",
        logout: "साइन आउट",
        blockUser: "ब्लॉक करें",
        reportConversation: "रिपोर्ट",
        blockConfirmTitle: "इस व्यक्ति को ब्लॉक करें?",
        blockConfirmBody: "{name} को ब्लॉक करें? उनकी चैट आपकी सूची से छिप जाएँगी। आपकी पुष्टि ज़रूरी है।",
        blockOwnerBody: "यह HAVKAR Owner संपर्क है: {name}। ब्लॉक के लिए दूसरी स्पष्ट पुष्टि चाहिए।",
        blockNeedPeer: "ब्लॉक करने से पहले किसी एक व्यक्ति के साथ बातचीत खोलें।",
        blockDone: "उपयोगकर्ता ब्लॉक हो गया।",
        blockFail: "ब्लॉक नहीं हो सका।",
        reportTitle: "बातचीत रिपोर्ट करें",
        reportBody: "HAVKAR सहायता के लिए समस्या लिखें। कारण ज़रूरी है।",
        reportSubmit: "रिपोर्ट भेजें",
        reportNeedReason: "भेजने से पहले समस्या लिखें।",
        reportNeedChat: "रिपोर्ट से पहले बातचीत खोलें।",
        reportDone: "रिपोर्ट दर्ज हुई। सहायता support@havkar.online से संपर्क कर सकती है।",
        reportFail: "रिपोर्ट सेव नहीं हुई। support@havkar.online पर ईमेल करें।",
        modalCancel: "रद्द करें",
        modalConfirm: "पुष्टि करें"
      },
      ckb: {
        notifVibrate: "لەرینەوەی ئاگاداری",
        blockUser: "بلۆککردن",
        reportConversation: "ڕاپۆرت",
        blockConfirmTitle: "ئەم کەسە بلۆک بکرێت؟",
        blockConfirmBody: "{name} بلۆک بکرێت؟ گفتوگۆکانی لە لیستەکەت دەشاردرێنەوە. تەنها بە پشتڕاستکردنەوەی تۆ.",
        blockOwnerBody: "ئەمە پەیوەندی Owner ی HAVKAR ـە: {name}. بلۆککردن پێویستی بە پشتڕاستکردنەوەی دووەم هەیە.",
        blockNeedPeer: "پێش بلۆککردن گفتوگۆی دوو کەسی لەگەڵ کەسێکی دیاریکراو بکەرەوە.",
        blockDone: "بەکارهێنەر بلۆک کرا.",
        blockFail: "بلۆککردن سەرکەوتوو نەبوو.",
        reportTitle: "ڕاپۆرتی گفتوگۆ",
        reportBody: "کێشەکە بۆ پشتگیری HAVKAR بنووسە. هۆکار پێویستە.",
        reportSubmit: "ناردنی ڕاپۆرت",
        reportNeedReason: "پێش ناردن کێشەکە بنووسە.",
        reportNeedChat: "پێش ڕاپۆرت گفتوگۆیەک بکەرەوە.",
        reportDone: "ڕاپۆرت تۆمار کرا. پشتگیری لە support@havkar.online دەتوانێت بەدوادا بچێت.",
        reportFail: "ڕاپۆرت پاشەکەوت نەکرا. ئیمەیڵ بۆ support@havkar.online.",
        modalCancel: "هەڵوەشاندنەوە",
        modalConfirm: "پشتڕاستکردنەوە"
      },
      kmr: {
        notifVibrate: "Lerizîna agahdariyê",
        blockUser: "Asteng bike",
        reportConversation: "Rapor bike",
        blockConfirmTitle: "Ev kes bê astengkirin?",
        blockConfirmBody: "{name} bê astengkirin? Axaftinên wî ji lîsteya te tên veşartin. Ev tenê bi pejirandina te dibe.",
        blockOwnerBody: "Ev têkiliya Owner a HAVKAR e: {name}. Astengkirin pejirandina duyemîn dixwaze.",
        blockNeedPeer: "Berî astengkirinê axaftineke du kesî bi kesekî diyar veke.",
        blockDone: "Bikarhêner hate astengkirin.",
        blockFail: "Astengkirin bi ser neket.",
        reportTitle: "Rapora axaftinê",
        reportBody: "Pirsgirêkê ji bo piştgiriya HAVKAR binivîse. Sedem pêwîst e.",
        reportSubmit: "Raporê bişîne",
        reportNeedReason: "Berî şandinê pirsgirêkê binivîse.",
        reportNeedChat: "Berî raporê axaftinekê veke.",
        reportDone: "Rapor hate tomarkirin. Piştgirî dikare ji support@havkar.online bişopîne.",
        reportFail: "Rapor nehat tomarkirin. Ji support@havkar.online re e-name bişîne.",
        modalCancel: "Betal bike",
        modalConfirm: "Pejirîne"
      }
    };
    Object.keys(extra).forEach(function (code) {
      if (!HM_I18N[code]) return;
      Object.keys(extra[code]).forEach(function (k) {
        HM_I18N[code][k] = extra[code][k];
      });
    });
  })();

  function resolveHmChromeKey(key, code) {
    var pack = HM_I18N[code] || HM_I18N.en || HM_I18N.fa;
    if (pack[key]) return pack[key];
    if (
      code !== "fa" &&
      global.HAVKAR_I18N_KEY_MAP &&
      typeof global.HAVKAR_I18N_KEY_MAP.resolveEnglish === "function"
    ) {
      return global.HAVKAR_I18N_KEY_MAP.resolveEnglish(key);
    }
    return null;
  }

  function conversationCountSuffix(lang) {
    var code = lang || currentUiLang();
    var pack = HM_I18N[code] || HM_I18N.en || HM_I18N.fa;
    return pack.conversationCountSuffix || "chats";
  }

  function applyHmI18n(lang) {
    var code = lang || currentUiLang();
    /* Never replace the signed-in user's language with Persian because dir is rtl. */
    var pack = HM_I18N[code] || HM_I18N.en || HM_I18N.fa;
    document.querySelectorAll("[data-hm-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-hm-i18n");
      if (key && pack[key]) el.textContent = pack[key];
    });
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      if (!key) return;
      if (
        el.id === "inboxSectionTitle" ||
        el.id === "messageCount" ||
        el.getAttribute("data-i18n-ignore") != null ||
        el.getAttribute("data-hm-count-live")
      ) {
        return;
      }
      var text = resolveHmChromeKey(key, code);
      if (text) el.textContent = text;
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
      var key = el.getAttribute("data-i18n-placeholder");
      if (!key) return;
      var ph = resolveHmChromeKey(key, code);
      if (ph) el.setAttribute("placeholder", ph);
    });
    document.querySelectorAll("[data-hm-i18n-placeholder]").forEach(function (el) {
      var key = el.getAttribute("data-hm-i18n-placeholder");
      if (key && pack[key]) el.setAttribute("placeholder", pack[key]);
    });
    var filterMap = {
      all: pack.all,
      unread: pack.unread,
      groups: pack.groups,
      channels: pack.channels
    };
    document.querySelectorAll("#hmFilterTabs [data-hm-filter]").forEach(function (btn) {
      var f = btn.getAttribute("data-hm-filter");
      if (f && filterMap[f]) btn.textContent = filterMap[f];
    });
    var contactsBtn = document.querySelector("#actionContacts [data-hm-i18n='contacts']");
    if (contactsBtn && pack.contacts) contactsBtn.textContent = pack.contacts;
    var msgInput = $("messageInput");
    if (msgInput && pack.typeMessage) {
      msgInput.setAttribute("placeholder", pack.typeMessage);
      msgInput.setAttribute("aria-label", pack.typeMessage);
    }
    var sendBtn = $("sendButton");
    if (sendBtn && pack.send) sendBtn.setAttribute("aria-label", pack.send);
    document.documentElement.setAttribute("lang", code);
    document.documentElement.setAttribute("dir", hmDirForLang(code));
    try {
      if (document.body) {
        document.body.setAttribute("dir", hmDirForLang(code));
        document.body.setAttribute("lang", code);
      }
    } catch (_bodyDir) {}
    var personalTab = $("inboxTabPersonal");
    var marketTab = $("inboxTabMarket");
    if (personalTab) {
      var pc = $("personalInboxCount");
      var pCount = pc ? pc.textContent : "0";
      personalTab.innerHTML =
        pack.personal + ' <span class="count" id="personalInboxCount"' +
        (Number(pCount) > 0 ? "" : " hidden") + ">" + pCount + "</span>";
    }
    if (marketTab) {
      var mc = $("marketInboxCount");
      var mCount = mc ? mc.textContent : "0";
      marketTab.innerHTML =
        pack.market + ' <span class="count" id="marketInboxCount"' +
        (Number(mCount) > 0 ? "" : " hidden") + ">" + mCount + "</span>";
    }
    if (typeof global.syncInboxChrome === "function") {
      global.syncInboxChrome();
    } else {
      var pEl = $("personalInboxCount");
      var mEl = $("marketInboxCount");
      if (pEl) pEl.hidden = !(Number(pEl.textContent) > 0);
      if (mEl) mEl.hidden = !(Number(mEl.textContent) > 0);
    }
    if (typeof global.setConversationCountLabel === "function") {
      var countEl = $("messageCount");
      var live = countEl && countEl.getAttribute("data-hm-count-live");
      if (live === "loading" || (typeof global.state === "object" && global.state && global.state.loadingConversations)) {
        global.setConversationCountLabel(null, false);
      } else if (countEl) {
        var n = parseInt(String(countEl.textContent || "").replace(/[^\d]/g, ""), 10);
        if (!isFinite(n)) n = 0;
        global.setConversationCountLabel(n, live !== "loading");
      }
    }
    var searchBox = $("searchInput");
    if (searchBox) {
      var searchPh = pack.searchMessages || resolveHmChromeKey("searchMessages", code);
      if (searchPh) {
        searchBox.setAttribute("placeholder", searchPh);
        searchBox.setAttribute("aria-label", searchPh);
      }
    }
  }

  function currentHmTheme() {
    try {
      if (window.HAVKAR_THEME && typeof window.HAVKAR_THEME.getTheme === "function") {
        return window.HAVKAR_THEME.getTheme() === "light" ? "light" : "dark";
      }
    } catch (_e0) {}
    try {
      var globalPref = String(localStorage.getItem("havkar_appearance") || "").toLowerCase();
      if (globalPref === "light") return "light";
      if (globalPref === "dark") return "dark";
      if (globalPref === "system") {
        return window.matchMedia &&
          window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
      }
    } catch (_e1) {}
    try {
      var t = String(localStorage.getItem("havkar_messenger_theme") || "").toLowerCase();
      if (t === "light" || t === "dark") return t;
    } catch (_e2) {}
    return "light";
  }

  function applyHmTheme(theme, opts) {
    var mode = theme === "light" ? "light" : "dark";
    var options = opts || {};
    try {
      localStorage.setItem("havkar_messenger_theme", mode);
    } catch (_e) {}
    document.documentElement.setAttribute("data-hm-theme", mode);
    if (document.body) document.body.setAttribute("data-hm-theme", mode);
    /* Keep messenger chrome aligned with the global day/night system. */
    if (!options.skipGlobal && window.HAVKAR_THEME &&
        typeof window.HAVKAR_THEME.setPreference === "function") {
      try {
        if (window.HAVKAR_THEME.getTheme() !== mode) {
          window.HAVKAR_THEME.setPreference(mode);
        }
      } catch (_eg) {}
    }
    var label = $("hmThemeCurrentLabel");
    var pack = HM_I18N[currentUiLang()] || HM_I18N.en;
    if (label) label.textContent = mode === "light" ? pack.themeLight : pack.themeDark;
    ["dark", "light"].forEach(function (m) {
      // Must be the settings BUTTON — html/body also carry data-hm-theme for CSS.
      var btn = document.querySelector('button[data-hm-theme="' + m + '"]');
      if (!btn) return;
      var on = m === mode;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function syncLanguageButtons(lang) {
    var code = lang || currentUiLang();
    var label = $("hmLangCurrentLabel");
    var names = {
      fa: "فارسی · RTL",
      en: "English · LTR",
      it: "Italiano · LTR",
      sv: "Svenska · LTR",
      de: "Deutsch · LTR",
      fr: "Français · LTR",
      es: "Español · LTR",
      pt: "Português · LTR",
      nl: "Nederlands · LTR",
      pl: "Polski · LTR",
      id: "Bahasa Indonesia · LTR",
      ar: "العربية · RTL",
      ckb: "کوردی — سۆرانی · RTL",
      kmr: "Kurdî — Kurmancî · LTR",
      tr: "Türkçe · LTR",
      ru: "Русский · LTR",
      ur: "اردو · RTL",
      zh: "中文 · LTR",
      hi: "हिन्दी · LTR",
      ja: "日本語 · LTR",
      ko: "한국어 · LTR"
    };
    if (label) {
      label.textContent = names[code] || code + " · " + hmDirForLang(code).toUpperCase();
    }
    document.querySelectorAll("[data-hm-lang]").forEach(function (btn) {
      var l = btn.getAttribute("data-hm-lang");
      var on = l === code;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    applyHmI18n(code);
    applyHmTheme(currentHmTheme());
  }

  async function syncNotifyPrefsToServer(s) {
    try {
      var client = await getClient();
      var user = await currentUser();
      if (!client || !user) return;
      await client.from("messenger_notify_prefs").upsert({
        user_id: user.id,
        messages_enabled: s.msgNotif !== false,
        calls_enabled: s.callNotif !== false,
        groups_enabled: s.groupNotif !== false,
        channels_enabled: s.channelNotif !== false,
        preview_enabled: s.preview !== false,
        last_seen_visible: s.privLastSeen !== false,
        photo_visible: s.privPhoto !== false,
        read_receipts_enabled: s.privReadReceipts !== false,
        updated_at: new Date().toISOString()
      });
    } catch (_prefs) {}
  }

  async function syncPrivacyPrefsToServer(partial) {
    var s = Object.assign({}, readSettings(), partial || {});
    writeSettings(s);
    return syncNotifyPrefsToServer(s);
  }

  async function loadPrivacyPrefsFromServer() {
    try {
      var client = await getClient();
      var user = await currentUser();
      if (!client || !user) return readSettings();
      var q = await client
        .from("messenger_notify_prefs")
        .select(
          "last_seen_visible,photo_visible,read_receipts_enabled,preview_enabled,messages_enabled,calls_enabled,groups_enabled,channels_enabled"
        )
        .eq("user_id", user.id)
        .maybeSingle();
      if (q.error || !q.data) return readSettings();
      var s = readSettings();
      s.privLastSeen = q.data.last_seen_visible !== false;
      s.privPhoto = q.data.photo_visible !== false;
      s.privReadReceipts = q.data.read_receipts_enabled !== false;
      if (q.data.preview_enabled != null) s.preview = q.data.preview_enabled !== false;
      if (q.data.messages_enabled != null) s.msgNotif = q.data.messages_enabled !== false;
      if (q.data.calls_enabled != null) s.callNotif = q.data.calls_enabled !== false;
      if (q.data.groups_enabled != null) s.groupNotif = q.data.groups_enabled !== false;
      if (q.data.channels_enabled != null) s.channelNotif = q.data.channels_enabled !== false;
      writeSettings(s);
      try {
        localStorage.setItem(
          "havkar_read_receipts_enabled",
          s.privReadReceipts !== false ? "1" : "0"
        );
      } catch (_ls) {}
      return s;
    } catch (_e) {
      return readSettings();
    }
  }

  global.HAVKAR_MESSENGER_PRIVACY = {
    lastSeenVisible: function () {
      return readSettings().privLastSeen !== false;
    },
    photoVisible: function () {
      return readSettings().privPhoto !== false;
    },
    readReceiptsEnabled: function () {
      return readSettings().privReadReceipts !== false;
    },
    sync: syncPrivacyPrefsToServer,
    load: loadPrivacyPrefsFromServer
  };

  async function refreshOwnerOpsDiagnostics() {
    var el = $("hmOwnerOpsDiag");
    if (!el) return;
    if (!isPrimaryOwnerUser({ id: lastKnownUserId })) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    try {
      var client = await getClient();
      var sess = null;
      if (client && client.auth && client.auth.getSession) {
        sess = await client.auth.getSession();
      }
      var token =
        sess &&
        sess.data &&
        sess.data.session &&
        sess.data.session.access_token;
      if (!token) {
        el.hidden = false;
        el.textContent = "Owner ops: no session";
        return;
      }
      var res = await fetch("/api/chat-notify?action=owner_ops", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({ action: "owner_ops" })
      });
      var body = await res.json().catch(function () {
        return null;
      });
      var outbox = 0;
      try {
        var raw = localStorage.getItem("havkar_chat_outbox_v1") || "[]";
        var parsed = JSON.parse(raw);
        outbox = Array.isArray(parsed) ? parsed.length : 0;
      } catch (_o) {
        outbox = 0;
      }
      var n = (body && body.notifications) || {};
      var db = (body && body.db) || {};
      var lines = [
        "Owner diagnostics (ops · privacy-safe)",
        "tip=" + BUILD_ID,
        "notify web_push=" + (n.web_push_configured ? "yes" : "no"),
        "fcm_v1=" + (n.fcm_http_v1_configured ? "yes" : "no"),
        "fcm_legacy=" + (n.fcm_legacy_configured ? "yes" : "no"),
        "apns=" + (n.apns_configured ? "yes" : "no"),
        "callkit_pushkit=" + (n.callkit_pushkit_ready ? "yes" : "no"),
        "google-services.json=" + (n.google_services_json_in_repo ? "yes" : "missing"),
        "missing_secrets=" +
          ((n.missing_secret_names && n.missing_secret_names.length) || 0),
        "local_outbox=" + outbox,
        "messages_total=" + (db.messages_total != null ? db.messages_total : "-"),
        "push_tokens_active=" +
          (db.push_tokens_active != null ? db.push_tokens_active : "-"),
        "abuse_open=" + (db.abuse_open != null ? db.abuse_open : "-"),
        "rate_hits_1h=" +
          (db.rate_hits_last_hour != null ? db.rate_hits_last_hour : "-"),
        "e2ee=" + (db.e2ee_status || "not_implemented"),
        "e2ee_flag=" +
          (db.e2ee_public_enabled === true
            ? "on"
            : global.HavkarMessengerE2EE &&
                typeof global.HavkarMessengerE2EE.isPublicEnabled === "function" &&
                global.HavkarMessengerE2EE.isPublicEnabled()
              ? "on"
              : "off"),
        "e2ee_active=" +
          (global.HavkarMessengerE2EE &&
          typeof global.HavkarMessengerE2EE.isActive === "function" &&
          global.HavkarMessengerE2EE.isActive()
            ? "yes"
            : "no"),
        "storage_bucket=marketplace-media (chat paths RLS)",
        "no private message bodies shown"
      ];
      el.textContent = lines.join("\n");
      el.hidden = false;
    } catch (err) {
      el.hidden = false;
      el.textContent =
        "Owner ops error: " + ((err && err.message) || "unknown");
    }
  }

  function refreshSettings() {
    var s = readSettings();
    var map = {
      hmSetMsgNotif: s.msgNotif !== false,
      hmSetCallNotif: s.callNotif !== false,
      hmSetGroupNotif: s.groupNotif !== false,
      hmSetChannelNotif: s.channelNotif !== false,
      hmSetPreview: s.preview !== false,
      hmSetAppLock: !!s.appLock,
      hmSetVibrate: s.vibrate !== false
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) el.checked = map[id];
    });
    try {
      refreshOwnerOpsDiagnostics();
    } catch (_ownerOps) {}
    /* Keep searchable language dropdown + settings extras in sync */
    try {
      if (
        global.HAVKAR_MESSENGER_MESSAGING &&
        typeof global.HAVKAR_MESSENGER_MESSAGING.expandLanguageSwitch === "function"
      ) {
        global.HAVKAR_MESSENGER_MESSAGING.expandLanguageSwitch();
      }
      if (
        global.HAVKAR_MESSENGER_MESSAGING &&
        typeof global.HAVKAR_MESSENGER_MESSAGING.ensureSettingsExtras === "function"
      ) {
        global.HAVKAR_MESSENGER_MESSAGING.ensureSettingsExtras();
      }
    } catch (_langDd) {}
    syncLanguageButtons();
    try {
      var buildEl = $("hmSettingsBuildId");
      var badgeText = $("hmBuildBadgeText");
      var sha =
        (global.HAVKAR_MESSENGER_BUILD_SHA &&
          String(global.HAVKAR_MESSENGER_BUILD_SHA)) ||
        "";
      var id =
        (global.HAVKAR_MESSENGER_BUILD_ID &&
          String(global.HAVKAR_MESSENGER_BUILD_ID)) ||
        BUILD_ID;
      if (buildEl) {
        buildEl.textContent =
          id + (sha && sha !== "pending" ? " · sha " + sha : "") + " · PR#371";
      }
      if (badgeText) {
        badgeText.textContent = id + (sha && sha !== "pending" ? " · " + sha : "");
      }
    } catch (_buildStamp) {}
    var nameEl = $("hmSettingsName");
    var subEl = $("hmSettingsSub");
    currentUser().then(async function (user) {
      if (!nameEl) return;
      if (!user) {
        nameEl.textContent = "وارد نشده";
        if (subEl) {
          subEl.innerHTML =
            'نشست فعال نیست · <a href="' +
            (typeof messengerLoginHref === "function"
              ? messengerLoginHref()
              : "login.html?havkar_db=staging&next=" +
                encodeURIComponent("/chat.html?havkar_db=staging")) +
            '" style="color:var(--hm-accent)">ورود Staging</a>';
        }
        return;
      }
      var label = publicDisplayName(user);
      try {
        var client = await getClient();
        if (client) {
          var prof = await client
            .from("profiles")
            .select("full_name")
            .eq("id", user.id)
            .maybeSingle();
          if (
            !prof.error &&
            prof.data &&
            prof.data.full_name &&
            String(prof.data.full_name).trim()
          ) {
            label = String(prof.data.full_name).trim();
          } else if (label && label !== user.email) {
            // Best-effort sync so public-name search can find this account.
            await client
              .from("profiles")
              .upsert({ id: user.id, full_name: label }, { onConflict: "id" });
          }
        }
      } catch (_e) {}
      nameEl.textContent = label;
      if (subEl) {
        subEl.textContent = user.email
          ? String(user.email)
          : "Staging · " + String(user.id).slice(0, 8) + "…";
      }
    });
  }

  async function refreshCallsHub() {
    var statusEl = $("hmCallsHubStatus");
    var hist = $("hmCallHistoryList");
    if (statusEl) statusEl.textContent = "در حال بررسی وضعیت…";
    try {
      var res = await fetch("/api/messenger-calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "messenger_calls_status" })
      });
      var body = await res.json();
      try {
        global.HAVKAR_MESSENGER_CALL_STATUS = body || null;
        global.callReadiness = body || null;
      } catch (_st) {}
      if (typeof updateIncomingReadyBadge === "function") {
        try {
          updateIncomingReadyBadge(true);
        } catch (_b) {}
      }
      if (statusEl) {
        if (body && body.live_sessions_allowed) {
          var hubUser = await currentUser();
          var iceNote = "";
          if (
            isPrimaryOwnerUser(hubUser) &&
            body.readiness &&
            body.readiness.ice &&
            body.readiness.ice.stun_only_allowed &&
            !body.readiness.ice.turn_configured
          ) {
            iceNote = " · مسیر رایگان STUN";
          }
          statusEl.innerHTML =
            '<i class="fas fa-phone"></i> تماس فعال · برای زنگ ورودی، پیام‌رسان را باز نگه دارید' +
            iceNote;
          statusEl.className = "hm-call-status ready";
        } else {
          statusEl.innerHTML =
            '<i class="fas fa-lock"></i> تماس‌ها فعلاً غیرفعال است';
          statusEl.className = "hm-call-status blocked";
        }
      }
    } catch (_e) {
      if (statusEl) {
        statusEl.textContent = "وضعیت تماس در دسترس نیست";
        statusEl.className = "hm-call-status blocked";
      }
    }

    if (!hist) return;
    hist.innerHTML = '<div class="hm-loading">بارگذاری تاریخچه…</div>';
    var user = await currentUser();
    var rows = [];
    try {
      var client = await getClient();
      if (client && user) {
        var q = await client
          .from("messenger_call_sessions")
          .select(
            "id,modality,status,created_at,ended_at,answered_at,media_live_at,duration_sec,caller_id,callee_id,conversation_id"
          )
          .order("created_at", { ascending: false })
          .limit(40);
        if (!q.error && Array.isArray(q.data)) rows = q.data;
      }
    } catch (_e2) {}

    if (!rows.length) {
      hist.innerHTML =
        '<div class="hm-empty-block"><i class="fas fa-phone-slash"></i><p>هنوز تاریخچه تماسی نیست. پس از اولین تماس، اینجا نمایش داده می‌شود.</p></div>';
      return;
    }
    var hubLang = callUiLang();
    if (hubLang === "ckb" || hubLang === "kmr") hubLang = "fa";
    else if (hubLang === "sv") hubLang = "en";
    var lang = hubLang;
    var statusHub = {
      fa: {
        ended: "پاسخ‌داده‌شده",
        rejected: "رد شده",
        failed: "ناموفق",
        cancelled: "لغو شده",
        missed: "از‌دست‌رفته",
        ringing: "در حال زنگ",
        accepted: "پذیرفته",
        media_live: "رسانه فعال",
        pending: "در انتظار"
      },
      it: {
        ended: "Risposta",
        rejected: "Rifiutata",
        failed: "Fallita",
        cancelled: "Annullata",
        missed: "Persa",
        ringing: "Squillo",
        accepted: "Accettata",
        media_live: "Media attiva",
        pending: "In attesa"
      },
      en: {
        ended: "Answered",
        rejected: "Rejected",
        failed: "Failed",
        cancelled: "Cancelled",
        missed: "Missed",
        ringing: "Ringing",
        accepted: "Accepted",
        media_live: "Media live",
        pending: "Pending"
      }
    };
    var dirHub = {
      fa: { out: "خروجی", in: "ورودی" },
      it: { out: "In uscita", in: "In entrata" },
      en: { out: "Outgoing", in: "Incoming" }
    };
    var modHub = {
      fa: { voice: "صوتی", video: "تصویری" },
      it: { voice: "Audio", video: "Video" },
      en: { voice: "Voice", video: "Video" }
    };
    var pack = statusHub[lang] || statusHub.fa;
    var dirs = dirHub[lang] || dirHub.fa;
    var mods = modHub[lang] || modHub.fa;
    var ownerCallDetail = isPrimaryOwnerUser(user);
    try {
      if (
        !ownerCallDetail &&
        typeof location !== "undefined" &&
        location.search &&
        (location.search.indexOf("hm_admin=1") >= 0 ||
          location.search.indexOf("hm_debug=1") >= 0)
      ) {
        ownerCallDetail = true;
      }
      if (!ownerCallDetail && localStorage.getItem("havkar_hm_admin") === "1") {
        ownerCallDetail = true;
      }
    } catch (_ownDet) {}
    hist.innerHTML = rows
      .map(function (r) {
        var isOut = r.caller_id === (user && user.id);
        var dir = isOut ? dirs.out : dirs.in;
        var mod = r.modality === "video" ? mods.video : mods.voice;
        var rawStatus = String(r.status || "").toLowerCase();
        // Stuck mid-call rows: if media went live but end never persisted, still show honestly.
        if (rawStatus === "accepted" && r.media_live_at && !r.ended_at) {
          rawStatus = "accepted";
        } else if (rawStatus === "ended" && !(Number(r.duration_sec) > 0) && !r.media_live_at) {
          rawStatus = "cancelled";
        }
        var st = pack[rawStatus] || rawStatus || "—";
        var idFull = String(r.id || "");
        var whenSrc = r.ended_at || r.answered_at || r.created_at || "";
        // Single compact datetime — avoid duplicating date+time elsewhere.
        var when = "";
        if (whenSrc) {
          try {
            var d = new Date(whenSrc);
            if (!isNaN(d.getTime())) {
              when =
                d.toLocaleDateString(lang === "it" ? "it-IT" : lang === "en" ? "en-GB" : "fa-IR", {
                  month: "short",
                  day: "numeric"
                }) +
                " · " +
                d.toLocaleTimeString(lang === "it" ? "it-IT" : lang === "en" ? "en-GB" : "fa-IR", {
                  hour: "2-digit",
                  minute: "2-digit"
                });
            }
          } catch (_wd) {
            when = String(whenSrc).replace("T", " ").slice(0, 16);
          }
        }
        var durSec = Number(r.duration_sec || 0);
        var durTxt =
          (rawStatus === "ended" || rawStatus === "accepted") && durSec > 0
            ? Math.floor(durSec / 60) + ":" + String(durSec % 60).padStart(2, "0")
            : "";
        return (
          '<div class="hm-call-row" data-filter-status="' +
          escapeHtml(rawStatus || r.status || "") +
          '" data-filter-dir="' +
          (isOut ? "out" : "in") +
          '" data-call-id="' +
          escapeHtml(idFull) +
          '">' +
          '<i class="fas ' +
          (r.modality === "video" ? "fa-video" : "fa-phone") +
          '"></i>' +
          '<div class="hm-call-row-main"><div class="hm-call-row-top"><strong>' +
          escapeHtml(mod + " · " + dir) +
          '</strong><span class="hm-call-row-status" data-status="' +
          escapeHtml(rawStatus) +
          '">' +
          escapeHtml(st) +
          '</span></div><span class="hm-call-row-meta">' +
          escapeHtml((durTxt ? durTxt + " · " : "") + (when || "")) +
          "</span>" +
          (ownerCallDetail && idFull
            ? '<details class="hm-call-row-details hm-owner-call-history-detail"><summary>' +
              escapeHtml(lang === "it" ? "ID (Owner)" : lang === "en" ? "ID (Owner)" : "شناسه (Owner)") +
              '</summary><code class="hm-call-row-id">' +
              escapeHtml(idFull) +
              "</code></details>"
            : "") +
          "</div></div>"
        );
      })
      .join("");
  }

  function stopRingTone() {
    try {
      if (ringPatternTimer) clearTimeout(ringPatternTimer);
    } catch (_t) {}
    ringPatternTimer = null;
    try {
      if (ringGainNode) ringGainNode.gain.value = 0;
    } catch (_g) {}
    ringGainNode = null;
    try {
      if (ringOsc) ringOsc.stop();
    } catch (_e) {}
    ringOsc = null;
    try {
      if (ringAudioCtx) ringAudioCtx.close();
    } catch (_e2) {}
    ringAudioCtx = null;
  }

  /**
   * Patterned ring (not continuous drone).
   * outgoing: 1s on / 2s off at 440Hz.
   * incoming: classic slow double-ring (≠ outgoing) — 720/220/720 then long pause.
   * Single oscillator only; never stack.
   */
  function startRingTone(kind) {
    var nextKind = kind === "incoming" ? "incoming" : "outgoing";
    // Same-call re-entry must not restart pattern (Owner: unnatural fast beeps).
    if (
      nextKind === "incoming" &&
      ringKind === "incoming" &&
      ringOsc &&
      ringAudioCtx &&
      ringPatternTimer
    ) {
      hmCallTrace("ring_pattern_reuse", { kind: nextKind });
      return;
    }
    stopRingTone();
    ringKind = nextKind;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        hmCallTrace("ring_blocked", { reason: "no_AudioContext" });
        return;
      }
      ringAudioCtx = new Ctx();
      if (ringAudioCtx.state === "suspended" && ringAudioCtx.resume) {
        ringAudioCtx.resume().catch(function () {});
      }
      ringOsc = ringAudioCtx.createOscillator();
      ringGainNode = ringAudioCtx.createGain();
      // Incoming slightly brighter + softer envelope; outgoing plain 440.
      ringOsc.type = ringKind === "incoming" ? "triangle" : "sine";
      ringOsc.frequency.value = ringKind === "incoming" ? 520 : 440;
      ringGainNode.gain.value = 0;
      ringOsc.connect(ringGainNode);
      ringGainNode.connect(ringAudioCtx.destination);
      ringOsc.start();

      var pattern =
        ringKind === "incoming"
          ? [
              { on: 720, off: 220, freq: 520 },
              { on: 720, off: 2400, freq: 560 }
            ]
          : [{ on: 1000, off: 2000, freq: 440 }];
      var step = 0;
      var peakGain = ringKind === "incoming" ? 0.038 : 0.045;
      function tick() {
        if (!ringAudioCtx || !ringGainNode || !ringOsc) return;
        var seg = pattern[step % pattern.length];
        step += 1;
        try {
          if (seg.freq) ringOsc.frequency.setValueAtTime(seg.freq, ringAudioCtx.currentTime);
          ringGainNode.gain.cancelScheduledValues(ringAudioCtx.currentTime);
          ringGainNode.gain.setValueAtTime(0.0001, ringAudioCtx.currentTime);
          ringGainNode.gain.linearRampToValueAtTime(
            peakGain,
            ringAudioCtx.currentTime + 0.04
          );
          ringGainNode.gain.setValueAtTime(
            peakGain,
            ringAudioCtx.currentTime + Math.max(0.05, seg.on / 1000 - 0.05)
          );
          ringGainNode.gain.linearRampToValueAtTime(
            0.0001,
            ringAudioCtx.currentTime + seg.on / 1000
          );
        } catch (_e3) {}
        ringPatternTimer = setTimeout(tick, seg.on + seg.off);
      }
      tick();
      hmCallTrace("ring_pattern_start", {
        kind: ringKind,
        pattern: ringKind === "incoming" ? "double_slow" : "single_1s_2s"
      });
    } catch (err) {
      hmCallTrace("ring_start_fail", {
        message: (err && err.message) || "ring_error"
      });
      if (typeof showToast === "function") {
        showToast(
          "پخش زنگ مسدود شد — یک‌بار صفحه را لمس کنید و دوباره تماس بگیرید",
          "error"
        );
      }
    }
  }

  function findConversationById(convId) {
    if (!convId) return null;
    var st = global.state || {};
    var lists = [st.conversations, st.allConversations];
    for (var i = 0; i < lists.length; i += 1) {
      var arr = lists[i];
      if (!Array.isArray(arr)) continue;
      for (var j = 0; j < arr.length; j += 1) {
        if (arr[j] && String(arr[j].id) === String(convId)) return arr[j];
      }
    }
    return null;
  }

  function peerIdFromConversation(conv, user) {
    if (!conv || !user) return null;
    if (typeof global.conversationPeerUserId === "function") {
      try {
        var viaHelper = global.conversationPeerUserId(conv);
        if (viaHelper) return String(viaHelper);
      } catch (_e) {}
    }
    var me = String(user.id);
    var buyer = String(conv.buyer_id || "");
    var seller = String(conv.seller_id || "");
    if (buyer && buyer === me && seller && seller !== me) return seller;
    if (seller && seller === me && buyer && buyer !== me) return buyer;
    if (buyer && buyer !== me) return buyer;
    if (seller && seller !== me) return seller;
    if (conv.peer_user_id && String(conv.peer_user_id) !== me) {
      return String(conv.peer_user_id);
    }
    return null;
  }

  function readCallTargetStamps() {
    var ids = ["chatVoiceCallButton", "chatVideoCallButton", "actionVoice", "actionVideo"];
    var out = { conversationId: null, peerId: null };
    for (var i = 0; i < ids.length; i += 1) {
      var el = $(ids[i]);
      if (!el || !el.dataset) continue;
      if (!out.conversationId && el.dataset.conversationId) {
        out.conversationId = el.dataset.conversationId;
      }
      if (!out.peerId && el.dataset.peerId) out.peerId = el.dataset.peerId;
    }
    return out;
  }

  function stampCallTargetButtons(conversation, peerId) {
    if (!conversation || !conversation.id) return;
    var pid = peerId ? String(peerId) : "";
    ["chatVoiceCallButton", "chatVideoCallButton", "actionVoice", "actionVideo"].forEach(
      function (id) {
        var el = $(id);
        if (!el) return;
        el.dataset.conversationId = String(conversation.id);
        if (pid) el.dataset.peerId = pid;
        el.dataset.peerName = String(
          conversation.peer_display_name ||
            conversation._peerName ||
            conversation.title ||
            ""
        );
      }
    );
  }

  /**
   * Resolve 1:1 call target. Prefers explicit opts from the open chat,
   * then window.state, then stamped header buttons, then conversation list.
   */
  function resolveCallPeer(user, opts) {
    opts = opts || {};
    var st = global.state || {};
    var stamps = readCallTargetStamps();
    var conv =
      opts.conversation ||
      st.currentConversation ||
      st.activeConversation ||
      null;
    var convId =
      opts.conversationId ||
      st.currentConversationId ||
      st.activeConversationId ||
      (conv && conv.id) ||
      stamps.conversationId ||
      null;
    if (!conv && convId) conv = findConversationById(convId);
    var peerId =
      opts.peerId ||
      stamps.peerId ||
      peerIdFromConversation(conv, user) ||
      null;

    // Prefer personal DM when active inbox is personal / conversation missing peer.
    if (conv && String(conv.inbox_kind || "") === "market" && st.activeInbox === "personal") {
      // Do not silently call from a Market thread while user is in Personal UI.
      var personalMatch = null;
      if (peerId && Array.isArray(st.conversations)) {
        personalMatch = st.conversations.find(function (c) {
          return (
            c &&
            !c.is_group &&
            String(c.inbox_kind || "personal") === "personal" &&
            peerIdFromConversation(c, user) === String(peerId)
          );
        });
      }
      if (personalMatch) {
        conv = personalMatch;
        convId = personalMatch.id;
      }
    }

    // Last resort: exactly one personal DM in list
    if ((!convId || !peerId) && user && Array.isArray(st.conversations)) {
      var personal = st.conversations.filter(function (c) {
        return c && !c.is_group && String(c.inbox_kind || "personal") === "personal";
      });
      if (personal.length === 1) {
        conv = personal[0];
        convId = conv.id;
        peerId = peerIdFromConversation(conv, user);
      }
    }

    if (conv && peerId) stampCallTargetButtons(conv, peerId);
    return { convId: convId, peerId: peerId, conv: conv };
  }

  function resolvePeerDisplayName(peerId, conv, fallback) {
    if (conv) {
      var fromConv =
        conv.peer_display_name ||
        conv._peerName ||
        conv.title ||
        conv.peer_name ||
        "";
      if (fromConv && String(fromConv).trim()) return String(fromConv).trim();
    }
    try {
      var convs =
        (global.state && Array.isArray(global.state.conversations) && global.state.conversations) ||
        [];
      for (var i = 0; i < convs.length; i += 1) {
        var c = convs[i];
        if (!c) continue;
        if (peerId && (String(c.buyer_id) === String(peerId) || String(c.seller_id) === String(peerId))) {
          var n = c.peer_display_name || c._peerName || c.title;
          if (n && String(n).trim()) return String(n).trim();
        }
      }
    } catch (_e) {}
    if (fallback && String(fallback).trim()) return String(fallback).trim();
    return "مخاطب HAVKAR";
  }

  function setCallNote(text) {
    var note = $("hmCallShellNote");
    if (note) note.textContent = text || "";
  }

  function setCallRingPhase(phase) {
    var shell = $("hmCallShell");
    var ring = $("hmCallGlowRing");
    var stage = phase || "idle";
    // Never show Connected without Accept + real media bytes.
    if (stage === "connected" && !(callRemoteAnswered && callMediaBytesLive)) {
      stage = callRemoteAnswered ? "connecting" : "ringing";
    }
    if (shell) shell.setAttribute("data-call-phase", stage);
    if (ring) {
      ring.setAttribute(
        "data-ring",
        stage === "connected" ? "connected" : stage === "idle" ? "idle" : "ringing"
      );
    }
    applyCallModeChrome(
      (callActive && callActive.modality) ||
        (shell && shell.getAttribute("data-mode")) ||
        "voice",
      stage
    );
  }

  /**
   * Voice vs video must not look the same (Owner physical rejection).
   * Voice: avatar disc + mic/speaker/hangup (no decorative receipt ring).
   * Video: remote fullscreen + local PiP + flip/cam/mic/hangup after media.
   */
  function applyCallModeChrome(modality, phase) {
    var shell = $("hmCallShell");
    if (!shell) return;
    var mode = modality === "video" ? "video" : "voice";
    shell.setAttribute("data-mode", mode);
    var stage = phase || shell.getAttribute("data-call-phase") || "idle";
    var avatar = $("hmCallShellAvatar");
    var center = shell.querySelector(".hm-call-center-stage");
    var pip = $("hmCallShellPip");
    var remoteVideo = $("hmCallRemoteVideo");
    var btnSwitch = $("hmCallSwitch");
    var btnCam = $("hmCallCam");
    var btnSpeaker = $("hmCallSpeaker");
    var btnMute = $("hmCallMute");
    var btnReconnect = $("hmCallReconnect");
    if (btnMute) btnMute.hidden = false;
    /* Reconnect is automatic — hide manual button from public UI. */
    if (btnReconnect) btnReconnect.hidden = true;
    var btnUpgrade = $("hmCallUpgrade");
    var btnShare = $("hmCallShare");
    var btnLowData = $("hmCallLowData");
    if (btnLowData) {
      btnLowData.hidden = !(
        global.__HM_OWNER_DIAG__ ||
        /hm_diag=1/i.test(String(location.search || ""))
      );
    }
    if (mode === "voice") {
      if (btnSwitch) btnSwitch.hidden = true;
      if (btnCam) btnCam.hidden = true;
      if (btnSpeaker) btnSpeaker.hidden = false;
      if (btnUpgrade) {
        btnUpgrade.hidden = false;
        btnUpgrade.setAttribute("aria-label", callT("upgradeToVideo", "Upgrade to video"));
        btnUpgrade.setAttribute("title", callT("upgradeToVideo", "Upgrade to video"));
        btnUpgrade.setAttribute("data-modality-target", "video");
        var upIcon = btnUpgrade.querySelector("i");
        if (upIcon) upIcon.className = "fas fa-video";
      }
      if (btnShare) btnShare.hidden = true;
      if (remoteVideo) remoteVideo.hidden = true;
      if (pip) pip.hidden = true;
      if (center) center.hidden = false;
      if (avatar) {
        avatar.hidden = false;
        if (!avatar.textContent) avatar.textContent = avatarLetter(callPeerName);
      }
    } else {
      if (btnSwitch) btnSwitch.hidden = false;
      if (btnCam) btnCam.hidden = false;
      if (btnSpeaker) btnSpeaker.hidden = true;
      if (btnUpgrade) {
        // Video → voice downgrade with peer consent (Round3 item 3).
        btnUpgrade.hidden = false;
        btnUpgrade.setAttribute("aria-label", callT("downgradeToAudio", "Switch to audio"));
        btnUpgrade.setAttribute("title", callT("downgradeToAudio", "Switch to audio"));
        btnUpgrade.setAttribute("data-modality-target", "voice");
        var downIcon = btnUpgrade.querySelector("i");
        if (downIcon) downIcon.className = "fas fa-phone";
      }
      /* Screen share is Owner/diag-only — not a public call control. */
      if (btnShare) {
        btnShare.hidden = !hmOwnerDiagEnabled();
      }
      if (stage === "connected" && callMediaBytesLive) {
        if (center) center.hidden = true;
        if (avatar) avatar.hidden = true;
        if (remoteVideo) remoteVideo.hidden = false;
        if (pip && callLocalStream) pip.hidden = false;
      } else {
        if (center) center.hidden = false;
        if (avatar) avatar.hidden = false;
        if (remoteVideo && !callMediaBytesLive) remoteVideo.hidden = true;
        if (pip) pip.hidden = !(callLocalStream && callLocalStream.getVideoTracks().length);
      }
    }
  }

  function setCallPeerUi(name, modality, phase) {
    callPeerName = name || callPeerName || "مخاطب HAVKAR";
    var title = $("hmCallShellTitle");
    var avatar = $("hmCallShellAvatar");
    var peerEl = $("hmCallShellPeer");
    var timerEl = $("hmCallShellTimer");
    var mode = modality === "video" ? "video" : "voice";
    if (peerEl) peerEl.textContent = callPeerName;
    if (title) {
      title.textContent =
        mode === "video"
          ? callT("videoCall", "Video call")
          : callT("voiceCall", "Voice call");
    }
    applyCallShellI18n();
    if (timerEl && !callMediaBytesLive) {
      timerEl.hidden = true;
      timerEl.textContent = "";
      timerEl.setAttribute("data-phase", phase || "ringing");
    }
    if (avatar) {
      avatar.textContent = avatarLetter(callPeerName);
    }
    if (phase === "connected" && callRemoteAnswered && callMediaBytesLive) {
      setCallRingPhase("connected");
    } else if (phase === "connecting" || (callRemoteAnswered && !callMediaBytesLive)) {
      setCallRingPhase("connecting");
    } else if (phase === "idle") {
      setCallRingPhase("idle");
    } else {
      setCallRingPhase("ringing");
    }
    applyCallModeChrome(mode, phase || "ringing");
  }

  function showPermissionGuide(detail) {
    var modal = $("hmMediaPermissionGuide");
    var body = $("hmMediaPermissionBody");
    var lang = callUiLang();
    var localized =
      (detail && (detail[lang] || detail.fa || detail.en || detail.it)) ||
      callT("permissionDenied", "Browser denied mic/camera.");
    if (body) body.textContent = localized;
    applyCallShellI18n();
    if (modal) modal.hidden = false;
    if (typeof showToast === "function") {
      showToast(localized, "error");
    }
  }

  function hidePermissionGuide() {
    var modal = $("hmMediaPermissionGuide");
    if (modal) modal.hidden = true;
  }

  function setCallRetryVisible(show) {
    var btn = $("hmCallRetryMedia");
    if (btn) btn.hidden = !show;
    // Keep a single mic control: mute stays the only microphone glyph.
    // Retry uses rotate icon and must not compete as a second mic.
    var mute = $("hmCallMute");
    if (mute && show) mute.hidden = true;
    else if (mute && !show) mute.hidden = false;
    var shell = $("hmCallShell");
    if (shell) {
      if (show) shell.setAttribute("data-call-error", "1");
      else shell.removeAttribute("data-call-error");
    }
  }

  /**
   * Keep call shell open with a visible error. Never silently snap back to chat.
   * Owner physical: tap → instant return was caused by hidden=true on media/session fail.
   */
  function sanitizeUserFacingCallError(text) {
    var raw = String(text || "");
    if (
      /wrong_state|have-remote-offer|have-local-offer|negotiation_busy|peer_not_started|setLocalDescription|setRemoteDescription|RTCPeerConnection|ice_restart/i.test(
        raw
      )
    ) {
      return callT("reconnectFailed", "Reconnect failed — retrying…");
    }
    return raw || callT("failed", "Call failed");
  }

  function enterCallErrorState(note, detail) {
    var shell = $("hmCallShell");
    if (shell) shell.hidden = false;
    var lang = callUiLang();
    var localized =
      (detail && (detail[lang] || detail.fa || detail.en || detail.it)) ||
      sanitizeUserFacingCallError(note);
    setCallNote(localized);
    setCallRetryVisible(true);
    applyCallShellI18n();
    if (detail) showPermissionGuide(detail);
    else if (typeof showToast === "function") {
      showToast(localized, "error");
    }
  }

  async function hintCallPermission(modality) {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return "unknown";
      var mic = await navigator.permissions.query({ name: "microphone" });
      if (mic && mic.state === "denied") return "denied";
      if (mic && mic.state === "prompt") {
        setCallNote(
          callT(
            "permWhy",
            modality === "video"
              ? "Camera and microphone are needed once for this call."
              : "Microphone is needed once for this call."
          )
        );
      }
      if (modality === "video") {
        try {
          var cam = await navigator.permissions.query({ name: "camera" });
          if (cam && cam.state === "denied") return "denied";
        } catch (_cam) {}
      }
      return (mic && mic.state) || "unknown";
    } catch (_perm) {
      return "unknown";
    }
  }

  function mediaErrorFrom(err) {
    var base = null;
    if (err && err.havkarMedia) base = err.havkarMedia;
    else if (
      global.HAVKAR_MESSENGER_CALLS &&
      global.HAVKAR_MESSENGER_CALLS.classifyMediaError
    ) {
      base = global.HAVKAR_MESSENGER_CALLS.classifyMediaError(err);
    } else {
      base = {
        code: "media_error",
        message: (err && err.message) || "media_error",
        fa: callT("permissionDenied", "Media access failed")
      };
    }
    var lang = callUiLang();
    var localized =
      (base && (base[lang] || base.fa || base.en || base.it || base.message)) ||
      callT("permissionDenied", "Media access failed");
    return Object.assign({}, base || {}, { fa: localized, localized: localized });
  }

  function ensureRemoteMediaEls(modality) {
    var shell = $("hmCallShell");
    if (!shell) return {};
    var remoteVideo = $("hmCallRemoteVideo");
    if (!remoteVideo) {
      remoteVideo = document.createElement("video");
      remoteVideo.id = "hmCallRemoteVideo";
      remoteVideo.autoplay = true;
      remoteVideo.playsInline = true;
      remoteVideo.setAttribute("playsinline", "true");
      remoteVideo.className = "hm-call-remote-video";
      shell.insertBefore(remoteVideo, shell.querySelector(".hm-call-controls"));
    }
    remoteVideo.hidden = modality !== "video";
    if (!callRemoteAudioEl) {
      callRemoteAudioEl = document.createElement("audio");
      callRemoteAudioEl.id = "hmCallRemoteAudio";
      callRemoteAudioEl.autoplay = true;
      callRemoteAudioEl.style.display = "none";
      document.body.appendChild(callRemoteAudioEl);
    }
    return { remoteVideo: remoteVideo, remoteAudio: callRemoteAudioEl };
  }

  function attachLocalPreview(stream, modality) {
    callLocalStream = stream;
    var pip = $("hmCallShellPip");
    if (!pip) return;
    if (modality !== "video") {
      pip.hidden = true;
      return;
    }
    pip.hidden = false;
    var vid = pip.querySelector("video") || document.createElement("video");
    vid.autoplay = true;
    vid.muted = true;
    vid.playsInline = true;
    vid.setAttribute("playsinline", "true");
    vid.style.width = "100%";
    vid.style.height = "100%";
    vid.style.objectFit = "cover";
    vid.style.borderRadius = "12px";
    if (!pip.contains(vid)) pip.appendChild(vid);
    vid.srcObject = stream;
  }

  function attachRemoteStream(stream, modality) {
    var els = ensureRemoteMediaEls(modality);
    hmCallTrace("remote_stream", {
      modality: modality,
      audioTracks: stream ? stream.getAudioTracks().length : 0,
      videoTracks: stream ? stream.getVideoTracks().length : 0
    });
    // Inbound tracks left disabled → black video / dropped audio.
    try {
      if (stream) {
        stream.getTracks().forEach(function (t) {
          if (t && t.readyState === "live") {
            try {
              t.enabled = true;
            } catch (_en) {}
          }
        });
      }
    } catch (_tr) {}
    function retryPlay(el, kind) {
      if (!el) return;
      var attempt = function () {
        var p = el.play();
        if (p && typeof p.then === "function") {
          p.catch(function (err) {
            hmCallTrace(kind + "_play_fail", {
              message: (err && err.message) || "play_blocked",
              modality: modality
            });
          });
        }
      };
      attempt();
      setTimeout(attempt, 350);
      setTimeout(attempt, 1200);
    }
    if (modality === "video" && els.remoteVideo) {
      els.remoteVideo.srcObject = stream;
      els.remoteVideo.muted = false;
      els.remoteVideo.playsInline = true;
      els.remoteVideo.setAttribute("playsinline", "true");
      els.remoteVideo.setAttribute("autoplay", "true");
      setVideoHold("");
      try {
        stream.getVideoTracks().forEach(function (track) {
          /* track.muted often means "no frames yet", NOT peer camera off. */
          var holdOff = function () {
            if (track.readyState === "ended" || track.enabled === false) {
              setVideoHold(callT("cameraOffPeer", "Peer camera is off"));
            }
          };
          var clear = function () {
            setVideoHold("");
            retryPlay(els.remoteVideo, "remote_video");
          };
          track.onended = holdOff;
          track.onunmute = clear;
          track.onmute = function () {
            setTimeout(function () {
              try {
                if (!els.remoteVideo || !callActive) return;
                if (els.remoteVideo.videoWidth > 0) return;
                if (track.enabled === false || track.readyState === "ended") {
                  setVideoHold(callT("cameraOffPeer", "Peer camera is off"));
                } else {
                  setVideoHold(callT("waitingVideo", "Audio up · waiting for video…"));
                  retryPlay(els.remoteVideo, "remote_video_muted_retry");
                }
              } catch (_hm) {}
            }, 2500);
          };
          if (track.readyState === "ended" || track.enabled === false) holdOff();
        });
      } catch (_vt) {}
      retryPlay(els.remoteVideo, "remote_video");
      setTimeout(function () {
        if (!els.remoteVideo || !callActive) return;
        if (els.remoteVideo.videoWidth > 0) return;
        try {
          els.remoteVideo.srcObject = stream;
        } catch (_re) {}
        retryPlay(els.remoteVideo, "remote_video_reattach");
      }, 1500);
      var pip = $("hmCallShellPip");
      if (pip && callLocalStream) {
        attachLocalPreview(callLocalStream, "video");
      }
    }
    if (els.remoteAudio) {
      els.remoteAudio.srcObject = stream;
      // Keep speaker path unmuted for voice AND video (silent-remote / audio-drop).
      callSpeakerOn = true;
      var spBtn = $("hmCallSpeaker");
      if (spBtn) spBtn.classList.remove("off");
      els.remoteAudio.muted = false;
      els.remoteAudio.volume = 1;
      els.remoteAudio.setAttribute("autoplay", "true");
      els.remoteAudio.playsInline = true;
      retryPlay(els.remoteAudio, "remote_audio");
      els.remoteAudio.play().catch(function () {
        setCallNote(
          callT(
            "permissionDenied",
            "Tap the call screen or speaker to enable remote audio"
          )
        );
        if (typeof showToast === "function") {
          showToast(
            callT("permissionDenied", "Tap to enable audio"),
            "error"
          );
        }
      });
    }
    callMediaConnected = true;
    // Tracks arrived ≠ Connected. Wait for real RTP bytes (stats watch).
    if (callRemoteAnswered) {
      setCallRingPhase("connecting");
      setCallNote(callT("waitingMedia", "Remote media arrived · waiting for bytes…"));
      startCallStatsWatch();
    }
  }

  function startCallTimer(mode) {
    // Duration counter ONLY after real media bytes — never while ringing.
    if (callTimer) return;
    if (!callRemoteAnswered || !callMediaBytesLive) return;
    var title = $("hmCallShellTitle");
    var timerEl = $("hmCallShellTimer");
    var base = mode === "video" ? callT("videoCall", "Video call") : callT("voiceCall", "Voice call");
    if (title) title.textContent = base;
    function paint() {
      var anchor = callMediaLiveServerMs || callMediaLiveAtMs;
      callSeconds = anchor ? Math.max(0, Math.floor((Date.now() - anchor) / 1000)) : 0;
      var m = Math.floor(callSeconds / 60);
      var s = callSeconds % 60;
      var clock = m + ":" + String(s).padStart(2, "0");
      if (timerEl) {
        timerEl.hidden = false;
        timerEl.textContent = clock;
        timerEl.setAttribute("data-phase", "live");
      } else if (title) {
        title.textContent = base + " · " + clock;
      }
    }
    paint();
    callTimer = setInterval(paint, 1000);
    anchorCallClockToServer();
  }

  async function anchorCallClockToServer() {
    if (!callActive || !callActive.sessionId) return;
    var sessionId = callActive.sessionId;
    for (var attempt = 0; attempt < 6; attempt += 1) {
      if (!callActive || String(callActive.sessionId) !== String(sessionId)) return;
      try {
        var client = await getClient();
        if (!client) return;
        var res = await client
          .from("messenger_call_sessions")
          .select("media_live_at")
          .eq("id", sessionId)
          .maybeSingle();
        var iso = res && res.data && res.data.media_live_at;
        var ms = iso ? Date.parse(iso) : NaN;
        if (Number.isFinite(ms)) {
          callMediaLiveServerMs = ms;
          hmCallTrace("clock_anchored", { media_live_at: iso, attempt: attempt });
          return;
        }
      } catch (_clk) {}
      await new Promise(function (r) {
        setTimeout(r, 400);
      });
    }
  }

  function wirePipInteractions() {
    var pip = $("hmCallShellPip");
    if (!pip || pip.dataset.hmPipWired === "1") return;
    pip.dataset.hmPipWired = "1";
    pip.style.touchAction = "none";
    var dragging = false;
    var moved = false;
    var startX = 0;
    var startY = 0;
    var origLeft = 0;
    var origTop = 0;
    function point(ev) {
      if (ev.touches && ev.touches[0]) return { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
      return { x: ev.clientX, y: ev.clientY };
    }
    function onDown(ev) {
      if (!callActive) return;
      dragging = true;
      moved = false;
      var p = point(ev);
      startX = p.x;
      startY = p.y;
      var rect = pip.getBoundingClientRect();
      origLeft = rect.left;
      origTop = rect.top;
      pip.style.right = "auto";
      pip.style.bottom = "auto";
      pip.style.left = origLeft + "px";
      pip.style.top = origTop + "px";
      try {
        ev.preventDefault();
      } catch (_p) {}
    }
    function onMove(ev) {
      if (!dragging) return;
      var p = point(ev);
      var dx = p.x - startX;
      var dy = p.y - startY;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      var shell = $("hmCallShell");
      var controls = shell && shell.querySelector(".hm-call-controls");
      var maxBottom = window.innerHeight - (controls ? controls.getBoundingClientRect().height + 16 : 96);
      var nextLeft = Math.max(8, Math.min(window.innerWidth - pip.offsetWidth - 8, origLeft + dx));
      var nextTop = Math.max(8, Math.min(maxBottom - pip.offsetHeight, origTop + dy));
      pip.style.left = nextLeft + "px";
      pip.style.top = nextTop + "px";
      try {
        ev.preventDefault();
      } catch (_m) {}
    }
    function onUp() {
      if (!dragging) return;
      dragging = false;
      if (!moved && callActive && callActive.modality === "video") {
        swapCallVideos();
      }
    }
    pip.addEventListener("mousedown", onDown);
    pip.addEventListener("touchstart", onDown, { passive: false });
    window.addEventListener("mousemove", onMove);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchend", onUp);
  }

  function swapCallVideos() {
    var remote = $("hmCallRemoteVideo");
    var local = $("hmCallLocalVideo") || ($("hmCallShellPip") && $("hmCallShellPip").querySelector("video"));
    if (!remote || !local) return;
    var a = remote.srcObject;
    var b = local.srcObject;
    remote.srcObject = b;
    local.srcObject = a;
    remote.muted = true;
    try {
      remote.play();
      local.play();
    } catch (_sw) {}
    hmCallTrace("video_swap", {});
  }

  function setVideoHold(message) {
    var el = $("hmCallVideoHold");
    if (!el) {
      var shell = $("hmCallShell");
      if (!shell) return;
      el = document.createElement("p");
      el.id = "hmCallVideoHold";
      el.className = "hm-call-video-hold";
      el.hidden = true;
      shell.appendChild(el);
    }
    if (!message) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = message;
  }

  function syncConnectedCallChrome(modality) {
    var mode = modality || (callActive && callActive.modality) || "voice";
    if (!callRemoteAnswered || !callMediaBytesLive) {
      setCallRingPhase("connecting");
      return;
    }
    hmCallTrace("ui_connected", { modality: mode });
    setCallRingPhase("connected");
    setCallPeerUi(callPeerName, mode, "connected");
    applyCallModeChrome(mode, "connected");
  }

  function promoteConnectedIfMediaReady(modality, sum) {
    var mode = modality || (callActive && callActive.modality) || "voice";
    if (!callRemoteAnswered) return false;
    var audioOk = Number((sum && sum.inboundAudioBytes) || 0) > 0;
    var videoOk = Number((sum && sum.inboundVideoBytes) || 0) > 0;
    // Voice needs inbound audio bytes. Video needs inbound VIDEO bytes (not audio-only).
    if (mode === "video" && !videoOk) {
      if (audioOk) {
        setCallNote(callT("waitingVideo", "Audio up · waiting for video…"));
        hmCallTrace("video_waiting_bytes", {
          inboundAudioBytes: sum && sum.inboundAudioBytes,
          inboundVideoBytes: sum && sum.inboundVideoBytes
        });
      }
      return false;
    }
    if (mode !== "video" && !audioOk) return false;
    if (!callMediaBytesLive) {
      callMediaBytesLive = true;
      callMediaConnected = true;
      callMediaLiveAtMs = Date.now();
      if (callAcceptAtMs) {
        callConnectMs = Math.max(0, callMediaLiveAtMs - callAcceptAtMs);
      }
      stopRingTone();
      syncConnectedCallChrome(mode);
      startCallTimer(mode);
      hmCallTrace("media_bytes_live", {
        modality: mode,
        inboundAudioBytes: sum && sum.inboundAudioBytes,
        inboundVideoBytes: sum && sum.inboundVideoBytes,
        connectMs: callConnectMs
      });
      touchCallSessionServer("media_live", 0);
      refreshOwnerCallDiagnostics(true);
      startCallNetQualityMonitor();
      try {
        if (
          global.HAVKAR_MESSENGER_CALLS &&
          global.HAVKAR_MESSENGER_CALLS.bindRemoteAudioElement
        ) {
          global.HAVKAR_MESSENGER_CALLS.bindRemoteAudioElement(
            callRemoteAudioEl || $("hmCallRemoteVideo")
          );
        }
      } catch (_bind) {}
    }
    return true;
  }

  /**
   * Durable call-session touch. Accepts optional snapshot so hangup can persist
   * AFTER stopCallLocalMedia nulls callActive (tip-m root cause of stuck accepted).
   */
  async function touchCallSessionServer(eventName, durationSec, snapshot) {
    var src = snapshot || null;
    var sessionId =
      (src && (src.sessionId || src.call_id || src.id)) ||
      (callActive && callActive.sessionId) ||
      null;
    var conversationId =
      (src && (src.conversationId || src.conversation_id)) ||
      (callActive && callActive.conversationId) ||
      null;
    var peerId =
      (src && (src.peerId || src.peer_id || src.to_user_id)) ||
      (callActive && callActive.peerId) ||
      null;
    var modality =
      (src && src.modality) ||
      (callActive && callActive.modality) ||
      "voice";
    if (!sessionId || !conversationId || !peerId) {
      hmCallTrace("call_touch_skip", {
        event: eventName,
        reason: "missing_ids",
        hasActive: !!callActive,
        hasSnapshot: !!src
      });
      return { ok: false, reason: "missing_ids" };
    }
    try {
      var client = await getClient();
      if (!client || !client.rpc) return { ok: false, reason: "no_client" };
      var result = await client.rpc("havkar_messenger_call_touch", {
        p_call_id: sessionId,
        p_conversation_id: conversationId,
        p_peer_id: peerId,
        p_modality: modality === "video" ? "video" : "voice",
        p_event: eventName,
        p_duration_sec: Math.max(0, Math.floor(Number(durationSec) || 0))
      });
      if (result && result.error) {
        hmCallTrace("call_touch_fail", {
          event: eventName,
          message: result.error.message || String(result.error)
        });
        return { ok: false, error: result.error };
      }
      hmCallTrace("call_touch_ok", {
        event: eventName,
        call_id: sessionId,
        duration_sec: Math.max(0, Math.floor(Number(durationSec) || 0))
      });
      return { ok: true, data: result && result.data };
    } catch (_e) {
      hmCallTrace("call_touch_fail", {
        event: eventName,
        message: (_e && _e.message) || "touch_fail"
      });
      return { ok: false, error: _e };
    }
  }

  function normalizeTerminalCallStatus(status, mediaLive) {
    var st = String(status || "").toLowerCase();
    var allowed = {
      ended: 1,
      rejected: 1,
      failed: 1,
      cancelled: 1,
      missed: 1
    };
    if (!allowed[st]) {
      st = mediaLive ? "ended" : "cancelled";
    }
    // "ended" without real media is a cancel/miss — never claim answered duration.
    if (st === "ended" && !mediaLive) st = "cancelled";
    return st;
  }

  function markCallMediaLive(modality) {
    if (!callMediaConnected) callMediaConnected = true;
    stopRingTone();
    // ICE/ontrack alone must NOT show Connected — wait for RTP bytes.
    if (callRemoteAnswered) {
      if (callMediaBytesLive) {
        syncConnectedCallChrome(modality);
        startCallTimer(modality || (callActive && callActive.modality) || "voice");
      } else {
        setCallRingPhase("connecting");
        setCallNote(callT("waitingMedia", "Accepted · waiting for media…"));
        hmCallTrace("waiting_media_bytes", { modality: modality });
      }
    } else {
      setCallRingPhase("ringing");
    }
    startCallStatsWatch();
  }

  function markCallRemoteAnswered(modality) {
    callRemoteAnswered = true;
    if (!callAcceptAtMs) callAcceptAtMs = Date.now();
    startOwnerCallDiagnostics();
    hmCallTrace("remote_accepted", { modality: modality });
    if (callMediaBytesLive) {
      syncConnectedCallChrome(modality);
      startCallTimer(modality || (callActive && callActive.modality) || "voice");
    } else {
      setCallRingPhase("connecting");
      setCallNote(callT("waitingMedia", "Accepted · waiting for real media…"));
      startCallStatsWatch();
    }
  }

  function stopCallStatsTimer() {
    if (callStatsTimer) {
      try {
        clearInterval(callStatsTimer);
      } catch (_e) {}
    }
    callStatsTimer = null;
  }

  function scheduleMediaIceRecovery(reason, stateName) {
    if (!callActive || !callRemoteAnswered) return false;
    // Single ICE-restart owner: only the caller auto-creates restart offers.
    // Callee is answer-only (perfect negotiation follower) — prevents dual
    // staggered restart deadlock after stable answer (Owner WiFi↔cellular).
    if (callActive.role !== "caller") {
      hmCallTrace("media_ice_follower_skip", {
        reason: reason,
        state: stateName,
        role: callActive.role
      });
      setCallNote(callT("reconnecting", "Reconnecting…"));
      return false;
    }
    if (iceRestartInFlight) {
      iceRestartQueued = true;
      hmCallTrace("media_ice_queued", { reason: reason, state: stateName });
      return true;
    }
    if (mediaIceRestartCount >= MEDIA_ICE_RESTART_MAX) {
      setCallNote(callT("reconnectGiveUp", "Connection lost"));
      hmCallTrace("media_ice_give_up", {
        reason: reason,
        state: stateName,
        attempts: mediaIceRestartCount
      });
      if (!mediaIceGiveUpTouched) {
        mediaIceGiveUpTouched = true;
        touchCallSessionServer("failed", 0, {
          fail_reason: String(reason || stateName || "ice_give_up").slice(0, 80)
        }).catch(function () {});
      }
      return false;
    }
    mediaIceRestartCount += 1;
    mediaIceRestartAttempted = true;
    voiceIceRestartAttempted = true;
    // Caller-only backoff: 500ms, 1.2s, 2.5s, 4s — bounded, no dual glare.
    var delay = Math.min(4000, 500 * mediaIceRestartCount + 200 * mediaIceRestartCount);
    setCallNote(callT("reconnecting", "Reconnecting…"));
    hmCallTrace("media_ice_auto_restart", {
      reason: reason,
      state: stateName,
      attempt: mediaIceRestartCount,
      delay: delay,
      owner: "caller",
      modality: callActive.modality || null
    });
    if (iceRestartTimer) {
      try {
        clearTimeout(iceRestartTimer);
      } catch (_t) {}
    }
    iceRestartTimer = setTimeout(function () {
      iceRestartTimer = null;
      var iceServers =
        (callActive && callActive.iceServers) ||
        (lastLocalOffer && lastLocalOffer.iceServers) ||
        [];
      var hasTurn = false;
      try {
        if (
          global.HAVKAR_MESSENGER_CALLS &&
          global.HAVKAR_MESSENGER_CALLS.sessionHasTurnUrls
        ) {
          hasTurn = !!global.HAVKAR_MESSENGER_CALLS.sessionHasTurnUrls(iceServers);
        } else {
          for (var i = 0; i < iceServers.length; i += 1) {
            var urls = iceServers[i] && iceServers[i].urls;
            var list = Array.isArray(urls) ? urls : urls ? [urls] : [];
            for (var j = 0; j < list.length; j += 1) {
              var u = String(list[j] || "").toLowerCase();
              if (u.indexOf("turn:") === 0 || u.indexOf("turns:") === 0) {
                hasTurn = true;
                break;
              }
            }
            if (hasTurn) break;
          }
        }
      } catch (_ht) {
        hasTurn = false;
      }
      if (!hasTurn) {
        hmCallTrace("media_ice_auto_restart_skip_relay", {
          reason: "no_turn_urls",
          attempt: mediaIceRestartCount
        });
        setCallNote(
          callT(
            "turnMissing",
            "Call path limited (no TURN). Retrying without relay…"
          )
        );
      }
      reconnectActiveCall({
        preferRelay: hasTurn,
        auto: true
      });
    }, delay);
    return true;
  }

  function remountRemoteMediaPlay(modality) {
    try {
      var els = ensureRemoteMediaEls(modality || (callActive && callActive.modality) || "voice");
      if (els.remoteAudio) {
        els.remoteAudio.muted = false;
        els.remoteAudio.volume = 1;
        var pa = els.remoteAudio.play();
        if (pa && pa.catch) pa.catch(function () {});
      }
      if (els.remoteVideo) {
        els.remoteVideo.muted = false;
        var pv = els.remoteVideo.play();
        if (pv && pv.catch) pv.catch(function () {});
      }
    } catch (_rm) {}
  }

  function startCallStatsWatch() {
    stopCallStatsTimer();
    if (!global.HAVKAR_MESSENGER_CALLS || !global.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary) {
      return;
    }
    callStatsTimer = setInterval(function () {
      global.HAVKAR_MESSENGER_CALLS.getMediaStatsSummary()
        .then(function (sum) {
          if (!sum || !callActive) return;
          var mode = callActive.modality || "voice";
          if (promoteConnectedIfMediaReady(mode, sum)) {
            // Successful live media resets recovery budget (tip-o).
            mediaIceRestartCount = 0;
            mediaIceGiveUpTouched = false;
            mediaStallRecovered = false;
            setCallNote(
              callT("connectedLive", "Connected · media live") +
                (callPeerName ? " · " + callPeerName : "")
            );
            hmCallTrace("ui_connected_stats", {
              ice: sum.ice,
              inboundAudioBytes: sum.inboundAudioBytes,
              inboundVideoBytes: sum.inboundVideoBytes,
              inboundAudioDelta: sum.inboundAudioDelta,
              inboundVideoDelta: sum.inboundVideoDelta
            });
            // Mid-call stall: remount play once, then budgeted ICE recovery.
            if (sum.mediaStalled) {
              hmCallTrace("media_stall_detected", {
                modality: mode,
                inboundAudioDelta: sum.inboundAudioDelta,
                inboundVideoDelta: sum.inboundVideoDelta
              });
              if (!mediaStallRecovered) {
                mediaStallRecovered = true;
                remountRemoteMediaPlay(mode);
                setCallNote(callT("mediaRecovering", "Media stalled · recovering…"));
              } else {
                scheduleMediaIceRecovery("media_stall", sum.ice);
              }
            }
            return;
          }
          if (sum.iceConnected || sum.ice === "connected" || sum.ice === "completed") {
            setCallNote(
              callT("waitingMedia", "Network up · waiting for media…") +
                (callPeerName ? " · " + callPeerName : "")
            );
            hmCallTrace("waiting_media_after_ice", { ice: sum.ice, modality: mode });
            // ICE up but video bytes stuck: remount + optional restart.
            if (
              mode === "video" &&
              Number(sum.inboundAudioBytes || 0) > 0 &&
              Number(sum.inboundVideoBytes || 0) === 0 &&
              mediaIceRestartCount === 0
            ) {
              remountRemoteMediaPlay(mode);
            }
          } else if (sum.ice === "failed" || sum.ice === "disconnected") {
            setCallNote(callT("networkLost", "Network dropped — reconnecting…"));
            hmCallTrace("ice_failed", { ice: sum.ice, connection: sum.connection });
            scheduleMediaIceRecovery("stats_ice", sum.ice);
          }
        })
        .catch(function (err) {
          hmCallTrace("stats_error", { message: (err && err.message) || "stats" });
        });
    }, 1200);
  }

  async function leaveCallChannels() {
    var client = await getClient();
    if (client && callSessionChannel) {
      try {
        await client.removeChannel(callSessionChannel);
      } catch (_e) {}
    }
    callSessionChannel = null;
  }

  function resetCallSignalMachine() {
    callAwaitingOffer = false;
    callLocalAnswerSent = false;
    callRemoteAnswerApplied = false;
    callPeerSessionReady = false;
    pendingOutboundIce = [];
    callSignalGeneration += 1;
    lastLocalOffer = null;
    callMediaLiveAtMs = 0;
    callStartedAtIso = "";
    callCardPosted = false;
    voiceIceRestartAttempted = false;
    mediaIceRestartAttempted = false;
    mediaIceRestartCount = 0;
    mediaStallRecovered = false;
    mediaIceGiveUpTouched = false;
    iceRestartInFlight = false;
    iceRestartQueued = false;
    callMediaLiveServerMs = 0;
    lastOfferResendAt = 0;
    stopActiveCallSignalPolling();
    if (iceRestartTimer) {
      try {
        clearTimeout(iceRestartTimer);
      } catch (_irt) {}
      iceRestartTimer = null;
    }
  }

  function stopActiveCallSignalPolling() {
    if (activeCallSignalPollTimer) {
      try {
        clearInterval(activeCallSignalPollTimer);
      } catch (_p) {}
    }
    activeCallSignalPollTimer = null;
    while (activeCallSignalCatchupTimers.length) {
      try {
        clearTimeout(activeCallSignalCatchupTimers.pop());
      } catch (_c) {}
    }
  }

  var pendingIncomingPollTimer = null;

  function stopPendingIncomingHangupPolling() {
    if (pendingIncomingPollTimer) {
      clearInterval(pendingIncomingPollTimer);
      pendingIncomingPollTimer = null;
    }
  }

  function startPendingIncomingHangupPolling(callId) {
    stopPendingIncomingHangupPolling();
    if (!callId) return;
    var key = String(callId);
    var afterId = Number(lastPolledSignalIdByCall[key] || 0);
    pendingIncomingPollTimer = setInterval(function () {
      pollPendingIncomingHangupOnce(callId, afterId)
        .then(function (next) {
          if (typeof next === "number") afterId = next;
        })
        .catch(function () {});
    }, 900);
    pollPendingIncomingHangupOnce(callId, afterId).catch(function () {});
  }

  async function pollPendingIncomingHangupOnce(callId, afterId) {
    if (
      !pendingIncoming ||
      String(pendingIncoming.call_id) !== String(callId)
    ) {
      stopPendingIncomingHangupPolling();
      return afterId;
    }
    try {
      var client = await getClient();
      if (!client) return afterId;
      var q = client
        .from("messenger_call_signals")
        .select("id,kind,from_user_id,payload")
        .eq("call_id", callId)
        .in("kind", ["hangup", "reject", "cancelled"])
        .order("id", { ascending: true })
        .limit(10);
      if (afterId > 0) q = q.gt("id", afterId);
      var res = await q;
      if (res.error || !Array.isArray(res.data) || !res.data.length) {
        // Also check session status in case signal was missed.
        var sess = await client
          .from("messenger_call_sessions")
          .select("status")
          .eq("id", callId)
          .maybeSingle();
        var st = sess && sess.data && sess.data.status;
        if (
          st &&
          /^(ended|rejected|failed|cancelled|missed)$/i.test(String(st))
        ) {
          hideIncomingBanner();
          stopPendingIncomingHangupPolling();
          hmCallTrace("incoming_cleared_by_session", { call_id: callId, status: st });
        }
        return afterId;
      }
      var me = lastKnownUserId;
      var maxId = afterId;
      for (var i = 0; i < res.data.length; i += 1) {
        var row = res.data[i];
        maxId = Math.max(maxId, Number(row.id) || 0);
        if (me && row.from_user_id && String(row.from_user_id) === String(me)) continue;
        hideIncomingBanner();
        stopPendingIncomingHangupPolling();
        if (typeof showToast === "function") {
          showToast(callT("callCancelled", "Call cancelled"), "info");
        }
        hmCallTrace("incoming_cleared_by_poll", {
          call_id: callId,
          kind: row.kind,
          id: row.id
        });
        break;
      }
      lastPolledSignalIdByCall[String(callId)] = Math.max(
        Number(lastPolledSignalIdByCall[String(callId)] || 0),
        maxId
      );
      return maxId;
    } catch (_e) {
      return afterId;
    }
  }

  function startActiveCallSignalPolling(callId) {
    if (!callId) return;
    stopActiveCallSignalPolling();
    var key = String(callId);
    if (lastPolledSignalIdByCall[key] == null) {
      lastPolledSignalIdByCall[key] = 0;
    }
    // Immediate catch-up, two early retries for a missed answer, then the slow interval.
    pollActiveCallSignalsOnce(callId).catch(function () {});
    [300, 800].forEach(function (delay) {
      activeCallSignalCatchupTimers.push(
        setTimeout(function () {
          if (!callActive || String(callActive.sessionId) !== key) return;
          if (callMediaBytesLive && callRemoteAnswerApplied) return;
          pollActiveCallSignalsOnce(callId).catch(function () {});
        }, delay)
      );
    });
    activeCallSignalPollTimer = setInterval(function () {
      if (!callActive || String(callActive.sessionId) !== key) {
        stopActiveCallSignalPolling();
        return;
      }
      if (callMediaBytesLive && callRemoteAnswerApplied) {
        stopActiveCallSignalPolling();
        return;
      }
      pollActiveCallSignalsOnce(callId).catch(function () {});
    }, ACTIVE_SIGNAL_POLL_MS);
  }

  function stashDurableOfferFromRow(callId, payload) {
    if (!callId || !payload || !payload.sdp) return false;
    var sdp =
      payload.sdp.type && payload.sdp.sdp
        ? payload.sdp
        : payload.sdp;
    if (!sdp || !sdp.type || !sdp.sdp) return false;
    pendingOfferByCallId[String(callId)] = sdp;
    if (
      pendingIncoming &&
      String(pendingIncoming.call_id) === String(callId)
    ) {
      pendingIncoming.sdp = sdp;
      if (payload.iceServers && payload.iceServers.length) {
        pendingIncoming.iceServers = payload.iceServers;
      }
    }
    if (callActive && String(callActive.sessionId) === String(callId)) {
      if (payload.iceServers && payload.iceServers.length) {
        callActive.iceServers = payload.iceServers;
      }
    }
    hmCallTrace("offer_stashed_pre_pc", { call_id: callId });
    return true;
  }

  async function loadDurableOfferForCall(callId) {
    if (!callId) return null;
    try {
      var client = await getClient();
      if (!client) return null;
      var res = await client
        .from("messenger_call_signals")
        .select("id,kind,payload,created_at")
        .eq("call_id", callId)
        .eq("kind", "offer")
        .order("id", { ascending: false })
        .limit(3);
      if (res.error || !Array.isArray(res.data) || !res.data.length) {
        return null;
      }
      for (var i = 0; i < res.data.length; i += 1) {
        var row = res.data[i];
        var p = row.payload && typeof row.payload === "object" ? row.payload : {};
        var sdp = p.sdp;
        if (sdp && sdp.type && sdp.sdp) {
          stashDurableOfferFromRow(callId, p);
          if (row.id && Number(row.id) > (lastPolledSignalIdByCall[String(callId)] || 0)) {
            lastPolledSignalIdByCall[String(callId)] = Number(row.id);
          }
          return sdp;
        }
      }
    } catch (_load) {
      hmCallTrace("durable_offer_load_fail", { call_id: callId });
    }
    return null;
  }

  async function pollActiveCallSignalsOnce(callId) {
    if (!callId || !callActive) return;
    var key = String(callId);
    if (String(callActive.sessionId) !== key) return;
    try {
      var client = await getClient();
      if (!client) return;
      var afterId = Number(lastPolledSignalIdByCall[key] || 0);
      var q = client
        .from("messenger_call_signals")
        .select("id,kind,payload,from_user_id,to_user_id,created_at")
        .eq("call_id", callId)
        .order("id", { ascending: true })
        .limit(30);
      if (afterId > 0) q = q.gt("id", afterId);
      var res = await q;
      if (res.error || !Array.isArray(res.data) || !res.data.length) return;
      var me = lastKnownUserId;
      for (var i = 0; i < res.data.length; i += 1) {
        var row = res.data[i];
        if (!row || row.id == null) continue;
        lastPolledSignalIdByCall[key] = Math.max(
          Number(lastPolledSignalIdByCall[key] || 0),
          Number(row.id)
        );
        var kind = String(row.kind || "");
        if (
          kind !== "offer" &&
          kind !== "answer" &&
          kind !== "accepted" &&
          kind !== "hangup" &&
          kind !== "reject" &&
          kind !== "ice_restart"
        ) {
          continue;
        }
        if (me && row.from_user_id && String(row.from_user_id) === String(me)) {
          continue;
        }
        var p = row.payload && typeof row.payload === "object" ? row.payload : {};
        var merged = Object.assign({}, p, {
          kind: kind || p.kind,
          call_id: callId,
          from_user_id: row.from_user_id || p.from_user_id,
          to_user_id: row.to_user_id || p.to_user_id,
          _durable_poll: true
        });
        var api = global.HAVKAR_MESSENGER_CALLS;
        var hasPc = !!(api && api.getState && api.getState().hasPc);
        if (kind === "offer" && merged.sdp && !hasPc) {
          stashDurableOfferFromRow(callId, merged);
          continue;
        }
        if (
          kind === "offer" &&
          merged.sdp &&
          callActive.role === "callee" &&
          !callLocalAnswerSent
        ) {
          pendingOfferByCallId[key] = merged.sdp;
        }
        hmCallTrace("signal_poll_apply", { kind: kind, id: row.id });
        await handleSessionSignal(merged);
      }
    } catch (err) {
      hmCallTrace("signal_poll_fail", {
        error: (err && err.message) || "poll"
      });
    }
  }

  function bufferIncomingIce(callId, candidate) {
    if (!callId || !candidate) return;
    var key = String(callId);
    if (!pendingIceByCallId[key]) pendingIceByCallId[key] = [];
    pendingIceByCallId[key].push(candidate);
  }

  async function flushBufferedIncomingIce(callId) {
    if (!callId || !global.HAVKAR_MESSENGER_CALLS) return 0;
    var key = String(callId);
    var list = pendingIceByCallId[key] || [];
    delete pendingIceByCallId[key];
    if (!list.length) return 0;
    hmCallTrace("ice_flush_inbound_buffered", { count: list.length, call_id: callId });
    for (var i = 0; i < list.length; i += 1) {
      try {
        await global.HAVKAR_MESSENGER_CALLS.addIceCandidate(list[i]);
      } catch (_e) {}
    }
    return list.length;
  }

  async function flushOutboundIce(user) {
    if (!callActive || !pendingOutboundIce.length) return;
    var queued = pendingOutboundIce.splice(0, pendingOutboundIce.length);
    hmCallTrace("ice_flush_outbound", { count: queued.length });
    await Promise.all(
      queued.map(function (cand) {
        return emitIceCandidate(cand, user).catch(function () {});
      })
    );
  }

  async function emitIceCandidate(candidateJson, user) {
    if (!callActive || !candidateJson) return;
    var payload = {
      kind: "ice_candidate",
      call_id: callActive.sessionId,
      conversation_id: callActive.conversationId,
      from_user_id: user && user.id,
      to_user_id: callActive.peerId,
      candidate: candidateJson
    };
    // Dual-channel in parallel: session (primary) + user (covers early ICE).
    var iceSends = [sendCallSignal("session", payload)];
    if (callActive.peerId) {
      iceSends.push(sendCallSignal({ kind: "user", userId: callActive.peerId }, payload));
    }
    await Promise.all(iceSends);
  }

  async function stopCallLocalMedia(opts) {
    opts = opts || {};
    var onlySessionId = opts.onlySessionId || null;
    // A newer call may have started while an older closeCallShell was awaiting.
    // Never tear down media/PC/channels that already belong to a different session.
    if (
      onlySessionId &&
      callActive &&
      callActive.sessionId &&
      String(callActive.sessionId) !== String(onlySessionId)
    ) {
      hmCallTrace("stop_media_skipped_superseded", {
        closing: onlySessionId,
        active: callActive.sessionId
      });
      return { skipped: true, reason: "superseded" };
    }
    stopRingTone();
    stopCallStatsTimer();
    try {
      if (callTimer) clearInterval(callTimer);
    } catch (_e) {}
    callTimer = null;
    callSeconds = 0;
    callMediaConnected = false;
    callMediaBytesLive = false;
    callRemoteAnswered = false;
    resetCallSignalMachine();
    try {
      var timerElReset = $("hmCallShellTimer");
      if (timerElReset) {
        timerElReset.hidden = true;
        timerElReset.textContent = "";
      }
    } catch (_tr) {}
    try {
      if (global.HAVKAR_MESSENGER_CALLS) await global.HAVKAR_MESSENGER_CALLS.endCall();
    } catch (_e2) {}
    if (callLocalStream) {
      try {
        callLocalStream.getTracks().forEach(function (t) {
          t.stop();
        });
      } catch (_e3) {}
    }
    callLocalStream = null;
    // Tear down session + ensure user-channel listener stays for next ring.
    await leaveCallChannels();
    if (
      callActive &&
      callActive.sessionId &&
      (!onlySessionId || String(callActive.sessionId) === String(onlySessionId))
    ) {
      try {
        var client = await getClient();
        var sess = client && (await client.auth.getSession());
        var token =
          sess && sess.data && sess.data.session && sess.data.session.access_token;
        if (token) {
          fetch("/api/messenger-calls", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + token
            },
            body: JSON.stringify({
              action: "messenger_calls_session_end",
              call_id: callActive.sessionId,
              // tip-o: include party ids so API durable touch is not skipped.
              conversation_id: callActive.conversationId || null,
              peer_id: callActive.peerId || null,
              modality: callActive.modality || "voice"
            })
          }).catch(function () {});
        }
      } catch (_e4) {}
      callActive = null;
      callPeerName = "";
    }
    // Re-bind user incoming listener so hangup does not leave a dead channel.
    try {
      await ensureIncomingListener(true);
    } catch (_rebind) {}
    return { skipped: false };
  }

  async function joinCallSessionChannel(callId, handlers) {
    var client = await getClient();
    if (!client || !callId) return null;
    await leaveCallChannels();
    try {
      if (typeof global.prepareChatRealtimeAuth === "function") {
        await global.prepareChatRealtimeAuth();
      } else {
        var sess = await client.auth.getSession();
        var token =
          sess && sess.data && sess.data.session && sess.data.session.access_token;
        if (token && client.realtime && client.realtime.setAuth) {
          await client.realtime.setAuth(token);
        }
      }
    } catch (_auth) {}
    var ch = client.channel("havkar-call-sess-" + String(callId), {
      config: { broadcast: { self: false } }
    });
    ch.on("broadcast", { event: "havkar_call" }, function (msg) {
      var payload = (msg && msg.payload) || msg || {};
      if (handlers && handlers.onSignal) handlers.onSignal(payload);
    });
    var subStatus = await new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          resolve("TIMED_OUT");
        }
      }, 8000);
      ch.subscribe(function (status) {
        if (
          !settled &&
          (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT")
        ) {
          settled = true;
          clearTimeout(timer);
          resolve(status);
        }
      });
    });
    if (subStatus !== "SUBSCRIBED") {
      try {
        await client.removeChannel(ch);
      } catch (_e) {}
      throw new Error("call_channel_subscribe_failed:" + subStatus);
    }
    callSessionChannel = ch;
    return ch;
  }

  async function persistCallSignalDurable(payload) {
    // Durable catch-up for offer/answer/restart/hangup — Realtime alone drops on
    // radio/background (Owner WiFi↔cellular). Never persist ICE candidate floods.
    if (!payload || !payload.kind || !payload.call_id || !payload.to_user_id) return;
    var kind = String(payload.kind);
    if (
      kind !== "offer" &&
      kind !== "answer" &&
      kind !== "ice_restart" &&
      kind !== "hangup" &&
      kind !== "reject" &&
      kind !== "ringing" &&
      kind !== "accepted" &&
      kind !== "modality_request" &&
      kind !== "modality_accept" &&
      kind !== "modality_reject" &&
      kind !== "screen_share_request" &&
      kind !== "screen_share_stop" &&
      kind !== "mesh_offer" &&
      kind !== "mesh_answer" &&
      kind !== "mesh_ice" &&
      kind !== "mesh_leave"
    ) {
      return;
    }
    try {
      var client = await getClient();
      if (!client || !client.rpc) return;
      var safePayload = {
        kind: kind,
        call_id: payload.call_id,
        conversation_id: payload.conversation_id || null,
        from_user_id: payload.from_user_id || null,
        to_user_id: payload.to_user_id,
        seq: payload.seq || null,
        negotiation_gen: payload.negotiation_gen || null,
        prefer_relay: !!payload.prefer_relay,
        tip: BUILD_ID
      };
      if (payload.sdp && payload.sdp.type && payload.sdp.sdp) {
        safePayload.sdp = {
          type: payload.sdp.type,
          sdp: payload.sdp.sdp
        };
      }
      if (payload.iceServers && payload.iceServers.length) {
        // Persist TURN urls only (no credentials in durable row if possible).
        safePayload.ice_url_count = payload.iceServers.length;
      }
      await client.rpc("havkar_post_messenger_call_signal", {
        p_call_id: payload.call_id,
        p_to_user_id: payload.to_user_id,
        p_kind: kind === "ice_restart" || kind === "accepted" ? kind : kind,
        p_payload: safePayload
      });
    } catch (err) {
      hmCallTrace("signal_persist_fail", {
        kind: kind,
        error: (err && err.message) || "persist_fail"
      });
    }
  }

  async function replayDurableCallSignals(callId, opts) {
    if (!callId) return;
    opts = opts || {};
    try {
      var client = await getClient();
      if (!client) return;
      var res = await client
        .from("messenger_call_signals")
        .select("id,kind,payload,from_user_id,to_user_id,created_at")
        .eq("call_id", callId)
        .order("id", { ascending: true })
        .limit(40);
      if (res.error || !Array.isArray(res.data)) return;
      var api = global.HAVKAR_MESSENGER_CALLS;
      var hasPc = !!(api && api.getState && api.getState().hasPc);
      for (var i = 0; i < res.data.length; i++) {
        var row = res.data[i];
        var p = row.payload && typeof row.payload === "object" ? row.payload : {};
        var merged = Object.assign({}, p, {
          kind: row.kind || p.kind,
          call_id: callId,
          from_user_id: row.from_user_id || p.from_user_id,
          to_user_id: row.to_user_id || p.to_user_id,
          _durable_replay: true
        });
        if (row.id != null) {
          lastPolledSignalIdByCall[String(callId)] = Math.max(
            Number(lastPolledSignalIdByCall[String(callId)] || 0),
            Number(row.id)
          );
        }
        if (
          merged.kind === "offer" ||
          merged.kind === "answer" ||
          merged.kind === "ice_restart" ||
          merged.kind === "accepted"
        ) {
          // Physical fail 2026-12-13: replay before startPeer threw peer_not_started
          // and never filled pendingOfferByCallId — stash offers until PC exists.
          if (
            merged.kind === "offer" &&
            merged.sdp &&
            (!hasPc || opts.stashOffersOnly)
          ) {
            stashDurableOfferFromRow(callId, merged);
            continue;
          }
          hmCallTrace("signal_replay", { kind: merged.kind, id: row.id });
          await handleSessionSignal(merged);
        }
      }
    } catch (err) {
      hmCallTrace("signal_replay_fail", { error: (err && err.message) || "replay" });
    }
  }

  function outboundUserChannelJoined(ch) {
    if (!ch) return false;
    var st = ch.state && String(ch.state);
    return st === "joined" || st === "SUBSCRIBED";
  }

  async function acquireOutboundUserChannel(client, userId) {
    if (!client || !userId) return null;
    var key = String(userId);
    var now = Date.now();
    var entry = outboundUserChannels[key];
    if (entry && entry.ch && outboundUserChannelJoined(entry.ch)) {
      entry.lastUsed = now;
      hmCallTrace("outbound_user_ch_reuse", { user_id: key });
      return entry.ch;
    }
    if (entry && entry.ch) {
      try {
        await client.removeChannel(entry.ch);
      } catch (_rm0) {}
      delete outboundUserChannels[key];
    }
    var userCh = client.channel("havkar-call-user-" + key, {
      config: { broadcast: { self: false } }
    });
    var status = await new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          resolve("TIMED_OUT");
        }
      }, 8000);
      userCh.subscribe(function (st) {
        if (
          !settled &&
          (st === "SUBSCRIBED" || st === "CHANNEL_ERROR" || st === "TIMED_OUT")
        ) {
          settled = true;
          clearTimeout(timer);
          resolve(st);
        }
      });
    });
    if (status !== "SUBSCRIBED") {
      try {
        await client.removeChannel(userCh);
      } catch (_e0) {}
      return null;
    }
    outboundUserChannels[key] = { ch: userCh, readyAt: now, lastUsed: now };
    hmCallTrace("outbound_user_ch_ready", { user_id: key });
    return userCh;
  }

  function prewarmOutboundUserChannel(userId) {
    if (!userId) return;
    getClient()
      .then(function (client) {
        if (!client) return null;
        return acquireOutboundUserChannel(client, userId);
      })
      .catch(function () {});
  }

  async function persistAnswerForCatchup(payload) {
    var kind = payload && payload.kind;
    // Answer/accepted must be in the durable log before the callee returns,
    // so the caller's early catch-up poll can see them when Realtime drops.
    if (kind === "answer" || kind === "accepted") {
      await persistCallSignalDurable(payload);
      return;
    }
    persistCallSignalDurable(payload).catch(function () {});
  }

  async function sendCallSignal(target, payload) {
    var client = await getClient();
    if (!client) return false;
    // Fire-and-forget durable copy for critical kinds (Realtime + DB).
    if (target && target.kind === "user" && target.userId) {
      markDialPhase("outbound_ch_acquire_start", { user_id: String(target.userId) });
      var userCh = await acquireOutboundUserChannel(client, target.userId);
      markDialPhase("outbound_ch_acquire_done", {
        ok: !!userCh,
        reused: !!(userCh && outboundUserChannelJoined(userCh))
      });
      if (!userCh) return false;
      await userCh.send({ type: "broadcast", event: "havkar_call", payload: payload });
      markDialPhase("outbound_broadcast_sent", { kind: payload && payload.kind });
      await persistAnswerForCatchup(payload);
      return true;
    }
    await persistAnswerForCatchup(payload);
    if (!callSessionChannel) return false;
    await callSessionChannel.send({
      type: "broadcast",
      event: "havkar_call",
      payload: payload
    });
    return true;
  }

  function buildPeerHandlers(modality, user) {
    return {
      onLocalStream: function (stream) {
        var liveMod =
          (callActive && callActive.modality) || modality || "voice";
        attachLocalPreview(stream, liveMod);
      },
      onRemoteStream: function (stream) {
        var liveMod =
          (callActive && callActive.modality) || modality || "voice";
        attachRemoteStream(stream, liveMod);
        setCallNote(
          callT("peerMediaArrived", "Peer media arrived") +
            (callPeerName ? " · " + callPeerName : "") +
            " · " +
            callT("waitingMedia", "waiting…")
        );
        // Do not promote Connected here — stats watch confirms bytes.
        markCallMediaLive(liveMod);
      },
      onConnectionState: function (st) {
        hmCallTrace("pc_state", { state: st });
        if (st === "connected") {
          setCallNote(
            callRemoteAnswered
              ? "شبکه وصل شد · منتظر فعال شدن رسانه…" +
                  (callPeerName ? " · " + callPeerName : "")
              : "در انتظار قبول تماس" +
                  (callPeerName ? " · " + callPeerName : "")
          );
          if (callRemoteAnswered) {
            setCallRingPhase("connecting");
            startCallStatsWatch();
          }
        } else if (st === "failed" || st === "disconnected") {
          setCallNote(callT("networkLost", "Network dropped — reconnecting…"));
          hmCallTrace("pc_failed", { state: st });
          scheduleMediaIceRecovery("pc_state", st);
        } else if (!callRemoteAnswered) {
          setCallNote(
            "در حال زنگ زدن" +
              (callPeerName ? " به " + callPeerName : "") +
              " · شمارنده بعد از قبول + رسانه"
          );
        } else {
          setCallNote(
            "در حال برقراری ارتباط…" +
              (callPeerName ? " · " + callPeerName : "")
          );
        }
      },
      onIceState: function (st) {
        hmCallTrace("ice_state", { state: st });
        if (st === "connected" || st === "completed") {
          setCallNote(
            callRemoteAnswered
              ? "شبکه آماده · منتظر فعال شدن رسانه…" +
                  (callPeerName ? " · " + callPeerName : "")
              : "در انتظار قبول گیرنده" +
                  (callPeerName ? " · " + callPeerName : "")
          );
          if (callRemoteAnswered) {
            setCallRingPhase("connecting");
            startCallStatsWatch();
          }
        } else if (st === "failed" || st === "disconnected") {
          setCallNote(callT("networkLost", "Network dropped — reconnecting…"));
          hmCallTrace("ice_failed", {
            state: st,
            modality: (callActive && callActive.modality) || null
          });
          scheduleMediaIceRecovery("ice_state", st);
        } else if (!callRemoteAnswered) {
          setCallNote(
            "در حال زنگ زدن" +
              (callPeerName ? " به " + callPeerName : "") +
              " · شمارنده فقط بعد از رسانه واقعی"
          );
        } else {
          setCallNote(callT("connecting", "Connecting…"));
        }
      },
      onRemoteTrackMute: function (track, muted) {
        hmCallTrace("remote_track_mute", {
          kind: track && track.kind,
          muted: !!muted
        });
        if (!muted) {
          remountRemoteMediaPlay((callActive && callActive.modality) || "voice");
        }
      },
      onRemoteTrackEnded: function (track) {
        hmCallTrace("remote_track_ended", { kind: track && track.kind });
        remountRemoteMediaPlay((callActive && callActive.modality) || "voice");
      },
      onIceCandidate: function (candidate) {
        if (!candidate || !callActive) return;
        var json = candidate.toJSON ? candidate.toJSON() : candidate;
        // Caller: buffer until callee accepted / joined session (avoids early ICE loss).
        if (callActive.role === "caller" && !callPeerSessionReady) {
          pendingOutboundIce.push(json);
          hmCallTrace("ice_buffered", { pending: pendingOutboundIce.length });
          return;
        }
        emitIceCandidate(json, user);
      }
    };
  }

  async function ensureIncomingListener(force) {
    var user = await currentUser();
    var client = await getClient();
    if (!user || !client) return false;
    try {
      if (typeof global.prepareChatRealtimeAuth === "function") {
        await global.prepareChatRealtimeAuth();
      } else {
        var sess = await client.auth.getSession();
        var token =
          sess && sess.data && sess.data.session && sess.data.session.access_token;
        if (token && client.realtime && client.realtime.setAuth) {
          await client.realtime.setAuth(token);
        }
      }
    } catch (_auth) {}

    var existingState =
      callUserChannel &&
      callUserChannel.state &&
      String(callUserChannel.state);
    if (
      callUserChannel &&
      (existingState === "joined" || existingState === "SUBSCRIBED")
    ) {
      return true;
    }
    if (callUserChannel) {
      try {
        await client.removeChannel(callUserChannel);
      } catch (_rm) {}
      callUserChannel = null;
    }

    var ch = client.channel("havkar-call-user-" + String(user.id), {
      config: { broadcast: { self: false } }
    });
    ch.on("broadcast", { event: "havkar_call" }, function (msg) {
      var payload = (msg && msg.payload) || msg || {};
      handleIncomingSignal(payload);
    });
    var subStatus = await new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          resolve("TIMED_OUT");
        }
      }, 8000);
      ch.subscribe(function (status) {
        if (
          !settled &&
          (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT")
        ) {
          settled = true;
          clearTimeout(timer);
          resolve(status);
        }
      });
    });
    if (subStatus !== "SUBSCRIBED") {
      try {
        await client.removeChannel(ch);
      } catch (_e) {}
      callUserChannel = null;
      return false;
    }
    callUserChannel = ch;
    hmCallTrace("incoming_listener_subscribed", { user_id: String(user.id) });
    return true;
  }

  function mergeIncomingPayload(existing, next) {
    var base = existing && existing.call_id === next.call_id ? Object.assign({}, existing) : {};
    Object.keys(next || {}).forEach(function (k) {
      if (next[k] != null) base[k] = next[k];
    });
    return base;
  }

  function showIncomingBanner(payload) {
    var alreadySame =
      pendingIncoming &&
      payload &&
      payload.call_id &&
      String(pendingIncoming.call_id) === String(payload.call_id);
    try {
      if (
        global.HAVKAR_MESSENGER_NINE &&
        typeof HAVKAR_MESSENGER_NINE.claimCallLease === "function" &&
        !HAVKAR_MESSENGER_NINE.claimCallLease(payload && payload.call_id)
      ) {
        var other = $("hmCallOtherTabNote");
        if (other) {
          other.hidden = false;
          other.textContent = callT(
            "otherTabIncoming",
            "Incoming call is shown in another tab"
          );
        }
        return;
      }
    } catch (_lease) {}
    pendingIncoming = mergeIncomingPayload(pendingIncoming, payload);
    if (payload && payload.from_user_id) prewarmOutboundUserChannel(payload.from_user_id);
    var banner = $("hmIncomingCall");
    if (!banner) return;
    banner.hidden = false;
    scheduleRingExpire(payload && payload.call_id);
    var modality = payload.modality === "video" ? "video" : "voice";
    banner.setAttribute("data-modality", modality);
    lastIncomingUiAtMs = Date.now();
    try {
      global.__HM_INCOMING_UI_AT = lastIncomingUiAtMs;
      global.__HM_INCOMING_CALL_ID = payload.call_id || null;
      global.__HM_RING_UI_AT = lastIncomingUiAtMs;
    } catch (_lat) {}
    markRingPhase("ui_render", { call_id: payload.call_id || null });
    hmCallTrace("incoming_ring", {
      modality: modality,
      call_id: payload.call_id,
      ui_at: lastIncomingUiAtMs,
      reuse: !!alreadySame
    });
    var title = $("hmIncomingCallTitle");
    var sub = $("hmIncomingCallSub");
    var avatarEl = $("hmIncomingCallAvatar");
    var peerName =
      payload.from_display_name ||
      (pendingIncoming && pendingIncoming.from_display_name) ||
      callT("peerFallback", "Contact");
    if (title) {
      title.textContent =
        (modality === "video"
          ? callT("incomingVideoFrom", "Video call from ")
          : callT("incomingVoiceFrom", "Voice call from ")) + peerName;
    }
    if (sub) {
      sub.textContent =
        modality === "video"
          ? callT("incomingVideoHint", "Video · Accept or decline")
          : callT("incomingVoiceHint", "Voice · Accept or decline");
    }
    applyCallShellI18n();
    if (avatarEl) {
      avatarEl.textContent = avatarLetter(peerName);
      avatarEl.hidden = false;
    }
    // Only (re)start ring on first show for this call_id.
    if (!alreadySame || !ringOsc) startRingTone("incoming");
    // Pre-warm TURN/ICE on ring (before Accept) for faster media after accept.
    prewarmIncomingCallIce(pendingIncoming || payload);
    if (pendingIncoming && pendingIncoming.call_id) {
      startPendingIncomingHangupPolling(pendingIncoming.call_id);
    }
  }

  function hideIncomingBanner(keepPending) {
    stopRingTone();
    stopPendingIncomingHangupPolling();
    if (ringExpireTimer) {
      clearTimeout(ringExpireTimer);
      ringExpireTimer = null;
    }
    if (pendingIncoming && pendingIncoming.call_id) {
      clearCallPushNotify(pendingIncoming.call_id);
    }
    if (!keepPending) pendingIncoming = null;
    var banner = $("hmIncomingCall");
    if (banner) banner.hidden = true;
    try {
      global.__HM_INCOMING_UI_AT = 0;
    } catch (_clrIn) {}
  }

  function scheduleRingExpire(callId) {
    if (ringExpireTimer) {
      clearTimeout(ringExpireTimer);
      ringExpireTimer = null;
    }
    if (!callId) return;
    ringExpireTimer = setTimeout(function () {
      expireRingingCall(callId);
    }, RING_TTL_MS);
  }

  async function expireRingingCall(callId) {
    if (!callId) return;
    if (callActive && String(callActive.sessionId) === String(callId) && callRemoteAnswered) {
      return;
    }
    var convId =
      (pendingIncoming &&
        String(pendingIncoming.call_id) === String(callId) &&
        pendingIncoming.conversation_id) ||
      (callActive &&
        String(callActive.sessionId) === String(callId) &&
        callActive.conversationId) ||
      null;
    var modality =
      (pendingIncoming && pendingIncoming.modality) ||
      (callActive && callActive.modality) ||
      "voice";
    if (
      pendingIncoming &&
      String(pendingIncoming.call_id) === String(callId)
    ) {
      hideIncomingBanner(false);
    }
    try {
      var client = await getClient();
      if (client && client.rpc) {
        var expired = await client.rpc("havkar_expire_ringing_call", {
          p_call_id: callId,
          p_ttl_sec: Math.floor(RING_TTL_MS / 1000)
        });
        var row = Array.isArray(expired.data) ? expired.data[0] : expired.data;
        if (row && row.conversation_id) convId = row.conversation_id;
      }
    } catch (_e) {}
    clearCallPushNotify(callId);
    if (convId) {
      try {
        await dispatchCallPushClear({
          conversationId: convId,
          callId: callId,
          modality: modality,
          event: "clear"
        });
      } catch (_e2) {}
      // Only the caller emits missed-call notify to the peer (callee).
      try {
        if (
          callActive &&
          callActive.role === "caller" &&
          String(callActive.sessionId) === String(callId)
        ) {
          await dispatchMissedCallPush({
            conversationId: convId,
            callId: callId,
            modality: modality,
            callerName:
              (callActive && callActive.localDisplayName) ||
              "HAVKAR"
          });
        }
      } catch (_e3) {}
    }
    hmCallTrace("ring_ttl_missed", { call_id: callId });
    if (typeof showToast === "function") {
      showToast(callT("missedLogged", "Missed call logged"), "info");
    }
  }

  async function catchUpOpenRingingCalls() {
    try {
      var client = await getClient();
      if (!client || !client.rpc) return;
      var user = await currentUser();
      var me = user && user.id;
      if (!me) return;
      var res = await client.rpc("havkar_list_open_ringing_calls", {
        p_limit: 3
      });
      if (res.error) {
        hmCallTrace("ring_catchup_fail", {
          error: String((res.error && res.error.message) || res.error).slice(0, 160)
        });
        return;
      }
      if (!Array.isArray(res.data) || !res.data.length) return;
      res.data.forEach(function (row) {
        if (!row || !row.id) return;
        var created = Date.parse(row.created_at || 0);
        var age = Number.isFinite(created) ? Date.now() - created : 0;
        if (age > RING_TTL_MS) {
          expireRingingCall(row.id);
          return;
        }
        if (me && String(row.callee_id) === String(me) && row.status === "ringing") {
          showIncomingBanner({
            kind: "ringing",
            call_id: row.id,
            conversation_id: row.conversation_id,
            from_user_id: row.caller_id,
            modality: row.modality === "video" ? "video" : "voice",
            persisted: true
          });
        }
      });
    } catch (_catch) {
      hmCallTrace("ring_catchup_fail", {
        error: String((_catch && _catch.message) || _catch).slice(0, 160)
      });
    }
  }

  async function handleIncomingSignal(payload) {
    if (!payload || !payload.kind) return;
    if (payload.kind === "ringing" || payload.kind === "offer") {
      markRingPhase("signal_receipt", {
        kind: payload.kind,
        call_id: payload.call_id || null
      });
    }
    // Fast path for first ring: use cached user id so UI is not gated on auth await.
    var cachedId = lastKnownUserId;
    if (
      (payload.kind === "ringing" || payload.kind === "offer") &&
      cachedId &&
      (!payload.to_user_id || String(payload.to_user_id) === String(cachedId))
    ) {
      if (callActive && String(callActive.sessionId) === String(payload.call_id)) {
        if (payload.kind === "offer" && payload.sdp) {
          await handleSessionSignal(payload);
        }
        return;
      }
      if (payload.kind === "offer" && payload.sdp && payload.call_id) {
        pendingOfferByCallId[String(payload.call_id)] = payload.sdp;
        if (pendingIncoming && String(pendingIncoming.call_id) === String(payload.call_id)) {
          pendingIncoming.sdp = payload.sdp;
          if (payload.iceServers && payload.iceServers.length) {
            pendingIncoming.iceServers = payload.iceServers;
          }
        }
        try {
          global.__HM_RING_OFFER_AT = Date.now();
          global.__HM_RING_UI_AT = global.__HM_RING_UI_AT || Date.now();
        } catch (_ts) {}
      }
      if (!callActive) {
        try {
          if (!global.__HM_RING_UI_AT || payload.kind === "ringing") {
            global.__HM_RING_UI_AT = Date.now();
          }
        } catch (_rui) {}
        showIncomingBanner(payload);
        applyCallShellI18n();
      }
      // Still refresh user cache in background; reject if mismatch.
      currentUser()
        .then(function (u) {
          if (u && u.id) lastKnownUserId = String(u.id);
          if (
            u &&
            payload.to_user_id &&
            String(payload.to_user_id) !== String(u.id)
          ) {
            hideIncomingBanner();
          }
        })
        .catch(function () {});
      return;
    }
    var user = await currentUser();
    if (!user) return;
    lastKnownUserId = String(user.id);
    if (payload.to_user_id && String(payload.to_user_id) !== String(user.id)) return;
    if (payload.kind === "ringing" || payload.kind === "offer") {
      if (callActive && String(callActive.sessionId) === String(payload.call_id)) {
        // Same call: route offer (and any late dual-channel copy) into session SM.
        if (payload.kind === "offer" && payload.sdp) {
          await handleSessionSignal(payload);
        }
        return;
      }
      if (payload.kind === "offer" && payload.sdp && payload.call_id) {
        pendingOfferByCallId[String(payload.call_id)] = payload.sdp;
        if (pendingIncoming && String(pendingIncoming.call_id) === String(payload.call_id)) {
          pendingIncoming.sdp = payload.sdp;
        }
      }
      if (callActive) return;
      try {
        global.__HM_RING_UI_AT = Date.now();
      } catch (_rui2) {}
      showIncomingBanner(payload);
      applyCallShellI18n();
      return;
    }
    if (payload.kind === "ice_candidate" && payload.candidate && payload.call_id) {
      if (
        callActive &&
        String(payload.call_id) === String(callActive.sessionId)
      ) {
        await handleSessionSignal(payload);
        return;
      }
      // Ringing / pre-Accept: keep candidates for flush after startPeer+remoteDesc.
      bufferIncomingIce(payload.call_id, payload.candidate);
      hmCallTrace("ice_buffered_pre_accept", {
        call_id: payload.call_id,
        queued: (pendingIceByCallId[String(payload.call_id)] || []).length
      });
      return;
    }
    if (
      callActive &&
      String(payload.call_id) === String(callActive.sessionId) &&
      (payload.kind === "accepted" ||
        payload.kind === "answer" ||
        payload.kind === "ice_restart")
    ) {
      await handleSessionSignal(payload);
      return;
    }
    if (
      callActive &&
      String(payload.call_id) === String(callActive.sessionId) &&
      (payload.kind === "modality_request" ||
        payload.kind === "modality_accept" ||
        payload.kind === "modality_reject" ||
        payload.kind === "screen_share_request" ||
        payload.kind === "screen_share_stop")
    ) {
      await handleModalitySignal(payload);
      return;
    }
    if (payload.kind === "hangup" || payload.kind === "reject") {
      if (pendingIncoming && String(payload.call_id) === String(pendingIncoming.call_id)) {
        hideIncomingBanner();
        if (typeof showToast === "function") {
          showToast(callT("callCancelled", "Call cancelled"), "info");
        }
      }
      if (callActive && String(payload.call_id) === String(callActive.sessionId)) {
        await handleSessionSignal(payload);
      }
    }
  }

  async function sendAnswerSignal(user, answer) {
    if (!callActive || !answer || !answer.sdp) return false;
    if (answer.ignored) {
      hmCallTrace("answer_ignored_local", { reason: answer.reason || "duplicate" });
      return false;
    }
    var payload = {
      kind: "answer",
      call_id: callActive.sessionId,
      conversation_id: callActive.conversationId,
      from_user_id: user && user.id,
      to_user_id: callActive.peerId,
      sdp: { type: answer.type, sdp: answer.sdp }
    };
    if (answer.modality_upgrade) {
      payload.modality_upgrade = true;
      payload.modality =
        answer.modality ||
        (callActive && callActive.modality) ||
        "video";
    }
    var answerSends = [sendCallSignal("session", payload)];
    if (callActive.peerId) {
      answerSends.push(sendCallSignal({ kind: "user", userId: callActive.peerId }, payload));
    }
    await Promise.all(answerSends);
    callLocalAnswerSent = true;
    // One realtime retry. A dropped answer otherwise waits for the durable poll (~2s).
    var answerCallId = payload.call_id;
    var answerTo = payload.to_user_id;
    setTimeout(function () {
      if (!callActive || String(callActive.sessionId) !== String(answerCallId)) return;
      if (callMediaBytesLive) return;
      sendCallSignal({ kind: "user", userId: answerTo }, payload).catch(function () {});
    }, 200);
    return true;
  }

  async function handleSessionSignal(payload) {
    if (!payload || !global.HAVKAR_MESSENGER_CALLS) return;
    var api = global.HAVKAR_MESSENGER_CALLS;
    var user = await currentUser();
    if (payload.from_user_id && user && String(payload.from_user_id) === String(user.id)) {
      return;
    }
    // Stale session guard — ignore signals for a previous call id.
    if (
      callActive &&
      payload.call_id &&
      String(payload.call_id) !== String(callActive.sessionId) &&
      payload.kind !== "ringing"
    ) {
      hmCallTrace("signal_stale_session", {
        kind: payload.kind,
        got: payload.call_id,
        active: callActive.sessionId
      });
      return;
    }
    try {
      if (payload.kind === "accepted" && callActive && callActive.role === "caller") {
        callPeerSessionReady = true;
        setCallRingPhase("connecting");
        // Re-send offer only if answer has not arrived yet (callee may have missed first).
        if (
          !callRemoteAnswerApplied &&
          lastLocalOffer &&
          lastLocalOffer.call_id === callActive.sessionId &&
          Date.now() - lastOfferResendAt > 2500
        ) {
          lastOfferResendAt = Date.now();
          await sendCallSignal("session", lastLocalOffer);
          if (callActive.peerId) {
            await sendCallSignal(
              { kind: "user", userId: callActive.peerId },
              lastLocalOffer
            );
          }
          setCallNote(
            payload.need_offer
              ? callT("waitingMedia", "Peer needs offer · resent")
              : callT("waitingMedia", "Peer accepted · offer resent")
          );
          hmCallTrace("offer_resent_on_accepted", {
            call_id: callActive.sessionId,
            need_offer: !!payload.need_offer,
            via_poll: !!payload._durable_poll
          });
        } else {
          setCallNote(
            callRemoteAnswerApplied
              ? callT("answerReceived", "Answer received · connecting…")
              : callT("waitingMedia", "Peer accepted · connecting…")
          );
          hmCallTrace("accepted_skip_resend", {
            remoteAnswerApplied: callRemoteAnswerApplied
          });
        }
        // Do NOT flush outbound ICE on accepted — callee PC may not exist yet.
        // Flush happens on answer (remoteDescription set) so candidates are not dropped.
        hmCallTrace("accepted_defer_ice_flush", {
          pending: pendingOutboundIce.length
        });
      } else if (payload.kind === "answer" && payload.sdp) {
        var sigForAnswer =
          (api.getState && api.getState().signalingState) || "";
        var upgradeAnswer =
          payload.modality_upgrade === true || sigForAnswer === "have-local-offer";
        if (callRemoteAnswerApplied && !upgradeAnswer) {
          hmCallTrace("answer_ignored_duplicate", { call_id: payload.call_id });
          return;
        }
        var answerResult = await api.acceptRemoteDescription(payload.sdp);
        if (answerResult && answerResult.ignored) {
          hmCallTrace("answer_ignored_pc", answerResult);
          return;
        }
        callRemoteAnswerApplied = true;
        callPeerSessionReady = true;
        if (payload.modality_upgrade && payload.modality) {
          callActive.modality = payload.modality === "video" ? "video" : "voice";
          applyCallModeChrome(callActive.modality, "connected");
        }
        markCallRemoteAnswered((callActive && callActive.modality) || "voice");
        setCallNote(callT("answerReceived", "Answer received · connecting…"));
        stopRingTone();
        await flushOutboundIce(user);
      } else if (payload.kind === "offer" && payload.sdp && callActive) {
        var stOffer = api.getState ? api.getState() : {};
        if (!stOffer.hasPc) {
          stashDurableOfferFromRow(callActive.sessionId || payload.call_id, payload);
          callAwaitingOffer = true;
          return;
        }
        var isModalityUpgrade = payload.modality_upgrade === true;
        var isInitialCalleeOffer =
          callActive.role === "callee" && !callLocalAnswerSent;
        if (!isModalityUpgrade && !isInitialCalleeOffer) {
          if (callLocalAnswerSent) {
            hmCallTrace("offer_ignored_already_answered", {
              call_id: payload.call_id,
              signaling: api.getState && api.getState().signalingState
            });
          }
          return;
        }
        if (isModalityUpgrade) {
          // Allow renegotiation answer after the initial handshake.
          callLocalAnswerSent = false;
          if (payload.modality) {
            callActive.modality =
              payload.modality === "video" ? "video" : "voice";
          }
        }
        callAwaitingOffer = false;
        if (payload.iceServers && payload.iceServers.length && callActive) {
          callActive.iceServers = payload.iceServers;
        }
        var offerResult = await api.acceptRemoteDescription(payload.sdp);
        if (offerResult && offerResult.ignored) {
          hmCallTrace("offer_ignored_pc", offerResult);
          return;
        }
        await flushBufferedIncomingIce(payload.call_id || callActive.sessionId);
        var answer = await api.createAnswer();
        if (isModalityUpgrade && answer && !answer.ignored) {
          answer.modality_upgrade = true;
          answer.modality = callActive.modality;
        }
        await sendAnswerSignal(user, answer);
        if (isModalityUpgrade) {
          applyCallModeChrome(callActive.modality || "video", "connected");
        }
        callPeerSessionReady = true;
        markCallRemoteAnswered((callActive && callActive.modality) || "voice");
        setCallNote(callT("connecting", "Answer sent · connecting…"));
      } else if (payload.kind === "ice_candidate" && payload.candidate) {
        var st = api.getState ? api.getState() : {};
        if (!st.hasPc) {
          bufferIncomingIce(payload.call_id, payload.candidate);
          hmCallTrace("ice_buffered_pre_pc", {
            call_id: payload.call_id,
            queued: (pendingIceByCallId[String(payload.call_id)] || []).length
          });
        } else {
          var addRes = await api.addIceCandidate(payload.candidate);
          if (addRes && addRes.queued) {
            hmCallTrace("ice_queued_pc", {
              call_id: payload.call_id,
              reason: addRes.reason || null
            });
          }
        }
      } else if (payload.kind === "ice_restart" && payload.sdp && callActive) {
        // Follower answers restart offers. Caller (owner) ignores remote restart
        // while it already has a local offer (impolite). Stale seq ignored.
        var politePeer = callActive.role === "callee";
        var remoteSeq = Number(payload.seq || 0);
        if (remoteSeq && remoteSeq <= lastAppliedRestartSeq) {
          hmCallTrace("ice_restart_stale_seq", {
            got: remoteSeq,
            last: lastAppliedRestartSeq
          });
          return;
        }
        var sigNow =
          (api.getState && api.getState().signalingState) || "closed";
        if (sigNow === "have-local-offer" && !politePeer) {
          hmCallTrace("ice_restart_ignored_impolite", {
            signaling: sigNow,
            role: callActive.role
          });
          return;
        }
        callLocalAnswerSent = false;
        callRemoteAnswerApplied = false;
        iceRestartInFlight = true;
        try {
          var restartResult = await api.acceptRemoteDescription(payload.sdp);
          if (restartResult && restartResult.ignored) {
            iceRestartInFlight = false;
            hmCallTrace("ice_restart_ignored", restartResult);
            return;
          }
          if (remoteSeq) lastAppliedRestartSeq = remoteSeq;
          var reAnswer = await api.createAnswer();
          await sendAnswerSignal(user, reAnswer);
          setCallNote(callT("reconnecting", "Reconnecting…"));
          applyCallShellI18n();
        } catch (restartErr) {
          hmCallTrace("ice_restart_handler_fail", {
            error: (restartErr && restartErr.message) || "fail"
          });
          setCallNote(
            sanitizeUserFacingCallError(
              (restartErr && restartErr.message) || "reconnect"
            )
          );
        } finally {
          iceRestartInFlight = false;
        }
      } else if (
        payload.kind === "modality_request" ||
        payload.kind === "modality_accept" ||
        payload.kind === "modality_reject" ||
        payload.kind === "screen_share_request" ||
        payload.kind === "screen_share_stop"
      ) {
        await handleModalitySignal(payload);
      } else if (payload.kind === "hangup" || payload.kind === "reject") {
        lastHangupPeerUiAtMs = Date.now();
        try {
          global.__HM_HANGUP_PEER_UI_AT = lastHangupPeerUiAtMs;
          global.__HM_HANGUP_PEER_CALL_ID = payload.call_id || null;
        } catch (_hp) {}
        hmCallTrace("hangup_peer_ui", {
          kind: payload.kind,
          call_id: payload.call_id,
          at: lastHangupPeerUiAtMs
        });
        setCallNote(
          payload.kind === "reject"
            ? callT("rejectedByPeer", "Declined by peer")
            : callT("hungByPeer", "Peer hung up")
        );
        if (typeof showToast === "function") {
          showToast(
            payload.kind === "reject"
              ? callT("callRejected", "Call declined")
              : callT("hungByPeer", "Peer hung up"),
            "info"
          );
        }
        // Immediate peer close — no artificial delay (Owner ~5s lag).
        // Without media, peer hangup is cancel — never claim answered "ended".
        await closeCallShell({
          skipOutboundHangup: true,
          fromPeer: true,
          callStatus:
            payload.kind === "reject"
              ? "rejected"
              : callMediaBytesLive
                ? "ended"
                : "cancelled"
        });
      }
    } catch (err) {
      enterCallErrorState("سیگنال: " + ((err && err.message) || "error"), null);
    }
  }

  function assertLocalTracksForModality(stream, modality) {
    if (!stream) {
      return {
        ok: false,
        fa: "جریان رسانه محلی خالی است",
        code: "no_local_stream"
      };
    }
    var audio = stream.getAudioTracks().filter(function (t) {
      return t && t.readyState === "live";
    });
    var video = stream.getVideoTracks().filter(function (t) {
      return t && t.readyState === "live";
    });
    if (!audio.length) {
      return {
        ok: false,
        fa: "میکروفون live نیست — مجوز Microphone را Allow کنید",
        code: "no_live_mic"
      };
    }
    if (modality === "video" && !video.length) {
      return {
        ok: false,
        fa:
          "دوربین live نیست — تماس تصویری بدون تصویر جعلی شروع نمی‌شود. مجوز Camera را Allow کنید یا تماس صوتی بگیرید.",
        code: "no_live_camera"
      };
    }
    return { ok: true, audio: audio.length, video: video.length };
  }

  async function loadGroupMemberIds(convId, userId) {
    var ids = [];
    try {
      var client = await getClient();
      if (client) {
        var res = await client
          .from("conversation_participants")
          .select("user_id")
          .eq("conversation_id", convId);
        if (!res.error && Array.isArray(res.data)) {
          ids = res.data.map(function (r) {
            return String(r.user_id);
          });
        }
      }
    } catch (_e) {}
    if (!ids.length && global.state && global.state.currentConversation) {
      var c = global.state.currentConversation;
      ["buyer_id", "seller_id"].forEach(function (k) {
        if (c[k]) ids.push(String(c[k]));
      });
    }
    if (userId && ids.indexOf(String(userId)) === -1) ids.push(String(userId));
    return ids.filter(Boolean);
  }

  async function groupMeshFlagOn() {
    try {
      var client = await getClient();
      if (!client) return true;
      var res = await client
        .from("messenger_feature_flags")
        .select("enabled")
        .eq("flag_key", "group_mesh_enabled")
        .maybeSingle();
      if (res && res.data && res.data.enabled === false) return false;
    } catch (_e) {}
    return true;
  }

  async function openGroupMeshCall(modality, opts) {
    opts = opts || {};
    var gGate = global.HavkarMessengerGroupCallsGate;
    if (
      !gGate ||
      (typeof gGate.clientStagingMeshAllowed === "function" &&
        !gGate.clientStagingMeshAllowed())
    ) {
      if (typeof showToast === "function") {
        showToast(
          callT(
            "groupMeshRollback",
            "Group calls are temporarily off (rollback flag)."
          ),
          "info"
        );
      }
      return;
    }
    if (!(await groupMeshFlagOn())) {
      if (typeof showToast === "function") {
        showToast(
          callT(
            "groupMeshRollback",
            "Group calls are temporarily off (rollback flag)."
          ),
          "info"
        );
      }
      return;
    }
    if (!global.HAVKAR_MESSENGER_MESH_GROUP) {
      if (typeof showToast === "function") {
        showToast("Mesh group module missing", "error");
      }
      return;
    }
    var user = await currentUser();
    var conv =
      (opts && opts.conversation) ||
      (global.state && global.state.currentConversation);
    var convId =
      (conv && conv.id) ||
      (global.state && global.state.currentConversationId);
    if (!user || !convId) {
      if (typeof showToast === "function") {
        showToast(
          callT("openGroupFirst", "Open a group chat, then start the call."),
          "error"
        );
      }
      return;
    }
    var memberIds = await loadGroupMemberIds(convId, user.id);
    var check = gGate.assertMayStartGroupCall(memberIds.length, {});
    if (!check.ok) {
      var over = check.error === "group_calls_capacity_exceeded";
      if (typeof showToast === "function") {
        showToast(
          over
            ? callT(
                "groupMeshCap",
                "Group calls are limited to 4 people. Remove members or split the chat."
              )
            : callT(
                "groupMeshRollback",
                "Group calls are temporarily off (rollback flag)."
              ),
          "error"
        );
      }
      hmCallTrace("group_mesh_blocked", {
        error: check.error,
        n: memberIds.length
      });
      return;
    }
    var others = memberIds.filter(function (id) {
      return id !== String(user.id);
    });
    if (!others.length) {
      if (typeof showToast === "function") {
        showToast(callT("failed", "Need at least one other member."), "error");
      }
      return;
    }
    var wantVideo = modality === "video";
    var stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: wantVideo
      });
    } catch (_media) {
      if (typeof showToast === "function") {
        showToast(
          callT("mediaDenied", "Microphone/camera permission is required."),
          "error"
        );
      }
      return;
    }
    var iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
    try {
      var tokenPack = await (async function () {
        var client = await getClient();
        var sess = client && (await client.auth.getSession());
        return sess && sess.data && sess.data.session && sess.data.session.access_token;
      })();
      if (tokenPack) {
        var iceRes = await fetch("/api/messenger-calls", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + tokenPack
          },
          body: JSON.stringify({
            action: "messenger_calls_ephemeral_ice",
            conversation_id: convId,
            callee_id: others[0]
          })
        });
        var iceBody = await iceRes.json().catch(function () {
          return null;
        });
        if (iceBody && Array.isArray(iceBody.iceServers) && iceBody.iceServers.length) {
          iceServers = iceBody.iceServers;
        }
      }
    } catch (_ice) {}

    var room = new global.HAVKAR_MESSENGER_MESH_GROUP.MeshRoom({
      localUserId: String(user.id),
      memberIds: memberIds,
      iceServers: iceServers,
      sessionId: "mesh-" + Date.now(),
      signalFn: async function (payload) {
        try {
          var client = await getClient();
          if (!client || !window.__hmMeshCallId) return;
          await client.rpc("havkar_post_messenger_call_signal", {
            p_call_id: window.__hmMeshCallId,
            p_to_user_id: payload.to_user_id,
            p_kind: payload.kind,
            p_payload: {
              sdp: payload.sdp || null,
              candidate: payload.candidate || null
            }
          });
        } catch (_sig) {}
      }
    });
    window.__hmMeshRoom = room;
    await room.attachLocal(stream);
    try {
      var client2 = await getClient();
      var created = await client2.rpc("havkar_create_messenger_call_session", {
        p_conversation_id: convId,
        p_callee_id: others[0],
        p_modality: wantVideo ? "video" : "voice"
      });
      if (created.error) throw created.error;
      var row = created.data || {};
      window.__hmMeshCallId = row.id;
      await joinCallSessionChannel(row.id, {
        onSignal: async function (payload) {
          if (!window.__hmMeshRoom || !payload) return;
          if (payload.kind === "mesh_offer" && payload.sdp) {
            await window.__hmMeshRoom.handleRemoteOffer(
              payload.from_user_id,
              payload.sdp
            );
          } else if (payload.kind === "mesh_answer" && payload.sdp) {
            await window.__hmMeshRoom.handleRemoteAnswer(
              payload.from_user_id,
              payload.sdp
            );
          } else if (payload.kind === "mesh_ice" && payload.candidate) {
            await window.__hmMeshRoom.handleIce(
              payload.from_user_id,
              payload.candidate
            );
          } else if (payload.kind === "mesh_leave" || payload.kind === "hangup") {
            try {
              window.__hmMeshRoom.close();
            } catch (_c) {}
          }
        }
      });
      await room.createOffersToAll();
      if (typeof showToast === "function") {
        showToast(
          global.HAVKAR_MESSENGER_MESH_GROUP.capacityNote(),
          "info"
        );
      }
      hmCallTrace("group_mesh_started", {
        n: memberIds.length,
        call_id: row.id
      });
    } catch (err) {
      try {
        room.close();
      } catch (_c2) {}
      var msg = (err && err.message) || "group_call_failed";
      if (/capacity/i.test(msg)) {
        msg = callT(
          "groupMeshCap",
          "Group calls are limited to 4 people. Remove members or split the chat."
        );
      }
      if (typeof showToast === "function") showToast(msg, "error");
      hmCallTrace("group_mesh_fail", { error: msg });
    }
  }

  async function openCallShell(mode, opts) {
    var shell = $("hmCallShell");
    if (!shell) return;
    opts = opts || {};
    callTraceLog = [];
    resetDialPhases();
    markDialPhase("click_open", { mode: mode });
    hmCallTrace("click_open", { mode: mode });
    var convForMesh =
      (opts && opts.conversation) ||
      (global.state && global.state.currentConversation) ||
      null;
    if (mode === "group" || (convForMesh && convForMesh.is_group === true)) {
      return openGroupMeshCall(mode === "video" ? "video" : "voice", opts);
    }
    var modality = mode === "video" ? "video" : "voice";
    if (!global.HAVKAR_MESSENGER_CALLS) {
      if (typeof showToast === "function") showToast("ماژول WebRTC بارگذاری نشد", "error");
      hmCallTrace("webrtc_module_missing", {});
      return;
    }

    var user = await currentUser();
    markDialPhase("auth_user", { ok: !!(user && user.id) });
    var peer = resolveCallPeer(user, opts);
    hmCallTrace("resolve_peer", {
      convId: peer && peer.convId,
      peerId: peer && peer.peerId
    });
    markDialPhase("resolve_peer", {
      convId: peer && peer.convId,
      peerId: peer && peer.peerId
    });
    if (!peer.convId || !peer.peerId) {
      // Do NOT silently bounce away looking like a hung-up call.
      if (typeof showToast === "function") {
        showToast(
          "هدف تماس پیدا نشد — یک گفت‌وگوی شخصی را باز کنید، بعد از هدر چت تماس بگیرید.",
          "error"
        );
      }
      return;
    }
    var peerName = resolvePeerDisplayName(
      peer.peerId,
      peer.conv,
      opts.peerName || (peer.conv && peer.conv.peer_display_name)
    );
    callSpeakerOn = true;
    callMediaConnected = false;
    callMediaBytesLive = false;
    callRemoteAnswered = false;
    resetCallSignalMachine();
    // Never start duration counter while still ringing / connecting.
    try {
      if (callTimer) clearInterval(callTimer);
    } catch (_t) {}
    callTimer = null;
    callSeconds = 0;

    shell.hidden = false;
    shell.setAttribute("data-mode", modality);
    var grid = $("hmCallShellGrid");
    var pip = $("hmCallShellPip");
    var avatar = $("hmCallShellAvatar");
    if (grid) grid.hidden = true;
    // Keep center avatar during ringing for voice AND video (no decorative green ring).
    if (pip) pip.hidden = true;
    if (avatar) avatar.hidden = false;
    setCallPeerUi(peerName, modality, "ringing");
    setCallRingPhase("ringing");
    applyCallModeChrome(modality, "ringing");
    ensureRemoteMediaEls(modality);
    setCallNote(
      modality === "video"
        ? "تماس تصویری · در حال آماده‌سازی…"
        : "تماس صوتی · در حال آماده‌سازی…"
    );

    warmTurnCredentialOnce().catch(function () {});
    if (peer.peerId) prewarmOutboundUserChannel(peer.peerId);
    var gatePromise = probeCallGate();
    var clientCallId = newCallUuid();
    var sessionCreatePromise = tryCreateCallSession(modality, peer, clientCallId);
    var earlyLocalStreamPromise = (async function () {
      try {
        var permEarly = await hintCallPermission(modality);
        if (permEarly === "denied") return { ok: false, denied: true };
        var stream = await global.HAVKAR_MESSENGER_CALLS.acquireLocalMedia(modality);
        var chk = assertLocalTracksForModality(stream, modality);
        if (!chk.ok) {
          try {
            stream.getTracks().forEach(function (t) {
              t.stop();
            });
          } catch (_e) {}
          return { ok: false, check: chk };
        }
        return { ok: true, stream: stream, check: chk };
      } catch (err) {
        return { ok: false, error: err };
      }
    })();
    var cachedGate =
      callGateCache.result && Date.now() - callGateCache.at < 120000
        ? callGateCache.result
        : null;
    var gate = cachedGate || (await gatePromise);
    markDialPhase("auth_gate", {
      authorized: !!(gate && gate.authorized),
      cached: !!cachedGate
    });
    hmCallTrace("auth_gate", {
      authorized: !!(gate && gate.authorized),
      reason: gate && gate.reason,
      cached: !!cachedGate
    });
    if (!gate.authorized) {
      if (typeof showToast === "function") {
        showToast(gate.reason || "تماس زنده برای این Preview مجاز نیست", "error");
      }
      try {
        var earlyAbort = await earlyLocalStreamPromise;
        if (earlyAbort && earlyAbort.stream) {
          earlyAbort.stream.getTracks().forEach(function (t) {
            t.stop();
          });
        }
      } catch (_ea) {}
      return;
    }

    var activePeerId = peer.peerId;
    callActive = {
      role: "caller",
      sessionId: clientCallId,
      conversationId: peer.convId,
      peerId: activePeerId,
      modality: modality,
      iceServers: []
    };
    callConnectMs = null;
    lastAppliedRestartSeq = 0;
    setCallPeerUi(peerName, modality);
    startOwnerCallDiagnostics();

    try {
      var myName = publicDisplayName(user);
      var ringingPayload = {
        kind: "ringing",
        call_id: clientCallId,
        conversation_id: peer.convId,
        from_user_id: user && user.id,
        to_user_id: activePeerId,
        from_display_name: myName,
        modality: modality,
        mode: "production",
        iceServers: []
      };
      var ringCreateAt = Date.now();
      try {
        global.__HM_RING_CREATE_AT = ringCreateAt;
        global.__HM_RING_CREATE_CALL_ID = clientCallId;
      } catch (_rc) {}
      hmCallTrace("ring_create", {
        call_id: clientCallId,
        at: ringCreateAt,
        modality: modality,
        before_session: true
      });
      markDialPhase("ring_send_start", { call_id: clientCallId });

      var ringOk = await sendCallSignal(
        { kind: "user", userId: activePeerId },
        ringingPayload
      );
      markDialPhase("ring_send_done", { ok: !!ringOk });
      var joinPromise = joinCallSessionChannel(clientCallId, {
        onSignal: handleSessionSignal
      });
      touchCallSessionServer("ringing", 0).catch(function () {});
      startRingTone("outgoing");
      callStartedAtIso = new Date().toISOString();
      setCallPeerUi(peerName, modality, "ringing");
      setCallNote(
        ringOk
          ? "در حال زنگ زدن به " + peerName + " · منتظر قبول (شمارنده فقط بعد از رسانه واقعی)"
          : "زنگ ارسال نشد — گیرنده باید chat.html باز و آنلاین باشد"
      );
      if (!ringOk && typeof showToast === "function") {
        showToast("سیگنال زنگ به گیرنده نرسید (Realtime)", "error");
      }

      var started = await sessionCreatePromise;
      markDialPhase("session_create_done", {
        ok: !!(started && started.ok),
        error: started && started.error
      });
      hmCallTrace("session_create", {
        ok: !!(started && started.ok),
        error: started && started.error,
        hasIce: !!(
          started &&
          started.body &&
          started.body.session &&
          started.body.session.iceServers &&
          started.body.session.iceServers.length
        )
      });
      if (!started.ok) {
        try {
          var earlyFail = await earlyLocalStreamPromise;
          if (earlyFail && earlyFail.stream) {
            earlyFail.stream.getTracks().forEach(function (t) {
              t.stop();
            });
          }
        } catch (_ef) {}
        sendCallSignal(
          { kind: "user", userId: activePeerId },
          {
            kind: "hangup",
            call_id: clientCallId,
            from_user_id: user && user.id,
            to_user_id: activePeerId
          }
        ).catch(function () {});
        var failNote =
          started.error === "conversation_required_pick_chat"
            ? "ابتدا گفت‌وگوی شخصی را باز کنید، بعد تماس بگیرید."
            : "شروع تماس ممکن نشد: " + started.error;
        enterCallErrorState(failNote, null);
        setCallRetryVisible(true);
        try {
          callCardPosted = false;
          postCallHistoryCard({
            role: "caller",
            sessionId: clientCallId,
            conversationId: peer.convId,
            peerId: peer.peerId,
            modality: modality,
            status: "failed",
            mediaLive: false,
            durationSec: 0,
            peerName: peerName,
            startedAt: new Date().toISOString()
          }).catch(function () {});
        } catch (_failHist) {}
        return;
      }

      var session = started.body.session;
      activePeerId = session.callee_id || peer.peerId;
      callActive = {
        role: "caller",
        sessionId: session.id,
        conversationId: session.conversation_id,
        peerId: activePeerId,
        modality: modality,
        iceServers: session.iceServers
      };
      ringingPayload.call_id = session.id;
      ringingPayload.conversation_id = session.conversation_id;
      ringingPayload.mode = session.mode;
      ringingPayload.iceServers = session.iceServers;
      markDialPhase("ring_ice_update", {
        n: (session.iceServers && session.iceServers.length) || 0
      });
      await sendCallSignal({ kind: "user", userId: activePeerId }, ringingPayload);

      await joinPromise;
      // Callee buffers ICE before Accept (ice_buffered_pre_accept). Trickle now
      // so host candidates are already queued when Accept starts the peer.
      callPeerSessionReady = true;
      if (!callActive || String(callActive.sessionId) !== String(session.id)) {
        callActive = {
          role: "caller",
          sessionId: session.id,
          conversationId: session.conversation_id,
          peerId: activePeerId,
          modality: modality,
          iceServers: session.iceServers
        };
        hmCallTrace("call_active_restored_after_join", { call_id: session.id });
      }
      await sendCallSignal("session", ringingPayload).catch(function () {});

      // Use media started in parallel with session mint (or acquire now if early failed).
      var localStream;
      try {
        hmCallTrace("getUserMedia_start", { modality: modality, parallel: true });
        var earlyMedia = await earlyLocalStreamPromise;
        if (earlyMedia && earlyMedia.denied) {
          enterCallErrorState(callT("permissionDenied", "Mic denied"), { code: "permission_denied" });
          return;
        }
        if (earlyMedia && earlyMedia.ok && earlyMedia.stream) {
          localStream = earlyMedia.stream;
          hmCallTrace("getUserMedia_ok", earlyMedia.check || { ok: true, parallel: true });
        } else {
          var permState = await hintCallPermission(modality);
          if (permState === "denied") {
            enterCallErrorState(callT("permissionDenied", "Mic denied"), { code: "permission_denied" });
            return;
          }
          localStream = await global.HAVKAR_MESSENGER_CALLS.acquireLocalMedia(modality);
          var trackCheck = assertLocalTracksForModality(localStream, modality);
          hmCallTrace("getUserMedia_ok", trackCheck);
          if (!trackCheck.ok) {
            try {
              localStream.getTracks().forEach(function (t) {
                t.stop();
              });
            } catch (_st) {}
            enterCallErrorState(trackCheck.fa, {
              code: trackCheck.code,
              fa: trackCheck.fa
            });
            return;
          }
        }
        callLocalStream = localStream;
        attachLocalPreview(localStream, modality);
        applyCallModeChrome(modality, "ringing");
      } catch (mediaErr) {
        var classified = mediaErrorFrom(mediaErr);
        hmCallTrace("getUserMedia_fail", classified);
        enterCallErrorState(
          (classified.fa || "مجوز رسانه رد شد") +
            " · زنگ ادامه دارد؛ مجوز را Allow کنید و «تلاش دوباره» بزنید",
          classified
        );
        return;
      }

      setCallRetryVisible(false);
      // 4) Start peer with already-acquired stream, then offer
      hmCallTrace("startPeer", { modality: modality });
      await global.HAVKAR_MESSENGER_CALLS.startPeer(
        session,
        buildPeerHandlers(modality, user),
        { existingLocalStream: localStream }
      );

      var offer = await global.HAVKAR_MESSENGER_CALLS.createOffer();
      hmCallTrace("sdp_offer", { type: offer && offer.type });
      markDialPhase("sdp_offer", { type: offer && offer.type });
      var offerPayload = {
        kind: "offer",
        call_id: session.id,
        conversation_id: session.conversation_id,
        from_user_id: user && user.id,
        to_user_id: activePeerId,
        from_display_name: myName,
        modality: modality,
        mode: session.mode,
        iceServers: session.iceServers,
        sdp: { type: offer.type, sdp: offer.sdp }
      };
      lastLocalOffer = offerPayload;
      await sendCallSignal({ kind: "user", userId: activePeerId }, offerPayload);
      await sendCallSignal("session", offerPayload);
      hmCallTrace("ring_offer_sent", { peerId: activePeerId });
      markDialPhase("ring_offer_sent", { peerId: activePeerId });
      // Caller must poll durable accepted/answer — Realtime alone left Owner
      // stuck in have-local-offer while Agata had already accepted (2026-12-13).
      startActiveCallSignalPolling(session.id);
      startOwnerCallDiagnostics();
      // Push must not hold the call function open. A late resume after hangup
      // was rewriting the next call's shell back to ringing.
      dispatchIncomingCallPush({
        conversationId: session.conversation_id,
        callId: session.id,
        modality: modality,
        callerName: myName
      }).catch(function (_pushErr) {
        hmCallTrace("call_push_dispatch_fail", {
          message: (_pushErr && _pushErr.message) || "push_fail"
        });
      });
      if (!callActive || String(callActive.sessionId) !== String(session.id)) return;
      setCallPeerUi(peerName, modality, "ringing");
      setCallNote(
        "در حال زنگ زدن به " +
          peerName +
          " · منتظر قبول (شمارنده فقط بعد از رسانه واقعی)"
      );
    } catch (err) {
      hmCallTrace("open_exception", { message: (err && err.message) || "failed" });
      enterCallErrorState(
        "WebRTC: " + ((err && err.message) || "failed"),
        null
      );
    }
  }

  async function retryCallMediaAcquisition() {
    if (!callActive || !global.HAVKAR_MESSENGER_CALLS) {
      if (typeof showToast === "function") {
        showToast(callT("noCallToReconnect", "No active call to retry"), "info");
      }
      return;
    }
    var modality = callActive.modality === "video" ? "video" : "voice";
    var user = await currentUser();
    var peerName = ($("hmCallShellPeer") && $("hmCallShellPeer").textContent) || "مخاطب";
    setCallNote(callT("permissionDenied", "Retrying media permission…"));
    hidePermissionGuide();
    try {
      var localStream = await global.HAVKAR_MESSENGER_CALLS.acquireLocalMedia(modality);
      var trackCheck = assertLocalTracksForModality(localStream, modality);
      hmCallTrace("retry_tracks", trackCheck);
      if (!trackCheck.ok) {
        enterCallErrorState(trackCheck.fa, { code: trackCheck.code, fa: trackCheck.fa });
        return;
      }
      callLocalStream = localStream;
      attachLocalPreview(localStream, modality);
      applyCallModeChrome(modality, callRemoteAnswered ? "connecting" : "ringing");
      setCallRetryVisible(false);
      // New PC — reset SDP answer flags for this generation (keep same call_id).
      callLocalAnswerSent = false;
      callRemoteAnswerApplied = false;
      pendingOutboundIce = [];
      if (callActive.role === "caller") callPeerSessionReady = false;
      await global.HAVKAR_MESSENGER_CALLS.startPeer(
        {
          id: callActive.sessionId,
          modality: modality,
          conversation_id: callActive.conversationId,
          iceServers: callActive.iceServers || (lastLocalOffer && lastLocalOffer.iceServers),
          mode: "authorized_test",
          caller_id: callActive.role === "caller" ? user && user.id : callActive.peerId,
          callee_id: callActive.role === "callee" ? user && user.id : callActive.peerId
        },
        buildPeerHandlers(modality, user),
        { existingLocalStream: localStream }
      );
      if (callActive.role === "caller") {
        var offer = await global.HAVKAR_MESSENGER_CALLS.createOffer();
        var myName = publicDisplayName(user);
        var offerPayload = {
          kind: "offer",
          call_id: callActive.sessionId,
          conversation_id: callActive.conversationId,
          from_user_id: user && user.id,
          to_user_id: callActive.peerId,
          from_display_name: myName,
          modality: modality,
          mode: "authorized_test",
          iceServers: lastLocalOffer && lastLocalOffer.iceServers,
          sdp: { type: offer.type, sdp: offer.sdp }
        };
        lastLocalOffer = offerPayload;
        await sendCallSignal({ kind: "user", userId: callActive.peerId }, offerPayload);
        await sendCallSignal("session", offerPayload);
        setCallPeerUi(peerName, modality, "ringing");
        setCallNote(callT("ringingTo", "Calling") + " " + peerName + " · " + callT("waitingAccept", "waiting for answer"));
      } else {
        callAwaitingOffer = true;
        callPeerSessionReady = true;
        await sendCallSignal("session", {
          kind: "accepted",
          call_id: callActive.sessionId,
          conversation_id: callActive.conversationId,
          from_user_id: user && user.id,
          to_user_id: callActive.peerId
        });
        setCallNote(callT("mediaReady", "Media ready") + " · " + callT("waitingMedia", "waiting for offer…"));
      }
    } catch (mediaErr) {
      var classified = mediaErrorFrom(mediaErr);
      enterCallErrorState(classified.fa || classified.message, classified);
    }
  }

  async function acceptIncomingCall() {
    if (acceptInFlight) {
      hmCallTrace("accept_ignored_inflight", {});
      return;
    }
    if (Date.now() - lastAcceptTapAt < 800) {
      hmCallTrace("accept_ignored_double_tap", {});
      return;
    }
    lastAcceptTapAt = Date.now();
    acceptInFlight = true;
    try {
      await acceptIncomingCallBody();
    } finally {
      acceptInFlight = false;
    }
  }

  async function acceptIncomingCallBody() {
    var payload = pendingIncoming;
    if (!payload || !global.HAVKAR_MESSENGER_CALLS) return;
    hmCallTrace("accept_click", {
      modality: payload.modality,
      call_id: payload.call_id
    });
    hideIncomingBanner(true);
    var modality = payload.modality === "video" ? "video" : "voice";
    if ((!payload.iceServers || !payload.iceServers.length) &&
        pendingOfferByCallId[String(payload.call_id)]) {
      /* keep going — ice may arrive with buffered offer / session */
    }
    // Catch-up banner can appear before the caller's offer/ICE lands. Wait briefly
    // for realtime merge instead of failing the first Accept tap.
    if (!payload.iceServers || !payload.iceServers.length) {
      var waitIceUntil = Date.now() + 3500;
      while (
        Date.now() < waitIceUntil &&
        (!pendingIncoming ||
          !pendingIncoming.iceServers ||
          !pendingIncoming.iceServers.length)
      ) {
        await new Promise(function (r) {
          setTimeout(r, 200);
        });
      }
      payload = pendingIncoming || payload;
      hmCallTrace("accept_ice_wait", {
        call_id: payload && payload.call_id,
        has_ice: !!(payload && payload.iceServers && payload.iceServers.length)
      });
    }
    if (!payload.iceServers || !payload.iceServers.length) {
      if (typeof showToast === "function") {
        showToast(callT("failed", "ICE missing from caller"), "error");
      }
      hmCallTrace("accept_no_ice", {});
      pendingIncoming = null;
      return;
    }
    if (!payload.sdp && pendingOfferByCallId[String(payload.call_id)]) {
      payload.sdp = pendingOfferByCallId[String(payload.call_id)];
      hmCallTrace("accept_used_buffered_offer", { call_id: payload.call_id });
    }
    var peerName =
      payload.from_display_name ||
      resolvePeerDisplayName(payload.from_user_id, null, callT("peerFallback", "Contact"));
    callSpeakerOn = true;
    callMediaConnected = false;
    callMediaBytesLive = false;
    callRemoteAnswered = false;
    resetCallSignalMachine();

    var shell = $("hmCallShell");
    if (shell) {
      shell.hidden = false;
      shell.setAttribute("data-mode", modality);
    }
    applyCallShellI18n();
    var pip = $("hmCallShellPip");
    var avatar = $("hmCallShellAvatar");
    if (pip) pip.hidden = true;
    if (avatar) avatar.hidden = false;
    setCallPeerUi(peerName, modality, "connecting");
    setCallRingPhase("connecting");
    applyCallModeChrome(modality, "connecting");
    ensureRemoteMediaEls(modality);
    setCallNote(callT("waitingMedia", "Accepted · requesting media permission…"));

    var user = await currentUser();
    var session = {
      id: payload.call_id,
      modality: modality,
      conversation_id: payload.conversation_id,
      caller_id: payload.from_user_id,
      callee_id: user && user.id,
      mode: payload.mode || "authorized_test",
      iceServers: payload.iceServers
    };
    callActive = {
      role: "callee",
      sessionId: session.id,
      conversationId: session.conversation_id,
      peerId: payload.from_user_id,
      modality: modality,
      iceServers: payload.iceServers
    };
    callStartedAtIso = new Date().toISOString();
    callAcceptAtMs = Date.now();
    callConnectMs = null;
    pendingIncoming = null;
    // Durable accepted — before media so hangup still has a DB row.
    touchCallSessionServer("accepted", 0).catch(function () {});
    startOwnerCallDiagnostics();

    try {
      // Parallelize: join+durable offer stash with getUserMedia + accepted signal.
      // Sequential durable load before GUM caused accept→gum ≈ 2s on cold paths.
      hmCallTrace("accept_getUserMedia", { modality: modality });
      var joinAndStashPromise = (async function () {
        await joinCallSessionChannel(session.id, { onSignal: handleSessionSignal });
        callPeerSessionReady = true;
        if (!payload.sdp) {
          var durableOffer = await loadDurableOfferForCall(session.id);
          if (durableOffer) payload.sdp = durableOffer;
        }
        if (!payload.sdp && pendingOfferByCallId[String(session.id)]) {
          payload.sdp = pendingOfferByCallId[String(session.id)];
        }
        await replayDurableCallSignals(session.id, { stashOffersOnly: true });
        if (!payload.sdp && pendingOfferByCallId[String(session.id)]) {
          payload.sdp = pendingOfferByCallId[String(session.id)];
        }
        hmCallTrace("offer_stashed_pre_pc", { call_id: session.id, has_sdp: !!payload.sdp });
      })().catch(function (joinErr) {
        hmCallTrace("accept_join_fail", {
          message: (joinErr && joinErr.message) || "join"
        });
      });

      var acceptedPayload = {
        kind: "accepted",
        call_id: session.id,
        conversation_id: session.conversation_id,
        from_user_id: user && user.id,
        to_user_id: payload.from_user_id
      };
      var acceptedSignalPromise = Promise.all([
        sendCallSignal("session", acceptedPayload),
        sendCallSignal(
          { kind: "user", userId: payload.from_user_id },
          acceptedPayload
        )
      ]).catch(function (sigErr) {
        hmCallTrace("accept_signal_fail", {
          message: (sigErr && sigErr.message) || "signal"
        });
      });

      var localStream;
      try {
        var permStateAccept = await hintCallPermission(modality);
        if (permStateAccept === "denied") {
          enterCallErrorState(callT("permissionDenied", "Mic denied"), { code: "permission_denied" });
          return;
        }
        localStream = await global.HAVKAR_MESSENGER_CALLS.acquireLocalMedia(modality);
        var trackCheck = assertLocalTracksForModality(localStream, modality);
        hmCallTrace("accept_tracks", trackCheck);
        if (!trackCheck.ok) {
          try {
            localStream.getTracks().forEach(function (t) {
              t.stop();
            });
          } catch (_st2) {}
          enterCallErrorState(trackCheck.fa, {
            code: trackCheck.code,
            fa: trackCheck.fa
          });
          return;
        }
        callLocalStream = localStream;
        attachLocalPreview(localStream, modality);
        applyCallModeChrome(modality, "connecting");
      } catch (mediaErr) {
        var classified = mediaErrorFrom(mediaErr);
        hmCallTrace("accept_media_fail", classified);
        enterCallErrorState(
          (classified.fa || "مجوز رسانه رد شد") +
            " · تماس باز ماند؛ مجوز را Allow کنید و تلاش دوباره بزنید",
          classified
        );
        return;
      }
      setCallRetryVisible(false);
      if (!payload.sdp && pendingOfferByCallId[String(session.id)]) {
        payload.sdp = pendingOfferByCallId[String(session.id)];
      }
      if (!payload.sdp) {
        await joinAndStashPromise;
      } else {
        joinAndStashPromise.catch(function () {});
      }
      acceptedSignalPromise.catch(function () {});

      await global.HAVKAR_MESSENGER_CALLS.startPeer(
        session,
        buildPeerHandlers(modality, user),
        { existingLocalStream: localStream }
      );

      if (!payload.sdp && pendingOfferByCallId[String(session.id)]) {
        payload.sdp = pendingOfferByCallId[String(session.id)];
      }
      if (!payload.sdp) {
        payload.sdp = await loadDurableOfferForCall(session.id);
      }
      startActiveCallSignalPolling(session.id);
      if (payload.sdp) {
        callAwaitingOffer = false;
        if (!callLocalAnswerSent) {
          var offerApply = await global.HAVKAR_MESSENGER_CALLS.acceptRemoteDescription(
            payload.sdp
          );
          if (!(offerApply && offerApply.ignored)) {
            await flushBufferedIncomingIce(session.id);
            var answer = await global.HAVKAR_MESSENGER_CALLS.createAnswer();
            await sendAnswerSignal(user, answer);
            markCallRemoteAnswered(modality);
            setCallNote(
              callT("connecting", "Answer sent · connecting…") +
                (peerName ? " · " + peerName : "")
            );
          } else {
            hmCallTrace("accept_offer_ignored", offerApply);
          }
        }
      } else {
        callAwaitingOffer = true;
        setCallNote(
          callT("connecting", "Accepted · waiting for offer…") +
            (peerName ? " · " + peerName : "")
        );
        // Poll DB + buffer up to 12s (Realtime fanout / slow tablet).
        var waitOfferUntil = Date.now() + 12000;
        while (callAwaitingOffer && Date.now() < waitOfferUntil && callActive) {
          await new Promise(function (r) {
            setTimeout(r, 400);
          });
          var buffered = pendingOfferByCallId[String(session.id)];
          if (!buffered) {
            buffered = await loadDurableOfferForCall(session.id);
          }
          if (buffered && !callLocalAnswerSent) {
            callAwaitingOffer = false;
            var lateApply = await global.HAVKAR_MESSENGER_CALLS.acceptRemoteDescription(
              buffered
            );
            if (!(lateApply && lateApply.ignored)) {
              await flushBufferedIncomingIce(session.id);
              var lateAnswer = await global.HAVKAR_MESSENGER_CALLS.createAnswer();
              await sendAnswerSignal(user, lateAnswer);
              markCallRemoteAnswered(modality);
              setCallNote(callT("connecting", "Connecting…"));
              hmCallTrace("accept_late_offer_applied", { call_id: session.id });
            }
            break;
          }
        }
        if (callAwaitingOffer) {
          // Nudge caller to re-send offer (session + user channel + durable).
          var needOfferPayload = {
            kind: "accepted",
            call_id: session.id,
            conversation_id: session.conversation_id,
            from_user_id: user && user.id,
            to_user_id: payload.from_user_id,
            need_offer: true
          };
          await sendCallSignal("session", needOfferPayload);
          if (payload.from_user_id) {
            await sendCallSignal(
              { kind: "user", userId: payload.from_user_id },
              needOfferPayload
            );
          }
          hmCallTrace("accept_need_offer_nudge", { call_id: session.id });
        }
      }
      // Duration timer starts only after ICE/media live (markCallMediaLive).
    } catch (err) {
      setCallNote(sanitizeUserFacingCallError((err && err.message) || "error"));
      callAwaitingOffer = false;
      hmCallTrace("accept_fail", { error: (err && err.message) || "error" });
    }
  }

  async function requestCallModalityUpgrade(target) {
    if (!callActive) return;
    var want = target === "video" ? "video" : "voice";
    if (String(callActive.modality) === want) return;
    var user = await currentUser();
    var payload = {
      kind: "modality_request",
      call_id: callActive.sessionId,
      conversation_id: callActive.conversationId,
      from_user_id: user && user.id,
      to_user_id: callActive.peerId,
      target_modality: want
    };
    await sendCallSignal("session", payload);
    if (callActive.peerId) {
      await sendCallSignal({ kind: "user", userId: callActive.peerId }, payload);
    }
    var waitMsg =
      want === "video"
        ? callT("waitingModalityConsent", "Waiting for peer to accept video…")
        : callT("waitingAudioConsent", "Waiting for peer to accept audio-only…");
    setCallNote(waitMsg);
    if (typeof showToast === "function") {
      showToast(
        want === "video"
          ? callT("modalityRequested", "Video upgrade requested — waiting for consent")
          : callT("audioRequested", "Audio switch requested — waiting for consent"),
        "info"
      );
    }
  }

  async function respondModalityRequest(accept, payload) {
    if (!callActive || !payload) return;
    var user = await currentUser();
    var target = payload.target_modality === "video" ? "video" : "voice";
    var kind = accept ? "modality_accept" : "modality_reject";
    var out = {
      kind: kind,
      call_id: callActive.sessionId,
      conversation_id: callActive.conversationId,
      from_user_id: user && user.id,
      to_user_id: callActive.peerId,
      target_modality: target
    };
    // Acceptor prepares local camera only — requester owns the renegotiation offer.
    // Creating offers on both sides caused have-local-offer glare (no video bytes).
    if (accept && global.HAVKAR_MESSENGER_CALLS && global.HAVKAR_MESSENGER_CALLS.applyModalityChange) {
      try {
        await global.HAVKAR_MESSENGER_CALLS.applyModalityChange(target, {
          consent: true,
          renegotiate: false
        });
        callActive.modality = target;
        applyCallModeChrome(target, "connected");
      } catch (err) {
        if (typeof showToast === "function") {
          showToast(sanitizeUserFacingCallError((err && err.message) || "modality"), "error");
        }
      }
    }
    await sendCallSignal("session", out);
    if (callActive.peerId) {
      await sendCallSignal({ kind: "user", userId: callActive.peerId }, out);
    }
  }


  function hmInAppConfirm(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      try {
        var existing = document.getElementById("hmInAppConfirm");
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        var wrap = document.createElement("div");
        wrap.id = "hmInAppConfirm";
        wrap.className = "hm-inapp-confirm-backdrop";
        wrap.setAttribute("role", "dialog");
        wrap.setAttribute("aria-modal", "true");
        var sheet = document.createElement("div");
        sheet.className = "hm-inapp-confirm-sheet";
        var p = document.createElement("p");
        p.className = "hm-inapp-confirm-text";
        p.textContent = String(message || "");
        var actions = document.createElement("div");
        actions.className = "hm-inapp-confirm-actions";
        var cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "hm-inapp-confirm-cancel";
        cancel.textContent = opts.cancelLabel || callT("cancel", "Cancel");
        var ok = document.createElement("button");
        ok.type = "button";
        ok.className = "hm-inapp-confirm-ok";
        ok.textContent = opts.okLabel || callT("allow", "Allow");
        function finish(v) {
          try {
            if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
          } catch (_r) {}
          resolve(!!v);
        }
        cancel.onclick = function () { finish(false); };
        ok.onclick = function () { finish(true); };
        wrap.addEventListener("click", function (ev) {
          if (ev.target === wrap) finish(false);
        });
        actions.appendChild(cancel);
        actions.appendChild(ok);
        sheet.appendChild(p);
        sheet.appendChild(actions);
        wrap.appendChild(sheet);
        document.body.appendChild(wrap);
      } catch (_e) {
        resolve(false);
      }
    });
  }

  async function handleModalitySignal(payload) {
    if (!payload || !callActive) return;
    if (String(payload.call_id) !== String(callActive.sessionId)) return;
    var user = await currentUser();
    if (payload.from_user_id && user && String(payload.from_user_id) === String(user.id)) {
      return;
    }
    if (payload.kind === "modality_request") {
      var wantMod = payload.target_modality === "video" ? "video" : "voice";
      var ok = false;
      try {
        ok = await hmInAppConfirm(
          wantMod === "video"
            ? callT(
                "modalityConsentPrompt",
                "Peer wants to switch to video. Allow camera?"
              )
            : callT(
                "audioConsentPrompt",
                "Peer wants to switch to audio-only. Continue without camera?"
              ),
          {
            okLabel: callT("allow", "Allow"),
            cancelLabel: callT("decline", "Decline")
          }
        );
      } catch (_c) {
        ok = false;
      }
      await respondModalityRequest(ok, payload);
      return;
    }
    if (payload.kind === "modality_accept") {
      var target = payload.target_modality === "video" ? "video" : "voice";
      if (global.HAVKAR_MESSENGER_CALLS && global.HAVKAR_MESSENGER_CALLS.applyModalityChange) {
        try {
          var changed = await global.HAVKAR_MESSENGER_CALLS.applyModalityChange(target, {
            consent: true
          });
          callActive.modality = target;
          applyCallModeChrome(target, "connected");
          try {
            var remote =
              global.HAVKAR_MESSENGER_CALLS &&
              global.HAVKAR_MESSENGER_CALLS.getRemoteStream &&
              global.HAVKAR_MESSENGER_CALLS.getRemoteStream();
            if (remote) attachRemoteStream(remote, target);
          } catch (_reattach) {}
          if (changed && changed.sdp) {
            var renego = {
              kind: "offer",
              call_id: callActive.sessionId,
              conversation_id: callActive.conversationId,
              from_user_id: user && user.id,
              to_user_id: callActive.peerId,
              modality: target,
              sdp: { type: changed.type, sdp: changed.sdp },
              modality_upgrade: true
            };
            await sendCallSignal("session", renego);
            if (callActive.peerId) {
              await sendCallSignal({ kind: "user", userId: callActive.peerId }, renego);
            }
          }
          if (typeof showToast === "function") {
            showToast(
              target === "video"
                ? callT("modalityAccepted", "Video upgrade accepted")
                : callT("audioAccepted", "Switched to audio"),
              "success"
            );
          }
        } catch (err) {
          if (typeof showToast === "function") {
            showToast(sanitizeUserFacingCallError((err && err.message) || "modality"), "error");
          }
        }
      }
      return;
    }
    if (payload.kind === "modality_reject") {
      var rejTarget = payload.target_modality === "video" ? "video" : "voice";
      var rejMsg =
        rejTarget === "video"
          ? callT("modalityRejected", "Peer declined video upgrade")
          : callT("audioRejected", "Peer declined audio switch");
      setCallNote(rejMsg);
      if (typeof showToast === "function") {
        showToast(rejMsg, "info");
      }
    }
  }

  async function toggleCallScreenShare() {
    if (!callActive || !global.HAVKAR_MESSENGER_CALLS) return;
    var api = global.HAVKAR_MESSENGER_CALLS;
    var st = api.getState ? api.getState() : {};
    var user = await currentUser();
    if (st.screenSharing) {
      try {
        await api.stopScreenShare();
        var stopPayload = {
          kind: "screen_share_stop",
          call_id: callActive.sessionId,
          conversation_id: callActive.conversationId,
          from_user_id: user && user.id,
          to_user_id: callActive.peerId
        };
        await sendCallSignal("session", stopPayload);
        if (callActive.peerId) {
          await sendCallSignal({ kind: "user", userId: callActive.peerId }, stopPayload);
        }
        var bShare = $("hmCallShare");
        if (bShare) bShare.classList.remove("off");
        if (typeof showToast === "function") {
          showToast(callT("screenShareStopped", "Screen share stopped"), "info");
        }
      } catch (err) {
        if (typeof showToast === "function") {
          showToast((err && err.message) || "share_stop_failed", "error");
        }
      }
      return;
    }
    // Explicit permission via getDisplayMedia — never auto-start.
    var allow = true;
    try {
      allow = window.confirm(
        callT("screenShareConsent", "Share your screen with the peer? System permission will follow.")
      );
    } catch (_c) {
      allow = true;
    }
    if (!allow) return;
    try {
      await api.startScreenShare();
      var reqPayload = {
        kind: "screen_share_request",
        call_id: callActive.sessionId,
        conversation_id: callActive.conversationId,
        from_user_id: user && user.id,
        to_user_id: callActive.peerId
      };
      await sendCallSignal("session", reqPayload);
      if (callActive.peerId) {
        await sendCallSignal({ kind: "user", userId: callActive.peerId }, reqPayload);
      }
      var bShare2 = $("hmCallShare");
      if (bShare2) bShare2.classList.add("off");
      if (typeof showToast === "function") {
        showToast(callT("screenShareStarted", "Screen sharing"), "success");
      }
    } catch (err) {
      if (typeof showToast === "function") {
        showToast(
          err && err.code === "screen_share_unsupported"
            ? callT("screenShareUnsupported", "Screen share not supported here")
            : (err && err.message) || "share_failed",
          "error"
        );
      }
    }
  }

  async function reconnectActiveCall(options) {
    options = options || {};
    if (!callActive || !global.HAVKAR_MESSENGER_CALLS || !global.HAVKAR_MESSENGER_CALLS.restartIce) {
      if (!options.auto && typeof showToast === "function") {
        showToast(callT("noCallToReconnect", "No active call to reconnect"), "info");
      }
      return;
    }
    if (global.HAVKAR_MESSENGER_CALLS.setReconnecting) {
      global.HAVKAR_MESSENGER_CALLS.setReconnecting(true);
    }
    // Auto recovery is caller-owned. Callee/follower must not create competing offers
    // (Owner WiFi↔cellular dual-restart deadlock). Manual reconnect still allowed.
    if (options.auto && callActive.role !== "caller") {
      hmCallTrace("reconnect_follower_skip", { role: callActive.role });
      setCallNote(callT("reconnecting", "Reconnecting…"));
      return;
    }
    if (iceRestartInFlight) {
      iceRestartQueued = true;
      hmCallTrace("reconnect_skipped_in_flight", {});
      return;
    }
    iceRestartInFlight = true;
    iceRestartQueued = false;
    var user = await currentUser();
    try {
      setCallNote(callT("reconnecting", "Reconnecting…"));
      applyCallShellI18n();
      callLocalAnswerSent = false;
      callRemoteAnswerApplied = false;
      var offer = await global.HAVKAR_MESSENGER_CALLS.restartIce({
        preferRelay: !!options.preferRelay
      });
      // Peer already sent a restart offer — answer MUST be sent (not dropped locally).
      if (offer && offer.answeredRemoteRestart) {
        hmCallTrace("reconnect_answered_remote", {
          ignored: !!offer.ignored
        });
        if (offer.sdp && !offer.ignored) {
          await sendAnswerSignal(user, offer);
        }
        iceRestartInFlight = false;
        if (iceRestartQueued) {
          iceRestartQueued = false;
          scheduleMediaIceRecovery("queued_after_answer", "stable");
        }
        return;
      }
      var restartSeq = Number(offer && offer.seq) || Date.now();
      lastAppliedRestartSeq = Math.max(lastAppliedRestartSeq, restartSeq);
      var restartPayload = {
        kind: "ice_restart",
        call_id: callActive.sessionId,
        conversation_id: callActive.conversationId,
        from_user_id: user && user.id,
        to_user_id: callActive.peerId,
        sdp: { type: offer.type, sdp: offer.sdp },
        prefer_relay: !!options.preferRelay,
        seq: restartSeq,
        negotiation_gen: (offer && offer.negotiationGen) || null,
        rebuilt_relay: !!(offer && offer.rebuiltRelay)
      };
      await sendCallSignal("session", restartPayload);
      if (callActive.peerId) {
        await sendCallSignal({ kind: "user", userId: callActive.peerId }, restartPayload);
      }
      lastLocalOffer = {
        kind: "offer",
        call_id: callActive.sessionId,
        conversation_id: callActive.conversationId,
        from_user_id: user && user.id,
        to_user_id: callActive.peerId,
        modality: callActive.modality,
        sdp: { type: offer.type, sdp: offer.sdp }
      };
      if (!options.auto && typeof showToast === "function") {
        showToast(callT("reconnectSent", "Reconnect request sent"), "info");
      }
      iceRestartInFlight = false;
    } catch (err) {
      iceRestartInFlight = false;
      var code = (err && err.code) || "";
      var friendly =
        code === "negotiation_busy"
          ? callT("negotiationBusy", "Syncing connection…")
          : callT("reconnectFailed", "Reconnect failed — retrying…");
      setCallNote(friendly);
      hmCallTrace("reconnect_fail", {
        error: (err && err.message) || "error",
        code: code || null,
        signalingState: (err && err.signalingState) || null
      });
      // Auto-retry once negotiation can settle — never stall permanently.
      if (options.auto || code === "negotiation_busy") {
        scheduleMediaIceRecovery("reconnect_fail", code || "error");
      }
    }
  }

  async function rejectIncomingCall() {
    var payload = pendingIncoming;
    var user = await currentUser();
    hideIncomingBanner();
    if (!payload) return;
    clearCallPushNotify(payload.call_id);
    try {
      await touchCallSessionServer("rejected", 0, {
        sessionId: payload.call_id,
        conversationId: payload.conversation_id,
        peerId: payload.from_user_id,
        modality: payload.modality === "video" ? "video" : "voice"
      });
    } catch (_touchRej) {}
    try {
      await joinCallSessionChannel(payload.call_id, { onSignal: function () {} });
      await sendCallSignal("session", {
        kind: "reject",
        call_id: payload.call_id,
        conversation_id: payload.conversation_id,
        from_user_id: user && user.id,
        to_user_id: payload.from_user_id
      });
      await sendCallSignal(
        { kind: "user", userId: payload.from_user_id },
        {
          kind: "reject",
          call_id: payload.call_id,
          conversation_id: payload.conversation_id,
          from_user_id: user && user.id,
          to_user_id: payload.from_user_id
        }
      );
    } catch (_e) {}
    try {
      await dispatchCallPushClear({
        conversationId: payload.conversation_id,
        callId: payload.call_id,
        modality: payload.modality || "voice",
        event: "rejected"
      });
    } catch (_clr) {}
    await leaveCallChannels();
    if (typeof showToast === "function") showToast(callT("callRejected", "Call declined"), "info");
  }

  async function probeCallGate(force) {
    var now = Date.now();
    if (
      !force &&
      callGateCache.result &&
      now - callGateCache.at < 120000
    ) {
      return callGateCache.result;
    }
    try {
      var res = await fetch("/api/messenger-calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "messenger_calls_status" })
      });
      var body = await res.json();
      try {
        global.HAVKAR_MESSENGER_CALL_STATUS = body || null;
        global.callReadiness = body || null;
      } catch (_st) {}
      var out =
        body && body.live_sessions_allowed
          ? { authorized: true, body: body }
          : {
              authorized: false,
              reason: "تماس هنوز برای این حساب فعال نیست",
              body: body
            };
      callGateCache = { at: now, result: out };
      return out;
    } catch (_e) {
      var fail = { authorized: false, reason: "status API در دسترس نیست" };
      callGateCache = { at: now, result: fail };
      return fail;
    }
  }

  async function tryCreateCallSession(modality, resolvedPeer, clientCallId) {
    try {
      var client = await getClient();
      var user = await currentUser();
      if (!client || !user) return { ok: false, error: "login_required" };
      var peer = resolvedPeer || resolveCallPeer(user);
      if (!peer.convId || !peer.peerId) {
        return { ok: false, error: "conversation_required_pick_chat" };
      }
      if (String(peer.peerId) === String(user.id)) {
        return { ok: false, error: "cannot_call_self" };
      }
      var sess = await client.auth.getSession();
      var token =
        sess && sess.data && sess.data.session && sess.data.session.access_token;
      if (!token) return { ok: false, error: "no_access_token" };
      var res = await fetch("/api/messenger-calls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({
          action: "messenger_calls_session_create",
          conversation_id: peer.convId,
          callee_id: peer.peerId,
          modality: modality || "voice",
          client_call_id: clientCallId || null
        })
      });
      var body = await res.json();
      if (body && body.ok && body.session) return { ok: true, body: body };
      var errCode = (body && body.error) || "session_create_failed";
      var detailParts = [errCode];
      if (body && body.failed_party) detailParts.push("party=" + body.failed_party);
      if (body && typeof body.caller_on_allowlist === "boolean") {
        detailParts.push("caller=" + (body.caller_on_allowlist ? "ok" : "no"));
      }
      if (body && typeof body.callee_on_allowlist === "boolean") {
        detailParts.push("callee=" + (body.callee_on_allowlist ? "ok" : "no"));
      }
      if (body && body.reason) detailParts.push(String(body.reason));
      hmCallTrace("session_create_fail", {
        error: errCode,
        failed_party: body && body.failed_party,
        caller_on_allowlist: body && body.caller_on_allowlist,
        callee_on_allowlist: body && body.callee_on_allowlist,
        allowlist_count: body && body.allowlist_count,
        http: res.status
      });
      return {
        ok: false,
        error: detailParts.join(" · "),
        body: body || null
      };
    } catch (err) {
      return { ok: false, error: (err && err.message) || "session_create_exception" };
    }
  }

  async function postCallHistoryCard(snapshot) {
    if (!snapshot || !snapshot.sessionId || !snapshot.conversationId) return false;
    if (callCardPosted) return true;
    /* Exactly one durable card per call_id: caller posts; callee skips.
       Display remaps direction for the viewer and dedupes legacy dual posts.
       Strict: missing role must NOT post (prevents dual OUTGOING). */
    if (String(snapshot.role || "") !== "caller") {
      hmCallTrace("call_card_skip", { reason: "callee_or_unknown_no_duplicate_card" });
      callCardPosted = true;
      return true;
    }
    if (!global.HAVKAR_MESSENGER_RICH || !global.HAVKAR_MESSENGER_RICH.encodeCall) {
      hmCallTrace("call_card_skip", { reason: "rich_missing" });
      return false;
    }
    var client = await getClient();
    if (!client) return false;
    var status = normalizeTerminalCallStatus(
      snapshot.status || "ended",
      Boolean(snapshot.mediaLive)
    );
    var encoded;
    try {
      encoded = global.HAVKAR_MESSENGER_RICH.encodeCall({
        call_id: snapshot.sessionId,
        modality: snapshot.modality || "voice",
        direction: "out",
        status: status,
        duration_sec: snapshot.durationSec || 0,
        media_live: Boolean(snapshot.mediaLive),
        started_at: snapshot.startedAt || "",
        ended_at: new Date().toISOString(),
        peer_name: snapshot.peerName || "",
        caller_id:
          snapshot.callerId ||
          (snapshot.role === "caller" ? snapshot.localUserId : snapshot.peerId) ||
          "",
        callee_id:
          snapshot.calleeId ||
          (snapshot.role === "callee" ? snapshot.localUserId : snapshot.peerId) ||
          ""
      });
    } catch (encErr) {
      hmCallTrace("call_card_encode_fail", {
        error: (encErr && encErr.message) || "encode"
      });
      return false;
    }
    try {
      var rpcPayload = {
        p_conversation_id: snapshot.conversationId,
        p_message_text: encoded,
        p_client_message_id: snapshot.sessionId
      };
      var result = await client.rpc("havkar_send_chat_message", rpcPayload);
      if (result && result.error) {
        hmCallTrace("call_card_rpc_fail", {
          message: result.error.message || String(result.error)
        });
        return false;
      }
      callCardPosted = true;
      hmCallTrace("call_card_posted", {
        call_id: snapshot.sessionId,
        status: status,
        duration_sec: snapshot.durationSec || 0
      });
      // Refresh open thread if same conversation.
      try {
        if (
          global.state &&
          String(global.state.currentConversationId) === String(snapshot.conversationId) &&
          typeof global.loadMessages === "function"
        ) {
          global.loadMessages(snapshot.conversationId);
        }
      } catch (_reload) {}
      return true;
    } catch (err) {
      hmCallTrace("call_card_post_fail", {
        error: (err && err.message) || "post_fail"
      });
      return false;
    }
  }

  async function closeCallShell(options) {
    options = options || {};
    if (!options.force && !options.fromPeer && Date.now() - lastEndTapAt < 700) {
      hmCallTrace("end_ignored_double_tap", {});
      return;
    }
    if (!options.fromPeer) lastEndTapAt = Date.now();
    // Serialize closes for the same session; never block UI on card/push.
    var closingSessionId =
      (callActive && callActive.sessionId) || options.forceSessionId || null;
    if (
      closeShellInFlight &&
      closingSessionId &&
      String(closeShellInFlight) === String(closingSessionId)
    ) {
      hmCallTrace("close_shell_dedupe", { call_id: closingSessionId });
      return;
    }
    closeShellInFlight = closingSessionId || "idle";
    lastHangupLocalAtMs = Date.now();
    try {
      global.__HM_HANGUP_LOCAL_AT = lastHangupLocalAtMs;
      global.__HM_HANGUP_LOCAL_CALL_ID = closingSessionId;
    } catch (_hl) {}
    stopRingTone();
    hideIncomingBanner(true);

    var user = null;
    try {
      user = await currentUser();
      if (user && user.id) lastKnownUserId = String(user.id);
    } catch (_cu) {}

    var snapshot = null;
    var closingPeerId = (callActive && callActive.peerId) || null;
    var closingConversationId =
      (callActive && callActive.conversationId) || null;
    var closingModality =
      (callActive && callActive.modality) || "voice";
    stopOwnerCallDiagnostics();
    stopActiveCallSignalPolling();
    callAcceptAtMs = 0;
    if (closingSessionId) {
      clearCallPushNotify(closingSessionId);
    }
    if (callActive && closingSessionId) {
      var talkAnchor = callMediaLiveServerMs || callMediaLiveAtMs;
      var talkSec =
        callMediaBytesLive && talkAnchor
          ? Math.max(0, Math.floor((Date.now() - talkAnchor) / 1000))
          : 0;
      var terminalStatus = normalizeTerminalCallStatus(
        options.callStatus || (callMediaBytesLive ? "ended" : "cancelled"),
        callMediaBytesLive
      );
      snapshot = {
        sessionId: callActive.sessionId,
        conversationId: callActive.conversationId,
        peerId: callActive.peerId,
        modality: callActive.modality,
        role: callActive.role,
        peerName: callPeerName,
        mediaLive: callMediaBytesLive,
        durationSec: talkSec,
        startedAt: callStartedAtIso,
        status: terminalStatus,
        localUserId: user && user.id
      };
      // Notify peer ASAP (unless we ARE the peer receiving hangup).
      if (!options.skipOutboundHangup) {
        try {
          var hangupPayload = {
            kind: "hangup",
            call_id: closingSessionId,
            conversation_id: snapshot.conversationId,
            from_user_id: user && user.id,
            to_user_id: closingPeerId
          };
          // Race: do not wait forever — peer latency target <1s under healthy link.
          await Promise.race([
            Promise.all([
              sendCallSignal("session", hangupPayload),
              closingPeerId
                ? sendCallSignal(
                    { kind: "user", userId: closingPeerId },
                    hangupPayload
                  )
                : Promise.resolve()
            ]),
            new Promise(function (resolve) {
              setTimeout(resolve, 600);
            })
          ]);
          hmCallTrace("hangup_signal_sent", {
            call_id: closingSessionId,
            at: Date.now(),
            local_at: lastHangupLocalAtMs
          });
        } catch (_e) {}
      }
    }

    // Hide shell IMMEDIATELY — card/push/touch must not block UI (Owner ~5s lag).
    if (
      closingSessionId &&
      callActive &&
      callActive.sessionId &&
      String(callActive.sessionId) !== String(closingSessionId)
    ) {
      hmCallTrace("close_shell_aborted_superseded", {
        closing: closingSessionId,
        active: callActive.sessionId
      });
      closeShellInFlight = null;
      return;
    }
    if (!options.keepPermissionGuide) hidePermissionGuide();
    setCallRetryVisible(false);
    try {
      if (
        global.HAVKAR_MESSENGER_NINE &&
        typeof HAVKAR_MESSENGER_NINE.releaseCallLease === "function"
      ) {
        HAVKAR_MESSENGER_NINE.releaseCallLease(closingSessionId);
      }
    } catch (_rel) {}
    var shell = $("hmCallShell");
    if (shell) {
      shell.hidden = true;
      shell.setAttribute("data-call-phase", "idle");
      shell.removeAttribute("data-call-error");
      shell.removeAttribute("data-minimized");
    }
    setCallRingPhase("idle");
    hmCallTrace("close_shell_hidden", {
      call_id: closingSessionId,
      at: Date.now(),
      since_local_ms: Date.now() - lastHangupLocalAtMs
    });

    ["hmCallMute", "hmCallCam", "hmCallSpeaker", "hmCallSwitch", "hmCallReconnect"].forEach(
      function (id) {
        var b = $(id);
        if (b) b.classList.remove("off");
      }
    );
    callSpeakerOn = true;
    var remoteVideo = $("hmCallRemoteVideo");
    if (remoteVideo) {
      remoteVideo.srcObject = null;
      remoteVideo.hidden = true;
    }
    if (callRemoteAudioEl) {
      callRemoteAudioEl.srcObject = null;
      callRemoteAudioEl.muted = false;
    }
    var peerEl = $("hmCallShellPeer");
    if (peerEl) peerEl.textContent = "مخاطب";
    var avatar = $("hmCallShellAvatar");
    if (avatar) avatar.hidden = false;
    var pip = $("hmCallShellPip");
    if (pip) pip.hidden = true;

    // Background teardown + durable history (must not gate shell hide).
    var bgSnapshot = snapshot;
    var bgSessionId = closingSessionId;
    var bgConv = closingConversationId;
    var bgMod = closingModality;
    Promise.resolve()
      .then(function () {
        return stopCallLocalMedia({ onlySessionId: bgSessionId });
      })
      .then(function () {
        if (!bgSnapshot) return null;
        // MUST pass snapshot: stopCallLocalMedia already nulls callActive.
        // Write media_live_at before the terminal row so duration_sec is not stuck at 0.
        var prelude = bgSnapshot.mediaLive
          ? touchCallSessionServer("media_live", 0, bgSnapshot)
          : Promise.resolve(null);
        return Promise.resolve(prelude).then(function () {
          return touchCallSessionServer(
            bgSnapshot.status || "ended",
            bgSnapshot.durationSec || 0,
            bgSnapshot
          );
        })
          .catch(function () {
            return null;
          })
          .then(function () {
            try {
              var clientP = getClient();
              return Promise.resolve(clientP).then(function (client) {
                if (!client) return postCallHistoryCard(bgSnapshot);
                return client.auth.getSession().then(function (sess) {
                  var token =
                    sess &&
                    sess.data &&
                    sess.data.session &&
                    sess.data.session.access_token;
                  if (token) {
                    fetch("/api/messenger-calls", {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer " + token
                      },
                      body: JSON.stringify({
                        action: "messenger_calls_session_end",
                        call_id: bgSnapshot.sessionId,
                        conversation_id: bgSnapshot.conversationId,
                        peer_id: bgSnapshot.peerId,
                        duration_sec: bgSnapshot.durationSec,
                        status: bgSnapshot.status,
                        modality: bgSnapshot.modality,
                        media_live: bgSnapshot.mediaLive
                      })
                    }).catch(function () {});
                  }
                  return postCallHistoryCard(bgSnapshot);
                });
              });
            } catch (_api) {
              return postCallHistoryCard(bgSnapshot);
            }
          });
      })
      .then(function () {
        if (!bgSnapshot) return null;
        return dispatchCallPushClear({
          conversationId: bgSnapshot.conversationId || bgConv,
          callId: bgSnapshot.sessionId || bgSessionId,
          modality: bgSnapshot.modality || bgMod,
          event: bgSnapshot.status === "ended" ? "ended" : "cancelled"
        });
      })
      .catch(function (err) {
        hmCallTrace("close_shell_bg_fail", {
          message: (err && err.message) || "bg_fail"
        });
      })
      .then(function () {
        if (String(closeShellInFlight) === String(bgSessionId || "idle")) {
          closeShellInFlight = null;
        }
      });
  }

  function toggleCallTrack(kind) {
    if (global.HAVKAR_MESSENGER_CALLS) {
      if (kind === "video") {
        var camOff = global.HAVKAR_MESSENGER_CALLS.toggleCamera();
        var bc = $("hmCallCam");
        if (bc) bc.classList.toggle("off", !!camOff);
        return;
      }
      var muted = global.HAVKAR_MESSENGER_CALLS.toggleMute();
      var bm = $("hmCallMute");
      if (bm) bm.classList.toggle("off", !!muted);
      return;
    }
    if (!callLocalStream) return;
    var tracks =
      kind === "video"
        ? callLocalStream.getVideoTracks()
        : callLocalStream.getAudioTracks();
    tracks.forEach(function (t) {
      t.enabled = !t.enabled;
    });
  }

  async function refreshNotifications() {
    var list = $("hmNotificationsList");
    var empty = $("hmNotificationsEmpty");
    if (!list) return;
    var notifPack = HM_I18N[currentUiLang()] || HM_I18N.en || HM_I18N.fa;
    list.innerHTML = '<div class="hm-loading"><i class="fas fa-circle-notch fa-spin"></i> ' + escapeHtml(notifPack.notifLoading || "Loading notifications…") + "</div>";
    var user = await currentUser();
    if (!user) {
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent = notifPack.notifNeedLogin || "Sign in to see notifications";
      }
      return;
    }
    try {
      var client = await getClient();
      var q = await client
        .from("notifications")
        .select("id,type,title,message,is_read,action_url,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(40);
      var rows = (!q.error && q.data) || [];
      if (!rows.length) {
        list.innerHTML = "";
        if (empty) {
          empty.hidden = false;
          empty.querySelector("p").textContent = notifPack.notifEmpty || "No notifications";
        }
        return;
      }
      if (empty) empty.hidden = true;
      list.innerHTML = rows
        .map(function (n) {
          if (/call|missed_call/i.test(n.type || "")) return "";
          var icon = "fa-bell";
          if (/chat|message/i.test(n.type || "")) icon = "fa-comments";
          else if (/group/i.test(n.type || "")) icon = "fa-users";
          else if (/market|listing|job|service|booking/i.test(n.type || "")) icon = "fa-store";
          var when = "";
          try {
            var d = n.created_at ? new Date(n.created_at) : null;
            if (d && !isNaN(d.getTime())) {
              var loc =
                (typeof global.hmDateLocale === "function" && global.hmDateLocale()) ||
                undefined;
              when = d.toLocaleString(loc, {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit"
              });
            }
          } catch (_dt) {
            when = "";
          }
          var title = localizeNotificationTitle(n.title || n.type || "", n.type || "");
          var body = localizeNotificationBody(n.message || "", n.type || "", n.title || "");
          return (
            '<button type="button" class="hm-notif-row' +
            (n.is_read ? " is-read" : " is-unread") +
            '" data-action-url="' +
            escapeHtml(n.action_url || "") +
            '" data-notif-id="' +
            escapeHtml(String(n.id || "")) +
            '"><i class="fas ' +
            icon +
            '"></i><div class="hm-notif-copy"><strong class="hm-notif-title">' +
            escapeHtml(title) +
            '</strong><span class="hm-notif-body">' +
            escapeHtml(body) +
            '</span><span class="hm-notif-time">' +
            escapeHtml(when) +
            "</span></div></button>"
          );
        })
        .join("");
    } catch (_e) {
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent = notifPack.notifReadFail || "Could not read notifications";
      }
    }
  }

  function sessionLabelPack() {
    var pack = HM_I18N[currentUiLang()] || HM_I18N.en || HM_I18N.fa;
    return pack;
  }

  function currentNotifLang() {
    try {
      if (typeof global.hmUiLang === "function") return global.hmUiLang();
    } catch (_e) {}
    var raw = "";
    try {
      raw = String(localStorage.getItem("havkar_language") || "fa").toLowerCase();
    } catch (_e2) {
      raw = "fa";
    }
    if (raw.indexOf("it") === 0) return "it";
    if (raw.indexOf("hi") === 0) return "hi";
    if (raw.indexOf("en") === 0) return "en";
    if (raw.indexOf("ckb") === 0) return "ckb";
    if (raw.indexOf("kmr") === 0 || raw.indexOf("ku") === 0) return "kmr";
    if (raw.indexOf("fa") === 0 || raw.indexOf("per") === 0) return "fa";
    return raw.slice(0, 2) || "fa";
  }

  var NOTIF_TITLE_I18N = {
    fa: {
      newMessage: "پیام جدید",
      serviceBooking: "رزرو خدمت",
      jobApplication: "به‌روزرسانی درخواست کار",
      newJobApplication: "درخواست کار جدید",
      welcome: "به HAVKAR خوش آمدید!",
      notification: "اعلان",
      group: "اعلان گروه",
      market: "اعلان بازار"
    },
    ckb: {
      newMessage: "پەیامی نوێ",
      serviceBooking: "حیجزکردنی خزمەت",
      jobApplication: "نوێکردنەوەی داواکاری کار",
      newJobApplication: "داواکاری کاری نوێ",
      welcome: "بەخێربێیت بۆ HAVKAR!",
      notification: "ئاگاداری",
      group: "ئاگاداری گرووپ",
      market: "ئاگاداری بازاڕ"
    },
    kmr: {
      newMessage: "Peyama nû",
      serviceBooking: "Rezervasyona xizmetê",
      jobApplication: "Nûvekirina serlêdana kar",
      newJobApplication: "Serlêdana karekî nû",
      welcome: "Bi xêr hatî HAVKAR!",
      notification: "Agahdarî",
      group: "Agahdariya komê",
      market: "Agahdariya bazarê"
    },
    it: {
      newMessage: "Nuovo messaggio",
      serviceBooking: "Prenotazione servizio",
      jobApplication: "Aggiornamento candidatura",
      newJobApplication: "Nuova candidatura",
      welcome: "Benvenuto su HAVKAR!",
      notification: "Notifica",
      group: "Notifica di gruppo",
      market: "Notifica mercato"
    },
    hi: {
      newMessage: "नया संदेश",
      serviceBooking: "सेवा बुकिंग",
      jobApplication: "आवेदन अपडेट",
      newJobApplication: "नया नौकरी आवेदन",
      welcome: "HAVKAR में आपका स्वागत है!",
      notification: "सूचना",
      group: "समूह सूचना",
      market: "बाज़ार सूचना"
    },
    en: {
      newMessage: "New message",
      serviceBooking: "Service booking",
      jobApplication: "Application update",
      newJobApplication: "New job application",
      welcome: "Welcome to HAVKAR!",
      notification: "Notification",
      group: "Group notification",
      market: "Market notification"
    }
  };

  function localizeNotificationTitle(title, type) {
    var pack = NOTIF_TITLE_I18N[currentNotifLang()] || NOTIF_TITLE_I18N.en;
    var raw = String(title || "").trim();
    var kind = String(type || "");
    if (
      /^new message$/i.test(raw) ||
      raw === "پیام جدید" ||
      raw === "اعلان پیام جدید" ||
      /chat|message/i.test(kind)
    ) {
      if (!raw || /^new message$/i.test(raw) || raw === "پیام جدید" || raw === "اعلان پیام جدید" || raw === "message" || raw === "chat") {
        return pack.newMessage;
      }
    }
    if (
      /service booking/i.test(raw) ||
      raw === "رزرو خدمت" ||
      /service.?book/i.test(kind)
    ) {
      return pack.serviceBooking || NOTIF_TITLE_I18N.en.serviceBooking;
    }
    if (/^application update$/i.test(raw) || raw === "به‌روزرسانی درخواست کار") {
      return pack.jobApplication || NOTIF_TITLE_I18N.en.jobApplication;
    }
    if (/^new job application$/i.test(raw) || raw === "درخواست کار جدید") {
      return pack.newJobApplication || NOTIF_TITLE_I18N.en.newJobApplication;
    }
    if (/^welcome to havkar!?$/i.test(raw) || /خوش آمدید/.test(raw)) {
      return pack.welcome || NOTIF_TITLE_I18N.en.welcome;
    }
    if (/group/i.test(kind) && (!raw || /^group/i.test(raw))) return pack.group;
    if (/market|listing|job|booking/i.test(kind) && /service booking/i.test(raw)) {
      return pack.serviceBooking;
    }
    if (!raw) return pack.notification;
    return raw;
  }

  var NOTIF_BODY_I18N = {
    fa: {
      bookingNow: "رزرو {n} اکنون {status} است.",
      jobApplied: "یک نامزد برای کار {n} درخواست داد.",
      jobAppNow: "درخواست شما برای کار {n} اکنون {status} است.",
      welcomeBody: "سامانه اعلان شما با موفقیت کار می‌کند.",
      newHavkar: "پیام جدید هاوکار",
      fixtureUnread: "متن آزمایشی پیگیری خوانده‌نشده",
      fixtureRead: "متن آزمایشی پیگیری خوانده‌شده",
      statuses: {
        accepted: "پذیرفته‌شده",
        pending: "در انتظار",
        cancelled: "لغوشده",
        completed: "تکمیل‌شده",
        completion_requested: "درخواست تکمیل",
        interview: "مصاحبه",
        shortlisted: "فهرست کوتاه",
        under_review: "در حال بررسی",
        rejected: "ردشده"
      }
    },
    en: {
      bookingNow: "Booking {n} is now {status}.",
      jobApplied: "A candidate applied to job {n}.",
      jobAppNow: "Your application for job {n} is now {status}.",
      welcomeBody: "Your notification system is working successfully.",
      newHavkar: "New HAVKAR message",
      fixtureUnread: "Follow-up fixture unread body",
      fixtureRead: "Follow-up fixture read body",
      statuses: {
        accepted: "accepted",
        pending: "pending",
        cancelled: "cancelled",
        completed: "completed",
        completion_requested: "completion requested",
        interview: "interview",
        shortlisted: "shortlisted",
        under_review: "under review",
        rejected: "rejected"
      }
    },
    it: {
      bookingNow: "La prenotazione {n} è ora {status}.",
      jobApplied: "Un candidato si è iscritto al lavoro {n}.",
      jobAppNow: "La tua candidatura per il lavoro {n} è ora {status}.",
      welcomeBody: "Il sistema di notifiche funziona correttamente.",
      newHavkar: "Nuovo messaggio HAVKAR",
      fixtureUnread: "Testo di prova di follow-up non letto",
      fixtureRead: "Testo di prova di follow-up letto",
      statuses: {
        accepted: "accettata",
        pending: "in attesa",
        cancelled: "annullata",
        completed: "completata",
        completion_requested: "completamento richiesto",
        interview: "colloquio",
        shortlisted: "in lista",
        under_review: "in revisione",
        rejected: "rifiutata"
      }
    },
    hi: {
      bookingNow: "बुकिंग {n} अब {status} है।",
      jobApplied: "एक उम्मीदवार ने नौकरी {n} के लिए आवेदन किया।",
      jobAppNow: "नौकरी {n} के लिए आपका आवेदन अब {status} है।",
      welcomeBody: "आपकी सूचना प्रणाली सफलतापूर्वक काम कर रही है।",
      newHavkar: "नया HAVKAR संदेश",
      fixtureUnread: "अपठित फ़ॉलो-अप परीक्षण पाठ",
      fixtureRead: "पढ़ा गया फ़ॉलो-अप परीक्षण पाठ",
      statuses: {
        accepted: "स्वीकृत",
        pending: "लंबित",
        cancelled: "रद्द",
        completed: "पूर्ण",
        completion_requested: "पूर्णता का अनुरोध",
        interview: "साक्षात्कार",
        shortlisted: "शॉर्टलिस्ट",
        under_review: "समीक्षा में",
        rejected: "अस्वीकृत"
      }
    },
    ckb: {
      bookingNow: "حیجز {n} ئێستا {status} ـە.",
      jobApplied: "کاندیدێک بۆ کار {n} داوای کرد.",
      jobAppNow: "داواکاری تۆ بۆ کار {n} ئێستا {status} ـە.",
      welcomeBody: "سیستەمی ئاگادارییەکەت بە سەرکەوتوویی کار دەکات.",
      newHavkar: "پەیامی نوێی HAVKAR",
      fixtureUnread: "دەقی تاقیکردنەوەی نەخوێندراو",
      fixtureRead: "دەقی تاقیکردنەوەی خوێندراو",
      statuses: {
        accepted: "پەسەندکراو",
        pending: "چاوەڕوان",
        cancelled: "هەڵوەشاوە",
        completed: "تەواو",
        completion_requested: "داوای تەواوکردن",
        interview: "چاوپێکەوتن",
        shortlisted: "لیستی کورت",
        under_review: "لە پێداچوونەوەدا",
        rejected: "ڕەتکراوە"
      }
    },
    kmr: {
      bookingNow: "Rezervasyona {n} niha {status} e.",
      jobApplied: "Berendamekî ji bo karê {n} serlêdan kir.",
      jobAppNow: "Serlêdana te ji bo karê {n} niha {status} e.",
      welcomeBody: "Pergala agahdariyê bi serkeftî dixebite.",
      newHavkar: "Peyama nû ya HAVKAR",
      fixtureUnread: "Nivîsa ceribandinê ya nexwendî",
      fixtureRead: "Nivîsa ceribandinê ya xwendî",
      statuses: {
        accepted: "qebûlkirî",
        pending: "li bendê",
        cancelled: "betal",
        completed: "qediyayî",
        completion_requested: "qedandin hate xwestin",
        interview: "hevpeyvîn",
        shortlisted: "lîsteya kurt",
        under_review: "di nirxandinê de",
        rejected: "hat redkirin"
      }
    }
  };

  function localizeNotificationBody(message, type, title) {
    var pack = NOTIF_BODY_I18N[currentNotifLang()] || NOTIF_BODY_I18N.en;
    var raw = String(message || "").trim();
    var statusLabel = function (code) {
      var key = String(code || "").toLowerCase();
      return (pack.statuses && pack.statuses[key]) || key;
    };
    var booking = raw.match(/^Booking\s+(\d+)\s+is now\s+([a-z_]+)\.?$/i);
    if (booking) {
      return pack.bookingNow.replace("{n}", booking[1]).replace("{status}", statusLabel(booking[2]));
    }
    var applied = raw.match(/^A candidate applied to job\s+(\d+)\.?$/i);
    if (applied) return pack.jobApplied.replace("{n}", applied[1]);
    var appNow = raw.match(/^Your application for job\s+(\d+)\s+is now\s+([a-z_]+)\.?$/i);
    if (appNow) {
      return pack.jobAppNow.replace("{n}", appNow[1]).replace("{status}", statusLabel(appNow[2]));
    }
    if (/^Your notification system is working successfully\.?$/i.test(raw)) return pack.welcomeBody;
    if (/^New HAVKAR message$/i.test(raw)) return pack.newHavkar;
    if (/^Follow-up fixture unread body$/i.test(raw)) {
      return pack.fixtureUnread || NOTIF_BODY_I18N.en.fixtureUnread;
    }
    if (/^Follow-up fixture read body$/i.test(raw)) {
      return pack.fixtureRead || NOTIF_BODY_I18N.en.fixtureRead;
    }
    if (!raw && /service/i.test(String(type || "") + String(title || ""))) {
      return pack.bookingNow.replace("{n}", "").replace("{status}", statusLabel("pending"));
    }
    return raw;
  }

  function sessionKindOf(row) {
    var kind = String((row && row.session_kind) || "");
    var ua = String((row && row.user_agent) || "").trim();
    if (
      kind === "automated" ||
      /^(node|curl|python|Go-http-client)/i.test(ua) ||
      /(curl|python-requests|python-urllib|httpx|aiohttp|node-fetch|undici|okhttp|HeadlessChrome|Playwright)/i.test(ua)
    ) {
      return "automated";
    }
    if (kind === "unknown" || !ua) return "unknown";
    return "browser";
  }

  function summarizeUserAgent(ua) {
    var s = String(ua || "").trim();
    if (!s) return "—";
    if (/Edg\//i.test(s)) return "Edge";
    if (/Chrome\//i.test(s) && !/Edg\//i.test(s)) return "Chrome";
    if (/Firefox\//i.test(s)) return "Firefox";
    if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) return "Safari";
    if (/Android/i.test(s)) return "Android";
    if (/iPhone|iPad/i.test(s)) return "iOS";
    return s.slice(0, 48);
  }

  async function refreshSessionsDevices() {
    var host = $("hmSessionsList");
    var revokeBtn = $("hmRevokeOtherSessions");
    var pack = sessionLabelPack();
    if (!host) return;
    host.innerHTML =
      '<div class="hm-loading" style="padding:8px">' +
      escapeHtml(pack.sessionsHint || "…") +
      "</div>";
    try {
      var client = await getClient();
      if (!client) {
        host.innerHTML =
          "<p class='hint' style='margin:0'>" +
          escapeHtml(pack.sessionsEmpty || "—") +
          "</p>";
        return;
      }
      var out = await client.rpc("havkar_list_my_auth_sessions");
      if (out.error) throw out.error;
      var rows = Array.isArray(out.data) ? out.data : [];
      if (!rows.length) {
        host.innerHTML =
          "<p class='hint' style='margin:0'>" +
          escapeHtml(pack.sessionsEmpty || "—") +
          "</p>";
        return;
      }
      function sessionRowHtml(r) {
          var whenRaw = r.last_active_at || r.refreshed_at || r.updated_at || r.created_at || "";
          var when = "";
          try {
            var dt = whenRaw ? new Date(whenRaw) : null;
            if (dt && !isNaN(dt.getTime())) {
              when = dt.toLocaleString(
                (typeof global.hmDateLocale === "function" && global.hmDateLocale()) ||
                  undefined,
                {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit"
                }
              );
            }
          } catch (_w) {
            when = "";
          }
          var title = summarizeUserAgent(r.user_agent);
          var kind = sessionKindOf(r);
          var kindLabel =
            kind === "automated"
              ? pack.sessionsAutomated || "Automated / test session"
              : kind === "unknown"
                ? pack.sessionsUnknown || "Unknown client"
                : pack.sessionsBrowser || "Browser / device";
          var meta =
            kindLabel +
            (r.is_current ? " · " + (pack.sessionsCurrent || "Current") : "") +
            (when ? " · " + when : "");
          var revoke =
            r.is_current
              ? ""
              : '<button type="button" class="hm-lang-btn" data-hm-revoke-session="' +
                escapeHtml(String(r.id)) +
                '" data-hm-session-kind="' +
                escapeHtml(kind) +
                '">' +
                escapeHtml(pack.sessionsRevoke || "Revoke") +
                "</button>";
          return (
            '<div class="hm-person-row" style="cursor:default;align-items:flex-start" data-session-id="' +
            escapeHtml(String(r.id)) +
            '" data-session-kind="' +
            escapeHtml(kind) +
            '"><span class="hm-avatar"><i class="fas fa-mobile-screen"></i></span><span class="hm-person-meta"><strong>' +
            escapeHtml(title) +
            "</strong><span>" +
            escapeHtml(meta) +
            "</span></span>" +
            revoke +
            "</div>"
          );
      }
      var realRows = rows.filter(function (r) { return sessionKindOf(r) !== "automated"; });
      realRows.sort(function (a, b) {
        return (b && b.is_current ? 1 : 0) - (a && a.is_current ? 1 : 0);
      });
      var showTestSessions = false;
      try {
        showTestSessions =
          localStorage.getItem("havkar_hm_admin") === "1" ||
          /(?:\?|&)hm_admin=1(?:&|$)/.test(String(location.search || ""));
      } catch (_adm) {}
      var testRows = showTestSessions
        ? rows.filter(function (r) { return sessionKindOf(r) === "automated"; })
        : [];
      var realPreview = realRows.slice(0, 4);
      var realRest = realRows.slice(4);
      var testPreview = testRows.slice(0, 6);
      host.innerHTML =
        '<h3 class="hm-session-group" data-hm-session-group="real">' +
        escapeHtml(pack.sessionsReal || "Real sessions") +
        "</h3>" +
        (realPreview.length ? realPreview.map(sessionRowHtml).join("") : "<p class='hint'>" + escapeHtml(pack.sessionsEmpty || "—") + "</p>") +
        (realRest.length
          ? '<details class="hm-session-more-wrap"><summary class="hm-session-group">' +
            escapeHtml(pack.sessionsMore || "More sessions") +
            " · " +
            String(realRest.length) +
            "</summary>" +
            realRest.map(sessionRowHtml).join("") +
            "</details>"
          : "") +
        (showTestSessions
          ? '<details class="hm-session-test-wrap"' +
            (testRows.length && !realRows.length ? " open" : "") +
            ">" +
            '<summary class="hm-session-group" data-hm-session-group="test">' +
            escapeHtml(pack.sessionsTest || "Test sessions") +
            " · " +
            String(testRows.length) +
            "</summary>" +
            (testPreview.length
              ? testPreview.map(sessionRowHtml).join("")
              : "<p class='hint'>" + escapeHtml(pack.sessionsEmpty || "—") + "</p>") +
            (testRows.length > testPreview.length
              ? "<p class='hint'>" +
                escapeHtml(String(testRows.length - testPreview.length)) +
                " " +
                escapeHtml(pack.sessionsTest || "Test sessions") +
                "</p>"
              : "") +
            "</details>"
          : "");
      host.querySelectorAll("[data-hm-revoke-session]").forEach(function (btn) {
        btn.addEventListener("click", async function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          var sid = btn.getAttribute("data-hm-revoke-session");
          if (!sid) return;
          /* Individual revoke stays available, but this test pass never clicks real sessions. */
          try {
            var rev = await client.rpc("havkar_revoke_my_auth_session", {
              p_session_id: sid
            });
            if (rev.error) throw rev.error;
            if (rev.data && rev.data.ok === false) {
              throw new Error(rev.data.error || "revoke_failed");
            }
            if (typeof showToast === "function") {
              showToast(pack.sessionsRevoked || "Revoked", "success");
            }
            refreshSessionsDevices();
          } catch (err) {
            if (typeof showToast === "function") {
              showToast((err && err.message) || "error", "error");
            }
          }
        });
      });
    } catch (_e) {
      host.innerHTML =
        "<p class='hint' style='margin:0'>" +
        escapeHtml((_e && _e.message) || pack.sessionsEmpty || "—") +
        "</p>";
    }
    if (revokeBtn && !revokeBtn.dataset.hmBound) {
      revokeBtn.dataset.hmBound = "1";
      revokeBtn.addEventListener("click", async function () {
        var p = sessionLabelPack();
        if (!window.confirm(p.sessionsRevokeOthers || "Sign out others?")) return;
        try {
          var client2 = await getClient();
          var listed = await client2.rpc("havkar_list_my_auth_sessions");
          if (listed.error) throw listed.error;
          var others = Array.isArray(listed.data) ? listed.data : [];
          for (var si = 0; si < others.length; si += 1) {
            var row = others[si];
            if (!row || row.is_current) continue;
            if (sessionKindOf(row) !== "automated") continue;
            var revOne = await client2.rpc("havkar_revoke_my_auth_session", {
              p_session_id: row.id
            });
            if (revOne.error) throw revOne.error;
          }
          if (typeof showToast === "function") {
            showToast(p.sessionsRevoked || "Revoked", "success");
          }
          refreshSessionsDevices();
        } catch (err) {
          if (typeof showToast === "function") {
            showToast((err && err.message) || "error", "error");
          }
        }
      });
    }
  }

  async function refreshPrivacy() {
    var s = await loadPrivacyPrefsFromServer();
    var map = {
      hmPrivLastSeen: s.privLastSeen !== false,
      hmPrivPhoto: s.privPhoto !== false,
      hmPrivReadReceipts: s.privReadReceipts !== false,
      hmPrivAutodl: s.privAutodl !== false
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) el.checked = map[id];
    });
    refreshSessionsDevices();
    var list = $("hmBlockedList");
    var empty = $("hmBlockedEmpty");
    if (!list) return;
    list.innerHTML = '<div class="hm-loading">بارگذاری مسدودها…</div>';
    var user = await currentUser();
    if (!user) {
      list.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.querySelector("p").textContent = "برای دیدن لیست مسدود وارد شوید";
      }
      return;
    }
    try {
      var client = await getClient();
      var q = await client
        .from("user_blocks")
        .select("blocked_id,created_at")
        .eq("blocker_id", user.id)
        .limit(50);
      var rows = (!q.error && q.data) || [];
      if (!rows.length) {
        list.innerHTML = "";
        if (empty) empty.hidden = false;
        return;
      }
      if (empty) empty.hidden = true;
      list.innerHTML = rows
        .map(function (r) {
          return (
            '<div class="hm-person-row" style="cursor:default" data-blocked-id="' +
            escapeHtml(String(r.blocked_id)) +
            '"><span class="hm-avatar">B</span><span class="hm-person-meta"><strong>' +
            escapeHtml(String(r.blocked_id).slice(0, 8)) +
            "…</strong><span>مسدود · " +
            escapeHtml(r.created_at || "") +
            '</span></span><button type="button" class="hm-unblock-btn" data-hm-unblock="' +
            escapeHtml(String(r.blocked_id)) +
            '">رفع انسداد</button></div>'
          );
        })
        .join("");
      list.querySelectorAll("[data-hm-unblock]").forEach(function (btn) {
        btn.addEventListener("click", async function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          var blockedId = btn.getAttribute("data-hm-unblock");
          if (!blockedId) return;
          try {
            var del = await client
              .from("user_blocks")
              .delete()
              .eq("blocker_id", user.id)
              .eq("blocked_id", blockedId);
            if (del.error) throw del.error;
            if (typeof showToast === "function") showToast("رفع انسداد شد", "success");
            refreshPrivacy();
          } catch (err) {
            if (typeof showToast === "function") {
              showToast((err && err.message) || "رفع انسداد نشد", "error");
            }
          }
        });
      });
    } catch (_e) {
      list.innerHTML = "";
      if (empty) empty.hidden = false;
    }
  }

  function openAttachSheet() {
    var sheet = $("hmAttachSheet");
    if (sheet) sheet.hidden = false;
  }

  function closeAttachSheet() {
    var sheet = $("hmAttachSheet");
    if (sheet) sheet.hidden = true;
  }

  function openVoiceRecorder() {
    var ov = $("hmVoiceRecorder");
    if (!ov) return;
    ov.hidden = false;
    ov.setAttribute("data-recording", "0");
    var t = $("hmVoiceTimer");
    if (t) t.textContent = "0:00";
  }

  function closeVoiceRecorder() {
    var ov = $("hmVoiceRecorder");
    if (ov) ov.hidden = true;
    stopVoiceCapture();
  }

  var mediaRecorder = null;
  var mediaChunks = [];
  var mediaStream = null;
  var voiceTimer = null;
  var voiceSeconds = 0;

  function stopVoiceCapture() {
    try {
      if (voiceTimer) clearInterval(voiceTimer);
      voiceTimer = null;
      if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
      if (mediaStream) mediaStream.getTracks().forEach(function (t) { t.stop(); });
    } catch (_e) {}
    try {
      if (global.HAVKAR_MESSENGER_MESSAGING && HAVKAR_MESSENGER_MESSAGING.stopLiveWaveform) {
        HAVKAR_MESSENGER_MESSAGING.stopLiveWaveform();
      }
    } catch (_w) {}
      try {
        var stOff = global.state;
        if (stOff && stOff.realtimeChannel && stOff.currentUser) {
          stOff.realtimeChannel.send({
            type: "broadcast",
            event: "typing",
            payload: {
              user_id: String(stOff.currentUser.id),
              typing: false,
              recording: false
            }
          });
        }
      } catch (_recOff) {}
    mediaRecorder = null;
    mediaStream = null;
    mediaChunks = [];
  }

  async function startVoiceCapture() {
    stopVoiceCapture();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (typeof showToast === "function") showToast("ضبط صدا در این مرورگر پشتیبانی نمی‌شود", "error");
      return;
    }
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaChunks = [];
      mediaRecorder = new MediaRecorder(mediaStream);
      mediaRecorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) mediaChunks.push(ev.data);
      };
      mediaRecorder.onstop = async function () {
        if (!mediaChunks.length) return;
        var blob = new Blob(mediaChunks, { type: mediaRecorder.mimeType || "audio/webm" });
        var file = new File([blob], "voice-" + Date.now() + ".webm", { type: blob.type });
        var input = $("attachAudioInput");
        if (input && typeof DataTransfer !== "undefined") {
          try {
            var dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            input.dispatchEvent(new Event("change", { bubbles: true }));
          } catch (_e) {
            if (typeof showToast === "function") {
              showToast("فایل صوتی آماده شد ولی اتصال خودکار آپلود ممکن نشد — از منوی پیوست Voice استفاده کنید", "info");
            }
          }
        }
        closeVoiceRecorder();
      };
      mediaRecorder.start();
      voiceSeconds = 0;
      var ov = $("hmVoiceRecorder");
      if (ov) ov.setAttribute("data-recording", "1");
      try {
        if (global.HAVKAR_MESSENGER_MESSAGING && HAVKAR_MESSENGER_MESSAGING.startLiveWaveform) {
          HAVKAR_MESSENGER_MESSAGING.startLiveWaveform(mediaStream);
        } else if (typeof startLiveWaveform === "function") {
          startLiveWaveform(mediaStream);
        }
      } catch (_wave) {}
      try {
        var stRec = global.state;
        if (stRec && stRec.realtimeChannel && stRec.currentUser) {
          stRec.realtimeChannel.send({
            type: "broadcast",
            event: "typing",
            payload: {
              user_id: String(stRec.currentUser.id),
              typing: false,
              recording: true
            }
          });
        }
      } catch (_rec) {}
      voiceTimer = setInterval(function () {
        voiceSeconds += 1;
        var m = Math.floor(voiceSeconds / 60);
        var s = voiceSeconds % 60;
        var t = $("hmVoiceTimer");
        if (t) t.textContent = m + ":" + String(s).padStart(2, "0");
      }, 1000);
    } catch (_e2) {
      if (typeof showToast === "function") showToast("دسترسی میکروفون رد شد", "error");
    }
  }

  function bind() {
    try {
      window.addEventListener("pagehide", function () {
        if (visiblePanelIdNow() === "hmSettingsScreen") saveSettingsScroll();
      });
    } catch (_ph) {}
    document.body.addEventListener("click", function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest("[data-hm-nav]") : null;
      if (t) {
        var tab = t.getAttribute("data-hm-nav");
        if (tab === "chats") goChats({ inbox: "personal" });
        else if (tab === "market") goMarket();
        else if (tab === "calls") goChats({ inbox: "personal" });
        else if (tab === "contacts") showPanel("hmContactsScreen", "hmNavContacts");
        else if (tab === "channels") showPanel("hmChannelsScreen", "hmNavChannels");
        else if (tab === "communities") showPanel("hmCommunitiesScreen", "hmNavCommunities");
        else if (tab === "settings") showPanel("hmSettingsScreen", "hmNavSettings");
        else if (tab === "notifications") showPanel("hmNotificationsScreen", "hmNavSettings");
        else if (tab === "privacy") showPanel("hmPrivacyScreen", "hmNavSettings");
        return;
      }

      if (ev.target.closest && ev.target.closest("#hmLogoutBtn")) {
        (async function () {
          var host = String(location.hostname || "").toLowerCase();
          var production =
            host === "havkar.online" ||
            host === "www.havkar.online" ||
            host === "havkar-app.vercel.app";
          var stagingExplicit =
            /(?:^|[?&])havkar_db=staging(?:&|$)/.test(String(location.search || ""));
          var next;
          var login;
          if (production && !stagingExplicit) {
            next = "/chat.html";
            login =
              "https://havkar.online/login.html?next=" + encodeURIComponent(next);
            try {
              sessionStorage.removeItem("havkar_db");
              localStorage.removeItem("havkar_db");
            } catch (_db) {}
          } else if (production && stagingExplicit) {
            next = "/chat.html?havkar_db=staging";
            login =
              "https://havkar.online/login.html?havkar_db=staging&next=" +
              encodeURIComponent(next);
          } else {
            next = "/chat.html?havkar_db=staging";
            login =
              location.origin +
              "/login.html?havkar_db=staging&next=" +
              encodeURIComponent(next);
          }
          try {
            var client = await getClient();
            try {
              var session =
                client && client.auth ? await client.auth.getSession() : null;
              var access =
                session &&
                session.data &&
                session.data.session &&
                session.data.session.access_token;
              if (access) {
                await fetch("/api/chat-notify?action=unregister_all", {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + access
                  },
                  body: JSON.stringify({ action: "unregister_all" })
                });
              }
            } catch (_unreg) {}
            if (client && client.auth && client.auth.signOut) {
              await Promise.race([
                client.auth.signOut(),
                new Promise(function (resolve) {
                  setTimeout(resolve, 2500);
                })
              ]);
            }
          } catch (_e) {}
          try {
            if (global.HAVKAR_MESSENGER_AUTH) HAVKAR_MESSENGER_AUTH.clearReturn();
          } catch (_e2) {}
          try {
            Object.keys(localStorage)
              .filter(function (k) {
                return /^sb-.*-auth-token/i.test(k);
              })
              .forEach(function (k) {
                localStorage.removeItem(k);
              });
          } catch (_e3) {}
          location.assign(login);
        })();
        return;
      }
      var community = ev.target.closest && ev.target.closest("[data-hm-community]");
      if (community) {
        var kind = community.getAttribute("data-hm-community") || "work";
        if (typeof showToast === "function") {
          showToast("اجتماع «" + kind + "» · فیلتر گروه‌ها", "info");
        }
        goChats({ inbox: "personal" });
        var groupsFilter =
          document.querySelector('#hmFilterTabs [data-hm-filter="groups"]') ||
          document.querySelector('[data-hm-filter="groups"]') ||
          document.querySelector('[data-filter="groups"], [data-list-filter="groups"]');
        if (groupsFilter) groupsFilter.click();
        return;
      }

      if (ev.target.closest && ev.target.closest("#hmFabNewChat")) {
        if (typeof openNewConversationModal === "function") openNewConversationModal();
        else if ($("newConversationButton")) $("newConversationButton").click();
        else showPanel("hmContactsScreen", "hmNavContacts");
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmNotifRefresh")) {
        refreshNotifications();
        return;
      }
      var nrow = ev.target.closest && ev.target.closest(".hm-notif-row");
      if (nrow) {
        var url = nrow.getAttribute("data-action-url");
        if (url) location.href = url;
        return;
      }

      if (ev.target.closest && ev.target.closest("#hmContactsSearchBtn")) {
        refreshContacts();
        return;
      }
      var cAct =
        ev.target.closest && ev.target.closest("[data-contact-action][data-user-id]");
      var crow = ev.target.closest && ev.target.closest(".hm-person-row");
      if (cAct || (crow && crow.getAttribute("data-user-id"))) {
        var uid = (cAct || crow).getAttribute("data-user-id");
        var action =
          (cAct && cAct.getAttribute("data-contact-action")) || "message";
        var displayName =
          (crow && crow.getAttribute("data-display-name")) ||
          (cAct &&
            cAct.closest(".hm-person-row") &&
            cAct.closest(".hm-person-row").getAttribute("data-display-name")) ||
          "";
        (async function () {
          try {
            await openPersonalDmWithPeer(uid, { displayName: displayName });
          } catch (err) {
            if (typeof showToast === "function") {
              showToast((err && err.message) || "شروع گفت‌وگو ممکن نشد", "error");
            }
          }
        })();
        return;
      }

      if (ev.target.closest && ev.target.closest("#hmNewContactBtn")) {
        var search = $("hmContactsSearch");
        if (search) {
          search.focus();
          if (typeof showToast === "function") {
            showToast("نام عمومی کاربر HAVKAR را جست‌وجو کنید (ایمیل نشان داده نمی‌شود)", "info");
          }
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmInviteFriendsBtn")) {
        if (
          global.HAVKAR_MESSENGER_SOCIAL &&
          typeof global.HAVKAR_MESSENGER_SOCIAL.openAppInvite === "function"
        ) {
          global.HAVKAR_MESSENGER_SOCIAL.openAppInvite();
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmNewGroupBtn")) {
        if ($("actionGroup")) $("actionGroup").click();
        goChats();
        return;
      }

      var ch = ev.target.closest && ev.target.closest(".hm-channel-card");
      if (ch) {
        var cid = ch.getAttribute("data-channel-id");
        if (cid && cid !== "__official__" && typeof openConversation === "function") {
          openConversation(cid);
        } else if (typeof showToast === "function") {
          showToast("برای ساخت کانال واقعی از «کانال جدید» استفاده کنید", "info");
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCreateChannelBtn")) {
        createChannelFlow();
        return;
      }

      document.querySelectorAll(".hm-settings-toggle input").forEach(function () {});
      var toggle = ev.target.closest && ev.target.closest(".hm-settings-toggle input");
      if (toggle && toggle.id) {
        var s = readSettings();
        if (toggle.id === "hmSetMsgNotif") s.msgNotif = toggle.checked;
        if (toggle.id === "hmSetCallNotif") s.callNotif = toggle.checked;
        if (toggle.id === "hmSetGroupNotif") s.groupNotif = toggle.checked;
        if (toggle.id === "hmSetChannelNotif") s.channelNotif = toggle.checked;
        if (toggle.id === "hmSetPreview") s.preview = toggle.checked;
        if (toggle.id === "hmSetAppLock") s.appLock = toggle.checked;
        if (toggle.id === "hmSetVibrate") s.vibrate = toggle.checked;
        writeSettings(s);
        if (
          toggle.id === "hmSetMsgNotif" ||
          toggle.id === "hmSetCallNotif" ||
          toggle.id === "hmSetGroupNotif" ||
          toggle.id === "hmSetChannelNotif" ||
          toggle.id === "hmSetPreview"
        ) {
          syncNotifyPrefsToServer(s);
        }
        if (toggle.id === "hmSetMsgNotif" && toggle.checked && global.Notification) {
          Notification.requestPermission().catch(function () {});
        }
        return;
      }

      // CRITICAL: html/body also have data-hm-theme for CSS vars. Matching bare
      // [data-hm-theme] makes EVERY body click look like a theme toggle, early-return,
      // and kill voice-close / attach-dismiss / call-control delegation (Owner lock).
      var themeBtn =
        ev.target.closest &&
        ev.target.closest("button[data-hm-theme], #hmThemeDark, #hmThemeLight");
      if (
        themeBtn &&
        themeBtn !== document.body &&
        themeBtn !== document.documentElement &&
        themeBtn.tagName === "BUTTON"
      ) {
        applyHmTheme(themeBtn.getAttribute("data-hm-theme"));
        if (typeof showToast === "function") {
          var packT = HM_I18N[currentUiLang()] || HM_I18N.en;
          showToast(
            currentHmTheme() === "light" ? packT.themeLight : packT.themeDark,
            "success"
          );
        }
        return;
      }

      var langBtn =
        ev.target.closest &&
        ev.target.closest("button[data-hm-lang], #hmLangFa, #hmLangIt, #hmLangEn");
      if (langBtn && langBtn.tagName === "BUTTON") {
        var lang = String(langBtn.getAttribute("data-hm-lang") || "").toLowerCase();
        var allowedLang = {
          en: 1,
          it: 1,
          sv: 1,
          de: 1,
          fr: 1,
          es: 1,
          pt: 1,
          nl: 1,
          pl: 1,
          id: 1,
          ckb: 1,
          kmr: 1,
          tr: 1,
          ar: 1,
          fa: 1,
          ur: 1,
          hi: 1,
          ru: 1,
          zh: 1,
          ja: 1,
          ko: 1
        };
        if (allowedLang[lang]) {
          try {
            localStorage.setItem("havkar_language", lang);
            localStorage.setItem("selectedLanguage", lang);
            localStorage.setItem("language", lang);
            sessionStorage.setItem("havkar_language", lang);
          } catch (_e) {}
          document.documentElement.setAttribute("lang", lang);
          document.documentElement.setAttribute("dir", hmDirForLang(lang));
          try {
            if (document.body) {
              document.body.setAttribute(
                "dir",
                document.documentElement.getAttribute("dir") || "ltr"
              );
            }
          } catch (_bodyDir) {}
          syncLanguageButtons(lang);
          applyHmI18n(lang);
          if (typeof global.applyHmChatChromeI18n === "function") {
            try {
              global.applyHmChatChromeI18n();
            } catch (_chromeI18n) {}
          }
          try {
            applyCallShellI18n();
          } catch (_callI18n) {}
          if (typeof global.hmSyncTranslationTargetToUiLang === "function") {
            try {
              global.hmSyncTranslationTargetToUiLang(true);
            } catch (_syncT) {}
          }
          if (typeof global.updateTranslationUI === "function") {
            try {
              global.updateTranslationUI();
            } catch (_tu) {}
          }
          if (typeof global.hmEnsureIncomingTranslations === "function") {
            try {
              global.hmEnsureIncomingTranslations();
            } catch (_ens) {}
          }
          if (typeof global.applyTranslations === "function") {
            try {
              global.applyTranslations(lang);
            } catch (_i18n) {}
          } else if (global.HAVKAR_I18N && typeof global.HAVKAR_I18N.setLanguage === "function") {
            try {
              global.HAVKAR_I18N.setLanguage(lang);
            } catch (_i18n2) {}
          }
          if (typeof showToast === "function") {
            showToast(
              lang === "fa"
                ? "زبان: فارسی (RTL)"
                : lang === "it"
                  ? "Lingua: Italiano"
                  : "Language: English",
              "success"
            );
          }
        }
        return;
      }

      if (ev.target.closest && ev.target.closest("[data-open-call-shell]")) {
        var callBtn = ev.target.closest("[data-open-call-shell]");
        var mode = callBtn.getAttribute("data-open-call-shell");
        // Hub/orphan buttons without an open Personal chat must not open a broken shell.
        if (callBtn.getAttribute("data-call-requires-chat") === "1") {
          var stHub = global.state || {};
          var hasOpen =
            stHub.currentConversation ||
            stHub.currentConversationId ||
            (callBtn.dataset && callBtn.dataset.conversationId);
          if (!hasOpen) {
            if (typeof showToast === "function") {
              showToast(
                "برای تماس، یک گفت‌وگوی شخصی را باز کنید و از هدر چت تماس بگیرید.",
                "info"
              );
            }
            try {
              showPanel("messageList");
            } catch (_hubNav) {}
            return;
          }
        }
        var userForCall = global.state && global.state.currentUser;
        var resolved = resolveCallPeer(userForCall, {
          conversationId: callBtn.dataset && callBtn.dataset.conversationId,
          peerId: callBtn.dataset && callBtn.dataset.peerId
        });
        if (
          !resolved.convId ||
          (!resolved.peerId && !(resolved.conv && resolved.conv.is_group))
        ) {
          if (typeof showToast === "function") {
            showToast(
              "هدف تماس پیدا نشد — گفت‌وگوی شخصی را باز کنید.",
              "error"
            );
          }
          return;
        }
        openCallShell(mode, {
          conversationId: resolved.convId,
          peerId: resolved.peerId,
          conversation: resolved.conv
        });
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallShellEnd")) {
        closeCallShell();
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallRetryMedia")) {
        retryCallMediaAcquisition();
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmIncomingAccept")) {
        acceptIncomingCall();
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmIncomingReject")) {
        rejectIncomingCall();
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallMute")) {
        toggleCallTrack("audio");
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallCam")) {
        toggleCallTrack("video");
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallSwitch")) {
        if (global.HAVKAR_MESSENGER_CALLS && global.HAVKAR_MESSENGER_CALLS.switchCamera) {
          global.HAVKAR_MESSENGER_CALLS.switchCamera()
            .then(function (stream) {
              attachLocalPreview(stream, (callActive && callActive.modality) || "video");
              if (typeof showToast === "function") showToast("دوربین عوض شد", "success");
            })
            .catch(function (err) {
              if (typeof showToast === "function") {
                showToast((err && err.message) || "تعویض دوربین ممکن نشد", "info");
              }
            });
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallSpeaker")) {
        var bs = $("hmCallSpeaker");
        if (bs) bs.classList.toggle("off");
        callSpeakerOn = !(bs && bs.classList.contains("off"));
        if (callRemoteAudioEl) {
          callRemoteAudioEl.muted = !callSpeakerOn;
          if (callSpeakerOn) {
            callRemoteAudioEl.play().catch(function () {});
          }
        }
        var rv = $("hmCallRemoteVideo");
        if (rv && !rv.hidden) {
          rv.muted = !callSpeakerOn;
          if (callSpeakerOn) rv.play().catch(function () {});
        }
        // Prefer real audio-output sink cycling when the browser exposes devices.
        if (
          callSpeakerOn &&
          global.HAVKAR_MESSENGER_CALLS &&
          global.HAVKAR_MESSENGER_CALLS.listAudioOutputs &&
          global.HAVKAR_MESSENGER_CALLS.setAudioOutput
        ) {
          global.HAVKAR_MESSENGER_CALLS.listAudioOutputs()
            .then(function (outs) {
              if (!outs || !outs.length) return null;
              var ids = outs.map(function (d) {
                return d.deviceId;
              });
              var cur =
                (global.HAVKAR_MESSENGER_CALLS.getState &&
                  global.HAVKAR_MESSENGER_CALLS.getState().audioOutputId) ||
                "";
              var idx = ids.indexOf(cur);
              var next = ids[(idx + 1) % ids.length];
              var elOut = callRemoteAudioEl || $("hmCallRemoteVideo");
              return global.HAVKAR_MESSENGER_CALLS.setAudioOutput(next, elOut);
            })
            .then(function (res) {
              if (res && res.ok && typeof showToast === "function") {
                showToast(callT("audioOutputSwitched", "Audio output switched"), "info");
              } else if (typeof showToast === "function") {
                showToast(callSpeakerOn ? "بلندگو روشن" : "بلندگو خاموش", "info");
              }
            })
            .catch(function (err) {
              if (typeof showToast === "function") {
                showToast(
                  err && err.code === "setSinkId_unsupported"
                    ? callT("audioOutputUnsupported", "Audio output switch not supported on this device")
                    : callSpeakerOn
                      ? "بلندگو روشن"
                      : "بلندگو خاموش",
                  "info"
                );
              }
            });
        } else if (typeof showToast === "function") {
          showToast(callSpeakerOn ? "بلندگو روشن" : "بلندگو خاموش", "info");
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallLowData")) {
        callLowDataOn = !callLowDataOn;
        var bld = $("hmCallLowData");
        if (bld) bld.classList.toggle("off", !callLowDataOn);
        if (global.HAVKAR_MESSENGER_CALLS && global.HAVKAR_MESSENGER_CALLS.setLowDataMode) {
          global.HAVKAR_MESSENGER_CALLS.setLowDataMode(callLowDataOn);
        }
        updateCallNetQualityUi();
        if (typeof showToast === "function") {
          showToast(
            callLowDataOn
              ? callT("lowDataOn", "Low-data mode on — audio prioritized")
              : callT("lowDataOff", "Low-data mode off"),
            "info"
          );
        }
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallUpgrade")) {
        var upBtn = $("hmCallUpgrade");
        var wantTarget =
          (upBtn && upBtn.getAttribute("data-modality-target")) ||
          ((callActive && callActive.modality) === "video" ? "voice" : "video");
        requestCallModalityUpgrade(wantTarget === "voice" ? "voice" : "video");
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallShare")) {
        toggleCallScreenShare();
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmCallReconnect")) {
        reconnectActiveCall();
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmMediaPermissionClose")) {
        hidePermissionGuide();
        return;
      }
      if (ev.target.closest && ev.target.closest("#hmMediaPermissionGuideBackdrop")) {
        hidePermissionGuide();
        return;
      }

      if (ev.target.closest && ev.target.closest("#hmAttachSheetClose")) closeAttachSheet();
      if (ev.target.closest && ev.target.closest("#hmAttachSheetBackdrop")) closeAttachSheet();

      if (ev.target.closest && ev.target.closest("#hmVoiceRecClose")) closeVoiceRecorder();
      if (ev.target.closest && ev.target.closest("#hmVoiceRecStart")) startVoiceCapture();
      if (ev.target.closest && ev.target.closest("#hmVoiceRecSend")) {
        if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
        else closeVoiceRecorder();
      }
      if (ev.target.closest && ev.target.closest("#hmVoiceRecDelete")) {
        stopVoiceCapture();
        closeVoiceRecorder();
      }

      var filterBtn = ev.target.closest && ev.target.closest("[data-call-filter]");
      if (filterBtn) {
        var f = filterBtn.getAttribute("data-call-filter");
        document.querySelectorAll("[data-call-filter]").forEach(function (b) {
          b.classList.toggle("on", b === filterBtn);
        });
        document.querySelectorAll(".hm-call-row").forEach(function (row) {
          var st = row.getAttribute("data-filter-status") || "";
          var dir = row.getAttribute("data-filter-dir") || "";
          var show = true;
          if (f === "missed") show = /missed|rejected|failed/i.test(st);
          else if (f === "out") show = dir === "out";
          else if (f === "in") show = dir === "in";
          row.hidden = !show;
        });
      }
    });

    var search = $("hmContactsSearch");
    if (search) {
      var timer = null;
      search.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(refreshContacts, 280);
      });
    }

    // Enhance existing attach button to open rich sheet
    var attachBtn = $("attachMenuButton");
    if (attachBtn) {
      attachBtn.addEventListener(
        "click",
        function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          openAttachSheet();
        },
        true
      );
    }

    var mic = $("hmMicButton");
    if (mic && mic.parentNode) {
      mic.parentNode.removeChild(mic);
    }
    var voiceRec = $("hmVoiceRecorder");
    if (voiceRec && voiceRec.parentNode) {
      voiceRec.parentNode.removeChild(voiceRec);
    }

    function openAndroidPicker(inputId) {
      var input = $(inputId);
      if (!input) return;
      try {
        input.value = "";
      } catch (_e) {}
      // Android Chrome: parent pointer-events:none can kill programmatic picker.
      var host = input.closest ? input.closest(".hm-media-file-inputs") : null;
      if (host) host.style.pointerEvents = "auto";
      input.style.pointerEvents = "auto";
      // Direct user-gesture click — required for Android photo picker.
      try {
        if (typeof input.showPicker === "function") input.showPicker();
        else input.click();
      } catch (_pick) {
        try {
          input.click();
        } catch (_pick2) {}
      }
      setTimeout(function () {
        if (host) host.style.pointerEvents = "";
        input.style.pointerEvents = "";
      }, 1500);
    }
    // Gallery = real image picker (no capture). Camera = capture input.
    // Click picker FIRST (same user gesture), then dismiss sheet.
    var sheetPhoto = $("hmSheetPhoto");
    if (sheetPhoto) {
      sheetPhoto.addEventListener("click", function () {
        openAndroidPicker("attachGalleryInput");
        closeAttachSheet();
      });
    }
    var sheetFile = $("hmSheetFile");
    if (sheetFile) {
      sheetFile.addEventListener("click", function () {
        openAndroidPicker("attachFileInput");
        closeAttachSheet();
      });
    }
    var map = [
      ["hmSheetAudio", "attachAudioBtn"],
      ["hmSheetLoc", "attachLocationBtn"],
      ["hmSheetLive", "attachLiveLocationBtn"]
    ];
    map.forEach(function (pair) {
      var a = $(pair[0]);
      var b = $(pair[1]);
      if (a && b) {
        a.addEventListener("click", function () {
          closeAttachSheet();
          b.click();
        });
      }
    });
    var cam = $("hmSheetCamera");
    if (cam) {
      cam.addEventListener("click", function () {
        openAndroidPicker("attachCameraInput");
        closeAttachSheet();
      });
    }
    var sheetVideo = $("hmSheetVideo");
    if (sheetVideo) {
      sheetVideo.addEventListener("click", function () {
        openAndroidPicker("attachVideoInput");
        closeAttachSheet();
      });
    }
    var sheetVoice = $("hmSheetVoiceRec");
    if (sheetVoice) {
      sheetVoice.addEventListener("click", function () {
        closeAttachSheet();
        openVoiceRecorder();
      });
    }
    var sheetContact = $("hmSheetContact");
    if (sheetContact) {
      sheetContact.addEventListener("click", function () {
        closeAttachSheet();
        showPanel("hmContactsScreen", "hmNavContacts");
      });
    }
    var sheetCall = $("hmSheetCall");
    if (sheetCall) {
      sheetCall.addEventListener("click", function () {
        closeAttachSheet();
        openCallShell("video");
      });
    }
    var sheetPoll = $("hmSheetPoll");
    if (sheetPoll) {
      sheetPoll.addEventListener("click", function () {
        closeAttachSheet();
        var input = $("messageInput");
        if (input) {
          input.value =
            "📊 نظرسنجی:\n۱) گزینه اول\n۲) گزینه دوم\n۳) گزینه سوم\n(پاسخ را با عدد بفرستید)";
          input.focus();
          if (typeof showToast === "function") showToast("متن نظرسنجی آماده شد — ارسال کنید", "success");
        }
      });
    }
    var sheetPay = $("hmSheetPay");
    if (sheetPay) {
      sheetPay.addEventListener("click", function () {
        closeAttachSheet();
        // Real HAVKAR wallet entry — does not invent Stripe/Stellar flows
        location.href = "wallet.html";
      });
    }

    // Privacy toggles: server-backed (except Wi‑Fi autodl = device-only)
    ["hmPrivLastSeen", "hmPrivPhoto", "hmPrivReadReceipts", "hmPrivAutodl"].forEach(
      function (id) {
        var el = $(id);
        if (!el) return;
        el.addEventListener("change", function () {
          var s = readSettings();
          if (id === "hmPrivLastSeen") s.privLastSeen = el.checked;
          if (id === "hmPrivPhoto") s.privPhoto = el.checked;
          if (id === "hmPrivReadReceipts") {
            s.privReadReceipts = el.checked;
            try {
              localStorage.setItem(
                "havkar_read_receipts_enabled",
                el.checked ? "1" : "0"
              );
            } catch (_ls) {}
          }
          if (id === "hmPrivAutodl") s.privAutodl = el.checked;
          writeSettings(s);
          if (id !== "hmPrivAutodl") {
            syncPrivacyPrefsToServer(s);
          }
        });
      }
    );

    function callOptsFromEvent(ev) {
      var btn = ev && ev.currentTarget;
      var user = global.state && global.state.currentUser;
      var peer = resolveCallPeer(user, {
        conversationId: btn && btn.dataset && btn.dataset.conversationId,
        peerId: btn && btn.dataset && btn.dataset.peerId,
        peerName: btn && btn.dataset && btn.dataset.peerName
      });
      return {
        conversationId: peer.convId,
        peerId: peer.peerId,
        conversation: peer.conv,
        peerName: (btn && btn.dataset && btn.dataset.peerName) || undefined
      };
    }

    function guardOpenCall(mode, ev) {
      var btn = ev && ev.currentTarget;
      if (btn && btn.getAttribute("data-call-requires-chat") === "1") {
        var st = global.state || {};
        var stamped = readCallTargetStamps();
        var hasOpen =
          st.currentConversation ||
          st.currentConversationId ||
          stamped.conversationId ||
          (btn.dataset && btn.dataset.conversationId);
        if (!hasOpen) {
          if (typeof showToast === "function") {
            showToast(
              "برای تماس، یک گفت‌وگوی شخصی را باز کنید و از هدر چت تماس بگیرید.",
              "info"
            );
          }
          return false;
        }
      }
      var opts = callOptsFromEvent(ev);
      if (!opts.conversationId || !opts.peerId) {
        if (typeof showToast === "function") {
          showToast(
            "هدف تماس پیدا نشد — گفت‌وگوی شخصی را باز کنید.",
            "error"
          );
        }
        return false;
      }
      openCallShell(mode, opts);
      return true;
    }

    // Call buttons: real local media + session_create when allowlisted/conversation known.
    // Only stopPropagation when shell actually opens — otherwise chat.html gate can run.
    ["chatVoiceCallButton", "actionVoice"].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener(
          "click",
          function (ev) {
            if (guardOpenCall("voice", ev)) {
              ev.preventDefault();
              ev.stopPropagation();
            }
          },
          true
        );
      }
    });
    ["chatVideoCallButton", "actionVideo"].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener(
          "click",
          function (ev) {
            if (guardOpenCall("video", ev)) {
              ev.preventDefault();
              ev.stopPropagation();
            }
          },
          true
        );
      }
    });

    // Direct wires for incoming accept/reject (body delegation can miss overlay clicks)
    var incomingAccept = $("hmIncomingAccept");
    if (incomingAccept && incomingAccept.dataset.hmWired !== "1") {
      incomingAccept.dataset.hmWired = "1";
      incomingAccept.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        acceptIncomingCall();
      });
    }
    var incomingReject = $("hmIncomingReject");
    if (incomingReject && incomingReject.dataset.hmWired !== "1") {
      incomingReject.dataset.hmWired = "1";
      incomingReject.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        rejectIncomingCall();
      });
    }
  }

  async function createChannelFlow() {
    var user = await currentUser();
    if (!user) {
      if (typeof showToast === "function") showToast("برای ساخت کانال وارد شوید", "info");
      return;
    }
    var title = window.prompt("نام کانال (با # شروع شود)", "#HAVKAR");
    if (!title) return;
    title = String(title).trim();
    if (!/^#/.test(title)) title = "#" + title;
    var client = await getClient();
    if (!client) return;
    try {
      var ins = await client
        .from("conversations")
        .insert({
          is_group: true,
          title: title,
          kind: "channel",
          buyer_id: user.id,
          seller_id: user.id,
          inbox_kind: "personal"
        })
        .select("id,title,is_group,kind")
        .single();
      if (ins.error) throw ins.error;
      markChannelConversation(ins.data.id);
      try {
        await client.from("conversation_participants").insert({
          conversation_id: ins.data.id,
          user_id: user.id,
          role: "owner"
        });
      } catch (_e) {}
      if (typeof loadConversations === "function") await loadConversations();
      refreshChannels();
      if (typeof showToast === "function") showToast("کانال ساخته شد", "success");
    } catch (err) {
      if (typeof showToast === "function") {
        showToast((err && err.message) || "ساخت کانال ممکن نشد", "error");
      }
    }
  }

  // Expose channel marker for list filters
  global.HAVKAR_MESSENGER_SCREENS = {
    goChats: goChats,
    goMarket: goMarket,
    ensureMarketBanner: ensureMarketBanner,
    showPanel: showPanel,
    saveSettingsScroll: saveSettingsScroll,
    restoreSettingsScroll: restoreSettingsScroll,
    isChannelConversation: isChannelConversation,
    markChannelConversation: markChannelConversation,
    openCallShell: openCallShell,
    acceptIncomingCall: acceptIncomingCall,
    rejectIncomingCall: rejectIncomingCall,
    reconnectActiveCall: reconnectActiveCall,
    ensureIncomingListener: ensureIncomingListener,
    incomingListenerReady: function () {
      return outboundUserChannelJoined(callUserChannel);
    },
    prewarmOutboundUserChannel: prewarmOutboundUserChannel,
    outboundUserChannelReady: function (userId) {
      var entry = outboundUserChannels[String(userId || "")];
      return !!(entry && outboundUserChannelJoined(entry.ch));
    },
    incomingListenerState: function () {
      return callUserChannel && callUserChannel.state
        ? String(callUserChannel.state)
        : "none";
    },
    getDialPhases: function () {
      try {
        return (global.__HM_DIAL_PHASES || []).slice();
      } catch (_g) {
        return [];
      }
    },
    getRingPhases: function () {
      try {
        return (global.__HM_RING_PHASES || []).slice();
      } catch (_g2) {
        return [];
      }
    },
    showIncomingBanner: showIncomingBanner,
    getPendingIncoming: function () {
      return pendingIncoming || null;
    },
    isSecureDiagEnabled: isSecureDiagEnabled,
    stampCallTargetButtons: stampCallTargetButtons,
    resolveCallPeer: resolveCallPeer,
    openAttachSheet: openAttachSheet,
    closeAttachSheet: closeAttachSheet,
    openVoiceRecorder: openVoiceRecorder,
    closeVoiceRecorder: closeVoiceRecorder,
    applyHmI18n: applyHmI18n,
    chromeText: function (key, lang) {
      var code = lang || currentUiLang();
      var pack = HM_I18N[code] || HM_I18N.en || HM_I18N.fa;
      return (pack && pack[key]) || (HM_I18N.en && HM_I18N.en[key]) || "";
    },
    conversationCountSuffix: conversationCountSuffix,
    localizeNotificationTitle: localizeNotificationTitle,
    localizeNotificationBody: localizeNotificationBody,
    currentUiLang: currentUiLang,
    syncLanguageButtons: syncLanguageButtons,
    getCallTrace: function () {
      return callTraceLog.slice();
    },
    getCallLatencySummary: function () {
      var by = {};
      callTraceLog.forEach(function (row) {
        if (row && row.step) by[row.step] = row;
      });
      function t(step) {
        return by[step] && by[step].t ? by[step].t : null;
      }
      var dial = t("click_open") || t("ring_create");
      var create = t("ring_create") || t("session_create");
      var incoming = t("incoming_ring");
      var accept = t("accept_click");
      var media = t("media_bytes_live");
      var hangLocal = t("hangup_signal_sent") || t("close_shell_hidden");
      var hangPeer = t("hangup_peer_ui");
      return {
        call_create_at: create,
        signal_receive_or_incoming_ui_at: incoming,
        accept_click_at: accept,
        media_connected_at: media,
        hangup_local_at: hangLocal,
        hangup_remote_at: hangPeer,
        dial_to_ring_ms:
          dial && incoming ? Math.max(0, incoming - dial) : null,
        create_to_incoming_ms:
          create && incoming ? Math.max(0, incoming - create) : null,
        accept_to_media_ms:
          accept && media ? Math.max(0, media - accept) : null,
        hangup_peer_ms:
          hangLocal && hangPeer ? Math.max(0, hangPeer - hangLocal) : null,
        stamps: by
      };
    },
    hmCallTrace: hmCallTrace
  };

    function watchChatScreen() {
    var chat = document.getElementById('chatScreen');
    if (!chat) return;
    var sync = function () {
      var open = false;
      try {
        var st = window.getComputedStyle(chat);
        open = st.display === 'flex' || st.display === 'block';
        if (chat.hidden) open = false;
      } catch (_e) {}
      document.body.classList.toggle('hm-chat-open', !!open);
    };
    sync();
    new MutationObserver(sync).observe(chat, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  }

  function applyDeepLink() {
    try {
      var params = new URLSearchParams(location.search || "");
      var panel = String(params.get("panel") || "").toLowerCase();
      if (!panel && location.hash) panel = String(location.hash.replace(/^#/, "")).toLowerCase();
      if (panel === "contacts") showPanel("hmContactsScreen", "hmNavContacts");
      else if (panel === "channels") showPanel("hmChannelsScreen", "hmNavChannels");
      else if (panel === "settings") {
        showPanel("hmSettingsScreen", "hmNavSettings");
        try {
          var nav =
            performance.getEntriesByType &&
            performance.getEntriesByType("navigation")[0];
          if (nav && nav.type === "back_forward") restoreSettingsScroll();
        } catch (_bf) {}
      }
      else if (panel === "calls") goChats({ inbox: "personal" });
      else if (panel === "market") goMarket();
      else if (panel === "communities") showPanel("hmCommunitiesScreen", "hmNavCommunities");
      else if (panel === "notifications") showPanel("hmNotificationsScreen", "hmNavSettings");
      else if (panel === "privacy") showPanel("hmPrivacyScreen", "hmNavSettings");
      else goChats({ inbox: "personal" });
    } catch (_e) {}
  }

  async function refreshCallPills() {
    try {
      var gate = await probeCallGate();
      document.querySelectorAll(".call-off-pill").forEach(function (pill) {
        if (gate.authorized) {
          pill.textContent = "TEST";
          pill.style.background = "#14532d";
          pill.style.color = "#e8f5e9";
          pill.title = "Preview allowlist WebRTC armed (not Production)";
        } else {
          pill.textContent = "OFF";
          pill.removeAttribute("title");
        }
      });
    } catch (_e) {}
  }

  function wireLangThemeButtons() {
    // Only real language/theme BUTTONS — never html/body (they carry data-hm-theme for CSS).
    document.querySelectorAll("button[data-hm-lang]").forEach(function (btn) {
      if (btn.dataset.hmWired === "1") return;
      btn.dataset.hmWired = "1";
      btn.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var lang = String(btn.getAttribute("data-hm-lang") || "").toLowerCase();
        if (!lang || !/^[a-z]{2,3}$/.test(lang)) return;
        try {
          localStorage.setItem("havkar_language", lang);
          localStorage.setItem("selectedLanguage", lang);
          localStorage.setItem("language", lang);
          sessionStorage.setItem("havkar_language", lang);
          localStorage.setItem(
            "havkar_language_dir",
            lang === "fa" || lang === "ar" || lang === "ckb" || lang === "ur" || lang === "he"
              ? "rtl"
              : "ltr"
          );
        } catch (_e) {}
        document.documentElement.setAttribute("lang", lang);
        document.documentElement.setAttribute(
          "dir",
          lang === "fa" ||
            lang === "ar" ||
            lang === "ckb" ||
            lang === "ur" ||
            lang === "he"
            ? "rtl"
            : "ltr"
        );
        try {
          if (document.body) {
            document.body.setAttribute(
              "dir",
              document.documentElement.getAttribute("dir") || "ltr"
            );
          }
        } catch (_bodyDir2) {}
        syncLanguageButtons(lang);
        applyHmI18n(lang);
        if (typeof global.applyHmChatChromeI18n === "function") {
          try {
            global.applyHmChatChromeI18n();
          } catch (_chromeI18n) {}
        }
        if (typeof global.hmSyncTranslationTargetToUiLang === "function") {
          try {
            global.hmSyncTranslationTargetToUiLang(true);
          } catch (_syncT) {}
        }
        if (typeof global.updateTranslationUI === "function") {
          try {
            global.updateTranslationUI();
          } catch (_tu) {}
        }
        if (typeof global.hmEnsureIncomingTranslations === "function") {
          try {
            global.hmEnsureIncomingTranslations();
          } catch (_ens) {}
        }
        if (typeof global.applyTranslations === "function") {
          try {
            global.applyTranslations(lang);
          } catch (_i18n) {}
        } else if (global.HAVKAR_I18N && typeof global.HAVKAR_I18N.setLanguage === "function") {
          try {
            global.HAVKAR_I18N.setLanguage(lang);
          } catch (_i18n2) {}
        }
        if (typeof showToast === "function") {
          showToast(
            lang === "fa"
              ? "زبان: فارسی (RTL)"
              : lang === "it"
                ? "Lingua: Italiano"
                : "Language: English",
            "success"
          );
        }
      });
    });
    document.querySelectorAll("button[data-hm-theme]").forEach(function (btn) {
      if (btn.dataset.hmThemeWired === "1") return;
      btn.dataset.hmThemeWired = "1";
      btn.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        applyHmTheme(btn.getAttribute("data-hm-theme"));
        if (typeof showToast === "function") {
          var packT = HM_I18N[currentUiLang()] || HM_I18N.en;
          showToast(
            currentHmTheme() === "light" ? packT.themeLight : packT.themeDark,
            "success"
          );
        }
      });
    });
  }

  function wireVoiceRecorderControls() {
    function bindOnce(id, handler) {
      var el = $(id);
      if (!el || el.dataset.hmVoiceWired === "1") return;
      el.dataset.hmVoiceWired = "1";
      el.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        handler(ev);
      });
    }
    bindOnce("hmVoiceRecClose", function () {
      closeVoiceRecorder();
    });
    bindOnce("hmVoiceRecDelete", function () {
      stopVoiceCapture();
      closeVoiceRecorder();
    });
    bindOnce("hmVoiceRecStart", function () {
      startVoiceCapture();
    });
    bindOnce("hmVoiceRecSend", function () {
      if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
      else closeVoiceRecorder();
    });
    var ov = $("hmVoiceRecorder");
    if (ov && ov.dataset.hmVoiceBgWired !== "1") {
      ov.dataset.hmVoiceBgWired = "1";
      ov.addEventListener("click", function (ev) {
        if (ev.target === ov) closeVoiceRecorder();
      });
    }
  }

  function wireCallShellControls() {
    function bindOnce(id, handler) {
      var el = $(id);
      if (!el || el.dataset.hmCallWired === "1") return;
      el.dataset.hmCallWired = "1";
      el.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        handler(ev);
      });
    }
    bindOnce("hmCallShellEnd", function () {
      closeCallShell();
    });
    bindOnce("hmCallMin", function () {
      var shell = $("hmCallShell");
      if (!shell || !callActive) return;
      var on = shell.getAttribute("data-minimized") === "1";
      if (on) {
        shell.removeAttribute("data-minimized");
        hmCallTrace("call_restored", { call_id: callActive.sessionId });
      } else {
        shell.setAttribute("data-minimized", "1");
        hmCallTrace("call_minimized", { call_id: callActive.sessionId });
      }
    });
    wirePipInteractions();
    if (!document.documentElement.dataset.hmCallBackWired) {
      document.documentElement.dataset.hmCallBackWired = "1";
      document.addEventListener("havkar-call-back", function (ev) {
        var d = (ev && ev.detail) || {};
        var me = lastKnownUserId;
        var peer = "";
        if (me && d.caller_id && String(me) === String(d.caller_id)) {
          peer = d.callee_id || "";
        } else if (d.caller_id) {
          peer = d.caller_id;
        }
        openCallShell(d.modality === "video" ? "video" : "voice", peer ? { peerId: peer } : {});
      });
    }
    bindOnce("hmCallRetryMedia", function () {
      retryCallMediaAcquisition();
    });
    // Incoming accept/reject already have direct wires inside bind() — do not double-fire.
    bindOnce("hmAttachSheetClose", function () {
      closeAttachSheet();
    });
    var backdrop = $("hmAttachSheetBackdrop");
    if (backdrop && backdrop.dataset.hmCallWired !== "1") {
      backdrop.dataset.hmCallWired = "1";
      backdrop.addEventListener("click", function () {
        closeAttachSheet();
      });
    }
    var permClose = $("hmMediaPermissionClose");
    if (permClose && permClose.dataset.hmCallWired !== "1") {
      permClose.dataset.hmCallWired = "1";
      permClose.addEventListener("click", function () {
        hidePermissionGuide();
      });
    }
    var permBg = $("hmMediaPermissionGuideBackdrop");
    if (permBg && permBg.dataset.hmCallWired !== "1") {
      permBg.dataset.hmCallWired = "1";
      permBg.addEventListener("click", function () {
        hidePermissionGuide();
      });
    }
  }

  function updateIncomingReadyBadge(ok) {
    var badge = $("hmIncomingReadyBadge");
    if (!badge) return;
    var callsLive = false;
    try {
      callsLive =
        !!(global.callReadiness && global.callReadiness.live_sessions_allowed) ||
        !!(
          global.HAVKAR_MESSENGER_CALL_STATUS &&
          global.HAVKAR_MESSENGER_CALL_STATUS.live_sessions_allowed
        );
    } catch (_e) {}
    badge.hidden = false;
    if (!callsLive) {
      badge.textContent = "تماس‌ها فعلاً غیرفعال است";
      badge.setAttribute("data-ready", "0");
      badge.setAttribute("data-calls", "off");
      return;
    }
    badge.textContent = ok
      ? "آماده دریافت تماس"
      : "اتصال Realtime قطع — صفحه را تازه کنید";
    badge.setAttribute("data-ready", ok ? "1" : "0");
    badge.setAttribute("data-calls", "on");
  }

  function startIncomingKeepalive() {
    if (incomingKeepaliveTimer) return;
    incomingKeepaliveTimer = setInterval(function () {
      if (document.hidden) return;
      ensureIncomingListener(false)
        .then(function (ok) {
          updateIncomingReadyBadge(!!ok);
          if (!ok) {
            return ensureIncomingListener(true).then(function (ok2) {
              updateIncomingReadyBadge(!!ok2);
            });
          }
        })
        .catch(function () {
          updateIncomingReadyBadge(false);
        });
    }, 20000);
  }

  function boot() {
    /* Owner 2026-12-14: Messages-simple — no ring, catch-up, TURN warm, or SW call resume. */
    if (global.HAVKAR_MESSAGES_SIMPLE || global.HAVKAR_MESSAGES_ONLY) {
      try {
        bind();
        wireLangThemeButtons();
        applyHmTheme(currentHmTheme(), { skipGlobal: true });
        syncLanguageButtons(currentUiLang());
        applyDeepLink();
        watchChatScreen();
        updateIncomingReadyBadge(false);
      } catch (_simpleBoot) {}
      return;
    }
    // Keep incoming ring armed on every Messenger surface (inbox/chat/settings/calls).
    // Leaving chat.html for calls.html kills this listener — do not navigate away.
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (
          callActive &&
          global.HAVKAR_MESSENGER_CALLS &&
          global.HAVKAR_MESSENGER_CALLS.handleSystemInterference
        ) {
          global.HAVKAR_MESSENGER_CALLS.handleSystemInterference("hidden");
        }
      } else {
        if (
          callActive &&
          global.HAVKAR_MESSENGER_CALLS &&
          global.HAVKAR_MESSENGER_CALLS.handleSystemInterference
        ) {
          global.HAVKAR_MESSENGER_CALLS.handleSystemInterference("visible");
        }
        ensureIncomingListener(false)
          .then(function (ok) {
            updateIncomingReadyBadge(!!ok);
            catchUpOpenRingingCalls();
          })
          .catch(function () {});
      }
    });
    window.addEventListener("focus", function () {
      ensureIncomingListener(false)
        .then(function (ok) {
          updateIncomingReadyBadge(!!ok);
          catchUpOpenRingingCalls();
        })
        .catch(function () {});
    });
    window.addEventListener("pageshow", function () {
      ensureIncomingListener(false)
        .then(function (ok) {
          updateIncomingReadyBadge(!!ok);
          catchUpOpenRingingCalls();
        })
        .catch(function () {});
    });
    // SW notificationclick → open/resume incoming UI (browser may still be backgrounded).
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
        navigator.serviceWorker.addEventListener("message", function (ev) {
          var data = (ev && ev.data) || {};
          if (
            data.type !== "havkar_open_incoming_call" &&
            data.type !== "havkar_sw_call_action"
          ) {
            return;
          }
          hmCallTrace("sw_open_incoming", {
            call_id: data.call_id || null,
            action: data.action || null,
            type: data.type
          });
          ensureIncomingListener(true)
            .then(function () {
              return catchUpOpenRingingCalls();
            })
            .then(function () {
              if (
                pendingIncoming &&
                (!data.call_id ||
                  String(pendingIncoming.call_id) === String(data.call_id))
              ) {
                showIncomingBanner(pendingIncoming);
                if (data.action === "answer") {
                  acceptIncomingCall();
                } else if (data.action === "decline") {
                  rejectIncomingCall();
                }
              }
            })
            .catch(function () {});
        });
      }
    } catch (_swMsg) {}
    bind();
    wireLangThemeButtons();
    wireVoiceRecorderControls();
    wireCallShellControls();
    applyHmTheme(currentHmTheme(), { skipGlobal: true });
    try {
      if (window.HAVKAR_THEME && typeof window.HAVKAR_THEME.onChange === "function" &&
          !window.__hkHmThemeBound) {
        window.__hkHmThemeBound = true;
        window.HAVKAR_THEME.onChange(function (ev) {
          var mode = ev && ev.theme === "light" ? "light" : "dark";
          applyHmTheme(mode, { skipGlobal: true });
        });
      }
    } catch (_thmBind) {}
    syncLanguageButtons(currentUiLang());
    applyCallShellI18n();
    applyDeepLink();
    watchChatScreen();
    refreshCallPills();
    startIncomingKeepalive();
    ensureIncomingListener(false)
      .then(function (ok) {
        updateIncomingReadyBadge(!!ok);
        var peerBoot = resolveCallPeer(null, {});
        if (peerBoot && peerBoot.peerId) prewarmOutboundUserChannel(peerBoot.peerId);
      })
      .catch(function () {});
    probeCallGate().catch(function () {});
    try {
      if (ringCatchupTimer) clearInterval(ringCatchupTimer);
      ringCatchupTimer = setInterval(function () {
        if (document.hidden) return;
        catchUpOpenRingingCalls().catch(function () {});
        ensureIncomingListener(false).catch(function () {});
      }, 2500);
    } catch (_rcatch) {}
    try {
      if (global.HAVKAR_MESSENGER_NINE && HAVKAR_MESSENGER_NINE.initCallLease) {
        HAVKAR_MESSENGER_NINE.initCallLease();
      }
    } catch (_leaseInit) {}
    setTimeout(function () {
      catchUpOpenRingingCalls();
    }, 700);
    // Prefetch Metered warm TURN so first dial hits cache (dial→ring bottleneck).
    setTimeout(function () {
      warmTurnCredentialOnce().catch(function () {});
    }, 1200);
    window.addEventListener("online", function () {
      ensureIncomingListener(true).catch(function () {});
      catchUpOpenRingingCalls();
      // Network restore: always signal peer via reconnectActiveCall (tip-o).
      // Bare local restartIce without SDP caused peer desync / black-silent.
      if (callActive && callRemoteAnswered) {
        hmCallTrace("network_online_ice_restart", {
          call_id: callActive && callActive.sessionId,
          media_live: !!callMediaBytesLive
        });
        reconnectActiveCall();
      }
    });
    window.addEventListener("offline", function () {
      // Honest OS limit: browser may drop media; keep shell + attempt recover on online.
      if (callActive) {
        hmCallTrace("network_offline_hold", {
          call_id: callActive.sessionId,
          note: "no_auto_hangup"
        });
      }
    });
    // Language: NEVER overwrite an explicitly chosen UI language (Agata IT).
    // Only default unset language to fa. Do not force FA on *.vercel.app.
    try {
      var existingLang = String(
        localStorage.getItem("havkar_language") ||
          localStorage.getItem("selectedLanguage") ||
          localStorage.getItem("language") ||
          ""
      ).toLowerCase();
      if (!existingLang) {
        localStorage.setItem("havkar_language", "fa");
        existingLang = "fa";
      }
      var bootLang = currentUiLang();
      document.documentElement.setAttribute("lang", bootLang);
      document.documentElement.setAttribute("dir", hmDirForLang(bootLang));
      applyHmI18n(bootLang);
      syncLanguageButtons(bootLang);
      applyCallShellI18n();
    } catch (_bootFa) {}
    function refreshCallChromeLang() {
      try {
        applyCallShellI18n();
      } catch (_fa) {}
    }
    setTimeout(refreshCallChromeLang, 400);
    setTimeout(refreshCallChromeLang, 1200);
    setTimeout(refreshCallChromeLang, 2500);
    setTimeout(function () {
      try { applyHmI18n(currentUiLang()); } catch (_ph) {}
    }, 600);
    setTimeout(function () {
      try { applyHmI18n(currentUiLang()); } catch (_ph2) {}
    }, 1600);
    setTimeout(function () {
      ensureIncomingListener(true)
        .then(function (ok) {
          updateIncomingReadyBadge(!!ok);
        })
        .catch(function () {
          updateIncomingReadyBadge(false);
        });
    }, 800);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
