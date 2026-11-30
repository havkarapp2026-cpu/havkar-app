/*
 * HAVKAR Ads helpers — advertising surface only (not Buy & Sell / AI).
 * Global platform: isolation, financial phases, campaign actions, no fake media.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.HAVKAR_ADS = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const AD_STATUSES = {
    active: true,
    paused: true,
    ended: true,
    pending_review: true,
    rejected: true
  };

  const FINANCIAL_PHASES = {
    draft: true,
    review: true,
    tariff: true,
    pay: true,
    publish: true,
    rejected: true,
    archived: true
  };

  const CAMPAIGN_STATUSES = {
    draft: true,
    active: true,
    paused: true,
    ended: true,
    archived: true
  };

  function isAdvertisingSurface(row) {
    const marketplace =
      typeof globalThis !== "undefined"
        ? globalThis.HAVKAR_MARKETPLACE
        : null;
    if (marketplace && typeof marketplace.isAdvertisingRow === "function") {
      return marketplace.isAdvertisingRow(row);
    }
    return Boolean(row && row.listing_surface === "advertising");
  }

  function detailUrl(adId) {
    return "ad-view.html?id=" + encodeURIComponent(String(adId || ""));
  }

  function isPubliclyVisible(ad, nowMs) {
    if (!ad || !isAdvertisingSurface(ad)) return false;
    if (String(ad.status || "").toLowerCase() !== "active") return false;
    const phase = String(ad.financial_phase || "publish").toLowerCase();
    if (phase === "archived" || phase === "rejected") return false;
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (ad.starts_at && Date.parse(ad.starts_at) > now) return false;
    if (ad.expires_at && Date.parse(ad.expires_at) <= now) return false;
    return true;
  }

  function validateCreatePayload(input) {
    const errors = [];
    const title = String((input && input.title) || "").trim();
    const category = String((input && input.category) || "").trim();
    const location = String((input && input.location) || "").trim();
    const description = String((input && input.description) || "").trim();
    const country = String((input && input.country_code) || "")
      .trim()
      .toUpperCase();
    const city = String((input && input.city) || "").trim();
    const audience = String((input && input.target_audience) || "").trim();

    if (!title || title.length > 150) errors.push("title");
    if (!category) errors.push("category");
    if (!location || location.length > 150) errors.push("location");
    if (!description || description.length > 1000) errors.push("description");
    if (country && !/^[A-Z]{2}$/.test(country)) errors.push("country_code");
    if (city.length > 120) errors.push("city");
    // Sensitive micro-targeting is not collected for DSA honesty.
    if (audience.length > 200) errors.push("target_audience");

    let price = null;
    if (
      input &&
      input.price !== null &&
      input.price !== undefined &&
      String(input.price).trim() !== ""
    ) {
      price = Number(input.price);
      if (!Number.isFinite(price) || price < 0) errors.push("price");
    }

    const rawCurrency = String((input && input.currency) || "EUR")
      .trim()
      .toUpperCase();
    const currency =
      /^[A-Z]{3}$/.test(rawCurrency) && rawCurrency !== "XLM"
        ? rawCurrency
        : "EUR";

    let startsAt = null;
    let expiresAt = null;
    if (input && input.starts_at) {
      startsAt = String(input.starts_at);
      if (!Number.isFinite(Date.parse(startsAt))) errors.push("starts_at");
    }
    if (input && input.expires_at) {
      expiresAt = String(input.expires_at);
      if (!Number.isFinite(Date.parse(expiresAt))) errors.push("expires_at");
    }
    if (startsAt && expiresAt && Date.parse(expiresAt) <= Date.parse(startsAt)) {
      errors.push("schedule");
    }

    // Reject client-invented remote media URLs — uploads must go through storage helpers.
    const photos = input && input.photos;
    if (typeof photos === "string" && /^https?:\/\//i.test(photos.trim())) {
      if (!/supabase\.co\/storage\//i.test(photos) && !/\/ad-images\//i.test(photos)) {
        errors.push("photos");
      }
    }

    return {
      ok: errors.length === 0,
      errors: errors,
      payload: {
        title: title,
        category: category,
        location: location,
        description: description,
        price: price,
        currency: currency,
        country_code: country || null,
        city: city || null,
        target_audience: audience || null,
        starts_at: startsAt,
        expires_at: expiresAt,
        campaign_id: input && input.campaign_id ? Number(input.campaign_id) : null,
        listing_surface: "advertising",
        status: "pending_review",
        financial_phase: "review"
      }
    };
  }

  function statusLabel(status) {
    const value = String(status || "").toLowerCase();
    if (value === "pending_review") return "Pending review";
    if (value === "active") return "Active";
    if (value === "paused") return "Paused";
    if (value === "ended") return "Ended";
    if (value === "rejected") return "Rejected";
    return value || "Unknown";
  }

  function financialPhaseLabel(phase) {
    const value = String(phase || "draft").toLowerCase();
    if (!FINANCIAL_PHASES[value]) return "Draft";
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function allowedCampaignTransition(from, to) {
    const a = String(from || "").toLowerCase();
    const b = String(to || "").toLowerCase();
    if (!CAMPAIGN_STATUSES[b]) return false;
    const allow = {
      draft: { active: true, archived: true, ended: true },
      active: { paused: true, ended: true, archived: true },
      paused: { active: true, ended: true, archived: true },
      ended: { archived: true },
      archived: {}
    };
    return Boolean(allow[a] && allow[a][b]);
  }

  function extendExpiresAt(iso, days) {
    const base = iso && Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : Date.now();
    const add = Math.max(1, Math.min(3650, Number(days) || 7)) * 86400000;
    return new Date(base + add).toISOString();
  }

  function isolationGuards() {
    return {
      listing_surface: "advertising",
      never_show_outside_ads_tile: true,
      independent_of_buy_sell: true,
      home_tiles_untouched: 12
    };
  }

  function summarizeMetrics(rows) {
    const list = Array.isArray(rows) ? rows : [];
    let impressions = 0;
    let clicks = 0;
    list.forEach(function (row) {
      const t = String((row && row.event_type) || "").toLowerCase();
      if (t === "impression") impressions += 1;
      if (t === "click") clicks += 1;
    });
    return {
      impressions: impressions,
      clicks: clicks,
      source: "ad_metric_events",
      fake: false
    };
  }

  return {
    AD_STATUSES: AD_STATUSES,
    FINANCIAL_PHASES: FINANCIAL_PHASES,
    CAMPAIGN_STATUSES: CAMPAIGN_STATUSES,
    isAdvertisingSurface: isAdvertisingSurface,
    detailUrl: detailUrl,
    isPubliclyVisible: isPubliclyVisible,
    validateCreatePayload: validateCreatePayload,
    statusLabel: statusLabel,
    financialPhaseLabel: financialPhaseLabel,
    allowedCampaignTransition: allowedCampaignTransition,
    extendExpiresAt: extendExpiresAt,
    isolationGuards: isolationGuards,
    summarizeMetrics: summarizeMetrics
  };
});
