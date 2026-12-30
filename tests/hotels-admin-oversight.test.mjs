import assert from "node:assert/strict";
import test from "node:test";
import {
  isHotelsTestEmail,
  isHotelsTestFixture
} from "../lib/hotels-test-fixture.cjs";
import {
  hotelsAdminFileRow,
  hotelsAdminOversightPayload
} from "../lib/hotels-admin-oversight.cjs";
import { hotelsPublishReadiness } from "../lib/hotels-publish-readiness.cjs";

test("test fixture detection never treats E2E as real host", () => {
  assert.equal(isHotelsTestEmail("owner.e2e.1794591957@havkar.test"), true);
  assert.equal(isHotelsTestEmail("owner-personal-fixture@havkar.test"), false);
  assert.equal(
    isHotelsTestFixture({
      display_name: "E2E Crotone Flat",
      operator_email: "owner.e2e.1@havkar.test"
    }),
    true
  );
});

test("admin oversight redacts test emails and keeps gates OFF", () => {
  const row = hotelsAdminFileRow({
    property_id: "7cd33fda-8621-4125-95cf-bc05e7adae60",
    display_name: "E2E Crotone Flat",
    property_status: "approved",
    operator_email: "owner.e2e.1794591957@havkar.test",
    listing_publication_status: "draft",
    city: "Crotone",
    country_code: "IT"
  });
  assert.equal(row.is_test_fixture, true);
  assert.equal(row.publicly_publishable, false);
  assert.equal(row.live_booking, false);
  assert.match(row.operator_email, /test fixture/i);
  assert.doesNotMatch(row.operator_email, /@havkar\.test/);

  const payload = hotelsAdminOversightPayload([row]);
  assert.equal(payload.ownership_changed, false);
  assert.equal(payload.rls_weakened, false);
  assert.equal(payload.hotel_guest_charges, false);
  assert.equal(payload.counts.test_fixtures, 1);
});

test("publish readiness hard-blocks test fixtures", () => {
  const readiness = hotelsPublishReadiness({
    property: {
      id: "7cd33fda-8621-4125-95cf-bc05e7adae60",
      display_name: "E2E Crotone Flat",
      property_status: "approved"
    },
    address: {
      country_code: "IT",
      city: "Crotone",
      street: "Via Lucifero",
      street_number: "40"
    },
    cin: { credential_type: "cin", cin_len: 15 },
    evidence_types: ["ownership_record"],
    kyc: {
      email_confirmed: true,
      connect_kyc_completed_signal: true,
      operator_identity_status: "verified"
    },
    listing: { publication_status: "draft" },
    operator_email: "owner.e2e.1794591957@havkar.test",
    italy_publish_enabled: true
  });
  assert.equal(readiness.can_publish_now, false);
  assert.equal(readiness.is_test_fixture, true);
  assert.equal(readiness.checks.test_fixture_block, true);
  assert.ok(
    readiness.missing_for_italy_publish.some(function (item) {
      return /TEST FIXTURE/i.test(item);
    })
  );
});

console.log("HOTELS_ADMIN_OVERSIGHT_TEST_OK");
