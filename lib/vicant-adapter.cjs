"use strict";

/**
 * Vicant partner adapter — ARCHITECTURE ONLY (HAS-51).
 *
 * Honesty rules:
 * - Never invent Vicant inventory, ETAs, fares, or driver pins.
 * - Never perform live or fake Vicant HTTP calls from this module.
 * - Live search/book stays OFF until Owner-confirmed contract + keys + exit plan.
 *
 * Owner contract / exit limits (document for Owner review — not a live integration):
 * 1. Signed commercial contract with Vicant (or successor) naming HAVKAR as booking channel.
 * 2. API credentials stored only in server secrets (never client).
 * 3. Data residency / GDPR DPA covering passenger + location data.
 * 4. Exit: HAVKAR must retain ability to cancel open rides, export settlement CSV,
 *    and cut over to alternative licensed taxi partners without locking passenger data.
 * 5. No exclusive lock that prevents HAVKAR independent taxi/airport licenses.
 * 6. Booking + money arming requires separate Owner OK after contract + sandbox proof.
 */

function flagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

function hasSecret(env, name) {
  return Boolean(String((env && env[name]) || "").trim());
}

function vicantContractGates(env) {
  const e = env || process.env || {};
  return {
    HAVKAR_VICANT_CONTRACT_VERIFIED: flagTrue(e, "HAVKAR_VICANT_CONTRACT_VERIFIED"),
    HAVKAR_VICANT_API_ENABLED: flagTrue(e, "HAVKAR_VICANT_API_ENABLED"),
    HAVKAR_VICANT_BOOKING_ARMED: flagTrue(e, "HAVKAR_VICANT_BOOKING_ARMED"),
    HAVKAR_VICANT_MONEY_ARMED: flagTrue(e, "HAVKAR_VICANT_MONEY_ARMED"),
    VICANT_API_KEY_present: hasSecret(e, "VICANT_API_KEY") || hasSecret(e, "HAVKAR_VICANT_API_KEY"),
    VICANT_API_BASE_present: hasSecret(e, "VICANT_API_BASE") || hasSecret(e, "HAVKAR_VICANT_API_BASE")
  };
}

function vicantExitAndContractLimits() {
  return {
    exit_plan_required: true,
    retain_cancel_open_rides: true,
    retain_settlement_export: true,
    no_passenger_data_lock_in: true,
    no_exclusive_lock_blocking_havkar_licenses: true,
    gdpr_dpa_required: true,
    secrets_server_only: true,
    fake_or_simulated_calls_forbidden: true,
    live_http_from_this_module_forbidden: true,
    owner_checklist: [
      "Confirm legal entity + taxi operator licenses covering intended cities/airports",
      "Sign Vicant (or successor) commercial + DPA; store contract ref for Owner",
      "Bind VICANT_API_KEY + VICANT_API_BASE as server secrets only",
      "Set HAVKAR_VICANT_CONTRACT_VERIFIED=true only after counsel/Owner review",
      "Prove sandbox ride lifecycle without inventing GPS or fares",
      "Document exit: cancel API, settlement export, 30-day data return/delete",
      "Only then consider HAVKAR_VICANT_API_ENABLED / BOOKING_ARMED / MONEY_ARMED",
      "Passenger HAVKAR booking stays OFF until local passenger-transport licenses proven"
    ]
  };
}

/**
 * Architecture status surface. Never performs outbound Vicant HTTP.
 */
function vicantAdapterStatus(env) {
  const gates = vicantContractGates(env);
  const liveAllowed =
    gates.HAVKAR_VICANT_CONTRACT_VERIFIED &&
    gates.HAVKAR_VICANT_API_ENABLED &&
    gates.VICANT_API_KEY_present &&
    gates.VICANT_API_BASE_present;

  return {
    ok: true,
    action: "delivery_vicant_status",
    version: "has51-vicant-architecture-1",
    provider: "vicant",
    architecture_only: true,
    live_http_calls: false,
    fake_calls: false,
    search_armed: false,
    booking_armed: false,
    money_armed: false,
    live_allowed_by_flags: liveAllowed,
    reason: liveAllowed
      ? "Flags present but this module still refuses live HTTP until a future Owner-approved arming PR that implements real Vicant clients."
      : "Vicant adapter is architecture-only. Contract/keys/booking flags incomplete or unset — no live or fake calls.",
    gates,
    exit_and_contract_limits: vicantExitAndContractLimits(),
    surfaces: {
      quote: { status: "architecture_stub", invent_fares_forbidden: true },
      search: { status: "architecture_stub", invent_inventory_forbidden: true },
      book: { status: "off", invent_bookings_forbidden: true },
      cancel: { status: "architecture_stub", required_for_exit: true },
      settlement_export: { status: "architecture_stub", required_for_exit: true },
      driver_telemetry: {
        status: "off",
        note: "HAVKAR uses consent-based device GPS only — Vicant pins never invented."
      }
    }
  };
}

/**
 * Refuse any attempted live call — architecture gate.
 */
function refuseVicantLiveCall(operation) {
  return {
    ok: false,
    error: "vicant_live_calls_forbidden",
    operation: String(operation || "unknown"),
    note: "HAS-51 ships architecture only. No fake responses, no live Vicant HTTP."
  };
}

function vicantSearch(_query, _env) {
  return refuseVicantLiveCall("search");
}

function vicantQuote(_query, _env) {
  return refuseVicantLiveCall("quote");
}

function vicantBook(_payload, _env) {
  return refuseVicantLiveCall("book");
}

function vicantCancel(_payload, _env) {
  return refuseVicantLiveCall("cancel");
}

module.exports = {
  vicantAdapterStatus,
  vicantContractGates,
  vicantExitAndContractLimits,
  refuseVicantLiveCall,
  vicantSearch,
  vicantQuote,
  vicantBook,
  vicantCancel
};
