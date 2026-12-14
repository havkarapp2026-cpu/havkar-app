/**
 * Messenger calls preparation — gates OFF, no fake live calls, no TURN fiction.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const {
  publicMessengerCallsStatus,
  messengerCallsReadiness,
  authorizeCallAccess,
  validateSignalPayload,
  createMessengerCallSession,
  iceServersFromEnv,
  ephemeralMintAvailable
} = require("../lib/messenger-calls-adapter.cjs");
const {
  mintHmacCredentials,
  resolveMeteredApiBase,
  mintMeteredCredentials,
  publicIceMintResult,
  ephemeralMintAvailable: ephemeralFromTurn,
  clearEphemeralIceCache,
  issueEphemeralIceServers
} = require("../lib/messenger-turn-ephemeral.cjs");

const CALLER = "11111111-1111-4111-8111-111111111111";
const CALLEE = "22222222-2222-4222-8222-222222222222";
const CONV = "33333333-3333-4333-8333-333333333333";

test("default readiness keeps Production calls OFF without inventing TURN", () => {
  const env = {};
  const ready = messengerCallsReadiness(env);
  assert.equal(ready.production_calls, "OFF");
  assert.equal(ready.voice, "BLOCKED");
  assert.equal(ready.video, "BLOCKED");
  assert.equal(ready.live_sessions_allowed, false);
  assert.equal(ready.ice.turn_configured, false);
  assert.ok(ready.missing_requirements.includes("HAVKAR_MESSENGER_CALLS_ENABLED"));
  assert.ok(ready.external_secrets_required.includes("HAVKAR_TURN_URL"));

  const status = publicMessengerCallsStatus(env);
  assert.equal(status.production_calls, "OFF");
  assert.equal(status.live_sessions_allowed, false);
  assert.equal(status.readiness.ice.turn_configured, false);
  // Public status may name HAVKAR_TURN_CREDENTIAL as a required secret key,
  // but must never embed an iceServers credential value object.
  assert.equal(Object.prototype.hasOwnProperty.call(status.readiness.ice, "iceServers"), false);
  assert.ok(!/"credential"\s*:/.test(JSON.stringify(status)));
});


test("STUN-only free path enables Production when Owner flags set (EUR 0)", async () => {
  const env = {
    HAVKAR_MESSENGER_CALLS_ENABLED: "true",
    HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED: "true",
    HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY: "true"
  };
  const ready = messengerCallsReadiness(env);
  assert.equal(ready.production_calls, "READY");
  assert.equal(ready.live_sessions_allowed, true);
  assert.equal(ready.ice.stun_only, true);
  assert.equal(ready.flags.HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY, true);
  assert.equal(ready.cost.current_eur, 0);
  assert.equal(ready.cost.path, "stun_only_free");
  assert.ok(!ready.missing_requirements.includes("HAVKAR_TURN_URL"));

  const created = await createMessengerCallSession(
    {
      caller_id: CALLER,
      callee_id: CALLEE,
      conversation_id: CONV,
      membership_ids: [CALLER, CALLEE],
      blocked_peer_ids: [],
      is_group: false,
      modality: "voice"
    },
    env
  );
  assert.equal(created.ok, true);
  assert.equal(created.session.ice_mode, "stun_only_free");
  assert.ok(Array.isArray(created.session.iceServers));
  assert.ok(created.session.iceServers.some((s) => String(s.urls || "").includes("stun:")));
  assert.ok(!JSON.stringify(created).includes('"credential":'));
});

test("session create refuses when flags/TURN missing even with valid ACL", async () => {
  const created = await createMessengerCallSession(
    {
      caller_id: CALLER,
      callee_id: CALLEE,
      conversation_id: CONV,
      membership_ids: [CALLER, CALLEE],
      blocked_peer_ids: [],
      is_group: false,
      modality: "voice"
    },
    {}
  );
  assert.equal(created.ok, false);
  assert.equal(created.error, "messenger_calls_blocked");
  assert.equal(created.status, "BLOCKED");
  assert.ok(!created.session);
});

test("ACL rejects non-members, self-calls, blocks, and group calls", () => {
  assert.equal(
    authorizeCallAccess({
      callerId: CALLER,
      calleeId: CALLEE,
      conversationId: CONV,
      membershipIds: [CALLER],
      blockedPeerIds: []
    }).error,
    "not_conversation_party"
  );
  assert.equal(
    authorizeCallAccess({
      callerId: CALLER,
      calleeId: CALLER,
      conversationId: CONV,
      membershipIds: [CALLER],
      blockedPeerIds: []
    }).error,
    "cannot_call_self"
  );
  assert.equal(
    authorizeCallAccess({
      callerId: CALLER,
      calleeId: CALLEE,
      conversationId: CONV,
      membershipIds: [CALLER, CALLEE],
      blockedPeerIds: [CALLEE]
    }).error,
    "blocked_by_user"
  );
  // Small mesh groups may pass the capacity gate; oversized still defer.
  const smallGroup = authorizeCallAccess({
    callerId: CALLER,
    calleeId: CALLEE,
    conversationId: CONV,
    membershipIds: [CALLER, CALLEE],
    blockedPeerIds: [],
    isGroup: true,
    participant_count: 2
  });
  assert.equal(smallGroup.ok, true);
  const hugeGroup = authorizeCallAccess({
    callerId: CALLER,
    calleeId: CALLEE,
    conversationId: CONV,
    membershipIds: [CALLER, CALLEE],
    blockedPeerIds: [],
    isGroup: true,
    participant_count: 99
  });
  assert.equal(hugeGroup.ok, false);
  assert.match(String(hugeGroup.error || ""), /group_calls_deferred|mesh|capacity/i);
  assert.equal(
    authorizeCallAccess({
      callerId: CALLER,
      calleeId: CALLEE,
      conversationId: CONV,
      membershipIds: [CALLER, CALLEE],
      blockedPeerIds: [],
      isGroup: false
    }).ok,
    true
  );
});

test("signal validation accepts offer and rejects bad kinds/parties", () => {
  const ok = validateSignalPayload({
    kind: "offer",
    call_id: CONV,
    conversation_id: CONV,
    from_user_id: CALLER,
    to_user_id: CALLEE,
    payload: { type: "offer", sdp: "v=0" }
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.signal.kind, "offer");

  assert.equal(
    validateSignalPayload({
      kind: "bogus",
      call_id: CONV,
      conversation_id: CONV,
      from_user_id: CALLER,
      to_user_id: CALLEE,
      payload: {}
    }).error,
    "invalid_signal_kind"
  );
  assert.equal(
    validateSignalPayload({
      kind: "offer",
      call_id: CONV,
      conversation_id: CONV,
      from_user_id: CALLER,
      to_user_id: CALLER,
      payload: { type: "offer", sdp: "v=0" }
    }).error,
    "invalid_signal_party"
  );
});

test("iceServersFromEnv marks TURN configured without embedding permanent credentials", () => {
  const partial = iceServersFromEnv({
    HAVKAR_TURN_URL: "turn:example.example:3478",
    HAVKAR_TURN_USERNAME: "user"
  });
  assert.equal(partial.turn_configured, false);
  assert.ok(partial.iceServers.length >= 1);

  const full = iceServersFromEnv({
    HAVKAR_TURN_URL: "turn:example.example:3478",
    HAVKAR_TURN_USERNAME: "user",
    HAVKAR_TURN_CREDENTIAL: "secret-value-do-not-leak"
  });
  assert.equal(full.turn_configured, true);
  assert.equal(full.ephemeral_client_ready, false);
  assert.ok(full.iceServers.length >= 1);
  assert.ok(full.iceServers.every((s) => String(s.urls || "").startsWith("stun:")));
  assert.ok(!JSON.stringify(full).includes("secret-value-do-not-leak"));
});

test("armed env without ephemeral mint refuses to expose permanent TURN secrets", async () => {
  const env = {
    HAVKAR_MESSENGER_CALLS_ENABLED: "true",
    HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED: "true",
    HAVKAR_TURN_URL: "turn:example.example:3478",
    HAVKAR_TURN_USERNAME: "user",
    HAVKAR_TURN_CREDENTIAL: "secret-value-do-not-leak"
  };
  const created = await createMessengerCallSession(
    {
      caller_id: CALLER,
      callee_id: CALLEE,
      conversation_id: CONV,
      membership_ids: [CALLER, CALLEE],
      blocked_peer_ids: [],
      is_group: false,
      modality: "video"
    },
    env
  );
  assert.equal(created.ok, false);
  assert.equal(created.error, "ephemeral_turn_required");
  assert.equal(created.permanent_credentials_exposed, false);
  assert.ok(!JSON.stringify(created).includes("secret-value-do-not-leak"));

  const status = publicMessengerCallsStatus(env);
  assert.equal(status.production_calls, "READY");
  assert.equal(status.readiness.ice.turn_configured, true);
  assert.equal(status.readiness.ice.ephemeral_client_ready, false);
  assert.ok(!JSON.stringify(status).includes("secret-value-do-not-leak"));
});

test("hmac ephemeral mint returns short-lived ICE without echoing permanent username", () => {
  const env = {
    HAVKAR_TURN_URL: "turn:example.example:3478",
    HAVKAR_TURN_USERNAME: "permanent-user",
    HAVKAR_TURN_CREDENTIAL: "shared-hmac-secret",
    HAVKAR_TURN_AUTH_MODE: "hmac"
  };
  assert.equal(ephemeralMintAvailable(env).ok, true);
  const minted = mintHmacCredentials(env, 600);
  assert.equal(minted.ok, true);
  assert.equal(minted.mode, "hmac");
  assert.match(minted.iceServers[1].username, /^\d+:havkar$/);
  assert.notEqual(minted.iceServers[1].username, "permanent-user");
  assert.notEqual(minted.iceServers[1].credential, "shared-hmac-secret");
});

test("armed env with hmac mode can create session using ephemeral ICE only", async () => {
  const env = {
    HAVKAR_MESSENGER_CALLS_ENABLED: "true",
    HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED: "true",
    HAVKAR_TURN_URL: "turn:example.example:3478",
    HAVKAR_TURN_USERNAME: "permanent-user",
    HAVKAR_TURN_CREDENTIAL: "shared-hmac-secret",
    HAVKAR_TURN_AUTH_MODE: "hmac"
  };
  const created = await createMessengerCallSession(
    {
      caller_id: CALLER,
      callee_id: CALLEE,
      conversation_id: CONV,
      membership_ids: [CALLER, CALLEE],
      blocked_peer_ids: [],
      is_group: false,
      modality: "video"
    },
    env
  );
  assert.equal(created.ok, true);
  assert.equal(created.session.ice_mode, "hmac");
  assert.ok(Array.isArray(created.session.iceServers));
  assert.ok(!JSON.stringify(created).includes("permanent-user"));
  assert.ok(!JSON.stringify(created).includes("shared-hmac-secret"));
});

test("migration defaults calls OFF and gates RPCs on live settings", () => {
  const sql = read("supabase/migrations/20261203_messenger_calls_signaling_prep.sql");
  assert.match(sql, /live_enabled boolean NOT NULL DEFAULT false/);
  assert.match(sql, /owner_authorized boolean NOT NULL DEFAULT false/);
  assert.match(sql, /havkar_messenger_calls_live_allowed/);
  assert.match(sql, /messenger_calls_blocked/);
  assert.match(sql, /havkar_is_conversation_member/);
  assert.match(sql, /group_calls_deferred/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.havkar_create_messenger_call_session/);
  assert.doesNotMatch(sql, /live_enabled\s*=\s*true/);
});

test("chat stays without RTCPeerConnection; client library is gated separately", () => {
  const chat = read("chat.html");
  const calls = read("calls.html");
  const client = read("havkar-messenger-calls.js");
  const screens = read("havkar-messenger-screens.js");
  assert.doesNotMatch(chat, /RTCPeerConnection/);
  assert.doesNotMatch(calls, /RTCPeerConnection/);
  assert.doesNotMatch(calls, /havkar-messenger-calls\.js/);
  assert.match(client, /RTCPeerConnection/);
  assert.match(client, /assertAuthorizedSession/);
  assert.match(client, /session_not_authorized/);
  assert.match(client, /acquireLocalMedia/);
  assert.match(client, /pendingIce/);
  assert.match(client, /restartIce/);
  assert.match(client, /permission_denied/);
  // Ring-before-gUM + accept-before-offer + peer name + FA permission guide
  assert.match(screens, /kind:\s*"ringing"/);
  assert.match(screens, /callAwaitingOffer/);
  assert.match(screens, /hmMediaPermissionGuide|showPermissionGuide/);
  assert.match(screens, /from_display_name|resolvePeerDisplayName/);
  assert.match(screens, /reconnectActiveCall/);
  assert.match(screens, /stampCallTargetButtons/);
  assert.match(screens, /markCallMediaLive/);
  assert.match(screens, /markCallRemoteAnswered/);
  assert.match(screens, /callRemoteAnswered/);
  assert.match(screens, /conversation_required_pick_chat/);
  assert.match(screens, /data-call-requires-chat/);
  assert.match(chat, /hmMediaPermissionGuide/);
  assert.match(chat, /hmCallReconnect/);
  assert.match(chat, /hmCallShellPeer/);
  assert.match(chat, /hmCallShellTimer/);
  assert.match(chat, /stampCallTargetButtons|dataset\.conversationId/);
  assert.match(chat, /window\.conversationPeerUserId/);
  assert.match(chat, /data-call-requires-chat/);
  // Real receipt ticks (not fake timers)
  assert.match(chat, /delivered_at/);
  assert.match(chat, /read_at/);
  assert.match(chat, /textContent = "✓✓"/);

  const sandbox = { window: {}, console, navigator: {}, MediaStream: function () {} };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(client, sandbox);
  assert.throws(
    () => sandbox.HAVKAR_MESSENGER_CALLS.assertAuthorizedSession(null),
    /session_required/
  );
  assert.throws(
    () =>
      sandbox.HAVKAR_MESSENGER_CALLS.assertAuthorizedSession({
        id: "x",
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        mode: "blocked"
      }),
    /session_not_authorized/
  );
  assert.equal(typeof sandbox.HAVKAR_MESSENGER_CALLS.acquireLocalMedia, "function");
  assert.equal(typeof sandbox.HAVKAR_MESSENGER_CALLS.restartIce, "function");
  assert.equal(typeof sandbox.HAVKAR_MESSENGER_CALLS.addIceCandidate, "function");
  const denied = sandbox.HAVKAR_MESSENGER_CALLS.classifyMediaError({
    name: "NotAllowedError",
    message: "Permission denied"
  });
  assert.equal(denied.code, "permission_denied");
  assert.match(denied.fa, /Chrome|مجوز|میکروفون/);

  // Offer/answer race + hangup cleanup + TURN stats (Owner physical ice_failed fix).
  assert.match(client, /wrong_state_for_answer/);
  assert.match(client, /answer_already_applied/);
  assert.match(client, /duplicate_offer/);
  assert.match(client, /selectedPairRelay/);
  assert.match(client, /selectedLocalCandidateType/);
  assert.match(client, /iceTransportPolicy/);
  assert.match(screens, /callLocalAnswerSent/);
  assert.match(screens, /callRemoteAnswerApplied/);
  assert.match(screens, /pendingOutboundIce/);
  assert.match(screens, /offer_ignored_already_answered/);
  assert.match(screens, /answer_ignored_duplicate/);
  assert.match(screens, /ice_flush_outbound/);
  assert.match(screens, /resetCallSignalMachine/);
  assert.match(screens, /ensureIncomingListener\(true\)/);
  assert.match(screens, /startRingTone\(\"outgoing\"\)|startRingTone\('outgoing'\)|startRingTone\("outgoing"\)/);
  assert.match(screens, /startRingTone\(\"incoming\"\)/);
  assert.match(screens, /postCallHistoryCard/);
  assert.match(screens, /media_ice_auto_restart|voice_ice_auto_restart/);
  // tip-m: hangup must touch with snapshot after callActive null; terminal status honesty
  assert.match(screens, /normalizeTerminalCallStatus/);
  assert.match(screens, /touchCallSessionServer\(\s*[\s\S]*bgSnapshot/);
  assert.match(screens, /havkar_open_incoming_call/);
  assert.match(screens, /duration_sec,caller_id/);
  assert.match(chat, /hm-wa-20261214-msgfix2b/);
  assert.match(chat, /hm-read-ring/);
  const touchSql = read(
    "supabase/migrations/20261207_messenger_call_touch_role_end_fix.sql"
  );
  assert.match(touchSql, /insert_caller/);
  assert.match(touchSql, /stuck_accepted_cleanup/);
  assert.match(read("sw.js"), /havkar_open_incoming_call/);
  assert.match(read("havkar-messenger-calls.js"), /Keep remoteDescriptionSet true/);
  const rich = read("havkar-messenger-rich.js");
  assert.match(rich, /CALL_PREFIX|\[havkar-call\]/);
  assert.match(rich, /encodeCall/);
  assert.match(rich, /buildCallCard/);
});

test("call card encode keeps duration 0 unless media_live ended", () => {
  const richSrc = read("havkar-messenger-rich.js");
  const sandbox = {
    console,
    document: {
      getElementById: () => null,
      createElement: () => ({
        style: {},
        setAttribute() {},
        appendChild() {},
        textContent: ""
      }),
      head: { appendChild() {} }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(richSrc, sandbox);
  const api = sandbox.HAVKAR_MESSENGER_RICH;
  assert.ok(api && typeof api.encodeCall === "function");
  const enc = api.encodeCall({
    call_id: "11111111-1111-4111-8111-111111111111",
    modality: "voice",
    status: "cancelled",
    duration_sec: 55,
    media_live: false
  });
  const parsed = api.parseCall(enc);
  assert.equal(parsed.duration_sec, 0);
  assert.equal(parsed.status, "cancelled");
  const live = api.parseCall(
    api.encodeCall({
      call_id: "11111111-1111-4111-8111-111111111111",
      modality: "video",
      status: "ended",
      duration_sec: 12,
      media_live: true
    })
  );
  assert.equal(live.duration_sec, 12);
  assert.equal(live.modality, "video");
});

test("API route + vercel rewrite are wired; Dual-Inbox artifacts untouched in this suite", () => {
  const vercel = JSON.parse(read("vercel.json"));
  assert.ok(
    vercel.rewrites.some(
      (r) =>
        r.source === "/api/messenger-calls" &&
        String(r.destination).includes("messengerCalls")
    )
  );
  const api = read("api/create-event-checkout.js");
  assert.match(api, /isMessengerCallsRequest/);
  assert.match(api, /havkar-messenger-calls-api/);
  const callsApi = read("lib/havkar-messenger-calls-api.cjs");
  assert.match(callsApi, /messenger_calls_ephemeral_ice/);
  assert.match(callsApi, /messenger_calls_metered_selfcheck/);
  assert.match(callsApi, /rate_limited/);
  // calls.html must redirect into chat.html so Realtime incoming stays armed.
  // Production must not force havkar_db=staging.
  assert.match(read("calls.html"), /chat\.html\?panel=calls/);
  assert.match(read("calls.html"), /location\.replace/);
  assert.doesNotMatch(read("calls.html"), /havkar_db=staging&panel=calls/);
  assert.doesNotMatch(read("calls.html"), /messenger_calls_status/);
});

test("Metered API base resolves only from explicit env or *.metered.live TURN host", () => {
  assert.equal(resolveMeteredApiBase({}).ok, false);
  assert.equal(resolveMeteredApiBase({}).error, "metered_api_base_missing");

  const fromBase = resolveMeteredApiBase({
    HAVKAR_TURN_API_BASE: "https://demoapp.metered.live"
  });
  assert.equal(fromBase.ok, true);
  assert.equal(fromBase.base, "https://demoapp.metered.live");

  const fromTurn = resolveMeteredApiBase({
    HAVKAR_TURN_URL: "turn:demoapp.metered.live:80"
  });
  assert.equal(fromTurn.ok, true);
  assert.equal(fromTurn.base, "https://demoapp.metered.live");

  const relayOnly = resolveMeteredApiBase({
    HAVKAR_TURN_URL: "turn:a.relay.metered.ca:80"
  });
  assert.equal(relayOnly.ok, false);
  assert.equal(relayOnly.error, "metered_api_base_missing");
});

test("Metered mint uses official JSON body and never echoes secretKey or static password", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("/api/v1/turn/credential?")) {
      assert.equal(init.method, "POST");
      assert.match(String(init.headers && init.headers["Content-Type"]), /application\/json/);
      const payload = JSON.parse(init.body);
      assert.equal(payload.expiryInSeconds, 3600);
      assert.ok(payload.label);
      assert.ok(!String(url).includes("expiryInSeconds="));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          username: "ephemeral-user",
          password: "ephemeral-pass",
          expiryInSeconds: 3600,
          label: payload.label,
          apiKey: "cred-scoped-api-key"
        })
      };
    }
    if (String(url).includes("/api/v1/turn/credentials?apiKey=")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { urls: "stun:stun.l.google.com:19302" },
          {
            urls: "turn:demoapp.metered.live:80",
            username: "ephemeral-user",
            credential: "ephemeral-pass"
          }
        ]
      };
    }
    throw new Error(`unexpected fetch ${url}`);
  };

  try {
    const env = {
      HAVKAR_TURN_URL: "turn:demoapp.metered.live:80",
      HAVKAR_TURN_USERNAME: "permanent-user",
      HAVKAR_TURN_CREDENTIAL: "static-turn-password",
      HAVKAR_TURN_API_SECRET: "metered-dashboard-secret-key",
      HAVKAR_TURN_API_BASE: "https://demoapp.metered.live"
    };
    assert.equal(ephemeralFromTurn(env).ok, true);
    assert.equal(ephemeralFromTurn(env).mode, "metered_api");

    const minted = await mintMeteredCredentials(env, 3600, { label: "unit-test" });
    assert.equal(minted.ok, true);
    assert.equal(minted.mode, "metered_api");
    assert.equal(minted.expires_in_sec, 3600);
    assert.ok(Array.isArray(minted.iceServers));
    assert.ok(!JSON.stringify(publicIceMintResult(minted)).includes("metered-dashboard-secret-key"));
    assert.ok(!JSON.stringify(publicIceMintResult(minted)).includes("static-turn-password"));
    assert.ok(!JSON.stringify(publicIceMintResult(minted)).includes("permanent-user"));
    assert.ok(!JSON.stringify(publicIceMintResult(minted)).includes("cred-scoped-api-key"));
    assert.equal(calls.length >= 2, true);

    // Equality + Metered auth rejected → still hard-fail (true positive).
    const confusedFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (u.includes("/api/v1/turn/current_usage")) {
        return {
          ok: false,
          status: 401,
          text: async () => "{}",
          json: async () => ({ message: "Unauthorized" })
        };
      }
      return confusedFetch(url, init);
    };
    const confused = await mintMeteredCredentials(
      {
        ...env,
        HAVKAR_TURN_API_SECRET: "static-turn-password"
      },
      3600
    );
    assert.equal(confused.ok, false);
    assert.equal(confused.error, "metered_secret_looks_like_turn_password");

    // Equality + Metered auth OK → false positive suppressed; mint continues.
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (u.includes("/api/v1/turn/current_usage")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ usageInGB: 0.01, quotaInGB: 0.5, overageInGB: 0 })
        };
      }
      return confusedFetch(url, init);
    };
    const equalButValid = await mintMeteredCredentials(
      {
        ...env,
        HAVKAR_TURN_API_SECRET: "static-turn-password",
        HAVKAR_TURN_CREDENTIAL: "static-turn-password"
      },
      3600,
      { label: "unit-equal-valid" }
    );
    assert.equal(equalButValid.ok, true);
    assert.equal(equalButValid.mode, "metered_api");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Metered mint retries after slot cleanup on 403 credential-cap style failure", async () => {
  const originalFetch = globalThis.fetch;
  let createAttempts = 0;
  let deleteCalls = 0;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("/api/v2/turn/credentials?")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [{ username: "stale-user", label: "havkar-call-deadbeef" }],
          pagination: { total_pages: 1, current_page: 1, total_records: 1 }
        })
      };
    }
    if (u.includes("/api/v2/turn/credential/by_label")) {
      deleteCalls += 1;
      assert.equal(init.method, "DELETE");
      return { ok: true, status: 200, json: async () => ({ deleted: 2 }) };
    }
    if (u.includes("/api/v1/turn/credential?") && (!init.method || init.method === "DELETE")) {
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    if (u.includes("/api/v1/turn/credential?") && init.method === "POST") {
      createAttempts += 1;
      if (createAttempts === 1) {
        return {
          ok: false,
          status: 403,
          text: async () =>
            JSON.stringify({
              message: "Maximum credential limit reached. Upgrade to paid plan to create more credentials"
            }),
          json: async () => ({
            message: "Maximum credential limit reached. Upgrade to paid plan to create more credentials"
          })
        };
      }
      const payload = JSON.parse(init.body);
      assert.equal(payload.label, "havkar-preview-slot");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          username: "ephemeral-user-2",
          password: "ephemeral-pass-2",
          expiryInSeconds: 900,
          label: payload.label,
          apiKey: "cred-scoped-api-key-2"
        })
      };
    }
    if (u.includes("/api/v1/turn/credentials?apiKey=")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { urls: "stun:stun.l.google.com:19302" },
          {
            urls: "turn:demoapp.metered.live:80",
            username: "ephemeral-user-2",
            credential: "ephemeral-pass-2"
          }
        ]
      };
    }
    throw new Error(`unexpected fetch ${url}`);
  };

  try {
    clearEphemeralIceCache();
    const env = {
      HAVKAR_TURN_URL: "turn:demoapp.metered.live:80",
      HAVKAR_TURN_USERNAME: "permanent-user",
      HAVKAR_TURN_CREDENTIAL: "static-turn-password",
      HAVKAR_TURN_API_SECRET: "metered-dashboard-secret-key",
      HAVKAR_TURN_API_BASE: "https://demoapp.metered.live"
    };
    const minted = await mintMeteredCredentials(env, 900, { label: "havkar-preview-slot" });
    assert.equal(minted.ok, true);
    assert.equal(minted.slot_cleanup_retried, true);
    assert.equal(minted.slot_cleanup_deleted >= 1, true);
    assert.equal(createAttempts, 2);
    assert.equal(deleteCalls >= 1, true);

    const issued = await issueEphemeralIceServers(env, 900, { label: "havkar-preview-slot" });
    assert.equal(issued.ok, true);
    assert.equal(issued.cache_hit, false);
    const cached = await issueEphemeralIceServers(env, 900, { label: "havkar-preview-slot" });
    assert.equal(cached.ok, true);
    assert.equal(cached.cache_hit, true);
  } finally {
    clearEphemeralIceCache();
    globalThis.fetch = originalFetch;
  }
});

test("STUN MESSAGE-INTEGRITY self-test matches RFC 5389 key construction", () => {
  const { stunMessageIntegritySelfTest } = require("../lib/messenger-turn-ephemeral.cjs");
  const result = stunMessageIntegritySelfTest();
  assert.equal(result.ok, true, JSON.stringify(result));
});

test("Preview TEST_MODE without allowlist keeps calls BLOCKED", () => {
  const env = {
    HAVKAR_MESSENGER_CALLS_ENABLED: "true",
    HAVKAR_MESSENGER_CALLS_TEST_MODE: "true",
    HAVKAR_TURN_URL: "turn:example.example:3478",
    HAVKAR_TURN_USERNAME: "user",
    HAVKAR_TURN_CREDENTIAL: "secret",
    HAVKAR_TURN_API_SECRET: "x".repeat(40),
    HAVKAR_TURN_API_BASE: "https://example.metered.live"
  };
  const ready = messengerCallsReadiness(env);
  assert.equal(ready.production_calls, "OFF");
  assert.equal(ready.authorized_test_sessions_allowed, false);
  assert.equal(ready.voice, "BLOCKED");
  assert.match(String(ready.blocker), /TEST_ALLOWLIST/);
});

test("Preview TEST_MODE + STUN-only + allowlist arms authorized_test (EUR 0)", () => {
  const env = {
    HAVKAR_MESSENGER_CALLS_ENABLED: "true",
    HAVKAR_MESSENGER_CALLS_TEST_MODE: "true",
    HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY: "true",
    HAVKAR_MESSENGER_CALLS_TEST_ALLOWLIST: `${CALLER},${CALLEE}`
  };
  const ready = messengerCallsReadiness(env);
  assert.equal(ready.production_calls, "OFF");
  assert.equal(ready.authorized_test_sessions_allowed, true);
  assert.equal(ready.voice, "READY");
  assert.equal(ready.ice.stun_only_allowed, true);
});

test("Preview TEST_MODE with two allowlisted accounts arms authorized_test only", async () => {
  const env = {
    HAVKAR_MESSENGER_CALLS_ENABLED: "true",
    HAVKAR_MESSENGER_CALLS_TEST_MODE: "true",
    HAVKAR_MESSENGER_CALLS_TEST_ALLOWLIST: `${CALLER},${CALLEE}`,
    HAVKAR_TURN_URL: "turn:example.example:3478",
    HAVKAR_TURN_USERNAME: "permanent-user",
    HAVKAR_TURN_CREDENTIAL: "shared-hmac-secret",
    HAVKAR_TURN_AUTH_MODE: "hmac"
  };
  const ready = messengerCallsReadiness(env);
  assert.equal(ready.production_calls, "OFF");
  assert.equal(ready.authorized_test_sessions_allowed, true);
  assert.equal(ready.voice, "READY");

  const outsider = "99999999-9999-4999-8999-999999999999";
  const denied = await createMessengerCallSession(
    {
      caller_id: CALLER,
      callee_id: outsider,
      conversation_id: CONV,
      membership_ids: [CALLER, outsider],
      blocked_peer_ids: [],
      is_group: false,
      modality: "voice"
    },
    env
  );
  assert.equal(denied.ok, false);
  assert.equal(denied.error, "messenger_calls_not_on_allowlist");
  assert.equal(denied.caller_on_allowlist, true);
  assert.equal(denied.callee_on_allowlist, false);
  assert.equal(denied.failed_party, "callee");
  assert.equal(denied.allowlist_count, 2);

  const ok = await createMessengerCallSession(
    {
      caller_id: CALLER,
      callee_id: CALLEE,
      conversation_id: CONV,
      membership_ids: [CALLER, CALLEE],
      blocked_peer_ids: [],
      is_group: false,
      modality: "voice"
    },
    env
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.session.mode, "authorized_test");
  assert.equal(ok.session.recording, "OFF");
});

test("classifyStun438 marks challenge-then-438 as non-definitive outage", () => {
  const { classifyStun438 } = require("../lib/messenger-turn-ephemeral.cjs");
  const d = classifyStun438({
    allocate: {
      stun_error_code: 438,
      challenge_response_type: 0x0113,
      challenge_attr_types: ["0x0009", "0x0015", "0x0014", "0x8022"],
      turn_host: "global.relay.metered.ca"
    },
    permanentProbe: { stun_error_code: 438, turn_host: "global.relay.metered.ca" },
    waitedPropagation: true,
    usedRetained: false
  });
  assert.equal(d.code, "auth_challenge_then_438");
  assert.equal(d.auth_challenge_seen, true);
  assert.equal(d.vercel_udp_unreachable, false);
  assert.equal(d.definitive_metered_outage, false);
  assert.equal(d.permanent_also_438, true);
});

test("Stage138 TURN security: ephemeral mint never exposes permanent TURN secrets", async () => {
  const env = {
    HAVKAR_MESSENGER_CALLS_ENABLED: "true",
    HAVKAR_MESSENGER_CALLS_OWNER_AUTHORIZED: "true",
    HAVKAR_MESSENGER_CALLS_ALLOW_STUN_ONLY: "true",
    HAVKAR_TURN_URL: "turn:example.metered.ca:80",
    HAVKAR_TURN_USERNAME: "permanent-user",
    HAVKAR_TURN_CREDENTIAL: "permanent-secret-do-not-leak",
    HAVKAR_TURN_API_SECRET: "metered-secret-key",
    HAVKAR_TURN_API_BASE: "https://example.metered.live"
  };
  // Without working mint API, session must not fall back to permanent creds.
  const created = await createMessengerCallSession(
    {
      caller_id: CALLER,
      callee_id: CALLEE,
      conversation_id: CONV,
      membership_ids: [CALLER, CALLEE],
      blocked_peer_ids: [],
      is_group: false,
      modality: "voice"
    },
    env
  );
  const blob = JSON.stringify(created);
  assert.ok(!blob.includes("permanent-secret-do-not-leak"));
  assert.ok(!blob.includes("permanent-user"));
  assert.ok(!blob.includes("metered-secret-key"));
  if (created.ok) {
    assert.notEqual(created.session.ice_mode, "permanent");
  } else {
    assert.equal(created.permanent_credentials_exposed, false);
  }
});
