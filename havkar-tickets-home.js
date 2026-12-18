/**
 * HAVKAR Tickets home: four modes, unified search, filters, account row, map places.
 * Uses existing Duffel / Omio / map APIs. Never invents fares, routes, or IATA codes.
 */
(function () {
  "use strict";

  var PRIMARY = ["flight", "train", "bus", "ferry"];
  var SECONDARY = ["hotel", "personal", "mytrips", "cameras", "memories", "reminders", "events", "combined"];
  var selectedMode = "flight";
  var lastOffers = [];
  var lastOfferKind = "";

  function $(id) {
    return document.getElementById(id);
  }

  function val(id) {
    var el = $(id);
    return el ? String(el.value || "").trim() : "";
  }

  function retranslate() {
    if (window.HAVKAR_I18N && typeof window.HAVKAR_I18N.translatePage === "function") {
      window.HAVKAR_I18N.translatePage();
    }
  }

  function setText(id, text) {
    var el = $(id);
    if (el) el.textContent = text;
    retranslate();
  }

  function setStatusLines(id, lines) {
    var el = $(id);
    if (!el) return;
    el.textContent = "";
    (lines || []).forEach(function (line) {
      var p = document.createElement("p");
      p.style.margin = "0 0 6px";
      p.textContent = line;
      el.appendChild(p);
    });
    retranslate();
  }

  function countryName(code) {
    if (!code) return "";
    if (window.HAVKAR_COUNTRIES && typeof window.HAVKAR_COUNTRIES.countryName === "function") {
      return window.HAVKAR_COUNTRIES.countryName(code) || code;
    }
    return code;
  }

  function placeQuery(cityId, countryId) {
    var city = val(cityId);
    var country = countryName(val(countryId));
    if (city && country) return city + ", " + country;
    return city || country;
  }

  function uiLang() {
    try {
      return String(
        document.documentElement.lang ||
          localStorage.getItem("havkar_language") ||
          "en"
      ).trim() || "en";
    } catch (_e) {
      return "en";
    }
  }

  var DATE_LOCALE = {
    en: "en-GB",
    it: "it-IT",
    sv: "sv-SE",
    de: "de-DE",
    fr: "fr-FR",
    es: "es-ES",
    pt: "pt-PT",
    nl: "nl-NL",
    pl: "pl-PL",
    id: "id-ID",
    ckb: "ckb-IQ",
    kmr: "kmr-TR",
    tr: "tr-TR",
    ar: "ar",
    fa: "fa-IR",
    ur: "ur-PK",
    hi: "hi-IN",
    ru: "ru-RU",
    zh: "zh-CN",
    ja: "ja-JP",
    ko: "ko-KR"
  };

  function dateLocale() {
    var lang = uiLang().toLowerCase();
    var requested = DATE_LOCALE[lang] || lang || "en-GB";
    try {
      var resolved = String(
        new Intl.DateTimeFormat(requested).resolvedOptions().locale || ""
      ).toLowerCase();
      if (lang === "ckb" && resolved.indexOf("ckb") !== 0) return "ar-IQ";
      if (
        lang === "kmr" &&
        resolved.indexOf("ku") !== 0 &&
        resolved.indexOf("kmr") !== 0
      ) {
        return "tr-TR";
      }
      if (lang !== "en" && (resolved === "en-us" || resolved === "en")) {
        return "en-GB";
      }
    } catch (_e) {}
    return requested;
  }

  function formatTicketDate(iso) {
    if (!iso) return "";
    var parts = String(iso).split("-");
    if (parts.length !== 3) return iso;
    var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    if (Number.isNaN(date.getTime())) return iso;
    try {
      return new Intl.DateTimeFormat(dateLocale(), {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        calendar: "gregory",
        timeZone: "UTC"
      }).format(date);
    } catch (_e) {
      return iso;
    }
  }

  function emptyDatePattern() {
    try {
      var parts = new Intl.DateTimeFormat(dateLocale(), {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        calendar: "gregory",
        timeZone: "UTC"
      }).formatToParts(new Date(Date.UTC(2026, 11, 20)));
      var pattern = parts
        .map(function (part) {
          if (part.type === "year") return "yyyy";
          if (part.type === "month") return "mm";
          if (part.type === "day") return "dd";
          return part.value;
        })
        .join("");
      if (uiLang().toLowerCase() !== "en" && /mm\/dd\/yyyy/i.test(pattern)) {
        return "dd/mm/yyyy";
      }
      return pattern;
    } catch (_e) {
      return "yyyy-mm-dd";
    }
  }

  function applyDateLocale() {
    var locale = dateLocale();
    document.querySelectorAll('input[type="date"]').forEach(function (input) {
      input.setAttribute("lang", locale);
      var label = input.parentNode;
      if (label && label.classList) label.classList.add("tickets-date-field");
      var face = label && label.querySelector ? label.querySelector(".tickets-date-face") : null;
      if (!face && label) {
        face = document.createElement("span");
        face.className = "tickets-date-face";
        face.setAttribute("aria-hidden", "true");
        label.appendChild(face);
      }
      if (face) face.textContent = input.value ? formatTicketDate(input.value) : emptyDatePattern();
      var hint = input.id
        ? document.querySelector('.tickets-date-hint[data-date-for="' + input.id + '"]')
        : null;
      if (hint) hint.textContent = formatTicketDate(input.value);
    });
  }

  function translatedPlaceholder(english) {
    var translated = english;
    try {
      if (window.HAVKAR_I18N && typeof window.HAVKAR_I18N.phrase === "function") {
        translated = window.HAVKAR_I18N.phrase(english) || english;
      }
    } catch (_e) {}
    if (!translated || translated === english) {
      try {
        var pack =
          window.HAVKAR_UI_I18N21 && typeof window.HAVKAR_UI_I18N21.pack === "function"
            ? window.HAVKAR_UI_I18N21.pack(uiLang())
            : null;
        if (pack && pack[english]) translated = pack[english];
      } catch (_e2) {}
    }
    return translated || english;
  }

  function applyCityPlaceholders() {
    var cities = {
      ticketsOriginCity: "Milan",
      ticketsDestCity: "Rome"
    };
    Object.keys(cities).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.setAttribute("placeholder", translatedPlaceholder(cities[id]));
    });
    var originCode = $("flightOrigin");
    var destCode = $("flightDestination");
    if (originCode) originCode.setAttribute("placeholder", "MXP");
    if (destCode) destCode.setAttribute("placeholder", "FCO");
    [
      ["cameraCatalogQuery", "Country, city, road, beach…"],
      ["myTripsQuery", "Title, city, country"],
      ["ticketsCurSearch", "EUR, Yen, Sweden…"]
    ].forEach(function (pair) {
      var el = $(pair[0]);
      if (el) el.setAttribute("placeholder", translatedPlaceholder(pair[1]));
    });
    document.querySelectorAll('input[data-cam="q"]').forEach(function (el) {
      el.setAttribute("placeholder", translatedPlaceholder("Search name / city / country"));
    });
  }

  function localizedCountryLabel(code, fallback) {
    var lang = uiLang();
    if (!code || !lang || lang.toLowerCase() === "en") return fallback;
    try {
      var dn = new Intl.DisplayNames([lang], { type: "region" });
      return dn.of(String(code).toUpperCase()) || fallback;
    } catch (_e2) {
      return fallback;
    }
  }

  function fillCountries() {
    if (!window.HAVKAR_COUNTRIES || typeof window.HAVKAR_COUNTRIES.fillCountrySelect !== "function") return;
    ["ticketsOriginCountry", "ticketsDestCountry"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      window.HAVKAR_COUNTRIES.fillCountrySelect(el, "Select country");
      Array.prototype.forEach.call(el.options, function (opt) {
        if (!opt.value) return;
        opt.textContent = localizedCountryLabel(opt.value, opt.textContent);
      });
    });
    if (window.HAVKAR_I18N && typeof window.HAVKAR_I18N.translatePage === "function") {
      window.HAVKAR_I18N.translatePage();
    }
  }

  function isPrimary(mode) {
    return PRIMARY.indexOf(mode) !== -1;
  }

  function applyModeUi(mode) {
    selectedMode = isPrimary(mode) ? mode : selectedMode;
    document.querySelectorAll("#ticketsPrimaryModes [data-ticket-type]").forEach(function (btn) {
      var on = btn.getAttribute("data-ticket-type") === selectedMode;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var cabinWrap = $("ticketsCabinWrap");
    var childWrap = $("ticketsChildWrap");
    var infantWrap = $("ticketsInfantWrap");
    var flightOnly = selectedMode === "flight";
    if (cabinWrap) cabinWrap.hidden = !flightOnly;
    if (childWrap) childWrap.hidden = !flightOnly;
    if (infantWrap) infantWrap.hidden = !flightOnly;
    var googleBtn = $("flightGoogleBtn");
    if (googleBtn) googleBtn.hidden = !flightOnly;
    var ageBox = $("ticketsAgeFields");
    if (ageBox && !flightOnly) ageBox.hidden = true;
    else syncAgeFields();
    var searchBtn = $("ticketsSearchBtn");
    if (searchBtn) {
      searchBtn.textContent =
        selectedMode === "flight"
          ? "Search flights"
          : selectedMode === "train"
            ? "Search trains"
            : selectedMode === "bus"
              ? "Search buses"
              : "Search ships";
    }
    setText(
      "ticketsModeHonesty",
      flightOnly
        ? "Sign in to search flights. City names are matched to real airports. HAVKAR does not invent fares."
        : "Train, bus and ship search opens official partner results. In-app purchase is not available yet. No schedules or prices are invented."
    );
    if (window.HAVKAR_I18N && typeof window.HAVKAR_I18N.translatePage === "function") {
      window.HAVKAR_I18N.translatePage();
    }
    applyCityPlaceholders();
    applyDateLocale();
  }

  function tripIsRound() {
    var round = $("ticketsTripRound");
    return !!(round && round.checked);
  }

  function passengerTotal() {
    var adults = Math.max(1, Number(val("ticketsAdults") || 1));
    var children = Math.max(0, Number(val("ticketsChildren") || 0));
    var infants = Math.max(0, Number(val("ticketsInfants") || 0));
    return { adults: adults, children: children, infants: infants, total: adults + children + infants };
  }

  function syncAgeFields() {
    var box = $("ticketsAgeFields");
    if (!box) return;
    if (selectedMode !== "flight") {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    var pax = passengerTotal();
    var html = "";
    var i;
    for (i = 0; i < pax.children; i++) {
      html +=
        '<label>Child ' +
        (i + 1) +
        ' age<input data-child-age type="number" min="2" max="17" required></label>';
    }
    for (i = 0; i < pax.infants; i++) {
      html +=
        '<label>Infant ' +
        (i + 1) +
        ' age<input data-infant-age type="number" min="0" max="1" required></label>';
    }
    box.innerHTML = html;
    box.hidden = !html;
  }

  function readAges(selector, min, max, label) {
    var nodes = document.querySelectorAll(selector);
    var ages = [];
    for (var i = 0; i < nodes.length; i++) {
      var age = Number(nodes[i].value);
      if (!Number.isInteger(age) || age < min || age > max) {
        return { ok: false, error: "Enter each " + label + " age. HAVKAR does not invent passenger ages." };
      }
      ages.push(age);
    }
    return { ok: true, ages: ages };
  }

  async function accessToken() {
    try {
      if (!window.supabase || !window.HAVKAR_SUPABASE_CONFIG) return "";
      var client = window.supabase.createClient(
        window.HAVKAR_SUPABASE_CONFIG.url,
        window.HAVKAR_SUPABASE_CONFIG.publishableKey
      );
      var session = await client.auth.getSession();
      return session && session.data && session.data.session ? session.data.session.access_token : "";
    } catch (_e) {
      return "";
    }
  }

  async function resolveIata(city, countryCode, typedIata) {
    var typed = String(typedIata || "").trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(typed)) return { ok: true, iata: typed, source: "typed" };
    var cityTyped = String(city || "").trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(cityTyped)) return { ok: true, iata: cityTyped, source: "city_iata" };
    var token = await accessToken();
    if (!token) {
      return {
        ok: false,
        error: "Sign in so HAVKAR can look up a real airport for that city. No sample codes are invented."
      };
    }
    var query = [city, countryName(countryCode)].filter(Boolean).join(" ");
    if (query.length < 2) return { ok: false, error: "Enter origin and destination city or country." };
    try {
      var response = await fetch("/api/flights", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: "suggest_places", query: query })
      });
      var body = await response.json().catch(function () {
        return null;
      });
      var places = body && Array.isArray(body.places) ? body.places : [];
      var match = places.find(function (p) {
        return p && /^[A-Z]{3}$/.test(String(p.iata_code || ""));
      });
      if (!match) {
        return {
          ok: false,
          error: (body && body.error) || "No airport match for " + query + ". Try the city name again. Nothing was invented."
        };
      }
      return { ok: true, iata: String(match.iata_code).toUpperCase(), source: "duffel_places", place: match };
    } catch (_e2) {
      return { ok: false, error: "Airport lookup could not reach the server. Nothing was searched." };
    }
  }

  function offerPrice(offer) {
    var n = Number(offer && (offer.total_amount || offer.price));
    return Number.isFinite(n) ? n : null;
  }

  function offerDepartMs(offer) {
    try {
      var slice = offer && offer.slices && offer.slices[0];
      var seg = slice && slice.segments && slice.segments[0];
      var raw = (seg && (seg.departing_at || seg.departure_datetime)) || offer.departure_time || offer.depart_at || "";
      var t = Date.parse(raw);
      return Number.isFinite(t) ? t : null;
    } catch (_e) {
      return null;
    }
  }

  function offerDurationMin(offer) {
    try {
      var slices = (offer && offer.slices) || [];
      var mins = 0;
      var found = false;
      slices.forEach(function (slice) {
        (slice.segments || []).forEach(function (seg) {
          var a = Date.parse(seg.departing_at || "");
          var b = Date.parse(seg.arriving_at || "");
          if (Number.isFinite(a) && Number.isFinite(b) && b >= a) {
            mins += Math.round((b - a) / 60000);
            found = true;
          }
        });
      });
      if (found) return mins;
      var d = Number(offer && (offer.duration_minutes || offer.duration));
      return Number.isFinite(d) ? d : null;
    } catch (_e2) {
      return null;
    }
  }

  function offerStops(offer) {
    try {
      var slices = (offer && offer.slices) || [];
      if (!slices.length) {
        var s = Number(offer && (offer.stops || offer.changes));
        return Number.isFinite(s) ? s : null;
      }
      var stops = 0;
      slices.forEach(function (slice) {
        var segs = (slice && slice.segments) || [];
        stops += Math.max(0, segs.length - 1);
      });
      return stops;
    } catch (_e3) {
      return null;
    }
  }

  function applyFilters(offers) {
    var maxPrice = Number(val("ticketsFilterPrice"));
    var departWindow = val("ticketsFilterDepart");
    var maxDuration = Number(val("ticketsFilterDuration"));
    var maxStops = val("ticketsFilterStops");
    var carrier = val("ticketsFilterCarrier").toLowerCase();
    var baggage = val("ticketsFilterBaggage");
    var change = val("ticketsFilterChange");
    return (offers || []).filter(function (offer) {
      var price = offerPrice(offer);
      if (Number.isFinite(maxPrice) && maxPrice > 0 && price != null && price > maxPrice) return false;
      if (carrier) {
        var name = String((offer.owner && offer.owner.name) || offer.carrier || "").toLowerCase();
        if (name && name.indexOf(carrier) === -1) return false;
      }
      if (baggage === "included") {
        var bags = offer.included_baggage || offer.baggage || (offer.slices && offer.slices[0] && offer.slices[0].included_baggage);
        if (!bags) return false;
      }
      if (change === "flexible") {
        var cond = offer.conditions || {};
        var refund = cond.refund_before_departure && cond.refund_before_departure.allowed === true;
        var changeOk = cond.change_before_departure && cond.change_before_departure.allowed === true;
        if (!refund && !changeOk) return false;
      }
      var dep = offerDepartMs(offer);
      if (departWindow && dep != null) {
        var hour = new Date(dep).getHours();
        if (departWindow === "morning" && (hour < 5 || hour >= 12)) return false;
        if (departWindow === "afternoon" && (hour < 12 || hour >= 17)) return false;
        if (departWindow === "evening" && (hour < 17 || hour >= 21)) return false;
        if (departWindow === "night" && hour >= 5 && hour < 21) return false;
      }
      var dur = offerDurationMin(offer);
      if (Number.isFinite(maxDuration) && maxDuration > 0 && dur != null && dur > maxDuration) return false;
      var stops = offerStops(offer);
      if (maxStops !== "" && maxStops !== "any" && stops != null && stops > Number(maxStops)) return false;
      return true;
    });
  }

  function rerenderFiltered() {
    if (lastOfferKind !== "flight" || !lastOffers.length) {
      setText("ticketsFilterStatus", "Filters apply to in-app supplier results. Partner-site results are filtered on the partner page.");
      return;
    }
    var filtered = applyFilters(lastOffers);
    if (typeof window.__havkarRenderFlightOffers === "function") {
      window.__havkarRenderFlightOffers({ offers: filtered });
    }
    setText(
      "ticketsFilterStatus",
      "Showing " + filtered.length + " of " + lastOffers.length + " supplier offer(s) after filters. Prices and times come from the supplier."
    );
  }

  window.__havkarTicketsCaptureOffers = function (offers, kind) {
    lastOffers = Array.isArray(offers) ? offers.slice() : [];
    lastOfferKind = kind || "";
  };

  window.__havkarTicketsApplyOfferFilters = applyFilters;

  async function drawMapForSearch() {
    var from = placeQuery("ticketsOriginCity", "ticketsOriginCountry");
    var to = placeQuery("ticketsDestCity", "ticketsDestCountry");
    if (!from || !to) return;
    if (typeof window.__havkarTicketsDrawRoute === "function") {
      window.__havkarTicketsDrawRoute(from, to, selectedMode);
    }
    await plotTicketPlaces(from, to);
  }

  async function geocode(query) {
    if (!window.HAVKAR_MAP || !window.HAVKAR_MAP.geocode) return null;
    try {
      var geo = await window.HAVKAR_MAP.geocode(query);
      return geo && geo.ok && geo.primary ? geo.primary : null;
    } catch (_e) {
      return null;
    }
  }

  async function nearby(lat, lng, category) {
    try {
      var url =
        "/api/map-nearby-pois?lat=" +
        encodeURIComponent(String(lat)) +
        "&lng=" +
        encodeURIComponent(String(lng)) +
        "&category=" +
        encodeURIComponent(category) +
        "&radius_m=12000&limit=4";
      var res = await fetch(url);
      var body = await res.json();
      return body && Array.isArray(body.places) ? body.places : [];
    } catch (_e) {
      return [];
    }
  }

  async function plotTicketPlaces(from, to) {
    var api = window.__havkarGetTravelMapApi && window.__havkarGetTravelMapApi();
    if (!api || !api.setMarkers) return;
    var origin = await geocode(from);
    var dest = await geocode(to);
    if (!origin || !dest) return;
    var cats =
      selectedMode === "flight"
        ? ["airport"]
        : selectedMode === "train"
          ? ["train_station"]
          : selectedMode === "bus"
            ? ["bus_station"]
            : ["port"];
    var markers = [
      { id: "origin", latitude: origin.latitude, longitude: origin.longitude, label: "Origin: " + (origin.label || from) },
      { id: "dest", latitude: dest.latitude, longitude: dest.longitude, label: "Destination: " + (dest.label || to) }
    ];
    for (var i = 0; i < cats.length; i++) {
      var a = await nearby(origin.latitude, origin.longitude, cats[i]);
      var b = await nearby(dest.latitude, dest.longitude, cats[i]);
      a.concat(b).forEach(function (p, idx) {
        if (!p || !Number.isFinite(Number(p.latitude))) return;
        markers.push({
          id: cats[i] + "-" + idx + "-" + String(p.id || ""),
          latitude: Number(p.latitude),
          longitude: Number(p.longitude),
          label: (p.name || cats[i]) + (p.city ? " · " + p.city : "")
        });
      });
    }
    api.setMarkers(markers, { fit: true });
    setText(
      "ticketsMapPlacesNote",
      markers.length > 2
        ? "Map shows origin, destination, and real nearby airport/station/port from the existing HAVKAR map service. Empty means no licensed match — nothing was invented."
        : "Origin and destination placed. Nearby airports/stations/ports appear only when the existing map service returns a real match."
    );
  }

  async function runSearch() {
    var from = placeQuery("ticketsOriginCity", "ticketsOriginCountry");
    var to = placeQuery("ticketsDestCity", "ticketsDestCountry");
    var depart = val("ticketsDepart");
    var ret = tripIsRound() ? val("ticketsReturn") : "";
    var pax = passengerTotal();
    if (!from || !to) {
      setText("ticketsSearchStatus", "Enter origin and destination city or country first.");
      return;
    }
    if (!depart) {
      setText("ticketsSearchStatus", "Enter a departure date.");
      return;
    }
    if (tripIsRound() && !ret) {
      setText("ticketsSearchStatus", "Enter a return date for a round trip, or choose one-way.");
      return;
    }
    drawMapForSearch();
    if (selectedMode === "flight") {
      var childAges = readAges("[data-child-age]", 2, 17, "child");
      var infantAges = readAges("[data-infant-age]", 0, 1, "infant");
      if (pax.children && (!childAges.ok || childAges.ages.length !== pax.children)) {
        setText("ticketsSearchStatus", childAges.error || "Enter each child age. HAVKAR does not invent passenger ages.");
        return;
      }
      if (pax.infants && (!infantAges.ok || infantAges.ages.length !== pax.infants)) {
        setText("ticketsSearchStatus", infantAges.error || "Enter each infant age. HAVKAR does not invent passenger ages.");
        return;
      }
      window.__havkarFlightChildAges = pax.children ? childAges.ages : [];
      window.__havkarFlightInfantAges = pax.infants ? infantAges.ages : [];
      var originIata = await resolveIata(val("ticketsOriginCity"), val("ticketsOriginCountry"), val("ticketsOriginIata"));
      var destIata = await resolveIata(val("ticketsDestCity"), val("ticketsDestCountry"), val("ticketsDestIata"));
      if (!originIata.ok || !destIata.ok) {
        setText("ticketsSearchStatus", originIata.error || destIata.error);
        var gBtn = $("flightGoogleBtn");
        if (gBtn) gBtn.hidden = false;
        return;
      }
      if ($("flightOrigin")) $("flightOrigin").value = originIata.iata;
      if ($("flightDestination")) $("flightDestination").value = destIata.iata;
      if ($("flightDepart")) $("flightDepart").value = depart;
      if ($("flightReturn")) $("flightReturn").value = ret;
      if ($("flightAdults")) $("flightAdults").value = String(pax.adults);
      if ($("flightCabin")) $("flightCabin").value = val("ticketsCabin") || "economy";
      setText(
        "ticketsSearchStatus",
        "Searching flights " + originIata.iata + " → " + destIata.iata + ". In-app paid booking is not available yet."
      );
      var form = $("flightSearchForm");
      if (form) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true }));
      return;
    }
    var omioForm = document.querySelector('.omio-search-form[data-omio-mode="' + selectedMode + '"]');
    if (omioForm) {
      var fromInput = omioForm.querySelector('[name="from"]');
      var toInput = omioForm.querySelector('[name="to"]');
      var dateInput = omioForm.querySelector('[name="date"]');
      var retInput = omioForm.querySelector('[name="return_date"]');
      var adultsInput = omioForm.querySelector('[name="adults"]');
      if (fromInput) fromInput.value = from;
      if (toInput) toInput.value = to;
      if (dateInput) dateInput.value = depart;
      if (retInput) retInput.value = ret;
      if (adultsInput) adultsInput.value = String(pax.adults);
    }
    var omioBtn = document.querySelector('.omio-search-btn[data-omio-mode="' + selectedMode + '"]');
    if (omioBtn) omioBtn.click();
    var omioOut = document.querySelector('.omio-results[data-omio-mode="' + selectedMode + '"]');
    var homeOut = $("ticketsPartnerResults");
    if (homeOut && omioOut) {
      homeOut.hidden = false;
      var sync = function () {
        homeOut.innerHTML = omioOut.innerHTML;
      };
      sync();
      setTimeout(sync, 800);
      setTimeout(sync, 2000);
    }
    setText(
      "ticketsSearchStatus",
      "Opening official partner search for " + selectedMode + ". In-app purchase is not available yet. No fares were invented."
    );
  }

  async function ticketsAccessToken() {
    try {
      var client = window.supabaseClient;
      if (!client && window.supabase && window.HAVKAR_SUPABASE_CONFIG) {
        client = window.supabase.createClient(
          window.HAVKAR_SUPABASE_CONFIG.url,
          window.HAVKAR_SUPABASE_CONFIG.publishableKey || window.HAVKAR_SUPABASE_CONFIG.anonKey
        );
      }
      if (!client || !client.auth) return "";
      var session = await client.auth.getSession();
      return (session && session.data && session.data.session && session.data.session.access_token) || "";
    } catch (_e) {
      return "";
    }
  }

  function loadFlightLedger(kind, body) {
    ticketsAccessToken().then(function (token) {
      if (!token) {
        var need = document.createElement("p");
        need.className = "pending-note";
        need.textContent = "Sign in to see your own flight orders. HAVKAR does not show sample tickets.";
        body.appendChild(need);
        retranslate();
        return;
      }
      var action = kind === "etickets" ? "etickets" : kind === "refund" ? "list" : "list";
      fetch("/api/tickets-flight-orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({ action: action })
      })
        .then(function (r) { return r.json(); })
        .then(function (payload) {
          var list = document.createElement("div");
          list.className = "tickets-ledger";
          if (kind === "etickets") {
            var docs = (payload && payload.documents) || [];
            if (!docs.length) {
              list.textContent = "No supplier e-tickets are stored for this account.";
            } else {
              docs.forEach(function (doc) {
                var line = document.createElement("p");
                line.textContent = (doc.document_type || "document") + " · " + (doc.unique_identifier || "issued");
                list.appendChild(line);
              });
            }
          } else {
            var orders = (payload && payload.orders) || [];
            if (!orders.length) {
              list.textContent = "No flight orders are stored for this account.";
            } else {
              orders.forEach(function (order) {
                var line = document.createElement("p");
                line.textContent =
                  (order.booking_reference || order.duffel_order_id || "order") +
                  " · " +
                  (order.status || "") +
                  (order.total_amount ? " · " + order.total_amount + " " + (order.total_currency || "") : "");
                list.appendChild(line);
              });
            }
          }
          body.appendChild(list);
          retranslate();
        })
        .catch(function () {
          var err = document.createElement("p");
          err.className = "pending-note";
          err.textContent = "Order history could not be loaded. No sample tickets were shown.";
          body.appendChild(err);
        });
    });
  }

  function showAccount(kind) {
    var panel = $("ticketsAccountPanel");
    var title = $("ticketsAccountTitle");
    var body = $("ticketsAccountBody");
    if (!panel || !body) return;
    panel.hidden = false;
    var copy = {
      my_tickets: {
        title: "My tickets",
        text: "Issued travel tickets appear here after a supplier booking is confirmed. Live ticket issuance inside HAVKAR is not active. Event QR tickets stay in the Events module."
      },
      my_bookings: {
        title: "My bookings",
        text: "Travel bookings appear here after a confirmed supplier order. In-app paid booking is not available yet."
      },
      etickets: {
        title: "E-tickets",
        text: "E-tickets are shown only when a supplier issues them. HAVKAR does not generate sample e-tickets."
      },
      history: {
        title: "Purchase history",
        text: "Purchase history lists real completed supplier checkouts. No sample purchases are stored or displayed."
      },
      status: {
        title: "Booking status",
        text: "Status is read from the supplier or partner site. If no booking exists, status stays empty."
      },
      terms: {
        title: "Change / cancel terms",
        text: "Change and cancel rules belong to the airline, railway, bus, or ferry operator and the supplier contract. HAVKAR does not invent fare rules."
      },
      refund: {
        title: "Refund request",
        text: "Refunds follow each supplier’s rules. In-app refunds are not available yet. Use Support if you already booked on a partner site."
      },
      guide: {
        title: "Buying guide",
        text: "1) Choose Plane, Train, Bus or Ship. 2) Enter origin, destination, dates and passengers. 3) Search real supplier or partner results. 4) Confirm price and terms on the offer or partner page. 5) Pay only when in-app ticket sales are available. Display currency is not the same as payable currency."
      },
      support: {
        title: "Support",
        text: "Open HAVKAR Support for Tickets help. Taxi and passenger transfer are handled in Delivery, not in Tickets."
      }
    };
    var row = copy[kind] || copy.guide;
    if (title) title.textContent = row.title;
    body.innerHTML = "";
    var p = document.createElement("p");
    p.className = "lead";
    p.textContent = row.text;
    body.appendChild(p);
    if (
      kind === "my_tickets" ||
      kind === "my_bookings" ||
      kind === "etickets" ||
      kind === "history" ||
      kind === "status" ||
      kind === "refund"
    ) {
      loadFlightLedger(kind, body);
    }
    if (kind === "support") {
      var a = document.createElement("a");
      a.className = "partner-link";
      a.href = "support.html?tile=tickets#tile-tickets";
      a.textContent = "Open Tickets support";
      body.appendChild(a);
    }
    if (kind === "my_tickets" || kind === "etickets") {
      var ev = document.createElement("a");
      ev.className = "text-link";
      ev.href = "events.html?open=my-event-tickets";
      ev.textContent = "Open my event tickets";
      ev.style.marginInlineStart = "8px";
      body.appendChild(ev);
    }
    panel.scrollIntoView({ block: "start", behavior: "smooth" });
    if (window.HAVKAR_I18N && typeof window.HAVKAR_I18N.translatePage === "function") {
      window.HAVKAR_I18N.translatePage();
    }
  }

  function redirectRetiredRideHashes() {
    var hash = String(location.hash || "");
    if (!/^#(mode-taxi|mode-transfer|transfer-booking)$/i.test(hash)) return false;
    var note = $("ticketsRetiredRideNote");
    if (note) {
      note.hidden = false;
      note.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    return true;
  }

  function loadSupplierStatus() {
    fetch("/api/currency-matrix", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "external_integrations_status" })
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (body) {
        var i = (body && body.integrations) || {};
        var duffel = i.duffel_flights || {};
        var omio = i.omio || {};
        var duffelLine = duffel.live_orders_possible
          ? "Flight search is available after sign-in."
          : "Flight search is available after sign-in. In-app paid booking is not available yet.";
        var omioLine = omio.live_search
          ? "Train, bus and ship search is available in HAVKAR."
          : "Train, bus and ship search opens official partner results. In-app purchase is not available yet.";
        setStatusLines("ticketsModeHonesty", [duffelLine, omioLine]);
        setStatusLines("ticketsSupplierStatus", [duffelLine, omioLine]);
        if (window.HAVKAR_I18N && typeof window.HAVKAR_I18N.translatePage === "function") {
          window.HAVKAR_I18N.translatePage();
        }
      })
      .catch(function () {
        setStatusLines("ticketsSupplierStatus", [
          "Supplier status could not be loaded. Search still refuses invented fares."
        ]);
        if (window.HAVKAR_I18N && typeof window.HAVKAR_I18N.translatePage === "function") {
          window.HAVKAR_I18N.translatePage();
        }
      });
  }

  function bind() {
    fillCountries();
    applyDateLocale();
    applyCityPlaceholders();
    applyModeUi("flight");
    document.querySelectorAll('input[type="date"]').forEach(function (input) {
      input.addEventListener("change", applyDateLocale);
      input.addEventListener("input", applyDateLocale);
    });
    document.addEventListener("havkar:language-changed", function () {
      applyDateLocale();
      applyCityPlaceholders();
    });
    document.addEventListener("havkar:i18n-ready", function () {
      applyDateLocale();
      applyCityPlaceholders();
    });
    window.setTimeout(applyCityPlaceholders, 1200);
    document.querySelectorAll("#ticketsPrimaryModes [data-ticket-type]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyModeUi(btn.getAttribute("data-ticket-type"));
      });
    });
    var tripOne = $("ticketsTripOne");
    var tripRound = $("ticketsTripRound");
    function syncReturn() {
      applyDateLocale();
      var ret = $("ticketsReturn");
      var wrap = $("ticketsReturnWrap");
      var round = tripIsRound();
      if (wrap) wrap.hidden = !round;
      if (ret) {
        ret.disabled = !round;
        if (!round) ret.value = "";
      }
      var cur = $("ticketsSearchCurrency");
      var hiddenCur = $("ticketsDisplayCurrency");
      if (cur && hiddenCur && hiddenCur.value) cur.value = hiddenCur.value;
    }
    if (tripOne) tripOne.addEventListener("change", syncReturn);
    if (tripRound) tripRound.addEventListener("change", syncReturn);
    syncReturn();
    ["ticketsChildren", "ticketsInfants"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("change", syncAgeFields);
    });
    syncAgeFields();
    var searchBtn = $("ticketsSearchBtn");
    if (searchBtn) searchBtn.addEventListener("click", function () { runSearch(); });
    ["ticketsFilterPrice", "ticketsFilterDepart", "ticketsFilterDuration", "ticketsFilterStops", "ticketsFilterCarrier", "ticketsFilterBaggage", "ticketsFilterChange"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("change", rerenderFiltered);
    });
    document.querySelectorAll("[data-tickets-account]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        showAccount(btn.getAttribute("data-tickets-account"));
      });
    });
    window.addEventListener("hashchange", redirectRetiredRideHashes);
    redirectRetiredRideHashes();
    loadSupplierStatus();
    var results = $("flightResults");
    if (results && window.MutationObserver) {
      var obs = new MutationObserver(function () {
        /* capture happens from patched renderer */
      });
      obs.observe(results, { childList: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }

  window.HAVKAR_TICKETS_HOME = {
    applyModeUi: applyModeUi,
    runSearch: runSearch,
    secondaryModes: SECONDARY
  };
})();
