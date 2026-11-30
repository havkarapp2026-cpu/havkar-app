"use strict";

/**
 * HAVKAR Delivery Global (HAS-44 → HAS-46) — honesty catalogs + Owner FINAL prices.
 * Subscription EUR tiers are Owner-approved FINAL prices.
 * Paid Checkout stays OFF until Stripe Price IDs + HAVKAR_DELIVERY_SUB_* flags are armed.
 * TomTom truck travelMode may use the existing Routing key (no new paid buy).
 */

const { PRESENTMENT_COUNT } = require("./stripe-fiat-currency.cjs");
const { tomtomConfigured } = require("./tomtom-key.cjs");
const {
  OWNER_FINAL_TIERS,
  deliverySubscriptionHonesty,
  readGates
} = require("./havkar-delivery-billing.cjs");

/** @deprecated alias — prefer OWNER_FINAL_TIERS from billing module */
const SUBSCRIPTION_TIER_PROPOSALS = OWNER_FINAL_TIERS;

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
  // Heavy — catalog; truck routing may be available via TomTom; carrier license still required for operational
  { id: "truck", class: "heavy", label_en: "Truck", requestable: true, operational: false, needs_license_docs: true, blocker: "carrier_license_unproven" },
  { id: "truck_refrigerated", class: "heavy", label_en: "Refrigerated truck", requestable: false, operational: false, blocker: "cold_chain_and_carrier_license" },
  { id: "truck_dump", class: "heavy", label_en: "Dump truck", requestable: false, operational: false, blocker: "special_permit" },
  { id: "truck_flatbed", class: "heavy", label_en: "Flatbed", requestable: false, operational: false, blocker: "special_permit" },
  { id: "car_carrier", class: "heavy", label_en: "Car carrier", requestable: false, operational: false, blocker: "special_permit" },
  { id: "trailer", class: "heavy", label_en: "Trailer", requestable: false, operational: false, blocker: "carrier_license_unproven" },
  { id: "container_trailer", class: "heavy", label_en: "Container trailer", requestable: false, operational: false, blocker: "customs_and_carrier_license" },
  { id: "trailer_refrigerated", class: "heavy", label_en: "Refrigerated trailer", requestable: false, operational: false, blocker: "cold_chain_and_carrier_license" },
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
  /* TomTom Routing Free/Evaluation includes travelMode=truck on the same key —
     no new paid buy. Heavy vehicles remain non-operational until carrier license. */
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
    truck_routing: tomtomOn
      ? {
          available: true,
          provider: "tomtom_truck",
          height_weight_bridge_tunnel_gates: true,
          reason:
            "TomTom Routing travelMode=truck on existing HAVKAR_TOMTOM_API_KEY (Free/Evaluation quota — no new paid buy). Vehicle dimension params accepted when provided. Carrier license still required before operational heavy missions."
        }
      : {
          available: false,
          provider: null,
          height_weight_bridge_tunnel_gates: false,
          reason:
            "HAVKAR_TOMTOM_API_KEY missing — truck routing unavailable. No invented truck routes."
        },
    live_traffic_layer: {
      available: tomtomOn,
      as_truck_guidance: tomtomOn,
      note: "Traffic delay when TomTom supplies it — never invent delay."
    },
    live_driver_telemetry: {
      available: true,
      provider: "device_gps_with_consent",
      reason:
        "Real device GPS only after explicit driver consent rows. Fake/stale-as-live pins forbidden."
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

function deliveryPaymentHonesty(env) {
  const e = env || process.env || {};
  const displayableFiat = Number(PRESENTMENT_COUNT) || 133;
  const real = envFlagTrue(e, "HAVKAR_REAL_PAYMENTS_ENABLED");
  const stripeLive = envFlagTrue(e, "HAVKAR_STRIPE_LIVE_ENABLED");
  const xlmLive = envFlagTrue(e, "HAVKAR_STELLAR_MAINNET_LIVE_COLLECTION");
  const subGates = readGates(e);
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
      reason: "No Delivery PSP/legal contract for card collection to providers — do not arm Connect payouts"
    },
    delivery_subscriptions: {
      owner_price_approved: true,
      infrastructure_ready: true,
      armed: subGates.armed,
      note: "Owner FINAL EUR tiers. Checkout only after Price IDs + HAVKAR_DELIVERY_SUB_* flags. Customer consent via Stripe Checkout."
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
    note: "Displayable 133+XLM ≠ payable for Delivery missions. Subscription Billing is separate infrastructure; mission live pay remains unproven."
  };
}

function operationalVehicleIds() {
  return VEHICLE_CATALOG.filter((v) => v.operational).map((v) => v.id);
}

function requestableVehicleIds() {
  return VEHICLE_CATALOG.filter((v) => v.requestable).map((v) => v.id);
}

module.exports = {
  SUBSCRIPTION_TIER_PROPOSALS,
  OWNER_FINAL_TIERS,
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
