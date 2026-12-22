/**
 * HAVKAR Global Filter System — browser helpers.
 * Light/white + green chips, multi-select, clear-all, FA RTL-aware labels.
 * Matching logic mirrors lib/havkar-global-filters.cjs.
 */
(function (global) {
  "use strict";

  function toFiniteNumber(value) {
    if (value == null || value === "") return null;
    var n = Number(String(value).replace(/[€$£\s,]/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  function isFreePrice(value) {
    if (value == null || String(value).trim() === "") return true;
    var text = String(value).trim();
    if (/^(free|gratis|رایگان)$/i.test(text)) return true;
    var n = toFiniteNumber(text);
    return n != null && n <= 0;
  }

  function normalizeText(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    var a1 = Number(lat1);
    var o1 = Number(lng1);
    var a2 = Number(lat2);
    var o2 = Number(lng2);
    if (![a1, o1, a2, o2].every(Number.isFinite)) return null;
    if (a1 < -90 || a1 > 90 || a2 < -90 || a2 > 90) return null;
    if (o1 < -180 || o1 > 180 || o2 < -180 || o2 > 180) return null;
    var R = 6371;
    var toRad = function (d) {
      return (d * Math.PI) / 180;
    };
    var dLat = toRad(a2 - a1);
    var dLng = toRad(o2 - o1);
    var s =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(a1)) *
        Math.cos(toRad(a2)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function textIncludesAny(haystack, needles) {
    var hay = normalizeText(haystack);
    if (!hay) return false;
    var list = Array.isArray(needles) ? needles : [needles];
    return list.some(function (n) {
      var needle = normalizeText(n);
      return needle && hay.indexOf(needle) !== -1;
    });
  }

  function multiSelectMatch(value, selected) {
    var list = Array.isArray(selected)
      ? selected.map(function (s) {
          return String(s || "").trim();
        }).filter(Boolean)
      : String(selected || "").trim()
        ? [String(selected).trim()]
        : [];
    if (!list.length) return true;
    var v = String(value || "").trim().toLowerCase();
    return list.some(function (s) {
      return s.toLowerCase() === v;
    });
  }

  function parseLocationParts(location, countryCode, city) {
    var loc = String(location || "").trim();
    var parts = loc
      .split(",")
      .map(function (p) {
        return p.trim();
      })
      .filter(Boolean);
    return {
      country_code: countryCode ? String(countryCode).trim().toUpperCase() : "",
      city: city ? String(city).trim() : parts[0] || "",
      location: loc,
      parts: parts
    };
  }

  function buildActiveChips(state, labels) {
    var L = labels || {};
    var chips = [];
    var s = state || {};

    function pushMulti(group, values, labelFn) {
      (values || []).forEach(function (v) {
        if (!v || v === "all") return;
        chips.push({
          id: group + ":" + v,
          group: group,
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
      var d = s.date || [s.dateFrom, s.dateTo].filter(Boolean).join(" → ");
      chips.push({
        id: "date:" + d,
        group: "date",
        value: d,
        label: (L.date || "Date") + ": " + d
      });
    }
    pushMulti(
      "category",
      s.categories || (s.category && s.category !== "all" ? [s.category] : []),
      function (v) {
        return (L.category || "Category") + ": " + v;
      }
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
    if (
      s.sort &&
      s.sort !== "soonest" &&
      s.sort !== "relevance" &&
      s.sort !== "default"
    ) {
      chips.push({
        id: "sort:" + s.sort,
        group: "sort",
        value: s.sort,
        label: (L.sort || "Sort") + ": " + s.sort
      });
    }
    return chips;
  }

  function filterEvents(events, state, geo) {
    var s = state || {};
    var g = geo || {};
    var categories = Array.isArray(s.categories)
      ? s.categories
      : s.category && s.category !== "all"
        ? [s.category]
        : [];

    var out = (events || []).filter(function (event) {
      if (!event) return false;
      var locParts = parseLocationParts(
        event.location,
        event.country_code,
        event.city
      );

      if (s.country) {
        var code = String(s.country).trim().toUpperCase();
        var name = normalizeText(s.countryName || "");
        var hitCode = locParts.country_code && locParts.country_code === code;
        var hitLoc =
          textIncludesAny(event.location, [code, s.country, s.countryName].filter(Boolean)) ||
          (name && textIncludesAny(event.location, [name]));
        if (!hitCode && !hitLoc) return false;
      }

      if (s.city) {
        var cityQ = normalizeText(s.city);
        var cityField = normalizeText(locParts.city);
        var hit =
          (cityField && cityField.indexOf(cityQ) !== -1) ||
          textIncludesAny(event.location, [s.city]);
        if (!hit) return false;
      }

      if (s.distanceKm && g.userLat != null && g.userLng != null) {
        var km = haversineKm(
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

      var eventDate = event.date || event.event_date || "";
      if (s.date && eventDate !== s.date) return false;
      if (s.dateFrom && eventDate && eventDate < s.dateFrom) return false;
      if (s.dateTo && eventDate && eventDate > s.dateTo) return false;

      var priceNum = toFiniteNumber(event.price);
      var free = isFreePrice(event.price);

      if (s.freePaid === "free" && !free) return false;
      if (s.freePaid === "paid" && free) return false;

      if (s.priceMin != null && s.priceMin !== "") {
        if (free || priceNum == null || priceNum < Number(s.priceMin)) return false;
      }
      if (s.priceMax != null && s.priceMax !== "") {
        if (!free && (priceNum == null || priceNum > Number(s.priceMax))) return false;
      }

      if (s.currency) {
        var cur = String(s.currency).trim().toUpperCase();
        if (cur === "FREE" || cur === "NONE") {
          if (!free) return false;
        } else if (cur === "EUR") {
          if (free) return false;
        } else if (cur === "XLM") {
          if (free) return false;
        } else {
          return false;
        }
      }

      if (s.format === "online") {
        if (!(event.is_online === true || event.category === "online")) return false;
      }
      if (s.format === "in_person") {
        if (event.is_online === true) return false;
      }

      var capacity = Number(event.attendees != null ? event.attendees : event.max_attendees) || 0;
      if (s.capacityMin != null && s.capacityMin !== "") {
        if (capacity < Number(s.capacityMin)) return false;
      }
      if (s.capacityMax != null && s.capacityMax !== "") {
        if (capacity > Number(s.capacityMax)) return false;
      }

      if (s.query) {
        var q = normalizeText(s.query);
        var blob = normalizeText(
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
        if (blob.indexOf(q) === -1) return false;
      }

      return true;
    });

    var sort = s.sort || "soonest";
    function ts(e) {
      var d = e.date || e.event_date || "";
      var t = e.time || e.event_time || "00:00";
      var n = Date.parse(d + "T" + String(t).slice(0, 5));
      return Number.isFinite(n) ? n : 0;
    }

    out = out.slice().sort(function (a, b) {
      if (sort === "latest") return ts(b) - ts(a);
      if (sort === "popular") {
        return (
          (Number(b.interested) || 0) - (Number(a.interested) || 0) ||
          ts(a) - ts(b)
        );
      }
      if (sort === "price_asc") {
        var pa = isFreePrice(a.price) ? 0 : toFiniteNumber(a.price) || 0;
        var pb = isFreePrice(b.price) ? 0 : toFiniteNumber(b.price) || 0;
        return pa - pb || ts(a) - ts(b);
      }
      if (sort === "price_desc") {
        var pa2 = isFreePrice(a.price) ? 0 : toFiniteNumber(a.price) || 0;
        var pb2 = isFreePrice(b.price) ? 0 : toFiniteNumber(b.price) || 0;
        return pb2 - pa2 || ts(a) - ts(b);
      }
      if (sort === "capacity") {
        var ca = Number(a.attendees != null ? a.attendees : a.max_attendees) || 0;
        var cb = Number(b.attendees != null ? b.attendees : b.max_attendees) || 0;
        return cb - ca || ts(a) - ts(b);
      }
      if (sort === "distance" && g.userLat != null && g.userLng != null) {
        var da = haversineKm(g.userLat, g.userLng, a.venue_lat, a.venue_lng);
        var db = haversineKm(g.userLat, g.userLng, b.venue_lat, b.venue_lng);
        if (da == null) da = 1e12;
        if (db == null) db = 1e12;
        return da - db || ts(a) - ts(b);
      }
      return ts(a) - ts(b);
    });

    return out;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * Render active chips into a container.
   * @param {HTMLElement} el
   * @param {object[]} chips
   * @param {{onRemove:function,clearLabel:string,onClear:function}} opts
   */
  function renderChipBar(el, chips, opts) {
    if (!el) return;
    opts = opts || {};
    var list = chips || [];
    if (!list.length) {
      el.innerHTML = "";
      el.hidden = true;
      el.setAttribute("aria-hidden", "true");
      return;
    }
    el.hidden = false;
    el.setAttribute("aria-hidden", "false");
    var clearLabel = opts.clearLabel || "Clear all";
    var html =
      '<div class="hk-filter-chips" role="list" aria-label="Active filters">' +
      list
        .map(function (c) {
          return (
            '<button type="button" class="hk-filter-chip" role="listitem" data-chip-id="' +
            escapeHtml(c.id) +
            '" data-chip-group="' +
            escapeHtml(c.group) +
            '" data-chip-value="' +
            escapeHtml(c.value) +
            '"><span class="hk-filter-chip-label">' +
            escapeHtml(c.label) +
            '</span><span class="hk-filter-chip-x" aria-hidden="true">×</span></button>'
          );
        })
        .join("") +
      '<button type="button" class="hk-filter-clear-all" data-hk-clear-all="1">' +
      escapeHtml(clearLabel) +
      "</button></div>";
    el.innerHTML = html;
    el.onclick = function (ev) {
      var t = ev.target;
      if (!t) return;
      var clearBtn = t.closest && t.closest("[data-hk-clear-all]");
      if (clearBtn) {
        if (typeof opts.onClear === "function") opts.onClear();
        return;
      }
      var chip = t.closest && t.closest(".hk-filter-chip");
      if (chip && typeof opts.onRemove === "function") {
        opts.onRemove({
          id: chip.getAttribute("data-chip-id"),
          group: chip.getAttribute("data-chip-group"),
          value: chip.getAttribute("data-chip-value")
        });
      }
    };
  }

  function fillCountrySelect(selectEl, countries, blankLabel) {
    if (!selectEl) return;
    var prev = selectEl.value;
    var opts =
      '<option value="">' +
      escapeHtml(blankLabel || "All countries") +
      "</option>";
    (countries || []).forEach(function (c) {
      var code = c.code || c.value || "";
      var name = c.name || code;
      opts +=
        '<option value="' +
        escapeHtml(code) +
        '">' +
        escapeHtml(name) +
        " (" +
        escapeHtml(code) +
        ")</option>";
    });
    selectEl.innerHTML = opts;
    if (prev) selectEl.value = prev;
  }

  function tFa(key, fallback) {
    var lang = (
      localStorage.getItem("havkar_language") ||
      localStorage.getItem("selectedLanguage") ||
      localStorage.getItem("language") ||
      "en"
    ).toLowerCase();
    var isFa = lang === "fa" || lang.indexOf("fa-") === 0 || lang === "persian" || lang === "farsi";
    var map = {
      "Filter Events": "فیلتر رویدادها",
      "Active filters": "فیلترهای فعال",
      "Clear all": "پاک کردن همه",
      Country: "کشور",
      City: "شهر",
      Distance: "فاصله",
      Date: "تاریخ",
      "Date from": "از تاریخ",
      "Date to": "تا تاریخ",
      Category: "دسته‌بندی",
      Price: "قیمت",
      "Min price": "حداقل قیمت",
      "Max price": "حداکثر قیمت",
      Currency: "ارز",
      Free: "رایگان",
      Paid: "پولی",
      "Free / Paid": "رایگان / پولی",
      "In person": "حضوری",
      Online: "آنلاین",
      Format: "نحوه برگزاری",
      Capacity: "ظرفیت",
      "Min capacity": "حداقل ظرفیت",
      "Max capacity": "حداکثر ظرفیت",
      Sort: "مرتب‌سازی",
      Soonest: "نزدیک‌ترین",
      Latest: "جدیدترین",
      Popular: "محبوب",
      Apply: "اعمال",
      Reset: "بازنشانی",
      All: "همه",
      "All countries": "همه کشورها",
      "Within 5 km": "تا ۵ کیلومتر",
      "Within 25 km": "تا ۲۵ کیلومتر",
      "Within 100 km": "تا ۱۰۰ کیلومتر",
      "All distances": "همه فاصله‌ها",
      "Use my location": "موقعیت من",
      "Listing currency EUR": "ارز آگهی EUR",
      "XLM rail (paid)": "ریل XLM (پولی)",
      "Price ↑": "قیمت ↑",
      "Price ↓": "قیمت ↓",
      "Clear filters": "پاک کردن فیلترها",
      Filters: "فیلترها"
    };
    if (isFa && map[key]) return map[key];
    try {
      var pack =
        window.HAVKAR_UI_I18N21 &&
        typeof window.HAVKAR_UI_I18N21.pack === "function"
          ? window.HAVKAR_UI_I18N21.pack(lang)
          : null;
      if (pack && pack[key]) return pack[key];
    } catch (_pack) {}
    return fallback != null ? fallback : key;
  }

  function isRtlLang() {
    var lang = (
      localStorage.getItem("havkar_language") ||
      localStorage.getItem("selectedLanguage") ||
      localStorage.getItem("language") ||
      "en"
    ).toLowerCase();
    // Kurmanji (kmr/ku Latin) is LTR — do NOT treat as RTL (that was the
    // interior audit dir_kmr failure: product must stay LTR for kmr).
    return (
      lang === "fa" ||
      lang.indexOf("fa-") === 0 ||
      lang === "ar" ||
      lang.indexOf("ar-") === 0 ||
      lang === "ur" ||
      lang === "ckb" ||
      lang === "persian" ||
      lang === "farsi"
    );
  }

  global.HAVKAR_GLOBAL_FILTERS = {
    toFiniteNumber: toFiniteNumber,
    isFreePrice: isFreePrice,
    normalizeText: normalizeText,
    haversineKm: haversineKm,
    textIncludesAny: textIncludesAny,
    multiSelectMatch: multiSelectMatch,
    parseLocationParts: parseLocationParts,
    buildActiveChips: buildActiveChips,
    filterEvents: filterEvents,
    renderChipBar: renderChipBar,
    fillCountrySelect: fillCountrySelect,
    tFa: tFa,
    isRtlLang: isRtlLang,
    escapeHtml: escapeHtml
  };
})(typeof window !== "undefined" ? window : globalThis);
