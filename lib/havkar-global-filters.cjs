"use strict";

/**
 * HAVKAR Global Filter System — pure matching helpers.
 * Filters only against real listing fields (no decorative / fake inventory).
 * Used by unit tests and mirrored by browser havkar-global-filters.js.
 */

function toFiniteNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[€$£\s,]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function isFreePrice(value) {
  if (value == null || String(value).trim() === "") return true;
  const text = String(value).trim();
  if (/^(free|gratis|رایگان)$/i.test(text)) return true;
  const n = toFiniteNumber(text);
  return n != null && n <= 0;
}

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const a1 = Number(lat1);
  const o1 = Number(lng1);
  const a2 = Number(lat2);
  const o2 = Number(lng2);
  if (![a1, o1, a2, o2].every(Number.isFinite)) return null;
  if (a1 < -90 || a1 > 90 || a2 < -90 || a2 > 90) return null;
  if (o1 < -180 || o1 > 180 || o2 < -180 || o2 > 180) return null;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(a2 - a1);
  const dLng = toRad(o2 - o1);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function textIncludesAny(haystack, needles) {
  const hay = normalizeText(haystack);
  if (!hay) return false;
  const list = Array.isArray(needles) ? needles : [needles];
  return list.some((n) => {
    const needle = normalizeText(n);
    return needle && hay.includes(needle);
  });
}

function multiSelectMatch(value, selected) {
  const list = Array.isArray(selected)
    ? selected.map((s) => String(s || "").trim()).filter(Boolean)
    : String(selected || "").trim()
      ? [String(selected).trim()]
      : [];
  if (!list.length) return true;
  const v = String(value || "").trim().toLowerCase();
  return list.some((s) => s.toLowerCase() === v);
}

function parseLocationParts(location, countryCode, city) {
  const loc = String(location || "").trim();
  const parts = loc
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    country_code: countryCode ? String(countryCode).trim().toUpperCase() : "",
    city: city ? String(city).trim() : parts.length > 1 ? parts[0] : parts[0] || "",
    location: loc,
    parts
  };
}

/**
 * Active filter chip descriptors for UI.
 * @param {object} state
 * @returns {{id:string,label:string,group:string}[]}
 */
function buildActiveChips(state, labels) {
  const L = labels || {};
  const chips = [];
  const s = state || {};

  function pushMulti(group, values, labelFn) {
    (values || []).forEach((v) => {
      if (!v || v === "all") return;
      chips.push({
        id: group + ":" + v,
        group,
        value: v,
        label: labelFn ? labelFn(v) : String(v)
      });
    });
  }

  if (s.country) {
    chips.push({
      id: "country:" + s.country,
      group: "country",
      value: s.country,
      label: (L.country || "Country") + ": " + s.country
    });
  }
  if (s.city) {
    chips.push({
      id: "city:" + s.city,
      group: "city",
      value: s.city,
      label: (L.city || "City") + ": " + s.city
    });
  }
  if (s.distanceKm) {
    chips.push({
      id: "distance:" + s.distanceKm,
      group: "distance",
      value: String(s.distanceKm),
      label: (L.distance || "Distance") + ": ≤" + s.distanceKm + " km"
    });
  }
  if (s.dateFrom || s.dateTo || s.date) {
    const d = s.date || [s.dateFrom, s.dateTo].filter(Boolean).join(" → ");
    chips.push({
      id: "date:" + d,
      group: "date",
      value: d,
      label: (L.date || "Date") + ": " + d
    });
  }
  pushMulti("category", s.categories || (s.category && s.category !== "all" ? [s.category] : []), (v) =>
    (L.category || "Category") + ": " + v
  );
  if (s.priceMin != null && s.priceMin !== "") {
    chips.push({
      id: "priceMin:" + s.priceMin,
      group: "priceMin",
      value: String(s.priceMin),
      label: (L.minPrice || "Min") + ": " + s.priceMin
    });
  }
  if (s.priceMax != null && s.priceMax !== "") {
    chips.push({
      id: "priceMax:" + s.priceMax,
      group: "priceMax",
      value: String(s.priceMax),
      label: (L.maxPrice || "Max") + ": " + s.priceMax
    });
  }
  if (s.currency) {
    chips.push({
      id: "currency:" + s.currency,
      group: "currency",
      value: s.currency,
      label: (L.currency || "Currency") + ": " + String(s.currency).toUpperCase()
    });
  }
  if (s.freePaid && s.freePaid !== "all") {
    chips.push({
      id: "freePaid:" + s.freePaid,
      group: "freePaid",
      value: s.freePaid,
      label: s.freePaid === "free" ? L.free || "Free" : L.paid || "Paid"
    });
  }
  if (s.format && s.format !== "all") {
    chips.push({
      id: "format:" + s.format,
      group: "format",
      value: s.format,
      label:
        s.format === "online"
          ? L.online || "Online"
          : L.inPerson || "In person"
    });
  }
  if (s.capacityMin != null && s.capacityMin !== "") {
    chips.push({
      id: "capacityMin:" + s.capacityMin,
      group: "capacityMin",
      value: String(s.capacityMin),
      label: (L.capacityMin || "Min capacity") + ": " + s.capacityMin
    });
  }
  if (s.capacityMax != null && s.capacityMax !== "") {
    chips.push({
      id: "capacityMax:" + s.capacityMax,
      group: "capacityMax",
      value: String(s.capacityMax),
      label: (L.capacityMax || "Max capacity") + ": " + s.capacityMax
    });
  }
  if (s.sort && s.sort !== "soonest" && s.sort !== "relevance" && s.sort !== "default") {
    chips.push({
      id: "sort:" + s.sort,
      group: "sort",
      value: s.sort,
      label: (L.sort || "Sort") + ": " + s.sort
    });
  }
  return chips;
}

/**
 * Filter + sort events against real Supabase event fields.
 * @param {object[]} events
 * @param {object} state
 * @param {{userLat?:number,userLng?:number}} geo
 */
function filterEvents(events, state, geo) {
  const s = state || {};
  const g = geo || {};
  const categories = Array.isArray(s.categories)
    ? s.categories
    : s.category && s.category !== "all"
      ? [s.category]
      : [];

  let out = (events || []).filter((event) => {
    if (!event) return false;

    const locParts = parseLocationParts(
      event.location,
      event.country_code,
      event.city
    );

    if (s.country) {
      const code = String(s.country).trim().toUpperCase();
      const name = normalizeText(s.countryName || "");
      const hitCode =
        locParts.country_code && locParts.country_code === code;
      const hitLoc =
        textIncludesAny(event.location, [code, s.country, s.countryName].filter(Boolean)) ||
        (name && textIncludesAny(event.location, [name]));
      if (!hitCode && !hitLoc) return false;
    }

    if (s.city) {
      const cityQ = normalizeText(s.city);
      const cityField = normalizeText(locParts.city);
      const hit =
        (cityField && cityField.includes(cityQ)) ||
        textIncludesAny(event.location, [s.city]);
      if (!hit) return false;
    }

    if (s.distanceKm && g.userLat != null && g.userLng != null) {
      const km = haversineKm(
        g.userLat,
        g.userLng,
        event.venue_lat,
        event.venue_lng
      );
      if (km == null || km > Number(s.distanceKm)) return false;
    }

    if (categories.length && !multiSelectMatch(event.category, categories)) {
      return false;
    }

    const eventDate = event.date || event.event_date || "";
    if (s.date && eventDate !== s.date) return false;
    if (s.dateFrom && eventDate && eventDate < s.dateFrom) return false;
    if (s.dateTo && eventDate && eventDate > s.dateTo) return false;

    const priceNum = toFiniteNumber(event.price);
    const free = isFreePrice(event.price);

    if (s.freePaid === "free" && !free) return false;
    if (s.freePaid === "paid" && free) return false;

    if (s.priceMin != null && s.priceMin !== "") {
      if (free || priceNum == null || priceNum < Number(s.priceMin)) return false;
    }
    if (s.priceMax != null && s.priceMax !== "") {
      if (!free && (priceNum == null || priceNum > Number(s.priceMax))) return false;
      if (free && Number(s.priceMax) < 0) return false;
    }

    // Listing currency for Events is EUR (paid) or none (free). Presentment ≠ storage.
    if (s.currency) {
      const cur = String(s.currency).trim().toUpperCase();
      if (cur === "FREE" || cur === "NONE") {
        if (!free) return false;
      } else if (cur === "EUR") {
        if (free) return false;
      } else if (cur === "XLM") {
        // XLM is a separate checkout rail — paid EUR events can still pay via XLM path.
        if (free) return false;
      } else {
        // No other listing currencies stored on events rows.
        return false;
      }
    }

    if (s.format === "online") {
      if (!(event.is_online === true || event.category === "online")) return false;
    }
    if (s.format === "in_person") {
      if (event.is_online === true) return false;
    }

    const capacity = Number(event.attendees ?? event.max_attendees ?? 0) || 0;
    if (s.capacityMin != null && s.capacityMin !== "") {
      if (capacity < Number(s.capacityMin)) return false;
    }
    if (s.capacityMax != null && s.capacityMax !== "") {
      if (capacity > Number(s.capacityMax)) return false;
    }

    if (s.query) {
      const q = normalizeText(s.query);
      const blob = normalizeText(
        [
          event.title,
          event.location,
          event.organizer,
          event.description,
          event.category,
          event.city,
          event.country_code
        ].join(" ")
      );
      if (!blob.includes(q)) return false;
    }

    return true;
  });

  const sort = s.sort || "soonest";
  const ts = (e) => {
    const d = e.date || e.event_date || "";
    const t = e.time || e.event_time || "00:00";
    const n = Date.parse(d + "T" + String(t).slice(0, 5));
    return Number.isFinite(n) ? n : 0;
  };

  out = out.slice().sort((a, b) => {
    if (sort === "latest") return ts(b) - ts(a);
    if (sort === "popular") {
      return (
        (Number(b.interested) || 0) - (Number(a.interested) || 0) ||
        ts(a) - ts(b)
      );
    }
    if (sort === "price_asc") {
      const pa = isFreePrice(a.price) ? 0 : toFiniteNumber(a.price) || 0;
      const pb = isFreePrice(b.price) ? 0 : toFiniteNumber(b.price) || 0;
      return pa - pb || ts(a) - ts(b);
    }
    if (sort === "price_desc") {
      const pa = isFreePrice(a.price) ? 0 : toFiniteNumber(a.price) || 0;
      const pb = isFreePrice(b.price) ? 0 : toFiniteNumber(b.price) || 0;
      return pb - pa || ts(a) - ts(b);
    }
    if (sort === "capacity") {
      const ca = Number(a.attendees ?? a.max_attendees) || 0;
      const cb = Number(b.attendees ?? b.max_attendees) || 0;
      return cb - ca || ts(a) - ts(b);
    }
    if (sort === "distance" && g.userLat != null && g.userLng != null) {
      const da =
        haversineKm(g.userLat, g.userLng, a.venue_lat, a.venue_lng) ?? 1e12;
      const db =
        haversineKm(g.userLat, g.userLng, b.venue_lat, b.venue_lng) ?? 1e12;
      return da - db || ts(a) - ts(b);
    }
    // soonest / default
    return ts(a) - ts(b);
  });

  return out;
}

function clearFilterState(base) {
  return Object.assign({}, base || {}, {
    country: "",
    countryName: "",
    city: "",
    distanceKm: "",
    date: "",
    dateFrom: "",
    dateTo: "",
    categories: [],
    category: "all",
    priceMin: "",
    priceMax: "",
    currency: "",
    freePaid: "all",
    format: "all",
    capacityMin: "",
    capacityMax: "",
    sort: (base && base.defaultSort) || "soonest",
    query: (base && base.keepQuery) || ""
  });
}

module.exports = {
  toFiniteNumber,
  isFreePrice,
  normalizeText,
  haversineKm,
  textIncludesAny,
  multiSelectMatch,
  parseLocationParts,
  buildActiveChips,
  filterEvents,
  clearFilterState
};
