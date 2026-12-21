/**
 * Load only the selected language pack from the generated UI dictionary.
 * Falls back to English source text already on the page when a pack is missing.
 */
(function (root) {
  "use strict";
  var LANGS = {
    en: 1, it: 1, sv: 1, de: 1, fr: 1, es: 1, pt: 1, nl: 1, pl: 1, id: 1,
    ckb: 1, kmr: 1, tr: 1, ar: 1, fa: 1, ur: 1, hi: 1, ru: 1, zh: 1, ja: 1, ko: 1
  };

  function selected() {
    try {
      var stored = String(root.localStorage.getItem("havkar_language") || "").toLowerCase();
      if (LANGS[stored]) return stored;
    } catch (_e) {}
    return "en";
  }

  var FIXES = {
    it: { Ms: "Sig.ra" },
    de: { Ms: "Frau" },
    fr: { Ms: "Mme", Back: "Retour", Kind: "Type", File: "Fichier" },
    es: { Ms: "Sra.", Kind: "Tipo" },
    pt: { Ms: "Sra.", Shop: "Loja" },
    nl: { Back: "Terug", Kind: "Type" },
    pl: { Ms: "Pani", Back: "Wstecz", Kind: "Rodzaj" },
    id: { Ms: "Nyonya", Kind: "Jenis", File: "Berkas" },
    zh: { Ms: "女士", CIN: "CIN", FCO: "FCO" },
    ja: { Ms: "さん", Kind: "種類" },
    ko: { Back: "뒤로", Kind: "종류" },
    hi: { Ms: "सुश्री", Kind: "प्रकार" },
    ru: { Ms: "Г-жа", Kind: "Тип" },
    ar: { Back: "رجوع", Kind: "النوع" },
    fa: { Ms: "خانم", Kind: "نوع", CIN: "CIN", FCO: "FCO", "B&B": "اقامت با صبحانه" },
    ur: { Ms: "محترمہ", Kind: "قسم" }
  };

  function applyPack(lang, pack) {
    root.HAVKAR_UI_I18N21_GENERATED = root.HAVKAR_UI_I18N21_GENERATED || {};
    var next = pack || {};
    var fixes = FIXES[lang] || {};
    Object.keys(fixes).forEach(function (key) {
      next[key] = fixes[key];
    });
    root.HAVKAR_UI_I18N21_GENERATED[lang] = next;
  }

  var lang = selected();
  if (lang === "en") {
    applyPack("en", {});
    return;
  }
  try {
    var xhr = new XMLHttpRequest();
    xhr.open("GET", "/i18n/ui21-" + lang + ".json", false);
    xhr.send(null);
    if (xhr.status >= 200 && xhr.status < 300) {
      applyPack(lang, JSON.parse(xhr.responseText));
    }
  } catch (_e2) {}
})(typeof window !== "undefined" ? window : this);
