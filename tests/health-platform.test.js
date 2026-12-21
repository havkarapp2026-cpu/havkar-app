"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const http = require("http");

const root = path.join(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const healthHtml = fs.readFileSync(path.join(root, "health.html"), "utf8");
const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261115220000_health_platform_foundation.sql"),
  "utf8"
);
const migrationOps = fs.readFileSync(
  path.join(root, "supabase/migrations/20261116010000_health_platform_operations.sql"),
  "utf8"
);
const migrationStagingGrants = fs.readFileSync(
  path.join(root, "supabase/migrations/20261219183000_health_staging_grants_and_patient_cancel.sql"),
  "utf8"
);
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const health = require(path.join(root, "lib/havkar-health.cjs"));
const healthApi = require(path.join(root, "lib/havkar-health-api.cjs"));
const profile = fs.readFileSync(path.join(root, "profile.html"), "utf8");
const reviews = fs.readFileSync(path.join(root, "reviews.html"), "utf8");
const i18n = fs.readFileSync(path.join(root, "havkar-i18n.js"), "utf8");

const tiles = [...indexHtml.matchAll(/<a class="menu-item"/g)];
assert.equal(tiles.length, 12, "Home currently keeps 12 tiles; do not restore removed tiles from this health task");
assert.ok(indexHtml.includes('href="health.html"'));
assert.ok(indexHtml.includes("Doctors &amp; Pharmacies"));
assert.ok(indexHtml.includes("assets/home/doctors-pharmacies.png"));
assert.ok(!indexHtml.includes('href="reviews.html"'), "Reviews tile must leave Home");
assert.ok(profile.includes("reviews.html?mine=1"));
assert.ok(profile.includes("My reviews") || profile.includes("My Reviews"));
assert.ok(profile.includes("Customer Reviews"));
assert.ok(reviews.includes("data-filter=\"mine\"") || reviews.includes("mine=1"));
assert.ok(!/DELETE\s+FROM\s+reviews/i.test(migration));
assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS public.health_providers"));
assert.ok(migration.includes("ENABLE ROW LEVEL SECURITY"));
assert.ok(migration.includes("health_appointments_provider_slot_uidx"));
assert.ok(migrationOps.includes("CREATE TABLE IF NOT EXISTS public.health_availability_slots"));
assert.ok(migrationOps.includes("CREATE TABLE IF NOT EXISTS public.health_messages"));
assert.ok(migrationOps.includes("CREATE TABLE IF NOT EXISTS public.health_reviews"));
assert.ok(migrationOps.includes("Existing legacy public.reviews table is intentionally untouched"));
assert.ok(!/DELETE\s+FROM\s+public\.reviews/i.test(migrationOps));
assert.ok(migrationStagingGrants.includes("Do not apply to Production"));
assert.ok(migrationStagingGrants.includes("GRANT SELECT ON TABLE public.health_providers TO anon"));
assert.ok(migrationStagingGrants.includes("GRANT SELECT, INSERT, UPDATE ON TABLE public.health_appointments TO authenticated"));
assert.ok(migrationStagingGrants.includes("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.health_providers TO service_role"));
assert.ok(!/GRANT\s+INSERT[\s\S]*TO anon/i.test(migrationStagingGrants));
assert.ok(migrationStagingGrants.includes('CREATE POLICY "health_appointments_patient_cancel"'));
assert.ok(migrationStagingGrants.includes("status = 'cancelled'"));
assert.ok(!/health_reviewer|role_assignments/i.test(migrationStagingGrants));
const healthApiSrc = fs.readFileSync(path.join(root, "lib/havkar-health-api.cjs"), "utf8");
assert.ok(healthApiSrc.includes('type: "system"'));
assert.ok(!healthApiSrc.includes('type: "health"'));
assert.ok(healthApiSrc.includes("A patient cancelled an appointment."));
assert.ok(healthApiSrc.includes('isPatient && toStatus === "cancelled"'));
const migrationEvidenceDelete = fs.readFileSync(
  path.join(root, "supabase/migrations/20261220005000_health_evidence_owner_delete.sql"),
  "utf8"
);
assert.ok(migrationEvidenceDelete.includes("health_evidence_owner_delete_own"));
assert.ok(migrationEvidenceDelete.includes("Do not apply to Production"));
const migrationReviewGuard = fs.readFileSync(
  path.join(root, "supabase/migrations/20261220223000_health_review_moderation_guard.sql"),
  "utf8"
);
assert.ok(migrationReviewGuard.includes("pending_moderation"));
assert.ok(migrationReviewGuard.includes("Do not apply to Production"));
assert.ok(migrationReviewGuard.includes("health_reviews_one_per_patient_uidx"));
const migrationDirectWriteGuard = fs.readFileSync(
  path.join(root, "supabase/migrations/20261221103000_health_direct_write_guard.sql"),
  "utf8"
);
assert.ok(migrationDirectWriteGuard.includes("provider_publication_requires_owner_review"));
assert.ok(migrationDirectWriteGuard.includes("provider_not_available"));
assert.ok(migrationDirectWriteGuard.includes("verified_visit := false"));
assert.ok(migrationDirectWriteGuard.includes("Do not apply to Production"));
assert.ok(migrationDirectWriteGuard.includes("license_document_path"));
const migrationPublicColumns = fs.readFileSync(
  path.join(root, "supabase/migrations/20261221104500_health_public_column_grants.sql"),
  "utf8"
);
assert.ok(migrationPublicColumns.includes("REVOKE SELECT ON TABLE public.health_providers FROM anon, authenticated"));
assert.ok(migrationPublicColumns.includes("Do not apply to Production"));
assert.ok(!migrationPublicColumns.includes("license_document_path"));
const migrationLicenseLock = fs.readFileSync(
  path.join(root, "supabase/migrations/20261221113000_health_license_lock_and_owner_policies.sql"),
  "utf8"
);
assert.ok(migrationLicenseLock.includes("license_document_path IS DISTINCT FROM OLD.license_document_path"));
assert.ok(migrationLicenseLock.includes("health_owns_provider"));
assert.ok(migrationLicenseLock.includes("Do not apply to Production"));
assert.ok(!migrationLicenseLock.includes("GRANT SELECT (user_id)"));
assert.ok(fs.existsSync(path.join(root, "health-dashboard.html")));
assert.ok(fs.existsSync(path.join(root, "health-herbal.html")));
assert.ok(fs.existsSync(path.join(root, "health-rankings.html")));
assert.ok(!health.healthLiveBillingEnabled({ HAVKAR_HEALTH_LIVE_BILLING_ENABLED: "" }));
assert.ok(!health.healthLiveBillingEnabled({}));
const catalog = health.subscriptionCatalog({});
assert.equal(catalog.patients_platform_fee, "free");
assert.equal(catalog.live_billing_enabled, false);
assert.ok(catalog.plans.every((p) => p.charge_allowed_now === false));
assert.deepEqual(
  catalog.plans.map((p) => [p.id, p.list_price_eur]),
  [
    ["health_gp_monthly", 19.99],
    ["health_specialist_monthly", 29.99],
    ["health_subspecialist_monthly", 39.99],
    ["health_cosmetic_monthly", 49.99],
    ["health_psychiatrist_monthly", 29.99],
    ["health_pharmacy_monthly", 24.99],
    ["health_pharmacy_24h_monthly", 34.99]
  ]
);
assert.ok(health.FREE_UNDER_POLICY.includes("hospital"));
assert.ok(health.FREE_UNDER_POLICY.includes("clinic"));
assert.ok(health.FREE_UNDER_POLICY.includes("lab"));
assert.ok(health.FREE_UNDER_POLICY.includes("addiction"));
assert.ok(health.FREE_UNDER_POLICY.includes("herbal_pharmacy"));
assert.ok(health.FREE_UNDER_POLICY.includes("herbal_shop"));
assert.ok(!health.HEALTH_CATEGORIES.find((c) => c.id === "hospital").subscription_required);
assert.ok(!health.HEALTH_CATEGORIES.find((c) => c.id === "herbal_shop").subscription_required);
assert.ok(health.HEALTH_CATEGORIES.length >= 25);
assert.ok(health.FREE_UNDER_POLICY.includes("patients"));
assert.ok(health.FREE_UNDER_POLICY.includes("hospital"));
assert.ok(i18n.includes('"Doctors & Pharmacies": "پزشکان و داروخانه‌ها"'));
assert.ok(healthHtml.includes("/api/health"));
assert.ok(!healthHtml.includes("havkar-map.js"));
assert.ok(!healthHtml.includes('id="map"'));
assert.ok(healthHtml.includes("navigator.geolocation") || healthHtml.includes("hotels_geocode"));
assert.ok(healthHtml.includes("havkar-health-i18n.js"));
assert.ok(fs.existsSync(path.join(root, "havkar-health-i18n.js")));
assert.ok(reviews.includes("HAVKAR_SUPABASE_CONFIG"));
assert.ok(vercel.rewrites.some((r) => r.source === "/api/health"));
const dash = fs.readFileSync(path.join(root, "health-dashboard.html"), "utf8");
assert.ok(dash.includes("havkar-supabase-config.js"));
assert.ok(!dash.includes('src="/supabase-config.js"'));
assert.ok(dash.includes("readSession"));
assert.ok(dash.includes("health.session_timeout"));
const loginHtml = fs.readFileSync(path.join(root, "login.html"), "utf8");
assert.ok(loginHtml.includes("function goAllowedHealthNext"));
assert.ok(loginHtml.includes("if (goAllowedHealthNext())"));
const bridge = fs.readFileSync(path.join(root, "havkar-messenger-auth-bridge.js"), "utf8");
assert.ok(bridge.includes("health(?:-[a-z0-9-]+)?"));

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(s) {
      this.body = s;
    }
  };
}

async function invoke(action, body) {
  const req = {
    method: "POST",
    url: "/api/health?havkarAction=health",
    query: { action: action },
    body: Object.assign({ action: action }, body || {}),
    headers: {}
  };
  const res = mockRes();
  await healthApi.handler(req, res);
  return { status: res.statusCode, json: JSON.parse(res.body || "{}") };
}

(async () => {
  const status = await invoke("health_catalog");
  assert.equal(status.status, 200);
  assert.equal(status.json.ok, true);
  assert.equal(status.json.patients_platform_fee, "free");
  assert.equal(status.json.live_billing_enabled, false);
  assert.equal(status.json.video_consultations.status, "BLOCKED");
  assert.ok(Array.isArray(status.json.categories));
  assert.ok(status.json.categories.some((c) => c.id === "gp"));
  assert.ok(status.json.categories.some((c) => c.id === "herbal_shop" && c.regulated === false));

  const med = await invoke("health_medicine_search", { q: "paracetamol" });
  assert.equal(med.json.ok, true);
  assert.equal(med.json.sells_medicines, false);
  assert.ok(med.json.results.length >= 1);

  const nurofen = await invoke("health_medicine_search", { q: "Nurofen" });
  assert.equal(nurofen.json.ok, true);
  assert.ok(nurofen.json.results.some((row) => row.id === "ibuprofen"));

  const ginger = await invoke("health_medicine_search", { q: "Zingiber officinale" });
  assert.equal(ginger.json.ok, true);
  assert.ok(ginger.json.results.some((row) => row.id === "ginger" && row.kind === "herbal"));
  assert.ok(ginger.json.results[0].sources && ginger.json.results[0].sources.length >= 1);

  const encyclopedia = await invoke("health_medicine_search", { q: "" });
  assert.ok(encyclopedia.json.results.length >= 8);

  const emptyMed = await invoke("health_medicine_search", { q: "xyz-not-a-real-drug-999" });
  assert.equal(emptyMed.json.ok, true);
  assert.equal(emptyMed.json.results.length, 0);

  const bill = await invoke("health_subscribe_checkout", { plan_id: "health_gp_monthly" });
  assert.equal(bill.status, 403);
  assert.equal(bill.json.charge_allowed_now, false);

  const search = await invoke("health_search", { q: "cardiology", city: "Rome" });
  assert.equal(search.json.ok, true);
  assert.ok(Array.isArray(search.json.results));
  assert.equal(search.json.patients_platform_fee, "free");
  // Never invent providers when DB missing/empty
  assert.ok(search.json.results.every((r) => r && r.id));

  const tele = await invoke("health_telehealth_status");
  assert.equal(tele.json.ok, true);
  assert.equal(tele.json.voice.status, "BLOCKED");
  assert.equal(tele.json.video.status, "BLOCKED");
  assert.equal(tele.json.messaging.status, "available");

  const ranks = await invoke("health_rankings", { level: "global", category_id: "gp" });
  assert.equal(ranks.json.ok, true);
  assert.ok(Array.isArray(ranks.json.results));
  assert.ok(ranks.json.methodology);
  assert.ok(ranks.json.results.every((r) => r.purchased_rank_boost === false));

  const score = healthApi.rankingScore({
    avg_rating: 5,
    review_count: 0,
    license_status: "verified"
  });
  assert.ok(Number.isFinite(score));

  const msgNoConsent = await invoke("health_message_send", {
    provider_id: "00000000-0000-0000-0000-000000000001",
    body: "hello",
    consent_acknowledged: false
  });
  assert.ok(
    ["supabase_config_missing", "consent_required", "missing_bearer_token"].indexOf(
      msgNoConsent.json.error
    ) !== -1
  );

  const previousEnv = process.env.VERCEL_ENV;
  const previousStagingKey = process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY;
  const previousUrl = process.env.SUPABASE_URL;
  const previousService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.VERCEL_ENV = "preview";
  process.env.SUPABASE_URL = "https://gispovnciifgikvgpzck.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "production-service-role-must-not-be-used";
  delete process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY;
  const previewSearch = await invoke("health_search", { q: "cardiology" });
  assert.equal(previewSearch.json.ok, true);
  assert.deepEqual(previewSearch.json.results, []);
  const previewRegister = await invoke("health_provider_register", {
    display_name: "Preview isolation",
    category_id: "gp",
    license_number: "X",
    license_jurisdiction: "IT"
  });
  assert.equal(previewRegister.status, 503);
  assert.equal(previewRegister.json.error, "staging_supabase_config_missing");
  process.env.HAVKAR_HEALTH_LOCAL_STAGING_USER_CLIENT = "1";
  const previewStillClosed = await invoke("health_provider_register", {
    display_name: "Preview isolation",
    category_id: "gp",
    license_number: "X",
    license_jurisdiction: "IT"
  });
  assert.equal(previewStillClosed.status, 503);
  assert.equal(previewStillClosed.json.error, "staging_supabase_config_missing");
  delete process.env.HAVKAR_HEALTH_LOCAL_STAGING_USER_CLIENT;
  if (previousEnv == null) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = previousEnv;
  if (previousStagingKey == null) delete process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY;
  else process.env.HAVKAR_STAGING_SERVICE_ROLE_KEY = previousStagingKey;
  if (previousUrl == null) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = previousUrl;
  if (previousService == null) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = previousService;

  console.log("HEALTH_PLATFORM_TEST_OK");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
