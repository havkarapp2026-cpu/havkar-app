"use strict";

/**
 * Owner-only details in status reports.
 * Ads and Events status actions answer without sign-in, so accountant identity
 * and internal tax-filing status must be returned to the primary Owner only.
 * Public answers are built from allowed fields, not by deleting known bad ones.
 */

async function isOwnerSession({ req, authenticateUser, isPrimaryHavkarOwner }) {
  if (
    typeof authenticateUser !== "function" ||
    typeof isPrimaryHavkarOwner !== "function"
  ) {
    return false;
  }
  try {
    const auth = await authenticateUser(req);
    if (!auth || !auth.user || !auth.user.id) return false;
    return (await isPrimaryHavkarOwner(auth.user.id)) === true;
  } catch (_err) {
    return false;
  }
}

function pick(source, keys) {
  const out = {};
  for (const key of keys) {
    if (source && source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

const PUBLIC_GATE_KEYS = Object.freeze([
  "sales_enabled",
  "checkout_enabled",
  "billing_enabled",
  "auto_renew_enabled",
  "stripe_secret_configured",
  "stripe_live_key",
  "stripe_mode",
  "price_ids_configured_count",
  "price_ids_required_count",
  "all_price_ids_present",
  "any_price_id_present",
  "owner_price_final",
  "tariff_version_code",
  "xlm_armed",
  "armed"
]);

function publicAdsCatalog(catalog) {
  return {
    ...pick(catalog, [
      "ok",
      "module",
      "tariff_version_code",
      "currency",
      "packages"
    ]),
    gates: pick(catalog.gates, PUBLIC_GATE_KEYS),
    honesty: pick(catalog.honesty, [
      "displayable_not_payable",
      "no_auto_renew_without_consent",
      "xlm_off",
      "enterprise_contractual_only"
    ])
  };
}

function publicAdsBillingStatus(status) {
  return {
    ...publicAdsCatalog(status),
    ...pick(status, [
      "action",
      "charge_created",
      "public_live_charging",
      "proven_payable_currency_count",
      "proven_payable_currency_codes"
    ]),
    owner_session_required_for_details: true
  };
}

function publicAdsReport(action, gates) {
  return {
    ok: true,
    action,
    tariff_version_code: gates.tariff_version_code,
    public_payment: pick(gates, [
      "sales_enabled",
      "checkout_enabled",
      "billing_enabled",
      "armed"
    ]),
    charge_created: false,
    owner_session_required_for_details: true
  };
}

function publicSellabilityMatrix(report) {
  return {
    ...pick(report, [
      "ok",
      "action",
      "version",
      "generated_at",
      "currency_honesty",
      "b2b_vat_id_collection"
    ]),
    matrix: (report.matrix || []).map((row) =>
      pick(row, [
        "country",
        "customer_type",
        "region",
        "sellable_when_armed",
        "sellable_now",
        "checkout_path",
        "vat_required"
      ])
    ),
    summary: pick(report.summary, [
      "rows",
      "armable_when_owner_arms",
      "armable_paths",
      "forced_off_paths"
    ]),
    owner_session_required_for_details: true
  };
}

function publicSellabilityResult(result) {
  return pick(result, [
    "ok",
    "error",
    "country",
    "customer_type",
    "vat",
    "sellable_when_armed",
    "sellable_now",
    "checkout_path"
  ]);
}

function publicPaymentCapability(report) {
  const { tax_honesty: _ownerOnly, ...rest } = report;
  return rest;
}

function publicEventsFinalization(report) {
  const areas = report.areas || {};
  return {
    ...pick(report, ["ok", "action", "version", "generated_at"]),
    commission: pick(report.commission, [
      "applied",
      "organizer_percent",
      "buyer_separate_fee_percent"
    ]),
    areas: pick(areas, [
      "real_ticket_sales",
      "stripe_live",
      "commission_5pct",
      "qr_entry",
      "refunds",
      "active_countries",
      "payable_currencies"
    ]),
    owner_session_required_for_details: true
  };
}

function publicEventsInvoiceHonesty(report) {
  const issuer = report.who_invoices || {};
  return {
    ...pick(report, ["ok", "action", "version"]),
    who_invoices: pick(issuer, [
      "ticket_buyer_invoice_issuer",
      "ticket_gmv_is_havkar_revenue",
      "buyer_separate_fee_percent",
      "organizer_commission_percent"
    ]),
    owner_session_required_for_details: true
  };
}

module.exports = {
  isOwnerSession,
  publicAdsCatalog,
  publicAdsBillingStatus,
  publicAdsReport,
  publicSellabilityMatrix,
  publicSellabilityResult,
  publicPaymentCapability,
  publicEventsFinalization,
  publicEventsInvoiceHonesty
};
