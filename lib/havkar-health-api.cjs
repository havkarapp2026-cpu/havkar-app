/**
 * HAVKAR Global Health Platform API.
 * Patients free. Live doctor/pharmacy billing gated OFF.
 * Never invents providers or medical advice.
 */

"use strict";

const { createClient } = require("@supabase/supabase-js");
const {
  HEALTH_CATEGORIES,
  subscriptionCatalog,
  rankingMethodology,
  platformRoleNotice,
  healthLiveBillingEnabled
} = require("./havkar-health.cjs");
const { isOwnerIdentity } = require("./owner-eur1-checkout.cjs");
const {
  telehealthStatus,
  createTelehealthSession,
  endTelehealthSession
} = require("./telehealth-adapter.cjs");
const { MEDICINE_ENTRIES } = require("./havkar-health-medicines.cjs");

function env(name) {
  return String(process.env[name] || "").trim();
}

const STAGING_SUPABASE_HOST = "keglioewbkgdabsizvys.supabase.co";
const PRODUCTION_SUPABASE_HOST = "gispovnciifgikvgpzck.supabase.co";

function isPreviewRuntime() {
  return (
    String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "preview" ||
    String(process.env.HAVKAR_RUNTIME_ISOLATION || "").trim().toLowerCase() === "staging"
  );
}

function hostOf(url) {
  try {
    return new URL(String(url || "")).host;
  } catch (_err) {
    return "";
  }
}

function canUseLocalStagingUserClient() {
  return (
    String(process.env.HAVKAR_HEALTH_LOCAL_STAGING_USER_CLIENT || "").trim() === "1" &&
    !String(process.env.VERCEL || "").trim() &&
    !String(process.env.VERCEL_ENV || "").trim()
  );
}

function stagingPublishableKey() {
  return (
    env("HAVKAR_STAGING_PUBLISHABLE_KEY") ||
    env("HAVKAR_STAGING_ANON_KEY") ||
    "sb_publishable_a7paZ5jrvFIGYABCY05w3g_c16W9hz8"
  );
}

function getAdminClient(req) {
  if (isPreviewRuntime()) {
    const configured = env("SUPABASE_URL");
    const stagingUrl =
      env("HAVKAR_STAGING_SUPABASE_URL") ||
      (configured.includes(STAGING_SUPABASE_HOST) ? configured : "") ||
      "https://" + STAGING_SUPABASE_HOST;
    const stagingService =
      env("HAVKAR_STAGING_SERVICE_ROLE_KEY") ||
      (configured.includes(STAGING_SUPABASE_HOST)
        ? env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY")
        : "");
    if (hostOf(stagingUrl) !== STAGING_SUPABASE_HOST || hostOf(stagingUrl) === PRODUCTION_SUPABASE_HOST) {
      return { ok: false, error: "preview_must_not_use_production_supabase" };
    }
    if (!stagingService) {
      if (canUseLocalStagingUserClient()) {
        const publishable = stagingPublishableKey();
        const token = bearerToken(req);
        const headers = token ? { Authorization: "Bearer " + token } : {};
        return {
          ok: true,
          local_user_client: true,
          client: createClient(stagingUrl, publishable, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers }
          })
        };
      }
      return { ok: false, error: "staging_supabase_config_missing" };
    }
    return {
      ok: true,
      client: createClient(stagingUrl, stagingService, {
        auth: { persistSession: false, autoRefreshToken: false }
      })
    };
  }
  const url = env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL");
  const service =
    env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SERVICE_KEY");
  if (!url || !service) {
    return { ok: false, error: "supabase_config_missing" };
  }
  return {
    ok: true,
    client: createClient(url, service, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  };
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function actionOf(req) {
  return String(
    (req.query && req.query.action) ||
      (req.body && req.body.action) ||
      "health_status"
  ).trim();
}

function bodyOf(req) {
  return (req && req.body) || {};
}

function bearerToken(req) {
  const auth = String((req && req.headers && req.headers.authorization) || "");
  if (!auth.toLowerCase().startsWith("bearer ")) return "";
  return auth.slice(7).trim();
}

async function authenticateBearer(req, db) {
  const token = bearerToken(req);
  if (!token) return { ok: false, error: "missing_bearer_token", httpStatus: 401 };
  let client = db;
  if (isPreviewRuntime()) {
    const preview = require("./havkar-preview-supabase.cjs");
    const authClient = preview.previewAuthClient();
    if (!authClient.ok || !authClient.client || preview.isProductionSupabaseUrl(authClient.url)) {
      return {
        ok: false,
        error: authClient.error || "preview_must_not_use_production_supabase",
        httpStatus: 503
      };
    }
    client = authClient.client;
  }
  if (!client) {
    return { ok: false, error: "supabase_config_missing", httpStatus: 503 };
  }
  const { data, error } = await client.auth.getUser(token);
  if (error || !data || !data.user) {
    return { ok: false, error: "invalid_or_expired_session", httpStatus: 401 };
  }
  return { ok: true, user: data.user };
}

function categoryById(id) {
  return HEALTH_CATEGORIES.find((c) => c.id === id) || null;
}

function normalizeProviderInsert(payload, userId) {
  const categoryId = String(payload.category_id || "").trim();
  const cat = categoryById(categoryId);
  if (!cat) return { ok: false, error: "invalid_category_id" };
  const displayName = String(payload.display_name || "").trim();
  if (displayName.length < 2) return { ok: false, error: "display_name_required" };
  const licenseNumber = String(payload.license_number || "").trim();
  const licenseJurisdiction = String(payload.license_jurisdiction || "").trim();
  if (cat.regulated && (!licenseNumber || !licenseJurisdiction)) {
    return { ok: false, error: "license_number_and_jurisdiction_required" };
  }

  const providerKind =
    cat.group === "pharmacy"
      ? "pharmacy"
      : cat.group === "doctors"
        ? "doctor"
        : cat.group === "herbal"
          ? "herbal"
          : cat.group === "diagnostics"
            ? "diagnostics"
            : cat.group === "travel"
              ? "travel"
              : cat.group === "information"
                ? "information"
                : cat.group === "care"
                  ? "care"
                  : "facility";

  const subscriptionRequired =
    cat.subscription_required === false
      ? false
      : ["gp", "specialist", "surgeon", "dentist", "psychiatrist", "psychologist", "cosmetic", "hair_transplant", "plastic", "fertility", "rare_disease", "pharmacy", "pharmacy_24h"].indexOf(categoryId) !== -1;

  return {
    ok: true,
    row: {
      user_id: userId,
      display_name: displayName.slice(0, 200),
      category_id: categoryId,
      provider_kind: providerKind,
      specialties: Array.isArray(payload.specialties)
        ? payload.specialties.map((s) => String(s).slice(0, 80)).slice(0, 20)
        : [],
      languages: Array.isArray(payload.languages)
        ? payload.languages.map((s) => String(s).slice(0, 16)).slice(0, 20)
        : [],
      country_code: String(payload.country_code || "")
        .trim()
        .toUpperCase()
        .slice(0, 2) || null,
      region: String(payload.region || "").trim().slice(0, 120) || null,
      city: String(payload.city || "").trim().slice(0, 120) || null,
      address: String(payload.address || "").trim().slice(0, 300) || null,
      latitude:
        payload.latitude != null && Number.isFinite(Number(payload.latitude))
          ? Number(payload.latitude)
          : null,
      longitude:
        payload.longitude != null && Number.isFinite(Number(payload.longitude))
          ? Number(payload.longitude)
          : null,
      license_number: String(payload.license_number || "").trim().slice(0, 120) || null,
      license_jurisdiction:
        String(payload.license_jurisdiction || "").trim().slice(0, 120) || null,
      license_document_path:
        String(payload.license_document_path || "").trim().slice(0, 500) || null,
      organization_legal_name:
        String(payload.organization_legal_name || "").trim().slice(0, 200) || null,
      business_registration_id:
        String(payload.business_registration_id || "").trim().slice(0, 120) || null,
      license_status: "pending",
      bio: String(payload.bio || "").trim().slice(0, 4000) || null,
      website: String(payload.website || "").trim().slice(0, 300) || null,
      phone: String(payload.phone || "").trim().slice(0, 60) || null,
      accepts_insurance:
        typeof payload.accepts_insurance === "boolean"
          ? payload.accepts_insurance
          : null,
      accessibility_notes:
        String(payload.accessibility_notes || "").trim().slice(0, 1000) || null,
      self_reported_stats: {
        label: "self_reported_not_independently_verified",
        values: payload.self_reported_stats && typeof payload.self_reported_stats === "object"
          ? payload.self_reported_stats
          : {}
      },
      publication_status: "pending_review",
      regulated: Boolean(cat.regulated),
      subscription_required: subscriptionRequired
    }
  };
}

function categoryIdsForGroup(group) {
  return HEALTH_CATEGORIES.filter((c) => c.group === group).map((c) => c.id);
}

const SEARCH_SELECT_BASE =
  "id,display_name,category_id,provider_kind,specialties,languages,country_code,region,city,address,latitude,longitude,license_status,regulated,accepts_insurance,accessibility_notes,publication_status";
const SEARCH_SELECT_HOURS = SEARCH_SELECT_BASE + ",opening_hours,hours_timezone";

function safeIlike(value) {
  return String(value || "")
    .replace(/[%_,]/g, " ")
    .trim()
    .slice(0, 80);
}

function parseHm(value) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

function weekdayKey(date, timeZone) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      timeZone: timeZone || "UTC"
    })
      .format(date)
      .toLowerCase()
      .slice(0, 3);
  } catch (_e) {
    return ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][date.getUTCDay()];
  }
}

function minutesInZone(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: timeZone || "UTC"
    }).formatToParts(date);
    const hour = Number((parts.find((p) => p.type === "hour") || {}).value);
    const minute = Number((parts.find((p) => p.type === "minute") || {}).value);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
      return date.getUTCHours() * 60 + date.getUTCMinutes();
    }
    return hour * 60 + minute;
  } catch (_e) {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
}

function sanitizeOpeningHours(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "string") {
    const note = raw.trim().slice(0, 500);
    return note ? { note: note, source: "provider_reported" } : null;
  }
  if (typeof raw !== "object") return null;
  const out = { source: "provider_reported" };
  if (raw.note) out.note = String(raw.note).trim().slice(0, 500);
  if (raw.timezone) out.timezone = String(raw.timezone).trim().slice(0, 80);
  if (raw.weekly && typeof raw.weekly === "object") {
    const weekly = {};
    ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].forEach((day) => {
      const ranges = raw.weekly[day];
      if (!Array.isArray(ranges)) return;
      weekly[day] = ranges
        .slice(0, 4)
        .map((pair) => {
          if (!Array.isArray(pair) || pair.length < 2) return null;
          const start = String(pair[0] || "").trim();
          const end = String(pair[1] || "").trim();
          if (parseHm(start) == null || parseHm(end) == null) return null;
          return [start, end];
        })
        .filter(Boolean);
    });
    if (Object.keys(weekly).length) out.weekly = weekly;
  }
  if (!out.note && !out.weekly) return null;
  return out;
}

function isHealthOpenNow(row, now) {
  const hours = row && row.opening_hours;
  if (!hours || typeof hours !== "object" || !hours.weekly) return false;
  const tz = row.hours_timezone || hours.timezone;
  if (!tz) return false;
  const when = now instanceof Date ? now : new Date();
  const day = weekdayKey(when, tz);
  const ranges = hours.weekly[day];
  if (!Array.isArray(ranges) || !ranges.length) return false;
  const nowMin = minutesInZone(when, tz);
  return ranges.some((pair) => {
    if (!Array.isArray(pair) || pair.length < 2) return false;
    const start = parseHm(pair[0]);
    const end = parseHm(pair[1]);
    if (start == null || end == null) return false;
    if (end < start) return nowMin >= start || nowMin < end;
    return nowMin >= start && nowMin < end;
  });
}

function rowMatchesQuery(row, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return true;
  const hay = [
    row.display_name,
    row.city,
    row.region,
    row.address,
    row.category_id,
    ...(Array.isArray(row.specialties) ? row.specialties : [])
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.indexOf(needle) !== -1;
}

async function notifyHealthUser(db, userId, title, message, actionUrl, referenceId) {
  if (!userId) return;
  try {
    await db.from("notifications").insert({
      user_id: userId,
      type: "system",
      title: String(title || "HAVKAR Health").slice(0, 160),
      message: String(message || "").slice(0, 500),
      is_read: false,
      action_url: actionUrl || "/health.html",
      reference_id: referenceId ? String(referenceId) : null,
      metadata: { section: "health" }
    });
  } catch (_e) {
    /* Notifications are best-effort and must not block booking. */
  }
}

async function searchProviders(db, filters) {
  function buildQuery(selectCols) {
    let q = db
      .from("health_providers")
      .select(selectCols)
      .eq("publication_status", "published")
      .limit(100);

    if (filters.category_id) q = q.eq("category_id", filters.category_id);
    if (filters.category_group) {
      const ids = categoryIdsForGroup(filters.category_group);
      if (ids.length) q = q.in("category_id", ids);
    }
    if (filters.country_code) q = q.eq("country_code", filters.country_code);
    if (filters.region) q = q.ilike("region", "%" + safeIlike(filters.region) + "%");
    if (filters.city) q = q.ilike("city", "%" + safeIlike(filters.city) + "%");
    if (filters.address) q = q.ilike("address", "%" + safeIlike(filters.address) + "%");
    if (filters.verified_only) q = q.eq("license_status", "verified");
    if (filters.accepts_insurance === true) q = q.eq("accepts_insurance", true);
    if (filters.language) {
      q = q.contains("languages", [filters.language]);
    }
    return q;
  }

  let { data, error } = await buildQuery(SEARCH_SELECT_HOURS);
  let hoursAvailable = true;
  if (error && /opening_hours|hours_timezone|column .* does not exist/i.test(error.message || "")) {
    hoursAvailable = false;
    ({ data, error } = await buildQuery(SEARCH_SELECT_BASE));
  }
  if (error) {
    if (
      /relation .* does not exist/i.test(error.message || "") ||
      error.code === "42P01"
    ) {
      return { ok: true, results: [], note: "health_providers_table_pending_migration" };
    }
    return { ok: false, error: error.message || "search_failed" };
  }

  let rows = data || [];
  rows = rows.filter((r) => !r.regulated || r.license_status === "verified");
  if (filters.q) {
    rows = rows.filter((r) => rowMatchesQuery(r, filters.q));
  }
  if (filters.accessibility_required) {
    rows = rows.filter(
      (r) => r.accessibility_notes && String(r.accessibility_notes).trim()
    );
  }
  if (
    filters.latitude != null &&
    filters.longitude != null &&
    Number.isFinite(Number(filters.latitude)) &&
    Number.isFinite(Number(filters.longitude)) &&
    filters.distance_km != null
  ) {
    const lat = Number(filters.latitude);
    const lng = Number(filters.longitude);
    const maxKm = Number(filters.distance_km) || 50;
    rows = rows.filter((r) => {
      if (r.latitude == null || r.longitude == null) return false;
      const dlat = (Number(r.latitude) - lat) * 111;
      const dlng =
        (Number(r.longitude) - lng) * 111 * Math.cos((lat * Math.PI) / 180);
      return Math.sqrt(dlat * dlat + dlng * dlng) <= maxKm;
    });
  }

  if (filters.has_open_slots) {
    const ids = rows.map((r) => r.id);
    if (!ids.length) return { ok: true, results: [] };
    const { data: slots, error: sErr } = await db
      .from("health_availability_slots")
      .select("provider_id")
      .in("provider_id", ids)
      .eq("is_open", true)
      .gt("starts_at", new Date().toISOString());
    if (sErr) {
      if (/relation .* does not exist/i.test(sErr.message || "")) {
        return { ok: true, results: [], note: "availability_table_pending_migration" };
      }
      return { ok: false, error: sErr.message };
    }
    const open = new Set((slots || []).map((s) => s.provider_id));
    rows = rows.filter((r) => open.has(r.id));
  }

  if (filters.open_now) {
    if (!hoursAvailable) {
      return {
        ok: true,
        results: [],
        note: "opening_hours_migration_required"
      };
    }
    const now = new Date();
    rows = rows.filter((r) => isHealthOpenNow(r, now));
  }
  return {
    ok: true,
    results: rows,
    hours_available: hoursAvailable
  };
}

function rankingScore(row) {
  const reviewCount = Number(row.review_count) || 0;
  const avg = Number(row.avg_rating) || 0;
  const verifiedBoost = row.license_status === "verified" ? 2 : 0;
  const confidence =
    reviewCount <= 0 ? 0 : Math.min(1, Math.log10(reviewCount + 1) / 2);
  // Bayesian-ish shrink toward neutral 3.0; never boost by subscription.
  const shrunk = 3 + (avg - 3) * confidence;
  return Number((shrunk + verifiedBoost * 0.15).toFixed(4));
}

async function ownProvider(db, userId, providerId) {
  const { data, error } = await db
    .from("health_providers")
    .select("id,user_id,category_id,publication_status,license_status")
    .eq("id", providerId)
    .maybeSingle();
  if (error || !data) return { ok: false, error: "provider_not_found" };
  if (data.user_id !== userId) return { ok: false, error: "forbidden" };
  return { ok: true, provider: data };
}

async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { ok: false, error: "method_not_allowed" });
  }

  const action = actionOf(req);
  const body = bodyOf(req);

  if (action === "health_status" || action === "health_catalog") {
    return send(res, 200, {
      ok: true,
      action,
      module: "health",
      categories: HEALTH_CATEGORIES,
      subscriptions: subscriptionCatalog(process.env),
      ranking: rankingMethodology(),
      platform_role: platformRoleNotice(),
      patients_platform_fee: "free",
      live_billing_enabled: healthLiveBillingEnabled(process.env),
      charge_allowed_now: false,
      video_consultations: {
        status: "BLOCKED",
        reason:
          "Secure clinical voice/video requires contracted telehealth infrastructure, jurisdiction gating and explicit consent flows before activation."
      },
      emergency:
        "HAVKAR is not an emergency provider. Contact local emergency services for urgent care."
    });
  }

  if (action === "health_subscriptions") {
    return send(res, 200, subscriptionCatalog(process.env));
  }

  if (action === "health_ranking_method") {
    return send(res, 200, rankingMethodology());
  }

  if (action === "health_medicine_search") {
    const q = String(body.q || (req.query && req.query.q) || "")
      .trim()
      .toLowerCase();
    const results = !q
      ? MEDICINE_ENTRIES.slice()
      : MEDICINE_ENTRIES.filter((e) => {
          const blob = (
            e.generic_name +
            " " +
            (e.latin_name || "") +
            " " +
            (e.brand_examples || []).join(" ") +
            " " +
            (e.active_ingredients || []).join(" ")
          ).toLowerCase();
          return blob.indexOf(q) !== -1;
        });
    return send(res, 200, {
      ok: true,
      action: "health_medicine_search",
      sells_medicines: false,
      autonomous_diagnosis: false,
      results,
      empty_note:
        results.length === 0
          ? "No curated encyclopedia entry matches. HAVKAR does not invent medicines or cure claims."
          : null
    });
  }

  if (action === "health_travel_search") {
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) {
      return send(res, 200, {
        ok: true,
        action: "health_travel_search",
        results: [],
        note: "Directory empty until verified medical-travel providers are published. No fabricated destinations or prices."
      });
    }
    const filters = {
      category_id: "medical_travel",
      country_code: String(body.destination_country || body.country_code || "")
        .trim()
        .toUpperCase()
        .slice(0, 2) || null,
      q: String(body.specialty || body.q || "").trim() || null,
      verified_only: body.verified_only !== false
    };
    const found = await searchProviders(dbWrap.client, filters);
    if (!found.ok) return send(res, 500, { ok: false, error: found.error });
    return send(res, 200, {
      ok: true,
      action: "health_travel_search",
      results: found.results || [],
      note:
        "Provider-reported costs and visas are never fabricated. Follow-up and documentation requirements must come from the verified provider."
    });
  }

  if (action === "health_search") {
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) {
      return send(res, 200, {
        ok: true,
        action: "health_search",
        patients_platform_fee: "free",
        results: [],
        note: "Search ready. No invented providers. Publish verified providers after migration + review."
      });
    }
    const filters = {
      q: String(body.q || "").trim() || null,
      city: String(body.city || "").trim() || null,
      region: String(body.region || "").trim() || null,
      country_code: String(body.country_code || "")
        .trim()
        .toUpperCase()
        .slice(0, 2) || null,
      category_id: String(body.category_id || "").trim() || null,
      category_group: String(body.category_group || "").trim() || null,
      language: String(body.language || "").trim() || null,
      verified_only: Boolean(body.verified_only),
      accepts_insurance: body.accepts_insurance === true,
      accessibility_required: body.accessibility_required === true,
      has_open_slots: body.has_open_slots === true,
      open_now: body.open_now === true,
      address: String(body.address || "").trim() || null,
      latitude: body.latitude,
      longitude: body.longitude,
      distance_km: body.distance_km != null ? Number(body.distance_km) : null
    };
    const found = await searchProviders(dbWrap.client, filters);
    if (!found.ok) return send(res, 500, { ok: false, error: found.error });
    return send(res, 200, {
      ok: true,
      action: "health_search",
      patients_platform_fee: "free",
      results: found.results || [],
      note: found.note || null
    });
  }

  if (action === "health_provider_get") {
    const id = String(body.id || (req.query && req.query.id) || "").trim();
    if (!id) return send(res, 400, { ok: false, error: "id_required" });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    let { data, error } = await dbWrap.client
      .from("health_providers")
      .select(
        "id,display_name,category_id,provider_kind,specialties,languages,country_code,region,city,address,latitude,longitude,license_status,license_jurisdiction,regulated,bio,website,accepts_insurance,accessibility_notes,self_reported_stats,publication_status,opening_hours,hours_timezone"
      )
      .eq("id", id)
      .eq("publication_status", "published")
      .maybeSingle();
    if (error && /opening_hours|hours_timezone|column .* does not exist/i.test(error.message || "")) {
      const retry = await dbWrap.client
        .from("health_providers")
        .select(
          "id,display_name,category_id,provider_kind,specialties,languages,country_code,region,city,address,latitude,longitude,license_status,license_jurisdiction,regulated,bio,website,accepts_insurance,accessibility_notes,self_reported_stats,publication_status"
        )
        .eq("id", id)
        .eq("publication_status", "published")
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 404, { ok: false, error: "provider_not_found" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    if (!data) return send(res, 404, { ok: false, error: "provider_not_found" });
    return send(res, 200, {
      ok: true,
      provider: data,
      self_reported_label:
        "Any self-reported statistics are provider-declared and not independently verified by HAVKAR."
    });
  }

  if (action === "health_provider_register") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const prepared = normalizeProviderInsert(body, auth.user.id);
    if (!prepared.ok) return send(res, 400, { ok: false, error: prepared.error });
    const { data, error } = await dbWrap.client
      .from("health_providers")
      .insert(prepared.row)
      .select("id,publication_status,license_status,subscription_required,category_id")
      .single();
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 503, {
          ok: false,
          error: "health_providers_migration_required",
          note: "Migration is in repo; not silently applied to production from this handler."
        });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, {
      ok: true,
      action: "health_provider_register",
      provider: data,
      billing: {
        live_billing_enabled: false,
        charge_allowed_now: false,
        note: "Subscription catalog is proposed only. No automatic charge."
      }
    });
  }

  if (action === "health_appointment_request") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });

    const providerId = String(body.provider_id || "").trim();
    const startsAt = String(body.starts_at || "").trim();
    const endsAt = String(body.ends_at || "").trim();
    const modality = String(body.modality || "in_person").trim();
    if (!providerId || !startsAt || !endsAt) {
      return send(res, 400, { ok: false, error: "provider_and_time_required" });
    }
    if (["voice", "video"].indexOf(modality) !== -1) {
      return send(res, 409, {
        ok: false,
        error: "telehealth_blocked",
        status: "BLOCKED",
        reason:
          "Voice/video consultations stay blocked until contracted telehealth infrastructure and jurisdiction requirements are satisfied."
      });
    }
    if (!(new Date(endsAt) > new Date(startsAt))) {
      return send(res, 400, { ok: false, error: "invalid_time_range" });
    }

    const { data: provider, error: pErr } = await dbWrap.client
      .from("health_providers")
      .select("id,user_id,publication_status,license_status")
      .eq("id", providerId)
      .maybeSingle();
    if (pErr || !provider || provider.publication_status !== "published") {
      return send(res, 404, { ok: false, error: "provider_not_available" });
    }

    const { data, error } = await dbWrap.client
      .from("health_appointments")
      .insert({
        provider_id: providerId,
        patient_user_id: auth.user.id,
        starts_at: startsAt,
        ends_at: endsAt,
        status: "requested",
        modality: modality === "message" ? "message" : "in_person",
        notes: String(body.notes || "").trim().slice(0, 1000) || null
      })
      .select("id,status,starts_at,ends_at,modality")
      .single();

    if (error) {
      if (/duplicate|unique/i.test(error.message || "")) {
        return send(res, 409, {
          ok: false,
          error: "slot_conflict",
          note: "Another appointment already occupies this provider slot."
        });
      }
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 503, { ok: false, error: "health_appointments_migration_required" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }

    await notifyHealthUser(
      dbWrap.client,
      provider.user_id,
      "HAVKAR Health appointment",
      "A patient requested an appointment. Open the provider dashboard to review it.",
      "/health-dashboard.html",
      data.id
    );
    await notifyHealthUser(
      dbWrap.client,
      auth.user.id,
      "HAVKAR Health appointment",
      "Your appointment request was received. Patient platform fee: free.",
      "/health.html",
      data.id
    );

    return send(res, 200, {
      ok: true,
      action: "health_appointment_request",
      appointment: data,
      patient_platform_fee: "free",
      note: "Medical treatment costs are third-party and separate from HAVKAR platform fees."
    });
  }

  if (action === "health_subscribe_checkout") {
    return send(res, 403, {
      ok: false,
      error: "health_live_billing_off",
      live_billing_enabled: healthLiveBillingEnabled(process.env),
      charge_allowed_now: false,
      note:
        "Owner-approved proposed pricing is catalog-only. Live subscription charging stays OFF until final Owner approval of pricing and billing implementation."
    });
  }

  if (action === "health_telehealth_status") {
    const th = telehealthStatus(process.env);
    // Never return TURN username/credential to the public client.
    const readinessPublic = th.readiness
      ? {
          ...th.readiness,
          ice: {
            turn_configured: Boolean(
              th.readiness.ice && th.readiness.ice.turn_configured
            ),
            note:
              (th.readiness.ice && th.readiness.ice.note) ||
              "Public STUN only until HAVKAR_TURN_* secrets are bound.",
            stun_only: !(th.readiness.ice && th.readiness.ice.turn_configured)
          }
        }
      : th.readiness;
    return send(res, 200, {
      ok: true,
      action: "health_telehealth_status",
      messaging: { status: "available", modality: "text_only" },
      voice: {
        status: th.voice,
        reason: th.blocker
      },
      video: {
        status: th.video,
        reason: th.blocker
      },
      public_clinical_sessions_allowed: th.public_clinical_sessions_allowed === true,
      authorized_test_sessions_allowed: th.authorized_test_sessions_allowed === true,
      readiness: readinessPublic,
      features: th.features,
      external_secrets_required: Array.isArray(th.external_secrets_required)
        ? th.external_secrets_required
        : [],
      ui: "/health-telehealth.html"
    });
  }

  if (action === "health_telehealth_session_create") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });

    const appointmentId = String(body.appointment_id || "").trim();
    const providerId = String(body.provider_id || "").trim();
    const modality = String(body.modality || "video").trim();
    if (!appointmentId || !providerId) {
      return send(res, 400, { ok: false, error: "appointment_and_provider_required" });
    }

    const { data: appt, error: aErr } = await dbWrap.client
      .from("health_appointments")
      .select("id,provider_id,patient_user_id,status,modality")
      .eq("id", appointmentId)
      .maybeSingle();
    if (aErr && /relation .* does not exist/i.test(aErr.message || "")) {
      return send(res, 503, { ok: false, error: "health_appointments_migration_required" });
    }
    if (!appt || appt.provider_id !== providerId) {
      return send(res, 404, { ok: false, error: "appointment_not_found" });
    }
    const owned = await ownProvider(dbWrap.client, auth.user.id, providerId);
    const isPatient = appt.patient_user_id === auth.user.id;
    if (!owned.ok && !isPatient) {
      return send(res, 403, { ok: false, error: "not_appointment_participant" });
    }

    const { data: provider } = await dbWrap.client
      .from("health_providers")
      .select("id,license_status,publication_status,country_code")
      .eq("id", providerId)
      .maybeSingle();
    if (!provider || provider.publication_status !== "published") {
      return send(res, 404, { ok: false, error: "provider_not_available" });
    }
    if (provider.license_status !== "verified") {
      return send(res, 403, {
        ok: false,
        error: "provider_license_not_verified",
        note: "Verified doctor/provider license required before telehealth sessions."
      });
    }

    const created = createTelehealthSession(
      {
        appointment_id: appointmentId,
        provider_id: providerId,
        patient_user_id: appt.patient_user_id,
        modality,
        consent_acknowledged: body.consent_acknowledged === true,
        actor_user_id: auth.user.id,
        jurisdiction: provider.country_code || null
      },
      process.env
    );
    if (!created.ok) {
      return send(res, created.error === "consent_required" ? 400 : 409, created);
    }

    // Persist session metadata only (no media / no clinical content).
    const { error: logErr } = await dbWrap.client.from("health_telehealth_sessions").insert({
      id: created.session.id,
      appointment_id: appointmentId,
      provider_id: providerId,
      patient_user_id: appt.patient_user_id,
      modality: created.session.modality,
      mode: created.session.mode,
      status: "waiting_room",
      recording: "OFF",
      created_by: auth.user.id
    });
    if (logErr && !/relation .* does not exist/i.test(logErr.message || "")) {
      return send(res, 500, { ok: false, error: logErr.message });
    }

    const { stripIceSecrets } = require("./telehealth-adapter.cjs");
    return send(res, 200, stripIceSecrets({
      ok: true,
      ...created,
      privacy: {
        media_recording_default: "OFF",
        session_log_excludes_media: true,
        gdpr_minimization: true
      }
    }));
  }

  if (action === "health_telehealth_session_end") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const sessionId = String(body.session_id || "").trim();
    const ended = endTelehealthSession(sessionId);
    if (!ended.ok) return send(res, 400, ended);
    await dbWrap.client
      .from("health_telehealth_sessions")
      .update({ status: "ended", ended_at: ended.ended_at, media_recorded: false })
      .eq("id", sessionId);
    return send(res, 200, ended);
  }

  if (action === "health_my_providers") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const { data, error } = await dbWrap.client
      .from("health_providers")
      .select(
        "id,display_name,category_id,provider_kind,city,country_code,license_status,publication_status,subscription_required,regulated,updated_at"
      )
      .eq("user_id", auth.user.id)
      .order("updated_at", { ascending: false });
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, providers: [], note: "migration_pending" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, {
      ok: true,
      providers: data || [],
      billing: { live_billing_enabled: false, charge_allowed_now: false }
    });
  }

  if (action === "health_provider_update") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || body.id || "").trim();
    const owned = await ownProvider(dbWrap.client, auth.user.id, providerId);
    if (!owned.ok) return send(res, owned.error === "forbidden" ? 403 : 404, { ok: false, error: owned.error });

    const patch = {
      updated_at: new Date().toISOString()
    };
    ["bio", "website", "phone", "address", "city", "region", "accessibility_notes"].forEach((k) => {
      if (body[k] != null) patch[k] = String(body[k]).trim().slice(0, k === "bio" ? 4000 : 300);
    });
    if (body.country_code != null) {
      patch.country_code = String(body.country_code).trim().toUpperCase().slice(0, 2) || null;
    }
    if (typeof body.accepts_insurance === "boolean") patch.accepts_insurance = body.accepts_insurance;
    if (Array.isArray(body.languages)) {
      patch.languages = body.languages.map((s) => String(s).slice(0, 16)).slice(0, 20);
    }
    if (Array.isArray(body.specialties)) {
      patch.specialties = body.specialties.map((s) => String(s).slice(0, 80)).slice(0, 20);
    }
    if (body.latitude != null && Number.isFinite(Number(body.latitude))) {
      patch.latitude = Number(body.latitude);
    }
    if (body.longitude != null && Number.isFinite(Number(body.longitude))) {
      patch.longitude = Number(body.longitude);
    }
    if (body.self_reported_stats && typeof body.self_reported_stats === "object") {
      patch.self_reported_stats = {
        label: "self_reported_not_independently_verified",
        values: body.self_reported_stats
      };
    }
    if (Object.prototype.hasOwnProperty.call(body, "opening_hours")) {
      patch.opening_hours = sanitizeOpeningHours(body.opening_hours);
    }
    if (body.hours_timezone != null) {
      patch.hours_timezone = String(body.hours_timezone).trim().slice(0, 80) || null;
    }
    // Providers cannot self-verify license or publish without review.
    if (body.request_publication === true) {
      patch.publication_status = "pending_review";
    }

    const { data, error } = await dbWrap.client
      .from("health_providers")
      .update(patch)
      .eq("id", providerId)
      .eq("user_id", auth.user.id)
      .select("id,publication_status,license_status,updated_at")
      .single();
    if (error) {
      if (/opening_hours|hours_timezone|column .* does not exist/i.test(error.message || "")) {
        return send(res, 503, { ok: false, error: "opening_hours_migration_required" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, { ok: true, provider: data });
  }

  if (action === "health_license_submit") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || "").trim();
    const owned = await ownProvider(dbWrap.client, auth.user.id, providerId);
    if (!owned.ok) return send(res, owned.error === "forbidden" ? 403 : 404, { ok: false, error: owned.error });
    const licenseNumber = String(body.license_number || "").trim().slice(0, 120);
    const jurisdiction = String(body.license_jurisdiction || "").trim().slice(0, 120);
    if (!licenseNumber || !jurisdiction) {
      return send(res, 400, { ok: false, error: "license_number_and_jurisdiction_required" });
    }
    const licensePatch = {
      license_number: licenseNumber,
      license_jurisdiction: jurisdiction,
      license_status: "pending",
      verification_notes: String(body.notes || "").trim().slice(0, 1000) || null,
      updated_at: new Date().toISOString()
    };
    if (body.license_document_path != null) {
      licensePatch.license_document_path = String(body.license_document_path)
        .trim()
        .slice(0, 500) || null;
    }
    const { data, error } = await dbWrap.client
      .from("health_providers")
      .update(licensePatch)
      .eq("id", providerId)
      .select("id,license_status,license_jurisdiction,license_document_path")
      .single();
    if (error) return send(res, 500, { ok: false, error: error.message });
    await dbWrap.client.from("health_license_audits").insert({
      provider_id: providerId,
      actor_user_id: auth.user.id,
      action: "license_submit",
      from_status: owned.provider.license_status,
      to_status: "pending",
      notes: "Provider submitted license for jurisdiction verification."
    });
    return send(res, 200, {
      ok: true,
      provider: data,
      note: "License marked pending. Manual jurisdiction verification required before verified label."
    });
  }

  if (action === "health_owner_queue") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    if (!isOwnerIdentity(auth.user)) {
      return send(res, 403, { ok: false, error: "owner_only" });
    }
    const { data, error } = await dbWrap.client
      .from("health_providers")
      .select(
        "id,display_name,category_id,provider_kind,city,country_code,region,license_number,license_jurisdiction,license_status,publication_status,verification_notes,license_document_path,updated_at,created_at"
      )
      .or("license_status.eq.pending,publication_status.eq.pending_review")
      .order("updated_at", { ascending: true })
      .limit(200);
    if (error) {
      if (/license_document_path|column .* does not exist/i.test(error.message || "")) {
        const retry = await dbWrap.client
          .from("health_providers")
          .select(
            "id,display_name,category_id,provider_kind,city,country_code,region,license_number,license_jurisdiction,license_status,publication_status,verification_notes,updated_at,created_at"
          )
          .or("license_status.eq.pending,publication_status.eq.pending_review")
          .order("updated_at", { ascending: true })
          .limit(200);
        if (retry.error) {
          if (/relation .* does not exist/i.test(retry.error.message || "")) {
            return send(res, 200, { ok: true, providers: [], note: "migration_pending" });
          }
          return send(res, 500, { ok: false, error: retry.error.message });
        }
        return send(res, 200, { ok: true, providers: retry.data || [] });
      }
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, providers: [], note: "migration_pending" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, { ok: true, providers: data || [] });
  }

  if (action === "health_owner_verify_license") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    if (!isOwnerIdentity(auth.user)) {
      return send(res, 403, { ok: false, error: "owner_only" });
    }
    const providerId = String(body.provider_id || "").trim();
    const toStatus = String(body.to_status || "").trim();
    if (["verified", "rejected", "suspended", "pending"].indexOf(toStatus) === -1) {
      return send(res, 400, { ok: false, error: "invalid_to_status" });
    }
    const { data: existing } = await dbWrap.client
      .from("health_providers")
      .select("id,license_status,publication_status,category_id,regulated,license_number,license_jurisdiction,user_id")
      .eq("id", providerId)
      .maybeSingle();
    if (!existing) return send(res, 404, { ok: false, error: "provider_not_found" });
    const patch = {
      license_status: toStatus,
      verification_notes: String(body.notes || "").trim().slice(0, 1000) || null,
      updated_at: new Date().toISOString()
    };
    if (toStatus === "verified" && body.publish === true) {
      const cat = categoryById(existing.category_id);
      if (
        (existing.regulated || (cat && cat.regulated)) &&
        (!String(existing.license_number || "").trim() ||
          !String(existing.license_jurisdiction || "").trim())
      ) {
        return send(res, 409, {
          ok: false,
          error: "license_required_before_publish",
          note: "Regulated providers cannot be published without license number and jurisdiction."
        });
      }
      patch.publication_status = "published";
    }
    if (toStatus === "rejected" || toStatus === "suspended") {
      patch.publication_status = "suspended";
    }
    const { data, error } = await dbWrap.client
      .from("health_providers")
      .update(patch)
      .eq("id", providerId)
      .select("id,license_status,publication_status")
      .single();
    if (error) return send(res, 500, { ok: false, error: error.message });
    await dbWrap.client.from("health_license_audits").insert({
      provider_id: providerId,
      actor_user_id: auth.user.id,
      action: "owner_verify",
      from_status: existing.license_status,
      to_status: toStatus,
      notes: String(body.notes || "").trim().slice(0, 1000) || null
    });
    return send(res, 200, { ok: true, provider: data });
  }

  if (action === "health_availability_set") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || "").trim();
    const owned = await ownProvider(dbWrap.client, auth.user.id, providerId);
    if (!owned.ok) return send(res, owned.error === "forbidden" ? 403 : 404, { ok: false, error: owned.error });
    const startsAt = String(body.starts_at || "").trim();
    const endsAt = String(body.ends_at || "").trim();
    const modality = String(body.modality || "in_person").trim();
    if (!startsAt || !endsAt || !(new Date(endsAt) > new Date(startsAt))) {
      return send(res, 400, { ok: false, error: "invalid_time_range" });
    }
    if (modality !== "in_person" && modality !== "message") {
      return send(res, 409, {
        ok: false,
        error: "telehealth_blocked",
        status: "BLOCKED",
        reason: "Only in_person and message slots can be opened until telehealth is contracted."
      });
    }
    const { data, error } = await dbWrap.client
      .from("health_availability_slots")
      .upsert(
        {
          provider_id: providerId,
          starts_at: startsAt,
          ends_at: endsAt,
          modality,
          is_open: body.is_open === false ? false : true
        },
        { onConflict: "provider_id,starts_at" }
      )
      .select("id,provider_id,starts_at,ends_at,modality,is_open")
      .single();
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 503, { ok: false, error: "availability_migration_required" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, { ok: true, slot: data });
  }

  if (action === "health_availability_list") {
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || (req.query && req.query.provider_id) || "").trim();
    if (!providerId) return send(res, 400, { ok: false, error: "provider_id_required" });
    const { data, error } = await dbWrap.client
      .from("health_availability_slots")
      .select("id,provider_id,starts_at,ends_at,modality,is_open")
      .eq("provider_id", providerId)
      .eq("is_open", true)
      .gt("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: true })
      .limit(100);
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, slots: [], note: "migration_pending" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, { ok: true, slots: data || [], patients_platform_fee: "free" });
  }

  if (action === "health_appointment_update") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const appointmentId = String(body.appointment_id || "").trim();
    const toStatus = String(body.status || "").trim();
    if (["confirmed", "cancelled", "completed", "no_show"].indexOf(toStatus) === -1) {
      return send(res, 400, { ok: false, error: "invalid_status" });
    }
    const { data: appt, error: aErr } = await dbWrap.client
      .from("health_appointments")
      .select("id,provider_id,patient_user_id,status,modality")
      .eq("id", appointmentId)
      .maybeSingle();
    if (aErr || !appt) return send(res, 404, { ok: false, error: "appointment_not_found" });
    const owned = await ownProvider(dbWrap.client, auth.user.id, appt.provider_id);
    const isPatient = appt.patient_user_id === auth.user.id;
    if (!owned.ok && !isPatient) return send(res, 403, { ok: false, error: "forbidden" });
    if (isPatient && !owned.ok && toStatus !== "cancelled") {
      return send(res, 403, { ok: false, error: "patients_may_only_cancel" });
    }
    if (["voice", "video"].indexOf(appt.modality) !== -1) {
      return send(res, 409, { ok: false, error: "telehealth_blocked", status: "BLOCKED" });
    }
    const { data, error } = await dbWrap.client
      .from("health_appointments")
      .update({ status: toStatus, updated_at: new Date().toISOString() })
      .eq("id", appointmentId)
      .select("id,status,starts_at,ends_at,modality")
      .single();
    if (error) return send(res, 500, { ok: false, error: error.message });
    if (owned.ok) {
      const { data: providerRow } = await dbWrap.client
        .from("health_providers")
        .select("user_id")
        .eq("id", appt.provider_id)
        .maybeSingle();
      await notifyHealthUser(
        dbWrap.client,
        appt.patient_user_id,
        "HAVKAR Health appointment",
        "Your appointment status is now " + toStatus + ".",
        "/health.html",
        appointmentId
      );
      if (providerRow && providerRow.user_id && providerRow.user_id !== auth.user.id) {
        await notifyHealthUser(
          dbWrap.client,
          providerRow.user_id,
          "HAVKAR Health appointment",
          "An appointment status changed to " + toStatus + ".",
          "/health-dashboard.html",
          appointmentId
        );
      }
    } else if (isPatient && toStatus === "cancelled") {
      const { data: providerRow } = await dbWrap.client
        .from("health_providers")
        .select("user_id")
        .eq("id", appt.provider_id)
        .maybeSingle();
      await notifyHealthUser(
        dbWrap.client,
        providerRow && providerRow.user_id,
        "HAVKAR Health appointment",
        "A patient cancelled an appointment.",
        "/health-dashboard.html",
        appointmentId
      );
    }
    return send(res, 200, { ok: true, appointment: data, patient_platform_fee: "free" });
  }

  if (action === "health_appointments_list") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || "").trim();
    let q = dbWrap.client
      .from("health_appointments")
      .select("id,provider_id,patient_user_id,starts_at,ends_at,status,modality,created_at")
      .order("starts_at", { ascending: true })
      .limit(100);
    if (providerId) {
      const owned = await ownProvider(dbWrap.client, auth.user.id, providerId);
      if (!owned.ok) return send(res, 403, { ok: false, error: "forbidden" });
      q = q.eq("provider_id", providerId);
    } else {
      q = q.eq("patient_user_id", auth.user.id);
    }
    const { data, error } = await q;
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, appointments: [] });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, { ok: true, appointments: data || [], patient_platform_fee: "free" });
  }

  if (action === "health_message_send") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    if (body.consent_acknowledged !== true) {
      return send(res, 400, {
        ok: false,
        error: "consent_required",
        note: "Explicit consent is required before health messaging. Minimize health details."
      });
    }
    const providerId = String(body.provider_id || "").trim();
    const text = String(body.body || "").trim().slice(0, 2000);
    if (!providerId || !text) return send(res, 400, { ok: false, error: "provider_and_body_required" });
    const { data: provider } = await dbWrap.client
      .from("health_providers")
      .select("id,user_id,publication_status")
      .eq("id", providerId)
      .maybeSingle();
    if (!provider || provider.publication_status !== "published") {
      return send(res, 404, { ok: false, error: "provider_not_available" });
    }
    let patientUserId = String(body.patient_user_id || "").trim();
    if (provider.user_id === auth.user.id) {
      if (!patientUserId) return send(res, 400, { ok: false, error: "patient_user_id_required" });
    } else {
      patientUserId = auth.user.id;
    }
    const { data, error } = await dbWrap.client
      .from("health_messages")
      .insert({
        provider_id: providerId,
        patient_user_id: patientUserId,
        sender_user_id: auth.user.id,
        body: text,
        consent_acknowledged: true
      })
      .select("id,created_at,provider_id,patient_user_id,sender_user_id")
      .single();
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 503, { ok: false, error: "messages_migration_required" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    const recipientId =
      provider.user_id === auth.user.id ? patientUserId : provider.user_id;
    const recipientIsProvider = recipientId === provider.user_id;
    await notifyHealthUser(
      dbWrap.client,
      recipientId,
      "HAVKAR Health message",
      recipientIsProvider
        ? "You have a new written health message. Open the provider dashboard to read and reply."
        : "You have a new written health message. Open the provider profile to read it.",
      recipientIsProvider
        ? "/health-dashboard.html?provider_id=" +
            encodeURIComponent(providerId) +
            "&patient_user_id=" +
            encodeURIComponent(patientUserId)
        : "/health-provider.html?id=" + encodeURIComponent(providerId),
      data.id
    );
    return send(res, 200, {
      ok: true,
      message: data,
      patients_platform_fee: "free",
      telehealth: { voice: "BLOCKED", video: "BLOCKED" }
    });
  }

  if (action === "health_message_threads") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || "").trim();
    if (!providerId) return send(res, 400, { ok: false, error: "provider_id_required" });
    const owned = await ownProvider(dbWrap.client, auth.user.id, providerId);
    if (!owned.ok) return send(res, 403, { ok: false, error: "provider_owner_required" });
    const { data, error } = await dbWrap.client
      .from("health_messages")
      .select("id,patient_user_id,sender_user_id,created_at")
      .eq("provider_id", providerId)
      .order("created_at", { ascending: false })
      .limit(400);
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, threads: [] });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    const seen = new Map();
    (data || []).forEach((row) => {
      const pid = String(row.patient_user_id || "");
      if (!pid || seen.has(pid)) return;
      seen.set(pid, {
        patient_user_id: pid,
        last_message_at: row.created_at,
        last_sender_user_id: row.sender_user_id
      });
    });
    return send(res, 200, {
      ok: true,
      threads: Array.from(seen.values()),
      patients_platform_fee: "free"
    });
  }

  if (action === "health_message_list") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || "").trim();
    if (!providerId) return send(res, 400, { ok: false, error: "provider_id_required" });
    const owned = await ownProvider(dbWrap.client, auth.user.id, providerId);
    let patientUserId = String(body.patient_user_id || "").trim();
    if (owned.ok) {
      if (!patientUserId) return send(res, 400, { ok: false, error: "patient_user_id_required" });
    } else {
      patientUserId = auth.user.id;
    }
    const { data, error } = await dbWrap.client
      .from("health_messages")
      .select("id,body,sender_user_id,patient_user_id,created_at,consent_acknowledged")
      .eq("provider_id", providerId)
      .eq("patient_user_id", patientUserId)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, messages: [] });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, { ok: true, messages: data || [], patients_platform_fee: "free" });
  }

  if (action === "health_review_create") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || "").trim();
    const rating = Number(body.rating);
    if (!providerId || !Number.isFinite(rating) || rating < 1 || rating > 5) {
      return send(res, 400, { ok: false, error: "provider_and_rating_required" });
    }
    let verifiedVisit = false;
    let appointmentId = String(body.appointment_id || "").trim() || null;
    if (appointmentId) {
      const { data: appt } = await dbWrap.client
        .from("health_appointments")
        .select("id,patient_user_id,provider_id,status")
        .eq("id", appointmentId)
        .maybeSingle();
      if (
        appt &&
        appt.patient_user_id === auth.user.id &&
        appt.provider_id === providerId &&
        (appt.status === "completed" || appt.status === "confirmed")
      ) {
        verifiedVisit = true;
      } else {
        appointmentId = null;
      }
    }
    const { data: providerRow } = await dbWrap.client
      .from("health_providers")
      .select("id,user_id,publication_status")
      .eq("id", providerId)
      .maybeSingle();
    if (!providerRow || providerRow.publication_status !== "published") {
      return send(res, 404, { ok: false, error: "provider_not_found" });
    }
    if (providerRow.user_id === auth.user.id) {
      return send(res, 403, { ok: false, error: "cannot_review_own_profile" });
    }
    const { data: existingReview } = await dbWrap.client
      .from("health_reviews")
      .select("id")
      .eq("provider_id", providerId)
      .eq("patient_user_id", auth.user.id)
      .limit(1)
      .maybeSingle();
    if (existingReview) {
      return send(res, 409, { ok: false, error: "review_already_submitted" });
    }
    const { data, error } = await dbWrap.client
      .from("health_reviews")
      .insert({
        provider_id: providerId,
        patient_user_id: auth.user.id,
        appointment_id: appointmentId,
        rating: Math.round(rating),
        review_text: String(body.review_text || "").trim().slice(0, 2000) || null,
        verified_visit: verifiedVisit,
        publication_status: "pending_moderation"
      })
      .select("id,rating,verified_visit,created_at")
      .single();
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 503, { ok: false, error: "health_reviews_migration_required" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, {
      ok: true,
      review: data,
      note: "Review stored for moderation and is not public until approved. Legacy public.reviews rows are preserved separately and were not modified."
    });
  }

  if (action === "health_owner_reviews") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    if (!isOwnerIdentity(auth.user)) {
      return send(res, 403, { ok: false, error: "owner_only" });
    }
    const { data, error } = await dbWrap.client
      .from("health_reviews")
      .select("id,provider_id,rating,review_text,verified_visit,publication_status,created_at")
      .in("publication_status", ["pending_moderation", "published"])
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) return send(res, 500, { ok: false, error: error.message });
    return send(res, 200, { ok: true, reviews: data || [] });
  }

  if (action === "health_owner_review_decide") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    if (!isOwnerIdentity(auth.user)) {
      return send(res, 403, { ok: false, error: "owner_only" });
    }
    const reviewId = String(body.review_id || "").trim();
    const decision = String(body.decision || "").trim();
    if (!reviewId || (decision !== "published" && decision !== "hidden")) {
      return send(res, 400, { ok: false, error: "review_and_decision_required" });
    }
    let decideQuery = dbWrap.client
      .from("health_reviews")
      .update({
        publication_status: decision,
        updated_at: new Date().toISOString()
      })
      .eq("id", reviewId);
    if (decision === "hidden") {
      decideQuery = decideQuery.in("publication_status", ["pending_moderation", "published"]);
    } else {
      decideQuery = decideQuery.eq("publication_status", "pending_moderation");
    }
    const { data, error } = await decideQuery
      .select("id,publication_status")
      .maybeSingle();
    if (error) return send(res, 500, { ok: false, error: error.message });
    if (!data) return send(res, 404, { ok: false, error: "review_not_found" });
    return send(res, 200, { ok: true, review: data });
  }

  if (action === "health_review_reply") {
    const auth = await authenticateBearer(req, null);
    if (!auth.ok) return send(res, auth.httpStatus || 401, { ok: false, error: auth.error });
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const reviewId = String(body.review_id || "").trim();
    const reply = String(body.provider_reply || "").trim().slice(0, 2000);
    if (!reviewId || !reply) return send(res, 400, { ok: false, error: "review_and_reply_required" });
    const { data: review } = await dbWrap.client
      .from("health_reviews")
      .select("id,provider_id")
      .eq("id", reviewId)
      .maybeSingle();
    if (!review) return send(res, 404, { ok: false, error: "review_not_found" });
    const owned = await ownProvider(dbWrap.client, auth.user.id, review.provider_id);
    if (!owned.ok) return send(res, 403, { ok: false, error: "forbidden" });
    const { data, error } = await dbWrap.client
      .from("health_reviews")
      .update({
        provider_reply: reply,
        provider_replied_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq("id", reviewId)
      .select("id,provider_reply,provider_replied_at")
      .single();
    if (error) return send(res, 500, { ok: false, error: error.message });
    return send(res, 200, { ok: true, review: data });
  }

  if (action === "health_reviews_list") {
    const dbWrap = getAdminClient(req);
    if (!dbWrap.ok) return send(res, 503, { ok: false, error: dbWrap.error });
    const providerId = String(body.provider_id || (req.query && req.query.provider_id) || "").trim();
    if (!providerId) return send(res, 400, { ok: false, error: "provider_id_required" });
    const { data, error } = await dbWrap.client
      .from("health_reviews")
      .select("id,rating,review_text,verified_visit,provider_reply,provider_replied_at,created_at")
      .eq("provider_id", providerId)
      .eq("publication_status", "published")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, reviews: [] });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    return send(res, 200, { ok: true, reviews: data || [] });
  }

  if (action === "health_rankings") {
    const dbWrap = getAdminClient(req);
    const methodology = rankingMethodology();
    if (!dbWrap.ok) {
      return send(res, 200, {
        ok: true,
        action: "health_rankings",
        level: String(body.level || "global"),
        results: [],
        methodology,
        note: "No invented rankings. Publish verified providers and reviews first."
      });
    }
    const level = String(body.level || "global").trim();
    const categoryId = String(body.category_id || "").trim() || null;
    const country = String(body.country_code || "").trim().toUpperCase().slice(0, 2) || null;
    const city = String(body.city || "").trim() || null;
    const region = String(body.region || "").trim() || null;
    let pq = dbWrap.client
      .from("health_providers")
      .select("id,display_name,category_id,city,region,country_code,license_status,regulated")
      .eq("publication_status", "published")
      .limit(200);
    if (categoryId) pq = pq.eq("category_id", categoryId);
    if (country) pq = pq.eq("country_code", country);
    if (city) pq = pq.ilike("city", "%" + city + "%");
    if (region) pq = pq.ilike("region", "%" + region + "%");
    const { data: providers, error } = await pq;
    if (error) {
      if (/relation .* does not exist/i.test(error.message || "")) {
        return send(res, 200, { ok: true, results: [], methodology, note: "migration_pending" });
      }
      return send(res, 500, { ok: false, error: error.message });
    }
    const rows = (providers || []).filter((r) => !r.regulated || r.license_status === "verified");
    if (!rows.length) {
      return send(res, 200, {
        ok: true,
        level,
        results: [],
        methodology,
        note: "Empty ranking — no published providers in this scope."
      });
    }
    const ids = rows.map((r) => r.id);
    const { data: reviews } = await dbWrap.client
      .from("health_reviews")
      .select("provider_id,rating,verified_visit")
      .in("provider_id", ids)
      .eq("publication_status", "published");
    const agg = {};
    (reviews || []).forEach((rv) => {
      if (!agg[rv.provider_id]) agg[rv.provider_id] = { sum: 0, n: 0, verified: 0 };
      agg[rv.provider_id].sum += Number(rv.rating) || 0;
      agg[rv.provider_id].n += 1;
      if (rv.verified_visit) agg[rv.provider_id].verified += 1;
    });
    const ranked = rows
      .map((p) => {
        const a = agg[p.id] || { sum: 0, n: 0, verified: 0 };
        const avg_rating = a.n ? a.sum / a.n : 0;
        const review_count = a.n;
        const score = rankingScore({
          avg_rating,
          review_count,
          license_status: p.license_status
        });
        return {
          provider_id: p.id,
          display_name: p.display_name,
          category_id: p.category_id,
          city: p.city,
          region: p.region,
          country_code: p.country_code,
          license_status: p.license_status,
          avg_rating: Number(avg_rating.toFixed(2)),
          review_count,
          verified_visit_reviews: a.verified,
          score,
          purchased_rank_boost: false
        };
      })
      .sort((a, b) => b.score - a.score || b.review_count - a.review_count);
    return send(res, 200, {
      ok: true,
      action: "health_rankings",
      level,
      within_category_only: Boolean(categoryId),
      results: ranked,
      methodology,
      note: "Subscription payments cannot purchase better clinical rankings."
    });
  }

  return send(res, 400, { ok: false, error: "unknown_health_action", action });
}

module.exports = {
  handler,
  MEDICINE_ENTRIES,
  rankingScore,
  isHealthOpenNow,
  sanitizeOpeningHours,
  normalizeProviderInsert
};

