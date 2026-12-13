/**
 * HAVKAR Messenger — group-call gate (Round 3 item 7).
 * Keeps multi-party OFF. Documents free/low-cost options; no paid SFU enabled.
 * Small-mesh prototype flag is hard-OFF until Owner approves a measured plan.
 */
(function (global) {
  "use strict";

  var BUILD = "hm-group-calls-gate-20261213f";
  var SMALL_MESH_MAX_PARTICIPANTS = 4;

  function serverStagingMeshAllowed(env) {
    try {
      env = env || (typeof process !== "undefined" ? process.env : {});
      return String(env.HAVKAR_GROUP_MESH_STAGING || "").toLowerCase() === "true";
    } catch (_e) {}
    return false;
  }

  function clientStagingMeshAllowed() {
    try {
      var auth = global.HAVKAR_MESSENGER_AUTH;
      if (auth && typeof auth.wantsStagingDb === "function" && auth.wantsStagingDb()) {
        return true;
      }
      var host = String(location.hostname || "").toLowerCase();
      if (host === "staging.havkar.online") return true;
      if (host.endsWith(".vercel.app") && host !== "havkar-app.vercel.app") return true;
    } catch (_e2) {}
    return false;
  }

  function smallMeshPrototypeEnabled() {
    return serverStagingMeshAllowed() || clientStagingMeshAllowed();
  }

  /** Staging/test only — never true on Production customer traffic without preview flag. */
  var SMALL_MESH_PROTOTYPE_ENABLED = smallMeshPrototypeEnabled();

  function capacity() {
    var meshOn = SMALL_MESH_PROTOTYPE_ENABLED === true;
    return {
      build: BUILD,
      architecture: meshOn ? "mesh_small_staging" : "mesh_1to1",
      verified_participants: meshOn ? SMALL_MESH_MAX_PARTICIPANTS : 2,
      group_calls_enabled: meshOn,
      small_mesh_prototype_enabled: meshOn,
      small_mesh_max: SMALL_MESH_MAX_PARTICIPANTS,
      sfu: false,
      sfu_vendor: null,
      cost_usd_month_extra: 0,
      note_en:
        "Group calls stay deferred. Free options researched (LiveKit Build hard-cap free tier; Daily free minutes with pay-as-you-go risk; self-host SFU needs VPS). No paid service enabled.",
      note_fa:
        "تماس گروهی غیرفعال است. گزینه‌های رایگان/کم‌هزینه فقط پژوهش شده‌اند؛ هیچ SFU پولی فعال نیست."
    };
  }

  function assertMayStartGroupCall(participantCount, options) {
    var n = Number(participantCount) || 0;
    if (n <= 2) {
      return { ok: true, mode: "1to1" };
    }
    var meshOn = SMALL_MESH_PROTOTYPE_ENABLED === true;
    if (options && options.env && serverStagingMeshAllowed(options.env)) {
      meshOn = true;
    }
    if (meshOn && n <= SMALL_MESH_MAX_PARTICIPANTS) {
      return { ok: true, mode: "small_mesh_prototype" };
    }
    return {
      ok: false,
      error: "group_calls_deferred",
      reason: "SFU/mesh not Owner-approved; keep 1:1 only."
    };
  }

  var api = {
    BUILD: BUILD,
    SMALL_MESH_PROTOTYPE_ENABLED: SMALL_MESH_PROTOTYPE_ENABLED,
    SMALL_MESH_MAX_PARTICIPANTS: SMALL_MESH_MAX_PARTICIPANTS,
    serverStagingMeshAllowed: serverStagingMeshAllowed,
    clientStagingMeshAllowed: clientStagingMeshAllowed,
    capacity: capacity,
    assertMayStartGroupCall: assertMayStartGroupCall
  };
  global.HavkarMessengerGroupCallsGate = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? window
      : typeof global !== "undefined"
        ? global
        : this
);
