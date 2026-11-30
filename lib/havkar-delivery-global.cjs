"use strict";

/**
 * HAVKAR Delivery Global Expansion (HAS-44) — honesty catalogs.
 * Design proposals and capability gates only. No fake operational services.
 * Subscription EUR tiers are Owner design proposals — NOT approved prices.
 * TomTom car/bike/pedestrian routing ≠ licensed truck routing / height-weight gates.
 */

const { PRESENTMENT_COUNT } = require("./stripe-fiat-currency.cjs");
const { tomtomConfigured } = require("./tomtom-key.cjs");

/** Suggested monthly EUR tiers — design only until Owner price approval. */
const SUBSCRIPTION_TIER_PROPOSALS = [
  {
    id: "driver_light",
    role: "driver",
    label_en: "Light driver",
    eur_month: 9.99,
    vehicles_max: 1,
    drivers_max: 1,
    scope: "light_local"
  },
  {
    id: "driver_pro",
    role: "driver",
    label_en: "Professional driver",
    eur_month: 19.99,
    vehicles_max: 2,
    drivers_max: 1,
    scope: "light_medium_local"
  },
  {
    id: "carrier_medium",
    role: "driver",
    label_en: "Medium haul",
    eur_month: 39.99,
    vehicles_max: 3,
    drivers_max: 2,
    scope: "medium_regional"
  },
  {
    id: "carrier_heavy",
    role: "driver",
    label_en: "Heavy freight",
    eur_month: 69.99,
    vehicles_max: 5,
    drivers_max: 3,
    scope: "heavy_licensed"
  },
  {
    id: "company_small",
    role: "company",
    label_en: "Small company",
    eur_month: 99.99,
    vehicles_max: 10,
    drivers_max: 10,
    scope: "fleet_small"
  },
  {
    id: "company_medium",
    role: "company",
    label_en: "Medium company",
    eur_month: 199.99,
    vehicles_max: 40,
    drivers_max: 40,
    scope: "fleet_medium"
  },
  {
    id: "company_large",
    role: "company",
    label_en: "Large company",
    eur_month: 399.99,
    vehicles_max: 200,
    drivers_max: 200,
    scope: "fleet_large"
  },
  {
    id: "enterprise",
    role: "company",
    label_en: "Enterprise",
    eur_month: null,
    vehicles_max: null,
    drivers_max: null,
    scope: "contract"
  }
];

/**
 * Vehicle / service catalog. `requestable` = customer may pick in request UI.
 * `operational` = may run without additional licensed provider / counsel.
 * Heavy, passenger commercial, multimodal, hazmat stay non-operational until proven.
 */
const VEHICLE_CATALOG = [
  // Light
  { id: "bicycle", class: "light", label_en: "Bicycle", requestable: true, operational: true, needs_license_docs: false },
  { id: "ebike", class: "light", label_en: "E-bike", requestable: true, operational: true, needs_license_docs: false },
  { id: "motorcycle", class: "light", label_en: "Motorcycle", requestable: true, operational: true, needs_license_docs: true },
  { id: "scooter", class: "light", label_en: "Licensed scooter", requestable: true, operational: true, needs_license_docs: true },
  { id: "car", class: "light", label_en: "Passenger car", requestable: true, operational: true, needs_license_docs: true },
  { id: "van_small", class: "light", label_en: "Small van", requestable: true, operational: true, needs_license_docs: true },
  // Medium
  { id: "van", class: "medium", label_en: "Large van", requestable: true, operational: true, needs_license_docs: true },
  { id: "light_truck", class: "medium", label_en: "Light cargo truck", requestable: true, operational: false, needs_license_docs: true, blocker: "carrier_license_unproven" },
  { id: "refrigerated_light", class: "medium", label_en: "Light refrigerated", requestable: true, operational: false, needs_license_docs: true, blocker: "cold_chain_license_unproven" },
  // Heavy — catalog only until truck routing + carrier licenses
  { id: "truck", class: "heavy", label_en: "Truck", requestable: true, operational: false, needs_license_docs: true, blocker: "truck_routing_and_carrier_license" },
  { id: "truck_refrigerated", class: "heavy", label_en: "Refrigerated truck", requestable: false, operational: false, blocker: "cold_chain_and_truck_routing" },
  { id: "truck_dump", class: "heavy", label_en: "Dump truck", requestable: false, operational: false, blocker: "special_permit" },
  { id: "truck_flatbed", class: "heavy", label_en: "Flatbed", requestable: false, operational: false, blocker: "special_permit" },
  { id: "car_carrier", class: "heavy", label_en: "Car carrier", requestable: false, operational: false, blocker: "special_permit" },
  { id: "trailer", class: "heavy", label_en: "Trailer", requestable: false, operational: false, blocker: "truck_routing_and_carrier_license" },
  { id: "container_trailer", class: "heavy", label_en: "Container trailer", requestable: false, operational: false, blocker: "customs_and_carrier_license" },
  { id: "trailer_refrigerated", class: "heavy", label_en: "Refrigerated trailer", requestable: false, operational: false, blocker: "cold_chain_and_truck_routing" },
  { id: "tanker_licensed", class: "heavy", label_en: "Licensed tanker", requestable: false, operational: false, blocker: "hazmat_and_special_permit" },
  { id: "oversized", class: "heavy", label_en: "Oversized / heavy haul", requestable: false, operational: false, blocker: "special_permit" },
  // Passenger commercial — gated
  { id: "transfer_car", class: "passenger", label_en: "Transfer car", requestable: false, operational: false, blocker: "passenger_transport_license" },
  { id: "chauffeur", class: "passenger", label_en: "Chauffeur / VIP", requestable: false, operational: false, blocker: "passenger_transport_license" },
  { id: "passenger_van", class: "passenger", label_en: "Passenger van", requestable: false, operational: false, blocker: "passenger_transport_license" },
  { id: "minibus", class: "passenger", label_en: "Minibus", requestable: false, operational: false, blocker: "passenger_transport_license" },
  { id: "bus", class: "passenger", label_en: "Bus", requestable: false, operational: false, blocker: "passenger_transport_license" },
  { id: "airport_transfer", class: "passenger", label_en: "Airport transfer", requestable: false, operational: false, blocker: "passenger_transport_license" },
  { id: "intercity_transfer", class: "passenger", label_en: "Intercity transfer", requestable: false, operational: false, blocker: "passenger_transport_license" },
  { id: "international_transfer", class: "passenger", label_en: "International transfer", requestable: false, operational: false, blocker: "cross_border_passenger_license" },
  // Multimodal partners — gated
  { id: "rail_partner", class: "multimodal", label_en: "Rail (licensed partner)", requestable: false, operational: false, blocker: "no_licensed_rail_partner" },
  { id: "sea_partner", class: "multimodal", label_en: "Sea (licensed partner)", requestable: false, operational: false, blocker: "no_licensed_sea_partner" },
  { id: "air_partner", class: "multimodal", label_en: "Air (licensed partner)", requestable: false, operational: false, blocker: "no_licensed_air_partner" },
  { id: "multimodal", class: "multimodal", label_en: "Combined modes", requestable: false, operational: false, blocker: "partner_chain_unproven" }
];

const HUB_SECTIONS = [
  { id: "package", label_en: "Send a package", panel: "panel-request" },
  { id: "city_courier", label_en: "City courier", panel: "panel-request" },
  { id: "goods", label_en: "Goods transport", panel: "panel-request" },
  { id: "heavy", label_en: "Heavy freight", panel: "panel-heavy-gated" },
  { id: "transit", label_en: "International transit", panel: "panel-transit-gated" },
  { id: "passenger", label_en: "Passenger transfer", panel: "panel-passenger-gated" },
  { id: "group", label_en: "Group transfer", panel: "panel-passenger-gated" },
  { id: "tracking", label_en: "Shipment tracking", panel: "panel-tracking" },
  { id: "my_requests", label_en: "My requests", panel: "panel-my-requests" },
  { id: "drivers_companies", label_en: "Drivers & companies", panel: "panel-drivers-companies" },
  { id: "subscriptions", label_en: "Subscriptions & tariffs", panel: "panel-subscriptions" },
  { id: "support", label_en: "Support", panel: "panel-support" }
];

const FILTER_DIMENSIONS = [
  "country",
  "region",
  "city",
  "distance",
  "origin",
  "destination",
  "vehicle_type",
  "capacity",
  "weight",
  "cargo_type",
  "price",
  "currency",
  "time",
  "service_type",
  "domestic_or_international",
  "real_rating",
  "license_status",
  "availability",
  "special_features"
];

function envFlagTrue(env, name) {
  return String((env && env[name]) || "").trim().toLowerCase() === "true";
}

function mapCapabilities(env) {
  const e = env || process.env || {};
  const tt = tomtomConfigured(e);
  const tomtomOn = tt.configured === true;
  return {
    basemap: {
      provider: "osm_raster",
      streets_cities_countries: true,
      note: "OSM tiles for basemap only."
    },
    geocode: {
      available: true,
      provider: "hotels_geocode_proxy",
      invent_coords_forbidden: true
    },
    car_routing: {
      available: tomtomOn,
      provider: tomtomOn ? "tomtom_routing" : "osrm_fallback_or_unavailable",
      traffic_aware: tomtomOn,
      note: tomtomOn
        ? "TomTom car routing with traffic when corridor coverage exists."
        : "HAVKAR_TOMTOM_API_KEY missing in this runtime — do not claim live traffic."
    },
    bicycle_routing: {
      available: tomtomOn,
      provider: tomtomOn ? "tomtom_bicycle" : "osrm_bicycle_or_unavailable"
    },
    truck_routing: {
      available: false,
      provider: null,
      height_weight_bridge_tunnel_gates: false,
      reason:
        "No licensed truck routing API (vehicle dimensions / restricted roads) is wired. OSM/TomTom car profile ≠ truck routing. Feature DISABLED."
    },
    live_traffic_layer: {
      available: tomtomOn,
      as_truck_guidance: false,
      note: "Car traffic delay when TomTom supplies it — never invent delay."
    },
    live_driver_telemetry: {
      available: false,
      reason: "No authorized driver GPS telemetry provider armed. Fake live pins forbidden."
    },
    customs_border_layer: {
      available: false,
      reason: "No licensed customs/border data feed."
    },
    passenger_station_layer: {
      available: false,
      reason: "No licensed passenger-transport station feed."
    }
  };
}

function deliveryPricingHonesty() {
  return {
    invent_prices_forbidden: true,
    customer_insert_price_null_required: true,
    models_supported_when_tariff_exists: [
      "fixed",
      "distance",
      "weight",
      "volume",
      "time",
      "driver_offer",
      "company_contract"
    ],
    active_tariff_rows: 0,
    quote_mode: "price_pending_until_provider_or_owner_tariff",
    fake_guarantees_forbidden: true
  };
}

function deliverySubscriptionHonesty() {
  return {
    customer_requires_subscription_for_search_or_request: false,
    paid_subscriptions_armed: false,
    owner_price_approved: false,
    stripe_checkout_armed: false,
    tiers: SUBSCRIPTION_TIER_PROPOSALS.map((t) =>
      Object.assign({}, t, {
        status: "design_proposal_only",
        payable: false,
        note: "EUR figures are design proposals — not Owner-approved prices."
      })
    )
  };
}

function operationalVehicleIds() {
  return VEHICLE_CATALOG.filter((v) => v.operational).map((v) => v.id);
}

function requestableVehicleIds() {
  return VEHICLE_CATALOG.filter((v) => v.requestable).map((v) => v.id);
}

function deliveryPaymentHonesty(env) {
  const e = env || process.env || {};
  const displayableFiat = Number(PRESENTMENT_COUNT) || 133;
  const real = envFlagTrue(e, "HAVKAR_REAL_PAYMENTS_ENABLED");
  const stripeLive = envFlagTrue(e, "HAVKAR_STRIPE_LIVE_ENABLED");
  const xlmLive = envFlagTrue(e, "HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION");
  return {
    displayable: {
      fiat: displayableFiat,
      xlm: 1,
      total: displayableFiat + 1
    },
    payable: { fiat: 0, xlm: 0, total: 0 },
    refundable: { fiat: 0, xlm: 0, total: 0 },
    settleable: { fiat: 0, xlm: 0, total: 0 },
    stripe_connect_for_delivery: {
      armed: false,
      reason: "No Delivery PSP/legal contract for card collection — do not arm"
    },
    events_stripe_test_not_delivery_live: true,
    live_charges: false,
    real_xlm_transfers_this_release: false,
    real_money_test_transfer_this_release: false,
    owner_flags_observed: {
      HAVKAR_REAL_PAYMENTS_ENABLED: real,
      HAVKAR_STRIPE_LIVE_ENABLED: stripeLive,
      HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION: xlmLive
    },
    note: "Displayable 133+XLM ≠ payable. Arm pay only when all technical/legal/PSP conditions proven."
  };
}

module.exports = {
  SUBSCRIPTION_TIER_PROPOSALS,
  VEHICLE_CATALOG,
  HUB_SECTIONS,
  FILTER_DIMENSIONS,
  mapCapabilities,
  deliveryPricingHonesty,
  deliverySubscriptionHonesty,
  deliveryPaymentHonesty,
  operationalVehicleIds,
  requestableVehicleIds,
  envFlagTrue
};
