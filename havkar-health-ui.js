(function (root) {
  "use strict";
  function cfg() {
    if (typeof root.HAVKAR_RESOLVE_SUPABASE_CONFIG === "function") {
      return root.HAVKAR_RESOLVE_SUPABASE_CONFIG() || {};
    }
    return root.HAVKAR_SUPABASE_CONFIG || {};
  }
  function client() {
    var c = cfg();
    var key = c.publishableKey || c.anonKey;
    if (!(root.supabase && c.url && key)) return null;
    return root.supabase.createClient(c.url, key);
  }
  function countryCode(value) {
    return String(value || "").trim().toUpperCase().slice(0, 2);
  }
  function setLiveText(el, text) {
    if (!el) return;
    el.removeAttribute("data-i18n");
    el.textContent = text == null ? "" : String(text);
  }
  function setLiveHtml(el, html) {
    if (!el) return;
    el.removeAttribute("data-i18n");
    el.innerHTML = html == null ? "" : String(html);
  }
  function statusLabel(value) {
    var raw = String(value || "").trim();
    var key = {
      pending: "health.status_pending",
      pending_review: "health.status_pending_review",
      published: "health.status_published",
      verified: "health.status_verified",
      rejected: "health.status_rejected",
      suspended: "health.status_suspended",
      requested: "health.appt_requested",
      confirmed: "health.appt_confirmed",
      cancelled: "health.appt_cancelled"
    }[raw];
    var i18n = root.HAVKAR_HEALTH_I18N;
    if (key && i18n && i18n.t) {
      var text = i18n.t(key);
      if (text && text !== key) return text;
    }
    return raw;
  }
  function healthI18n() {
    return root.HAVKAR_HEALTH_I18N || null;
  }
  function ht(key, vars) {
    var i18n = healthI18n();
    return i18n && i18n.t ? i18n.t(key, vars) : key;
  }
  function activeLang() {
    var i18n = healthI18n();
    return i18n && i18n.lang ? i18n.lang() : "en";
  }
  function localeTag() {
    var code = activeLang();
    return {
      en: "en-GB", it: "it-IT", de: "de-DE", fr: "fr-FR", es: "es-ES", pt: "pt-PT",
      nl: "nl-NL", sv: "sv-SE", pl: "pl-PL", id: "id-ID", zh: "zh-CN", ja: "ja-JP",
      ko: "ko-KR", hi: "hi-IN", ru: "ru-RU", ckb: "ckb-IQ", kmr: "ku", tr: "tr-TR",
      ar: "ar", fa: "fa-IR", ur: "ur-PK"
    }[code] || code || "en";
  }
  function specialtyLabel(value) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    var key = raw.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    var aliases = {
      "general practice": "gp",
      "general practitioner": "gp",
      "general practitioners": "gp",
      gp: "gp",
      "family medicine": "gp",
      "family doctor": "gp",
      pharmacy: "pharmacy",
      pharmacies: "pharmacy",
      "24 hour pharmacy": "pharmacy_24h",
      "24-hour pharmacy": "pharmacy_24h",
      psychiatrist: "psychiatrist",
      psychiatry: "psychiatrist",
      psychologist: "psychologist",
      psychology: "psychologist",
      dentist: "dentist",
      dentistry: "dentist",
      surgeon: "surgeon",
      surgery: "surgeon",
      hospital: "hospital",
      clinic: "clinic",
      "cosmetic medicine": "cosmetic",
      cosmetic: "cosmetic"
    };
    var i18n = healthI18n();
    var categoryId = aliases[key] || "";
    if (!categoryId && i18n && i18n.categories) {
      Object.keys(i18n.categories).forEach(function (id) {
        if (categoryId) return;
        if (id === key || id.replace(/_/g, " ") === key) categoryId = id;
        var english = i18n.categories[id] && i18n.categories[id].en;
        if (english && String(english).toLowerCase() === key) categoryId = id;
      });
    }
    if (categoryId && i18n && i18n.categoryLabel) return i18n.categoryLabel(categoryId, raw);
    return raw;
  }
  function specialtyList(values) {
    var items = Array.isArray(values) ? values : [];
    var labels = items.map(specialtyLabel).filter(Boolean);
    return labels.length ? labels.join(", ") : "—";
  }
  function languageName(value) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    if (raw === "IT" || raw === "SE") return "";
    var lower = raw.toLowerCase();
    if (lower === "se") return "";
    var i18n = healthI18n();
    var selectable = i18n && i18n.selectable ? i18n.selectable : [];
    if (selectable.indexOf(lower) !== -1) {
      var named = ht("lang." + lower);
      if (named && named !== "lang." + lower) return named;
    }
    if (/^[a-z]{2}$/i.test(raw) && raw === raw.toUpperCase()) return "";
    return raw;
  }
  function languageList(values) {
    var items = Array.isArray(values) ? values : [];
    var labels = [];
    items.forEach(function (item) {
      var label = languageName(item);
      if (label && labels.indexOf(label) === -1) labels.push(label);
    });
    return labels.length ? labels.join(", ") : "—";
  }
  function modalityLabel(value) {
    var raw = String(value || "").trim();
    if (raw === "in_person") return ht("health.modality_in_person");
    if (raw === "message") return ht("health.modality_message");
    return raw;
  }
  var COUNTRY_CODES = "AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW".split(" ");
  function activeLang() {
    var i18n = healthI18n();
    return i18n && i18n.lang ? i18n.lang() : "en";
  }
  function countryName(code) {
    var raw = String(code || "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(raw)) return "";
    var lang = activeLang();
    var tag = lang === "kmr" ? "ku" : lang;
    try {
      var localized = new Intl.DisplayNames([tag, "en"], { type: "region" }).of(raw);
      if (localized && localized !== raw) return localized;
    } catch (_e) {}
    try {
      var english = new Intl.DisplayNames(["en"], { type: "region" }).of(raw);
      if (english && english !== raw) return english;
    } catch (_e2) {}
    return "";
  }
  function fillCountrySelect(select) {
    if (!select) return;
    var current = String(select.value || "").trim().toUpperCase();
    var anyKey = select.getAttribute("data-health-country") || "health.country_any";
    var anyLabel = ht(anyKey);
    if (!anyLabel || anyLabel === anyKey) anyLabel = anyKey === "health.country_select" ? "Select country" : "Any country";
    select.innerHTML = "";
    var empty = document.createElement("option");
    empty.value = "";
    empty.textContent = anyLabel;
    select.appendChild(empty);
    COUNTRY_CODES.map(function (code) {
      return { code: code, name: countryName(code) };
    }).filter(function (row) {
      return row.name;
    }).sort(function (a, b) {
      return a.name.localeCompare(b.name, activeLang() === "kmr" ? "ku" : activeLang());
    }).forEach(function (row) {
      var opt = document.createElement("option");
      opt.value = row.code;
      opt.textContent = row.name;
      select.appendChild(opt);
    });
    select.value = current && COUNTRY_CODES.indexOf(current) !== -1 ? current : "";
  }
  function fillLanguageSelect(select) {
    if (!select) return;
    var selected = Array.prototype.map.call(select.selectedOptions || [], function (opt) { return opt.value; });
    var i18n = healthI18n();
    var codes = i18n && i18n.selectable ? i18n.selectable.slice() : [];
    select.innerHTML = "";
    codes.forEach(function (code) {
      var opt = document.createElement("option");
      opt.value = code;
      opt.textContent = languageName(code) || code;
      if (selected.indexOf(code) !== -1) opt.selected = true;
      select.appendChild(opt);
    });
  }
  function bootPickers() {
    if (!document || typeof document.querySelectorAll !== "function") return;
    document.querySelectorAll("select[data-health-country]").forEach(fillCountrySelect);
    document.querySelectorAll("select[data-health-languages]").forEach(fillLanguageSelect);
  }
  function selectedLanguages(select) {
    if (!select) return [];
    return Array.prototype.map.call(select.selectedOptions || [], function (opt) { return opt.value; }).filter(Boolean);
  }
  function formatInstant(value) {
    var date = new Date(value);
    if (!value || isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(localeTag(), {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).format(date);
    } catch (_e) {
      return date.toLocaleString();
    }
  }
  function formatDatePart(value) {
    var date = new Date(value);
    if (!value || isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(localeTag(), { year: "numeric", month: "short", day: "numeric" }).format(date);
    } catch (_e) {
      return "";
    }
  }
  function formatTimePart(value) {
    var date = new Date(value);
    if (!value || isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(localeTag(), { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
    } catch (_e) {
      return "";
    }
  }
  function sameLocalDay(start, end) {
    var a = new Date(start);
    var b = new Date(end);
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return false;
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function formatSlotRange(start, end) {
    var parts = formatSlotParts(start, end);
    if (parts.date && parts.time) return parts.date + " · " + parts.time;
    return parts.time || parts.date || "";
  }
  function formatSlotParts(start, end) {
    if (sameLocalDay(start, end)) {
      var day = formatDatePart(start);
      var fromTime = formatTimePart(start);
      var toTime = formatTimePart(end);
      if (day && fromTime && toTime) return { date: day, time: fromTime + " – " + toTime };
    }
    var from = formatInstant(start);
    var to = formatInstant(end);
    if (from && to) return { date: "", time: from + " – " + to };
    return { date: "", time: from || to || "" };
  }
  function selfReportedLabel() {
    return ht("health.self_reported");
  }
  root.HAVKAR_HEALTH_UI = {
    cfg: cfg,
    client: client,
    countryCode: countryCode,
    countryName: countryName,
    fillCountrySelect: fillCountrySelect,
    fillLanguageSelect: fillLanguageSelect,
    selectedLanguages: selectedLanguages,
    bootPickers: bootPickers,
    setLiveText: setLiveText,
    setLiveHtml: setLiveHtml,
    statusLabel: statusLabel,
    specialtyLabel: specialtyLabel,
    specialtyList: specialtyList,
    languageName: languageName,
    languageList: languageList,
    modalityLabel: modalityLabel,
    formatInstant: formatInstant,
    formatSlotRange: formatSlotRange,
    formatSlotParts: formatSlotParts,
    formatDatePart: formatDatePart,
    formatTimePart: formatTimePart,
    selfReportedLabel: selfReportedLabel
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootPickers);
  else bootPickers();
  document.addEventListener("havkar:i18n-ready", bootPickers);
  document.addEventListener("havkar:language-changed", bootPickers);
})(typeof globalThis !== "undefined" ? globalThis : this);
