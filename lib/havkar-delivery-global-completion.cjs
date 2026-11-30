"use strict";

/**
 * HAS-46 Delivery final completion / honesty matrix for API + tests.
 */

const {
  VEHICLE_CATALOG,
  HUB_SECTIONS,
  FILTER_DIMENSIONS,
  mapCapabilities,
  deliveryPricingHonesty,
  deliverySubscriptionHonesty,
  deliveryPaymentHonesty,
  operationalVehicleIds
} = require("./havkar-delivery-global.cjs");
const { readGates, ownerPrerequisites } = require("./havkar-delivery-billing.cjs");

function deliveryGlobalCompletion(env) {
  const e = env || process.env || {};
  const map = mapCapabilities(e);
  const pay = deliveryPaymentHonesty(e);
  const subs = deliverySubscriptionHonesty(e);
  const pricing = deliveryPricingHonesty();
  const operational = operationalVehicleIds();
  const gates = readGates(e);

  const truckOff = map.truck_routing.available !== true;
  const liveConsentOnly = map.live_driver_telemetry.provider === "device_gps_with_consent";

  const verdict = gates.armed
    ? "DELIVERY_SUBSCRIPTION_INFRA_ARMED_MISSION_PAY_UNPROVEN"
    : "DELIVERY_OWNER_PRICES_FINAL_CHECKOUT_OFF_PAYABLE_UNPROVEN";

  return {
    ok: true,
    action: "delivery_global_completion",
    version: "has51-delivery-taxi-fleet-tech-1",
    generated_at: new Date().toISOString(),
    verdict,
    status_mark: "🟡",
    home_tiles_untouched: true,
    other_tiles_commissions_unchanged: true,
    fake_operational_services_forbidden: true,
    invent_prices_forbidden: true,
    invent_gps_forbidden: true,
    invent_eta_forbidden: true,
    paid_subscriptions_armed: gates.armed,
    owner_subscription_prices_approved: true,
    hub_sections: HUB_SECTIONS,
    vehicles: {
      catalog_count: VEHICLE_CATALOG.length,
      operational_ids: operational,
      operational_count: operational.length,
      gated_count: VEHICLE_CATALOG.length - operational.length,
      catalog: VEHICLE_CATALOG
    },
    map: map,
    truck_routing_disabled: truckOff,
    truck_routing_reason: map.truck_routing.reason,
    waypoints: {
      schema: "delivery_waypoints",
      private_routes_only: true,
      invent_coords_forbidden: true,
      proof_of_delivery: {
        schema: "delivery_proofs",
        storage_bucket: "delivery-proofs",
        invent_forbidden: true
      }
    },
    tracking: {
      live_armed: liveConsentOnly,
      consent_required: true,
      provider: map.live_driver_telemetry.provider,
      stale_never_shown_as_live: true,
      share_link_revocable: true,
      invent_gps_forbidden: true,
      reason: map.live_driver_telemetry.reason
    },
    drivers: {
      independent_apply: true,
      existing_lifecycle: [
        "pending",
        "accepted",
        "picked_up",
        "in_transit",
        "delivered",
        "cancelled"
      ]
    },
    companies: {
      apply_schema: "delivery_company_applications",
      operational_without_license_review: false
    },
    pricing: pricing,
    filters: {
      dimensions: FILTER_DIMENSIONS,
      multi_select_chips_clear_all: true,
      connected_to_real_fields: true,
      browse_marketplace_inventory: false,
      note: "Filters apply to real delivery_requests / driver_applications fields — no fake fleet inventory."
    },
    subscriptions: subs,
    subscription_owner_prerequisites: ownerPrerequisites(e),
    payments: pay,
    panels: {
      customer: true,
      driver: true,
      company: true,
      owner_via_admin_overview: true,
      owner_delivery_ops: true
    },
    notifications: {
      types_scaffolded: [
        "request_received",
        "mission_accepted",
        "status_change",
        "approaching",
        "delivered",
        "problem_or_delay"
      ],
      messenger_when_ready: true,
      voice_video_armed: false
    },
    legal: {
      status: "draft_open",
      counsel_confirmed: false,
      terms_anchor: "terms.html#delivery-logistics",
      owner_prices_final: true,
      passenger_hazmat_international_gated: true
    },
    i18n: {
      fa_en_it_sv_ckb_kmr_required: true,
      rtl_supported: true
    },
    security: {
      rls_expected_on: [
        "delivery_requests",
        "driver_applications",
        "delivery_waypoints",
        "delivery_company_applications",
        "delivery_saved_routes",
        "delivery_tracking_consent",
        "delivery_tracking_points",
        "delivery_subscriptions",
        "delivery_proofs",
        "delivery_driver_documents",
        "delivery_fleet_vehicles",
        "delivery_taxi_intents",
        "delivery_notification_events"
      ],
      secrets_in_client_forbidden: true
    },
    live_charges: false,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    real_money_test_transfer_this_release: false,
    blockers: [
      truckOff ? "truck_routing_tomtom_key_missing" : null,
      gates.armed ? null : "delivery_subscription_checkout_flags_or_price_ids",
      "delivery_mission_psp_legal_contract_missing",
      "passenger_and_hazmat_and_cross_border_licenses",
      "no_real_money_or_xlm_test_transfer_without_Owner_OK",
      "stripe_tax_head_office_pending_for_automatic_tax"
    ].filter(Boolean),
    owner_next: [
      "Bind STRIPE_DELIVERY_PRICE_* for the seven FINAL tiers (or run delivery_subscription_register_catalog with flag)",
      "Arm HAVKAR_DELIVERY_SUB_SALES/CHECKOUT/BILLING (+ portal + optional tax) only when ready for real Checkout consent",
      "Complete Stripe Tax head_office for transparent automatic tax",
      "Counsel review terms.html#delivery-logistics",
      "Separate Owner OK before any real money or Mainnet XLM test transfer",
      "Do not treat Events Stripe Test payable set as Delivery Live",
      "Do not claim whole-tile FINAL VERIFIED until live mission pay is proven"
    ]
  };
}

function deliveryPaymentMethods(env) {
  const completion = deliveryGlobalCompletion(env);
  const pay = completion.payments;
  const gates = readGates(env);
  return {
    ok: true,
    action: "delivery_payment_methods",
    version: completion.version,
    charge_allowed_now: false,
    displayable_currency_count: pay.displayable.total,
    displayable_fiat: pay.displayable.fiat,
    displayable_xlm: pay.displayable.xlm,
    payable_currency_count: pay.payable.total,
    refundable_currency_count: pay.refundable.total,
    settleable_currency_count: pay.settleable.total,
    stripe: {
      display_only: true,
      charge_allowed_now: false,
      connect_armed: false,
      subscription_infra: true,
      subscription_armed: gates.armed
    },
    xlm: {
      display_only: true,
      charge_allowed_now: false,
      independent_rail: true
    },
    subscriptions_armed: gates.armed,
    owner_subscription_prices_approved: true,
    events_test_not_delivery_live: true
  };
}

module.exports = {
  deliveryGlobalCompletion,
  deliveryPaymentMethods
};
