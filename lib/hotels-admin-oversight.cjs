"use strict";

const { isHotelsTestFixture } = require("./hotels-test-fixture.cjs");

/**
 * Shape Owner ADMIN oversight rows for accommodation property files.
 * Read-only metadata. Never presents test fixtures as real hosts.
 * Does not change ownership and does not unlock publish/pay.
 */

function hotelsAdminFileRow(input) {
  const row = input || {};
  const testFixture = isHotelsTestFixture(row);
  const listingStatus = String(row.listing_publication_status || "none");
  return {
    property_id: row.property_id || row.id || null,
    display_name: String(row.display_name || "").slice(0, 160),
    property_status: String(row.property_status || ""),
    marketing_type: row.marketing_type || null,
    operator_id: row.operator_id || null,
    operator_email: testFixture
      ? "[test fixture — not a real host]"
      : String(row.operator_email || "").slice(0, 160),
    operator_identity_status: String(row.operator_identity_status || ""),
    listing_publication_status: listingStatus,
    city: row.city || null,
    country_code: row.country_code || null,
    is_test_fixture: testFixture,
    publicly_publishable: false,
    live_booking: false,
    live_charges: false,
    note: testFixture
      ? "TEST FIXTURE only. Never treat ownership, docs, or identity as real. Public publish blocked."
      : "Oversight row only. Host ownership unchanged. Public publish and live pay stay OFF."
  };
}

function hotelsAdminOversightPayload(files) {
  const rows = Array.isArray(files) ? files.map(hotelsAdminFileRow) : [];
  const testCount = rows.filter(function (row) {
    return row.is_test_fixture;
  }).length;
  return {
    ok: true,
    action: "hotels_admin_files",
    files: rows,
    counts: {
      total: rows.length,
      test_fixtures: testCount,
      real_hosts: rows.length - testCount,
      published: rows.filter(function (row) {
        return row.listing_publication_status === "published";
      }).length
    },
    public_live_booking: false,
    hotel_guest_charges: false,
    ownership_changed: false,
    rls_weakened: false,
    note:
      "Owner ADMIN oversight via authenticated Owner identity + service role. Host Property tools still show only that host's own properties. Test fixtures never publish."
  };
}

module.exports = {
  hotelsAdminFileRow,
  hotelsAdminOversightPayload
};
