"use strict";

/**
 * HAS-51 Delivery taxi + airport-transfer technical honesty matrix.
 * Does not arm booking or money. Does not redo HAS-50 Stripe catalog work.
 */

const { mapCapabilities, deliveryPaymentHonesty, VEHICLE_CATALOG } =
  require("./havkar-delivery-global.cjs");
const { readGates } = require("./havkar-delivery-billing.cjs");
const { vicantAdapterStatus } = require("./vicant-adapter.cjs");

const TAXI_SERVICE_KINDS = ["taxi", "airport_transfer", "group_transfer"];

const TAXI_VEHICLE_PREFERENCES = [
  { id: "taxi", label_en: "Taxi", seats_hint: "1–4" },
  { id: "transfer_car", label_en: "Transfer car", seats_hint: "1–3" },
  { id: "airport_transfer", label_en: "Airport transfer vehicle", seats_hint: "1–4" },
  { id: "passenger_van", label_en: "Passenger van", seats_hint: "5–8" },
  { id: "chauffeur", label_en: "Chauffeur / VIP", seats_hint: "1–3" }
];

const DOC_KINDS_REQUIRED_TAXI = [
  "driving_license",
  "taxi_license",
  "insurance",
  "vehicle_registration"
];

const DOC_KINDS_REQUIRED_AIRPORT = [
  "driving_license",
  "passenger_permit",
  "airport_permit",
  "insurance",
  "vehicle_registration"
];

function passengerCatalogOperational() {
  return VEHICLE_CATALOG.filter((v) => v.class === "passenger").every(
    (v) => v.operational === false
  );
}

function deliveryTaxiCompletion(env) {
  const e = env || process.env || {};
  const map = mapCapabilities(e);
  const pay = deliveryPaymentHonesty(e);
  const subGates = readGates(e);
  const vicant = vicantAdapterStatus(e);

  return {
    ok: true,
    action: "delivery_taxi_completion",
    version: "has52-delivery-final-tech-fixes-1",
    generated_at: new Date().toISOString(),
    verdict: "DELIVERY_TAXI_TECH_BUILT_BOOKING_MONEY_OFF",
    status_mark: "🟡",
    home_tiles_untouched: true,
    has50_stripe_catalog_untouched: true,
    stripe_prices_expected: 7,
    checkout_off: subGates.checkout_enabled !== true,
    tax_changes_this_release: false,
    xlm_transfers_this_release: false,
    real_charges_this_release: false,
    new_paid_contracts_this_release: false,
    invent_gps_forbidden: true,
    invent_fares_forbidden: true,
    invent_vicant_inventory_forbidden: true,
    taxi: {
      registration: {
        driver: true,
        company: true,
        docs_owner_review_required: true,
        unapproved_blocked: true,
        required_docs_taxi: DOC_KINDS_REQUIRED_TAXI,
        required_docs_airport: DOC_KINDS_REQUIRED_AIRPORT
      },
      ui: {
        dedicated_panel: "panel-taxi-airport",
        fields: [
          "flight_number",
          "flight_datetime",
          "airport_code",
          "passenger_count",
          "luggage_count",
          "vehicle_preference",
          "stops"
        ],
        booking_armed: false,
        money_armed: false,
        service_kinds: TAXI_SERVICE_KINDS,
        vehicle_preferences: TAXI_VEHICLE_PREFERENCES
      },
      passenger_catalog_all_non_operational: passengerCatalogOperational()
    },
    vicant: {
      architecture_only: true,
      live_http_calls: false,
      fake_calls: false,
      booking_armed: false,
      money_armed: false,
      exit_documented: true,
      status_action: "delivery_vicant_status"
    },
    gps: {
      provider: map.live_driver_telemetry.provider,
      consent_required: true,
      fake_pins_forbidden: true,
      stale_never_shown_as_live: true,
      armed: map.live_driver_telemetry.available === true
    },
    fleet: {
      schema: "delivery_fleet_vehicles",
      company_panel: true,
      owner_panel: true,
      owner_approve_reject: true,
      docs_required_for_activate: true,
      audit_log: "delivery_owner_review_audit",
      active_requires_approved_company: true,
      authenticated_status_locked_to_pending: true,
      no_self_approve: true
    },
    notifications: {
      schema: "delivery_notification_events",
      messenger_safe: true,
      dedupe_key_unique: true,
      dedupe_scoped_per_user: true,
      voice_video_armed: false
    },
    maps: {
      multi_stop: true,
      saved_routes: true,
      heavy_restrictions_from_existing_tomtom_only: true,
      new_paid_map_vendor: false,
      truck_routing: map.truck_routing,
      car_routing: map.car_routing
    },
    i18n: {
      rtl_ltr: true,
      ui_white_green: true,
      primary: "#1b5e20"
    },
    security: {
      rls_expected_on: [
        "delivery_driver_documents",
        "delivery_fleet_vehicles",
        "delivery_taxi_intents",
        "delivery_notification_events",
        "delivery_tracking_consent",
        "delivery_tracking_points",
        "delivery_docs_storage_bucket"
      ],
      docs_private_bucket: "delivery-docs",
      location_requires_consent: true,
      secrets_in_client_forbidden: true
    },
    payments: {
      payable: pay.payable.total,
      refundable: pay.refundable.total,
      settleable: pay.settleable.total,
      displayable: pay.displayable.total
    },
    blockers: [
      "passenger_transport_license_owner_review",
      "taxi_airport_booking_off_until_licenses",
      "vicant_contract_unverified_architecture_only",
      subGates.armed ? null : "delivery_subscription_checkout_still_off_has50",
      "no_real_charges_or_xlm_this_release"
    ].filter(Boolean),
    owner_next: [
      "Review pending taxi/airport driver + company documents in Admin Delivery oversight",
      "Approve only after verifying taxi/passenger/airport permits for the operating cities",
      "Do not arm taxi booking or money until licenses + (optional) Vicant contract proven",
      "Review Vicant exit/contract limits before any HAVKAR_VICANT_* arming",
      "Keep HAS-50: 7 Stripe prices, Checkout OFF, no Tax changes unless Owner Tax OK",
      "No new paid map vendor — use existing OSM + TomTom only"
    ],
    vicant_snapshot: {
      architecture_only: vicant.architecture_only,
      live_http_calls: vicant.live_http_calls,
      gates: vicant.gates
    }
  };
}

function isTaxiBookingArmed(_env) {
  return false;
}

function isTaxiMoneyArmed(_env) {
  return false;
}

function unapprovedBlockedReason(applicationStatus, docsApproved) {
  if (applicationStatus === "approved" && docsApproved === true) {
    return null;
  }
  return {
    blocked: true,
    reason: "unapproved_docs_or_application",
    note: "Taxi/airport missions stay blocked until Owner approves application + required documents."
  };
}

module.exports = {
  TAXI_SERVICE_KINDS,
  TAXI_VEHICLE_PREFERENCES,
  DOC_KINDS_REQUIRED_TAXI,
  DOC_KINDS_REQUIRED_AIRPORT,
  deliveryTaxiCompletion,
  isTaxiBookingArmed,
  isTaxiMoneyArmed,
  unapprovedBlockedReason
};
