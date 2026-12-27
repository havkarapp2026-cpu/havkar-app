/**
 * HAVKAR Messenger — data-usage rules + per-chat media/files/links manager.
 * Persists per signed-in user. Download/render code must honour these rules.
 */
(function (global) {
  "use strict";

  var SETTINGS_KEY = "havkar_messenger_settings_v1";
  var DATA_KEY_PREFIX = "havkar_messenger_data_usage_v1:";
  /* Messages-simple: auto-download UI + rules only for photo + PDF */
  var KINDS = ["photo", "pdf"];
  var NETS = ["wifi", "cellular"];

  var I18N = {
    en: {
      dataUsage: "Data usage",
      dataUsageHint: "Auto-download for photos and PDF only (text · photo · PDF).",
      lowData: "Low data mode",
      lowDataHint: "Disables all auto-downloads; tap to download photos and PDFs.",
      wifi: "Wi‑Fi",
      cellular: "Mobile data",
      photo: "Photos",
      pdf: "PDF",
      networkUnknown:
        "Network type unknown — mobile-data rules apply until Wi‑Fi is detected.",
      networkWifi: "Current network: Wi‑Fi / ethernet",
      networkCellular: "Current network: mobile data",
      tapToDownload: "Tap to download",
      mediaManager: "Media, files and links",
      photos: "Photos",
      files: "PDFs",
      links: "Links",
      open: "Open",
      download: "Download",
      empty: "Nothing here yet",
      loading: "Loading…",
      close: "Close",
      saved: "Saved"
    },
    fa: {
      dataUsage: "مصرف داده",
      dataUsageHint: "دانلود خودکار فقط برای عکس و PDF (متن · عکس · PDF).",
      lowData: "حالت کم‌حجم داده",
      lowDataHint: "همهٔ دانلودهای خودکار خاموش می‌شوند؛ برای عکس و PDF بزنید.",
      wifi: "Wi‑Fi",
      cellular: "دادهٔ موبایل",
      photo: "عکس",
      pdf: "PDF",
      networkUnknown:
        "نوع شبکه نامشخص است — تا تشخیص Wi‑Fi، قوانین دادهٔ موبایل اعمال می‌شود.",
      networkWifi: "شبکهٔ فعلی: Wi‑Fi / کابل",
      networkCellular: "شبکهٔ فعلی: دادهٔ موبایل",
      tapToDownload: "برای دانلود بزنید",
      mediaManager: "رسانه، فایل و لینک",
      photos: "عکس‌ها",
      files: "PDFها",
      links: "لینک‌ها",
      open: "باز کردن",
      download: "دانلود",
      empty: "هنوز چیزی نیست",
      loading: "در حال بارگذاری…",
      close: "بستن",
      saved: "ذخیره شد"
    },
    hi: {
      dataUsage: "डेटा उपयोग",
      dataUsageHint: "केवल फ़ोटो और PDF के लिए ऑटो-डाउनलोड (पाठ · फ़ोटो · PDF)।",
      lowData: "कम डेटा मोड",
      lowDataHint: "सभी ऑटो-डाउनलोड बंद; फ़ोटो और PDF के लिए टैप करें।",
      wifi: "Wi‑Fi",
      cellular: "मोबाइल डेटा",
      photo: "फ़ोटो",
      pdf: "PDF",
      networkUnknown:
        "नेटवर्क अज्ञात — Wi‑Fi मिलने तक मोबाइल-डेटा नियम लागू।",
      networkWifi: "वर्तमान नेटवर्क: Wi‑Fi / ईथरनेट",
      networkCellular: "वर्तमान नेटवर्क: मोबाइल डेटा",
      tapToDownload: "डाउनलोड के लिए टैप करें",
      mediaManager: "मीडिया, फ़ाइलें और लिंक",
      photos: "फ़ोटो",
      files: "PDF",
      links: "लिंक",
      open: "खोलें",
      download: "डाउनलोड",
      empty: "अभी कुछ नहीं",
      loading: "लोड हो रहा है…",
      close: "बंद करें",
      saved: "सहेजा गया"
    },
    it: {
      dataUsage: "Utilizzo dati",
      dataUsageHint: "Download automatico solo per foto e PDF.",
      lowData: "Modalità risparmio dati",
      lowDataHint: "Disattiva tutti i download automatici; tocca per scaricare.",
      wifi: "Wi‑Fi",
      cellular: "Dati mobili",
      photo: "Foto",
      pdf: "PDF",
      networkUnknown:
        "Rete sconosciuta — si applicano le regole dei dati mobili.",
      networkWifi: "Rete attuale: Wi‑Fi / ethernet",
      networkCellular: "Rete attuale: dati mobili",
      tapToDownload: "Tocca per scaricare",
      mediaManager: "Media, file e link",
      photos: "Foto",
      files: "PDF",
      links: "Link",
      open: "Apri",
      download: "Scarica",
      empty: "Ancora vuoto",
      loading: "Caricamento…",
      close: "Chiudi",
      saved: "Salvato"
    },
    sv: {
      dataUsage: "Dataanvändning",
      dataUsageHint: "Autohämtning endast för foto och PDF.",
      lowData: "Datasparläge",
      lowDataHint: "Stänger av all autohämtning; tryck för att hämta.",
      wifi: "Wi‑Fi",
      cellular: "Mobildata",
      photo: "Foton",
      pdf: "PDF",
      networkUnknown:
        "Nätverk okänt — mobildataregler gäller tills Wi‑Fi upptäcks.",
      networkWifi: "Nuvarande nät: Wi‑Fi / ethernet",
      networkCellular: "Nuvarande nät: mobildata",
      tapToDownload: "Tryck för att hämta",
      mediaManager: "Media, filer och länkar",
      photos: "Foton",
      files: "PDF",
      links: "Länkar",
      open: "Öppna",
      download: "Hämta",
      empty: "Inget här ännu",
      loading: "Laddar…",
      close: "Stäng",
      saved: "Sparat"
    },
    ckb: {
      dataUsage: "بەکارهێنانی داتا",
      dataUsageHint: "داگرتنی خۆکار تەنها بۆ وێنە و PDF.",
      lowData: "دۆخی داتای کەم",
      lowDataHint: "هەموو داگرتنی خۆکار دەکوژێتەوە؛ بۆ داگرتن پەنجە بنێ.",
      wifi: "Wi‑Fi",
      cellular: "داتای مۆبایل",
      photo: "وێنە",
      pdf: "PDF",
      networkUnknown:
        "جۆری تۆڕ نادیارە — یاساکانی داتای مۆبایل جێبەجێ دەکرێن.",
      networkWifi: "تۆڕی ئێستا: Wi‑Fi",
      networkCellular: "تۆڕی ئێستا: داتای مۆبایل",
      tapToDownload: "بۆ داگرتن پەنجە بنێ",
      mediaManager: "میدیا، فایل و لینک",
      photos: "وێنەکان",
      files: "PDF",
      links: "لینکەکان",
      open: "کردنەوە",
      download: "داگرتن",
      empty: "هێشتا هیچ نییە",
      loading: "بارکردن…",
      close: "داخستن",
      saved: "پاشەکەوت کرا"
    },
    kmr: {
      dataUsage: "Bikaranîna daneyê",
      dataUsageHint: "Daxistina xweber tenê ji bo wêne û PDF.",
      lowData: "Moda daneya kêm",
      lowDataHint: "Hemû daxistinên xweber digire; ji bo daxistinê biteqîne.",
      wifi: "Wi‑Fi",
      cellular: "Daneya mobîl",
      photo: "Wêne",
      pdf: "PDF",
      networkUnknown:
        "Cureyê torê nayê zanîn — rêgezên daneya mobîl tên bikaranîn.",
      networkWifi: "Tora niha: Wi‑Fi",
      networkCellular: "Tora niha: daneya mobîl",
      tapToDownload: "Ji bo daxistinê biteqîne",
      mediaManager: "Medya, pel û lînk",
      photos: "Wêne",
      files: "PDF",
      links: "Lînk",
      open: "Veke",
      download: "Daxe",
      empty: "Hîn tiştek tune",
      loading: "Tê barkirin…",
      close: "Bigire",
      saved: "Hate tomarkirin"
    }
  };

  function $(id) {
    return document.getElementById(id);
  }

  function toast(msg, kind) {
    if (typeof global.showToast === "function") global.showToast(msg, kind || "info");
  }

  function uiLang() {
    try {
      if (typeof global.hmUiLang === "function") {
        var L = String(global.hmUiLang() || "").toLowerCase();
        if (I18N[L] || (global.HAVKAR_MESSENGER_UI_I18N && global.HAVKAR_MESSENGER_UI_I18N[L])) return L;
      }
    } catch (_e) {}
    try {
      var raw =
        localStorage.getItem("havkar_language") ||
        localStorage.getItem("selectedLanguage") ||
        "en";
      raw = String(raw).toLowerCase();
      if (raw.indexOf("fa") === 0) return "fa";
      if (raw.indexOf("hi") === 0) return "hi";
      if (raw.indexOf("ckb") === 0) return "ckb";
      if (raw.indexOf("kmr") === 0 || raw.indexOf("ku") === 0) return "kmr";
      if (raw.indexOf("it") === 0) return "it";
      if (raw.indexOf("sv") === 0) return "sv";
      if (raw.indexOf("en") === 0) return "en";
      var short = raw.slice(0, 2);
      if (I18N[short] || (global.HAVKAR_MESSENGER_UI_I18N && global.HAVKAR_MESSENGER_UI_I18N[short])) return short;
      if (raw.indexOf("zh") === 0) return "zh";
      if (raw.indexOf("ja") === 0) return "ja";
      if (raw.indexOf("ko") === 0) return "ko";
    } catch (_e2) {}
    return "en";
  }

  function t(key) {
    var lang = uiLang();
    var pack = I18N[lang];
    if (pack && pack[key]) return pack[key];
    var extra = global.HAVKAR_MESSENGER_UI_I18N && global.HAVKAR_MESSENGER_UI_I18N[lang];
    if (extra && extra[key]) return extra[key];
    return (I18N.en && I18N.en[key]) || key;
  }

  function currentUserId() {
    try {
      var st = global.state;
      if (st && st.currentUser && st.currentUser.id) return String(st.currentUser.id);
    } catch (_e) {}
    try {
      var client = global.supabaseClient;
      if (client && client.auth && client.auth.user) {
        var u = client.auth.user();
        if (u && u.id) return String(u.id);
      }
    } catch (_e2) {}
    return "anon";
  }

  function defaultRules() {
    return {
      lowData: false,
      wifi: { photo: true, pdf: true },
      cellular: { photo: true, pdf: false }
    };
  }

  function normalizeRules(raw) {
    var base = defaultRules();
    if (!raw || typeof raw !== "object") return base;
    base.lowData = !!raw.lowData;
    NETS.forEach(function (net) {
      var src = raw[net] || {};
      KINDS.forEach(function (k) {
        if (typeof src[k] === "boolean") base[net][k] = src[k];
      });
      /* Migrate legacy file/video/audio keys → pdf only for file when PDF-ish was allowed */
      if (typeof src.pdf !== "boolean" && typeof src.file === "boolean") {
        base[net].pdf = !!src.file;
      }
    });
    return base;
  }

  function storageKey() {
    return DATA_KEY_PREFIX + currentUserId();
  }

  function loadRules() {
    try {
      var raw = localStorage.getItem(storageKey());
      if (raw) return normalizeRules(JSON.parse(raw));
    } catch (_e) {}
    // migrate from older toggles once
    try {
      var s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
      var migrated = defaultRules();
      if (typeof s.lowData === "boolean") migrated.lowData = s.lowData;
      if (s.autodl === false || s.privAutodl === false) {
        migrated.wifi = { photo: false, pdf: false };
        migrated.cellular = { photo: false, pdf: false };
      }
      return migrated;
    } catch (_e2) {}
    return defaultRules();
  }

  function saveRules(rules) {
    var next = normalizeRules(rules);
    try {
      localStorage.setItem(storageKey(), JSON.stringify(next));
    } catch (_e) {}
    try {
      var s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
      s.lowData = next.lowData;
      s.autodl = !!(next.wifi.photo || next.wifi.pdf);
      s.privAutodl = s.autodl;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch (_e2) {}
    return next;
  }

  function detectNetwork() {
    var c =
      global.navigator &&
      (global.navigator.connection ||
        global.navigator.mozConnection ||
        global.navigator.webkitConnection);
    var info = {
      kind: "unknown",
      type: null,
      effectiveType: null,
      saveData: false,
      supported: !!c
    };
    if (!c) return info;
    info.saveData = !!c.saveData;
    info.type = c.type ? String(c.type).toLowerCase() : null;
    info.effectiveType = c.effectiveType
      ? String(c.effectiveType).toLowerCase()
      : null;
    if (info.type === "wifi" || info.type === "ethernet" || info.type === "wimax") {
      info.kind = "wifi";
    } else if (info.type === "cellular" || info.type === "bluetooth") {
      info.kind = "cellular";
    } else if (
      info.effectiveType === "slow-2g" ||
      info.effectiveType === "2g" ||
      info.effectiveType === "3g"
    ) {
      // Honest: effectiveType alone does not prove cellular vs Wi‑Fi, but
      // slow links should follow the stricter cellular profile.
      info.kind = "cellular";
    } else {
      info.kind = "unknown";
    }
    return info;
  }

  function activeProfile(rules, net) {
    var r = normalizeRules(rules || loadRules());
    var network = net || detectNetwork();
    var profile =
      network.kind === "wifi" ? r.wifi : r.cellular; // unknown → cellular (stricter)
    /* Low-data / browser saveData: block ALL auto-downloads (must actually work). */
    if (r.lowData || network.saveData) {
      return { photo: false, pdf: false };
    }
    return {
      photo: !!profile.photo,
      pdf: !!profile.pdf
    };
  }

  function mediaBucket(kind, mime, name, url) {
    var k = String(kind || "").toLowerCase();
    var m = String(mime || "").toLowerCase();
    var n = String(name || "").toLowerCase();
    var u = String(url || "").toLowerCase();
    if (k === "image" || k === "photo" || k === "gif" || k === "sticker" || /^image\//.test(m)) {
      return "photo";
    }
    if (k === "pdf" || m === "application/pdf" || /\.pdf(?:$|\?)/i.test(n) || /\.pdf(?:$|\?)/i.test(u)) {
      return "pdf";
    }
    /* Video / audio / other files are not auto-downloadable in Messages-simple */
    if (k === "video" || /^video\//.test(m)) return "blocked";
    if (k === "audio" || /^audio\//.test(m) || /\.(webm|ogg|mp3|m4a|wav)(?:$|\?)/i.test(n)) {
      return "blocked";
    }
    return "blocked";
  }

  function shouldAutoDownload(kind, mime, name, url) {
    var bucket = mediaBucket(kind, mime, name, url);
    if (bucket !== "photo" && bucket !== "pdf") return false;
    var profile = activeProfile();
    return !!profile[bucket];
  }

  function ensureStyles() {
    if ($("hmDataMediaStyles")) return;
    var style = document.createElement("style");
    style.id = "hmDataMediaStyles";
    style.textContent =
      ".hm-data-usage-card{margin:12px 0}" +
      ".hm-data-usage-grid{display:grid;grid-template-columns:1.2fr repeat(2,1fr);gap:6px;align-items:center;font-size:.85rem}" +
      ".hm-data-usage-grid .hd{font-weight:700;color:var(--hm-muted,#6b7280)}" +
      ".hm-data-placeholder{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px dashed rgba(26,127,75,.45);border-radius:12px;background:#f4fff8;color:#0b2a1a;width:fit-content;max-width:min(100%,280px);min-width:0}" +
      ".hm-data-placeholder span{color:#0b2a1a;font-weight:800;line-height:1.35}" +
      ".hm-data-placeholder button{align-self:stretch;border:0;border-radius:10px;padding:8px 12px;background:#0f3d24;color:#fff;font:inherit;font-weight:800;cursor:pointer}" +
      ".hm-media-mgr-backdrop{position:fixed;inset:0;z-index:13000;background:rgba(4,30,18,.45);display:flex;align-items:flex-end;justify-content:center;padding:12px}" +
      ".hm-media-mgr-sheet{width:min(560px,100%);max-height:88vh;overflow:auto;background:var(--hm-surface,#f4fff8);color:var(--hm-text,#0b2a1a);border-radius:18px 18px 12px 12px;padding:14px;box-shadow:0 -8px 40px rgba(0,40,20,.18)}" +
      "html[data-hm-theme='dark'] .hm-media-mgr-sheet,body[data-hm-theme='dark'] .hm-media-mgr-sheet{background:#0f2418;color:#e8fff2}" +
      ".hm-media-mgr-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 12px}" +
      ".hm-media-mgr-tabs button{border:1px solid rgba(26,127,75,.25);background:#fff;color:inherit;border-radius:999px;padding:6px 12px;font:inherit;cursor:pointer}" +
      "html[data-hm-theme='dark'] .hm-media-mgr-tabs button{background:#163524;border-color:rgba(110,231,160,.25)}" +
      ".hm-media-mgr-tabs button.on{outline:2px solid var(--hm-accent,#1a7f4b);background:#e8fff2}" +
      "html[data-hm-theme='dark'] .hm-media-mgr-tabs button.on{background:#1a3d2a}" +
      ".hm-media-mgr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}" +
      ".hm-media-mgr-item{border:1px solid rgba(26,127,75,.18);border-radius:12px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:6px;min-height:110px}" +
      "html[data-hm-theme='dark'] .hm-media-mgr-item{background:#143023;border-color:rgba(110,231,160,.2)}" +
      ".hm-media-mgr-item img,.hm-media-mgr-item video{width:100%;height:88px;object-fit:cover;border-radius:8px;background:#0b2a1a}" +
      ".hm-media-mgr-item a,.hm-media-mgr-item button{font-size:.78rem}" +
      ".hm-media-mgr-item .nm{font-size:.75rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".hm-chat-header-action{margin-inline-start:4px}";
    document.head.appendChild(style);
  }

  function ensureDataUsageSettings() {
    ensureStyles();
    var screen = $("hmSettingsScreen");
    if (!screen) return;
    var host = $("hmDataUsageCard");
    if (!host) {
      host = document.createElement("div");
      host.className = "hm-settings-card hm-data-usage-card";
      host.id = "hmDataUsageCard";
      var extras = $("hmMsgSettingsExtra");
      if (extras && extras.parentNode) extras.parentNode.insertBefore(host, extras);
      else screen.appendChild(host);
    }
    renderDataUsageCard(host);
  }

  function renderDataUsageCard(host) {
    var rules = loadRules();
    var net = detectNetwork();
    var netLine =
      net.kind === "wifi"
        ? t("networkWifi")
        : net.kind === "cellular"
          ? t("networkCellular")
          : t("networkUnknown");
    var rows = KINDS.map(function (kind) {
      return (
        '<div>' +
        t(kind) +
        '</div>' +
        '<label style="justify-self:center"><input type="checkbox" data-hm-du-net="wifi" data-hm-du-kind="' +
        kind +
        '"' +
        (rules.wifi[kind] ? " checked" : "") +
        "></label>" +
        '<label style="justify-self:center"><input type="checkbox" data-hm-du-net="cellular" data-hm-du-kind="' +
        kind +
        '"' +
        (rules.cellular[kind] ? " checked" : "") +
        "></label>"
      );
    }).join("");
    host.innerHTML =
      "<div><strong>" +
      t("dataUsage") +
      "</strong><span style=\"display:block;color:var(--hm-muted);font-size:.78rem;line-height:1.4\">" +
      t("dataUsageHint") +
      "</span></div>" +
      '<label class="hm-settings-toggle"><span>' +
      t("lowData") +
      '<small style="display:block;color:var(--hm-muted);font-weight:400">' +
      t("lowDataHint") +
      "</small></span><input type=\"checkbox\" id=\"hmDataLowMode\"" +
      (rules.lowData ? " checked" : "") +
      "></label>" +
      '<p style="margin:8px 0;color:var(--hm-muted);font-size:.78rem" id="hmDataNetLine">' +
      netLine +
      (!net.supported ? " (API unsupported)" : "") +
      "</p>" +
      '<div class="hm-data-usage-grid">' +
      '<div></div><div class="hd">' +
      t("wifi") +
      '</div><div class="hd">' +
      t("cellular") +
      "</div>" +
      rows +
      "</div>";

    var low = $("hmDataLowMode");
    if (low) {
      low.onchange = function () {
        var next = loadRules();
        next.lowData = !!low.checked;
        saveRules(next);
        toast(t("saved"), "success");
        applyPendingPlaceholders();
      };
    }
    host.querySelectorAll("[data-hm-du-kind]").forEach(function (el) {
      el.onchange = function () {
        var next = loadRules();
        var netKey = el.getAttribute("data-hm-du-net");
        var kind = el.getAttribute("data-hm-du-kind");
        if (!next[netKey]) next[netKey] = {};
        next[netKey][kind] = !!el.checked;
        saveRules(next);
        toast(t("saved"), "success");
        applyPendingPlaceholders();
      };
    });

    // Soft-disable the older single autodl toggles so they are not fake duplicates.
    ["hmSetAutodl", "hmPrivAutodl", "hmSetLowData"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var row = el.closest("label") || el;
      row.hidden = true;
    });
  }

  function makePlaceholder(media) {
    var wrap = document.createElement("div");
    wrap.className = "hm-data-placeholder";
    wrap.setAttribute("data-hm-media-pending", "1");
    wrap.setAttribute("data-hm-media-url", media.url || "");
    wrap.setAttribute("data-hm-media-kind", media.kind || "file");
    wrap.setAttribute("data-hm-media-mime", media.mime || "");
    wrap.setAttribute("data-hm-media-name", media.name || "");
    var label = document.createElement("span");
    label.textContent = t("tapToDownload");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = t("download");
    btn.addEventListener("click", function () {
      hydrateMediaNode(wrap, {
        url: media.url,
        kind: media.kind,
        mime: media.mime,
        name: media.name
      }, true);
    });
    wrap.appendChild(label);
    wrap.appendChild(btn);
    return wrap;
  }

  function buildMediaElement(media) {
    var kind = String(media.kind || "file").toLowerCase();
    var mime = String(media.mime || "").toLowerCase();
    var bucket = mediaBucket(kind, mime, media.name, media.url);
    if (bucket === "photo") {
      var img = document.createElement("img");
      img.src = media.url;
      img.alt = media.name || "photo";
      img.loading = "lazy";
      img.decoding = "async";
      img.style.cursor = "zoom-in";
      img.setAttribute("data-hm-openable", "1");
      return img;
    }
    /* PDF and any remaining downloadable link */
    var link = document.createElement("a");
    link.href = media.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    if (bucket === "pdf") {
      link.setAttribute("data-hm-pdf", "1");
      link.setAttribute("data-hm-media-name", media.name || "PDF");
      link.textContent =
        (global.hmUiText && global.hmUiText("openPdf", "Open PDF")) ||
        (t("open") + " PDF");
    } else {
      link.textContent = media.name || t("open");
    }
    return link;
  }

  function hydrateMediaNode(node, media, force) {
    if (!node || !media || !media.url) return;
    if (!force && !shouldAutoDownload(media.kind, media.mime, media.name, media.url)) {
      if (!node.getAttribute("data-hm-media-pending")) {
        var ph = makePlaceholder(media);
        node.replaceWith(ph);
      }
      return;
    }
    var el = buildMediaElement(media);
    node.replaceWith(el);
  }

  function gateCard(card) {
    if (!card || card.getAttribute("data-hm-data-gated") === "1") return;
    card.setAttribute("data-hm-data-gated", "1");
    var media = {
      url: "",
      kind: "file",
      mime: "",
      name: ""
    };
    var img = card.querySelector("img[src]");
    var vid = card.querySelector("video[src]");
    var aud = card.querySelector("audio[src]");
    var a = card.querySelector("a[href]");
    if (img) {
      media.url = img.getAttribute("src") || "";
      media.kind = "image";
      media.name = img.getAttribute("alt") || "";
    } else if (vid) {
      media.url = vid.getAttribute("src") || "";
      media.kind = "video";
    } else if (aud) {
      media.url = aud.getAttribute("src") || "";
      media.kind = "audio";
    } else if (a) {
      media.url = a.getAttribute("href") || "";
      media.name = a.getAttribute("data-hm-media-name") || a.textContent || "";
      var pdfHint =
        a.getAttribute("data-hm-pdf") === "1" ||
        /\.pdf(?:$|\?)/i.test(media.url) ||
        /\.pdf(?:$|\?)/i.test(media.name) ||
        /pdf/i.test(String(a.textContent || ""));
      media.kind = pdfHint ? "pdf" : "file";
      media.mime = pdfHint ? "application/pdf" : "";
    }
    if (!media.url) return;
    if (shouldAutoDownload(media.kind, media.mime, media.name, media.url)) return;
    card.innerHTML = "";
    card.appendChild(makePlaceholder(media));
  }

  function applyDataUsageToTree(root) {
    ensureStyles();
    var scope = root || document;
    scope.querySelectorAll(".havkar-media-card").forEach(gateCard);
  }

  function applyPendingPlaceholders() {
    document.querySelectorAll("[data-hm-media-pending]").forEach(function (node) {
      var media = {
        url: node.getAttribute("data-hm-media-url") || "",
        kind: node.getAttribute("data-hm-media-kind") || "file",
        mime: node.getAttribute("data-hm-media-mime") || "",
        name: node.getAttribute("data-hm-media-name") || ""
      };
      if (shouldAutoDownload(media.kind, media.mime, media.name, media.url)) {
        hydrateMediaNode(node, media, true);
      }
    });
    applyDataUsageToTree(document);
  }

  function patchRichRenderer() {
    var rich = global.HAVKAR_MESSENGER_RICH;
    if (!rich || typeof rich.renderIntoMessageText !== "function" || rich._hmDataPatched) {
      return;
    }
    rich._hmDataPatched = true;
    var orig = rich.renderIntoMessageText.bind(rich);
    rich.renderIntoMessageText = function (textEl, messageText) {
      var ok = orig(textEl, messageText);
      if (ok && textEl) applyDataUsageToTree(textEl);
      return ok;
    };
  }

  function extractHttpLinks(text) {
    var out = [];
    var re = /https?:\/\/[^\s<>"']+/gi;
    var m;
    while ((m = re.exec(String(text || "")))) {
      var url = m[0].replace(/[),.;]+$/, "");
      if (out.indexOf(url) === -1) out.push(url);
    }
    return out;
  }

  function classifyMessage(row) {
    var text = (row && (row.message_text || row.body || "")) || "";
    var rich = global.HAVKAR_MESSENGER_RICH;
    var media = rich && typeof rich.parseMedia === "function" ? rich.parseMedia(text) : null;
    if (media && media.url) {
      var bucket = mediaBucket(media.kind, media.mime, media.name, media.url);
      return {
        type: bucket === "photo" ? "photos" : bucket === "pdf" ? "files" : "files",
        url: media.url,
        name: media.name || media.kind || "media",
        kind: media.kind,
        mime: media.mime,
        created_at: row.created_at,
        id: row.id
      };
    }
    var links = extractHttpLinks(text);
    if (links.length) {
      return links.map(function (url) {
        return {
          type: "links",
          url: url,
          name: url,
          created_at: row.created_at,
          id: row.id
        };
      });
    }
    return null;
  }

  async function fetchConversationMedia(conversationId, limit) {
    var client = global.supabaseClient;
    if (!client || !conversationId) return [];
    var pageSize = 200;
    var max = Math.min(Number(limit) || 800, 1200);
    var offset = 0;
    var items = [];
    while (offset < max) {
      var res = await client
        .from("messages")
        .select("id,message_text,created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (res.error) throw res.error;
      var rows = res.data || [];
      if (!rows.length) break;
      rows.forEach(function (row) {
        var classified = classifyMessage(row);
        if (!classified) return;
        if (Array.isArray(classified)) items = items.concat(classified);
        else items.push(classified);
      });
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
    return items;
  }

  function closeMediaManager() {
    var el = $("hmMediaManager");
    if (el) el.remove();
  }

  async function openMediaManager(conversationId) {
    ensureStyles();
    closeMediaManager();
    var cid =
      conversationId ||
      (global.state && global.state.currentConversationId) ||
      null;
    if (!cid) {
      toast("No chat open", "error");
      return;
    }
    var backdrop = document.createElement("div");
    backdrop.id = "hmMediaManager";
    backdrop.className = "hm-media-mgr-backdrop";
    backdrop.innerHTML =
      '<div class="hm-media-mgr-sheet" role="dialog" aria-modal="true">' +
      "<h3>" +
      t("mediaManager") +
      "</h3>" +
      '<div class="hm-media-mgr-tabs" id="hmMediaMgrTabs"></div>' +
      '<div id="hmMediaMgrBody">' +
      t("loading") +
      "</div>" +
      '<div class="row" style="margin-top:12px"><button type="button" class="messenger-cta secondary" id="hmMediaMgrClose">' +
      t("close") +
      "</button></div></div>";
    document.body.appendChild(backdrop);
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop) closeMediaManager();
    });
    $("hmMediaMgrClose").onclick = closeMediaManager;

    var tabs = [
      { id: "photos", label: t("photos") },
      { id: "files", label: t("files") },
      { id: "links", label: t("links") }
    ];
    var tabHost = $("hmMediaMgrTabs");
    var active = "photos";
    var cache = [];
    function paint() {
      tabHost.innerHTML = tabs
        .map(function (tab) {
          return (
            '<button type="button" data-tab="' +
            tab.id +
            '" class="' +
            (tab.id === active ? "on" : "") +
            '">' +
            tab.label +
            "</button>"
          );
        })
        .join("");
      tabHost.querySelectorAll("[data-tab]").forEach(function (btn) {
        btn.onclick = function () {
          active = btn.getAttribute("data-tab");
          paint();
        };
      });
      var body = $("hmMediaMgrBody");
      var rows = cache.filter(function (x) {
        return x.type === active;
      });
      if (!rows.length) {
        body.innerHTML = '<p class="hint">' + t("empty") + "</p>";
        return;
      }
      body.innerHTML =
        '<div class="hm-media-mgr-grid">' +
        rows
          .slice(0, 200)
          .map(function (item) {
            var preview = "";
            if (item.type === "photos") {
              preview =
                '<img src="' +
                String(item.url).replace(/"/g, "&quot;") +
                '" alt="" loading="lazy" />';
            } else {
              preview = '<div class="nm">' + String(item.name || item.url).slice(0, 80) + "</div>";
            }
            return (
              '<div class="hm-media-mgr-item">' +
              preview +
              '<a href="' +
              String(item.url).replace(/"/g, "&quot;") +
              '" target="_blank" rel="noopener noreferrer">' +
              t("open") +
              "</a>" +
              '<a download href="' +
              String(item.url).replace(/"/g, "&quot;") +
              '">' +
              t("download") +
              "</a></div>"
            );
          })
          .join("") +
        "</div>";
    }

    try {
      cache = await fetchConversationMedia(cid, 1000);
      paint();
    } catch (err) {
      $("hmMediaMgrBody").textContent = (err && err.message) || t("empty");
    }
  }

  function ensureChatMediaButton() {
    if ($("hmOpenMediaManager")) return;
    var header =
      document.querySelector("#chatScreen .chat-screen-header") ||
      document.querySelector(".chat-screen-header") ||
      document.querySelector("#conversationView .chat-header") ||
      document.querySelector(".chat-header");
    if (!header) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "hmOpenMediaManager";
    btn.className = "chat-header-action hm-chat-header-action";
    btn.setAttribute("aria-label", t("mediaManager"));
    btn.title = t("mediaManager");
    btn.innerHTML = '<i class="fas fa-photo-film"></i>';
    btn.addEventListener("click", function () {
      openMediaManager();
    });
    var searchBtn = $("hmInChatSearchOpen");
    if (searchBtn && searchBtn.parentNode === header) {
      header.insertBefore(btn, searchBtn);
    } else {
      header.appendChild(btn);
    }
  }

  function onConnectionChange() {
    applyPendingPlaceholders();
    var line = $("hmDataNetLine");
    if (line) {
      var net = detectNetwork();
      line.textContent =
        (net.kind === "wifi"
          ? t("networkWifi")
          : net.kind === "cellular"
            ? t("networkCellular")
            : t("networkUnknown")) + (!net.supported ? " (API unsupported)" : "");
    }
  }

  function init() {
    try {
      ensureStyles();
      patchRichRenderer();
      ensureDataUsageSettings();
      ensureChatMediaButton();
      // Chat header may mount after auth/boot — retry briefly.
      if (typeof global.setInterval === "function") {
        var tries = 0;
        var retry = global.setInterval(function () {
          tries += 1;
          ensureChatMediaButton();
          if ($("hmOpenMediaManager") || tries > 20) {
            if (typeof global.clearInterval === "function") global.clearInterval(retry);
          }
        }, 500);
      }
      applyDataUsageToTree(document);
      var c =
        global.navigator &&
        (global.navigator.connection ||
          global.navigator.mozConnection ||
          global.navigator.webkitConnection);
      if (c && typeof c.addEventListener === "function") {
        c.addEventListener("change", onConnectionChange);
      }
      var obs = new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          m.addedNodes &&
            m.addedNodes.forEach(function (node) {
              if (!node || node.nodeType !== 1) return;
              if (node.matches && node.matches(".havkar-media-card")) gateCard(node);
              else if (node.querySelectorAll) applyDataUsageToTree(node);
            });
        });
      });
      var root = $("chatMessages") || document.body;
      obs.observe(root, { childList: true, subtree: true });
      global.HAVKAR_MESSENGER_DATA_MEDIA = {
        loadRules: loadRules,
        saveRules: saveRules,
        detectNetwork: detectNetwork,
        shouldAutoDownload: shouldAutoDownload,
        mediaBucket: mediaBucket,
        openMediaManager: openMediaManager,
        applyDataUsageToTree: applyDataUsageToTree,
        ensureDataUsageSettings: ensureDataUsageSettings,
        ensureChatMediaButton: ensureChatMediaButton,
        t: t
      };
    } catch (err) {
      console.warn("[HAVKAR] data-media init", err);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      setTimeout(init, 250);
    });
  } else {
    setTimeout(init, 250);
  }
})(typeof window !== "undefined" ? window : globalThis);
