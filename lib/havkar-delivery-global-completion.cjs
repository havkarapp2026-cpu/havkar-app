"use strict";

/**
 * HAS-44 Delivery global completion / honesty matrix for API + tests.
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

function deliveryGlobalCompletion(env) {
  const e = env || process.env || {};
  const map = mapCapabilities(e);
  const pay = deliveryPaymentHonesty(e);
  const subs = deliverySubscriptionHonesty();
  const pricing = deliveryPricingHonesty();
  const operational = operationalVehicleIds();

  const truckOff = map.truck_routing.available !== true;
  const liveTrackOff = map.live_driver_telemetry.available !== true;

  const verdict = "DELIVERY_GLOBAL_TECHNICALLY_EXPANDED_PAYABLE_UNPROVEN";

  return {
    ok: true,
    action: "delivery_global_completion",
    version: "has44-delivery-global-1",
    generated_at: new Date().toISOString(),
    verdict,
    status_mark: "🟡",
    home_tiles_untouched: true,
    other_tiles_commissions_unchanged: true,
    fake_operational_services_forbidden: true,
    invent_prices_forbidden: true,
    invent_gps_forbidden: true,
    invent_eta_forbidden: true,
    paid_subscriptions_armed: false,
    owner_subscription_prices_approved: false,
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
      invent_coords_forbidden: true
    },
    tracking: {
      live_armed: false,
      consent_required: true,
      stale_never_shown_as_live: true,
      share_link_revocable: true,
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
    payments: pay,
    panels: {
      customer: true,
      driver: true,
      company: true,
      owner_via_admin_overview: true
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
        "delivery_tracking_points"
      ],
      secrets_in_client_forbidden: true
    },
    live_charges: false,
    live_charge_arming_this_release: false,
    real_xlm_transfers_this_release: false,
    real_money_test_transfer_this_release: false,
    blockers: [
      truckOff ? "truck_routing_unlicensed" : null,
      liveTrackOff ? "live_telemetry_unarmed" : null,
      "delivery_psp_legal_contract_missing",
      "subscription_prices_await_owner_approval",
      "passenger_and_hazmat_and_cross_border_licenses",
      "no_real_money_or_xlm_test_transfer_without_Owner_OK"
    ].filter(Boolean),
    owner_next: [
      "Approve or revise subscription EUR tiers in writing before any paid checkout arming",
      "Licensed truck routing provider (dimensions / restricted roads) before claiming truck guidance",
      "Authorized driver telemetry + consent UX before live tracking claims",
      "Counsel review terms.html#delivery-logistics (GDPR location, permits, insurance, liability)",
      "Separate Owner OK before any real money or Mainnet XLM test transfer",
      "Do not treat Events Stripe Test payable set as Delivery Live"
    ]
  };
}

function deliveryPaymentMethods(env) {
  const completion = deliveryGlobalCompletion(env);
  const pay = completion.payments;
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
      connect_armed: false
    },
    xlm: {
      display_only: true,
      charge_allowed_now: false,
      independent_rail: true
    },
    subscriptions_armed: false,
    events_test_not_delivery_live: true
  };
}

module.exports = {
  deliveryGlobalCompletion,
  deliveryPaymentMethods
};
