/**
 * HAVKAR Messenger — group-call gate.
 * Small full-mesh voice/video is ON for ≤4 participants (0$ extra).
 * Rollback: HAVKAR_GROUP_MESH_PROD=false or messenger_feature_flags.group_mesh_enabled=false.
 */
(function (global) {
  "use strict";

  var BUILD = "hm-group-calls-gate-20261213w";
  var SMALL_MESH_MAX_PARTICIPANTS = 4;

  function flagFalse(env, name) {
    try {
      env = env || (typeof process !== "undefined" ? process.env : {});
      return String(env[name] || "").toLowerCase() === "false";
    } catch (_e) {}
    return false;
  }

  /** Kill switch (default ON). */
  function serverMeshRollback(env) {
    return flagFalse(env, "HAVKAR_GROUP_MESH_PROD");
  }

  function serverStagingMeshAllowed(env) {
    try {
      env = env || (typeof process !== "undefined" ? process.env : {});
      if (serverMeshRollback(env)) return false;
      return true;
    } catch (_e) {}
    return !serverMeshRollback(env);
  }

  function clientMeshRollback() {
    try {
      var params = new URLSearchParams(location.search || "");
      if (String(params.get("hm_group_mesh") || "").toLowerCase() === "off") {
        return true;
      }
      if (String(localStorage.getItem("havkar_group_mesh") || "").toLowerCase() === "off") {
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function clientStagingMeshAllowed() {
    if (clientMeshRollback()) return false;
    return true;
  }

  function smallMeshPrototypeEnabled() {
    return serverStagingMeshAllowed() && clientStagingMeshAllowed();
  }

  var SMALL_MESH_PROTOTYPE_ENABLED = smallMeshPrototypeEnabled();

  function capacity() {
    var meshOn = smallMeshPrototypeEnabled() === true;
    return {
      build: BUILD,
      architecture: meshOn ? "mesh_small" : "mesh_1to1",
      verified_participants: meshOn ? SMALL_MESH_MAX_PARTICIPANTS : 2,
      group_calls_enabled: meshOn,
      small_mesh_prototype_enabled: meshOn,
      small_mesh_max: SMALL_MESH_MAX_PARTICIPANTS,
      sfu: false,
      sfu_vendor: null,
      cost_usd_month_extra: 0,
      rollback_env: "HAVKAR_GROUP_MESH_PROD=false",
      rollback_flag: "group_mesh_enabled",
      note_en:
        "Group mesh voice/video capped at 4 (full-mesh, $0). Rollback: HAVKAR_GROUP_MESH_PROD=false or flag group_mesh_enabled=false.",
      note_fa:
        "تماس گروهی mesh حداکثر ۴ نفر (هزینه ۰). برای rollback پرچم group_mesh_enabled را خاموش کنید."
    };
  }

  function assertMayStartGroupCall(participantCount, options) {
    var n = Number(participantCount) || 0;
    if (n <= 2) {
      return { ok: true, mode: "1to1" };
    }
    var env = options && options.env;
    var meshOn = !serverMeshRollback(env);
    if (options && options.flagEnabled === false) {
      meshOn = false;
    }
    if (!meshOn) {
      return {
        ok: false,
        error: "group_calls_deferred",
        reason: "group mesh rollback is ON."
      };
    }
    if (n > SMALL_MESH_MAX_PARTICIPANTS) {
      return {
        ok: false,
        error: "group_calls_capacity_exceeded",
        reason:
          "Group calls are limited to " +
          SMALL_MESH_MAX_PARTICIPANTS +
          " participants (full-mesh cap)."
      };
    }
    return { ok: true, mode: "small_mesh" };
  }

  var api = {
    BUILD: BUILD,
    SMALL_MESH_PROTOTYPE_ENABLED: SMALL_MESH_PROTOTYPE_ENABLED,
    SMALL_MESH_MAX_PARTICIPANTS: SMALL_MESH_MAX_PARTICIPANTS,
    serverStagingMeshAllowed: serverStagingMeshAllowed,
    serverMeshRollback: serverMeshRollback,
    clientStagingMeshAllowed: clientStagingMeshAllowed,
    smallMeshPrototypeEnabled: smallMeshPrototypeEnabled,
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
