/**
 * HAVKAR Messenger — group-call gate (Round 3 item 7).
 * Keeps multi-party OFF. Documents free/low-cost options; no paid SFU enabled.
 * Small-mesh prototype flag is hard-OFF until Owner approves a measured plan.
 */
(function (global) {
  "use strict";

  var BUILD = "hm-group-calls-gate-20261213r3";
  /** Owner must flip only after cost + security approval. */
  var SMALL_MESH_PROTOTYPE_ENABLED = false;
  var SMALL_MESH_MAX_PARTICIPANTS = 4;

  function capacity() {
    return {
      build: BUILD,
      architecture: SMALL_MESH_PROTOTYPE_ENABLED ? "mesh_small_flagged" : "mesh_1to1",
      verified_participants: 2,
      group_calls_enabled: false,
      small_mesh_prototype_enabled: SMALL_MESH_PROTOTYPE_ENABLED === true,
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

  function assertMayStartGroupCall(participantCount) {
    var n = Number(participantCount) || 0;
    if (n <= 2) {
      return { ok: true, mode: "1to1" };
    }
    if (
      SMALL_MESH_PROTOTYPE_ENABLED === true &&
      n <= SMALL_MESH_MAX_PARTICIPANTS
    ) {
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
