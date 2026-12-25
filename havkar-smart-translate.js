/**
 * HAVKAR Smart Translator (user content)
 * =========================================================
 * Explicit, user-initiated translation for listings, ads,
 * chat messages, and support text via existing /api/translate.
 *
 * Rules:
 * - Never auto-run on page load or list render
 * - Reuses Google Translation credentials server-side only
 * - Client cache + graceful rate-limit errors
 * - View original / Show translation toggle
 * =========================================================
 */
(function (root) {
  "use strict";

  var API_URL = "/api/translate";
  var CACHE_KEY = "havkar_smart_translate_cache_v2";
  var LISTINGS_ASK_KEY = "havkar_ask_before_listing_translate";
  var MAX_CACHE = 800;
  var AUTO_RECENT_LIMIT = 20;
  var memoryCache = new Map();
  var inFlight = new Map();
  /* Newest-first translate scheduler: new arrivals never wait behind older backlog. */
  var translateQueue = [];
  var translateActive = 0;
  var TRANSLATE_CONCURRENCY = 4;
  var AUTH_RETRY_MS = 600;

  function enqueueTranslateJob(job) {
    if (!job) return;
    if (job.priority) {
      /* Newest live message goes to the front so it does not wait behind older priority work. */
      translateQueue.unshift(job);
    } else {
      translateQueue.push(job);
    }
    pumpTranslateQueue();
  }

  function pumpTranslateQueue() {
    while (translateQueue.length) {
      var next = translateQueue[0];
      var canRun = translateActive < TRANSLATE_CONCURRENCY;
      var prioritySlot = next && next.priority && translateActive < TRANSLATE_CONCURRENCY + 1;
      if (!canRun && !prioritySlot) break;
      var job = translateQueue.shift();
      translateActive += 1;
      Promise.resolve()
        .then(function () {
          return job.run();
        })
        .catch(function () {
          return null;
        })
        .then(function () {
          translateActive -= 1;
          pumpTranslateQueue();
        });
    }
  }

  function loadPersistentCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      Object.keys(parsed).forEach(function (k) {
        if (typeof parsed[k] === "string") memoryCache.set(k, parsed[k]);
      });
    } catch (_e) {}
  }

  function savePersistentCache() {
    try {
      var obj = {};
      var i = 0;
      memoryCache.forEach(function (v, k) {
        if (i < MAX_CACHE) {
          obj[k] = v;
          i += 1;
        }
      });
      localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
    } catch (_e) {}
  }

  loadPersistentCache();

  function getLanguage() {
    try {
      if (root.HAVKAR_I18N && typeof root.HAVKAR_I18N.getLanguage === "function") {
        return root.HAVKAR_I18N.getLanguage() || "en";
      }
    } catch (_e) {}
    try {
      return localStorage.getItem("havkar_language") || "en";
    } catch (_e2) {
      return "en";
    }
  }

  function t(key) {
    try {
      if (root.HAVKAR_I18N && typeof root.HAVKAR_I18N.t === "function") {
        var translated = root.HAVKAR_I18N.t(key);
        if (translated && translated !== key) return translated;
      }
    } catch (_e) {}
    var lang = "en";
    try {
      lang = normalizeLang(getLanguage()) || "en";
    } catch (_l) {}
    /* Prefer offline 21-lang pack so chat controls localize beyond fa/it/en. */
    try {
      if (root.HAVKAR_UI_I18N21 && typeof root.HAVKAR_UI_I18N21.pack === "function") {
        var i21 = root.HAVKAR_UI_I18N21.pack(lang) || {};
        if (i21[key] && String(i21[key]).trim()) return String(i21[key]);
      }
    } catch (_i21) {}
    var pack = {
      fa: {
        Translate: "ترجمه",
        "View original": "متن اصلی",
        "Show translation": "نمایش ترجمه",
        Translation: "ترجمه",
        "Translating…": "در حال ترجمه…",
        Translated: "ترجمه‌شد",
        "Cached translation": "ترجمه از حافظه",
        "Already in your language": "هم‌زبان با شماست",
        "Translation failed.": "ترجمه انجام نشد.",
        "Translation limit reached. Try again later.":
          "سقف ترجمه پر شد. بعداً دوباره تلاش کنید."
      },
      it: {
        Translate: "Traduci",
        "View original": "Vedi originale",
        "Show translation": "Mostra traduzione",
        Translation: "Traduzione",
        "Translating…": "Traduzione…",
        Translated: "Tradotto",
        "Cached translation": "Traduzione in cache",
        "Already in your language": "Già nella tua lingua",
        "Translation failed.": "Traduzione non riuscita.",
        "Translation limit reached. Try again later.":
          "Limite traduzione raggiunto. Riprova più tardi."
      },
      ar: {
        Translate: "ترجمة",
        "View original": "عرض الأصل",
        "Show translation": "عرض الترجمة",
        Translation: "ترجمة",
        "Translating…": "جارٍ الترجمة…",
        Translated: "تمت الترجمة",
        "Cached translation": "ترجمة من الذاكرة",
        "Already in your language": "بالفعل بلغتك",
        "Translation failed.": "فشلت الترجمة.",
        "Translation limit reached. Try again later.":
          "تم بلوغ حد الترجمة. حاول لاحقاً."
      },
      ckb: {
        Translate: "وەرگێڕان",
        "View original": "بینینی بنەڕەت",
        "Show translation": "پیشاندانی وەرگێڕان",
        Translation: "وەرگێڕان",
        "Translating…": "وەرگێڕان…",
        Translated: "وەرگێڕدرا",
        "Cached translation": "وەرگێڕان لە کاش",
        "Already in your language": "هەر لە زمانەکەتدایە",
        "Translation failed.": "وەرگێڕان سەرکەوتوو نەبوو.",
        "Translation limit reached. Try again later.":
          "سنووری وەرگێڕان پڕ بوو. دواتر هەوڵ بدەوە."
      },
      kmr: {
        Translate: "Wergêr",
        "View original": "Resenî nîşan bide",
        "Show translation": "Wergêrê nîşan bide",
        Translation: "Wergêr",
        "Translating…": "Wergêr dibe…",
        Translated: "Hate wergêrandin",
        "Cached translation": "Wergêra cache",
        "Already in your language": "Jixwe di zimanê te de ye",
        "Translation failed.": "Wergêran bi ser neket.",
        "Translation limit reached. Try again later.":
          "Sînorê wergêranê tijî ye. Paşê dîsa biceribîne."
      },
      hi: {
        Translate: "अनुवाद",
        "View original": "मूल देखें",
        "Show translation": "अनुवाद दिखाएँ",
        Translation: "अनुवाद",
        "Translating…": "अनुवाद हो रहा है…",
        Translated: "अनुवादित",
        "Cached translation": "सहेजा अनुवाद",
        "Already in your language": "पहले से आपकी भाषा में",
        "Translation failed.": "अनुवाद नहीं हुआ।",
        "Translation limit reached. Try again later.":
          "अनुवाद सीमा पूरी हो गई। बाद में फिर कोशिश करें।"
      },
      en: {
        Translate: "Translate",
        "View original": "View original",
        "Show translation": "Show translation",
        Translation: "Translation",
        "Translating…": "Translating…",
        Translated: "Translated",
        "Cached translation": "Cached translation",
        "Already in your language": "Already in your language",
        "Translation failed.": "Translation failed.",
        "Translation limit reached. Try again later.":
          "Translation limit reached. Try again later."
      }
    };
    var row = pack[lang] || pack.en;
    return (row && row[key]) || key;
  }

  function cacheKey(text, source, target) {
    return [source || "auto", target || "en", String(text || "")].join("\u0001");
  }

  function askBeforeListings() {
    try {
      var v = localStorage.getItem(LISTINGS_ASK_KEY);
      if (v === null || v === undefined || v === "") return true;
      return v !== "0";
    } catch (_e) {
      return true;
    }
  }

  function setAskBeforeListings(enabled) {
    try {
      localStorage.setItem(LISTINGS_ASK_KEY, enabled ? "1" : "0");
    } catch (_e) {}
  }

  function normalizeLang(code) {
    var raw = String(code || "").trim().toLowerCase();
    if (!raw || raw === "auto") return "";
    if (raw.indexOf("fa") === 0 || raw.indexOf("per") === 0) return "fa";
    if (raw.indexOf("it") === 0) return "it";
    if (raw.indexOf("en") === 0) return "en";
    if (raw.indexOf("ar") === 0) return "ar";
    if (raw.indexOf("ckb") === 0 || raw === "ku-arab" || raw === "sdh") return "ckb";
    if (raw.indexOf("kmr") === 0 || raw === "ku" || raw === "ku-latn") return "kmr";
    if (raw.indexOf("sv") === 0) return "sv";
    if (raw.indexOf("de") === 0) return "de";
    if (raw.indexOf("fr") === 0) return "fr";
    if (raw.indexOf("es") === 0) return "es";
    if (raw.indexOf("tr") === 0) return "tr";
    if (raw.indexOf("ru") === 0) return "ru";
    return raw.slice(0, 2);
  }

  /* Script hint only — never claim "fa" for all Arabic-script (ar/ckb differ). */
  function guessScriptLang(sample) {
    var s = String(sample || "");
    if (!/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(s)) return "";
    /* Persian-specific letters */
    if (/[\u067E\u0686\u0698\u06AF]/.test(s)) return "fa";
    /* Arabic-specific */
    if (/[\u0629\u0649]/.test(s) && !/[\u067E\u0686\u0698\u06AF]/.test(s)) return "ar";
    return "";
  }

  function shouldSkipClientText(text) {
    var raw = String(text || "").trim();
    if (!raw) return { skip: true, reason: "empty" };
    if (
      raw.indexOf("[havkar-call]") === 0 ||
      raw.indexOf("[havkar-media]") === 0 ||
      raw.indexOf("[havkar-loc]") === 0 ||
      raw.indexOf("[havkar-deleted]") === 0 ||
      raw.indexOf("[havkar-system]") === 0
    ) {
      return { skip: true, reason: "structured_payload" };
    }
    if (/^\s*[\{\[]/.test(raw) && /("call_id"|"lat"\s*:|"lng"\s*:|"kind"\s*:)/.test(raw)) {
      return { skip: true, reason: "json_payload" };
    }
    var noUrl = raw.replace(/https?:\/\/\S+/gi, "").trim();
    if (!noUrl && /https?:\/\//i.test(raw)) {
      return { skip: true, reason: "url_only" };
    }
    /* Any lettered word is translatable — including short "ok"/"سلام"/"بله"/"نه"/"erê". */
    if (!/[A-Za-z\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(raw)) {
      return { skip: true, reason: "emoji_or_symbol_only" };
    }
    return { skip: false, reason: "" };
  }

  async function resolveAccessToken(opts) {
    try {
      if (opts && typeof opts.getAccessToken === "function") {
        var t1 = await opts.getAccessToken();
        if (t1) return String(t1);
      }
    } catch (_e) {}
    try {
      if (typeof root.HAVKAR_GET_TRANSLATE_TOKEN === "function") {
        var t2 = await root.HAVKAR_GET_TRANSLATE_TOKEN();
        if (t2) return String(t2);
      }
    } catch (_e2) {}
    try {
      if (root.supabaseClient && root.supabaseClient.auth) {
        var sess = await root.supabaseClient.auth.getSession();
        var tok =
          sess &&
          sess.data &&
          sess.data.session &&
          sess.data.session.access_token;
        if (tok) return String(tok);
      }
    } catch (_e3) {}
    return "";
  }

  async function translateText(text, options) {
    var opts = options || {};
    var source = opts.sourceLanguage || "auto";
    var target = normalizeLang(opts.targetLanguage || getLanguage()) || "en";
    var trimmed = String(text || "").trim();
    if (!trimmed) {
      return { ok: false, error: "empty", translatedText: "" };
    }

    var skipInfo = shouldSkipClientText(trimmed);
    if (skipInfo.skip) {
      return {
        ok: true,
        translatedText: trimmed,
        cached: true,
        skipped: true,
        skipReason: skipInfo.reason
      };
    }

    var sourceNorm = normalizeLang(source) || guessScriptLang(trimmed);
    /* Never translate into the same language (fixes fa→fa / it→it noise). */
    if (!target || (sourceNorm && sourceNorm === target)) {
      return {
        ok: true,
        translatedText: trimmed,
        cached: true,
        skipped: true,
        detectedLanguage: sourceNorm || null,
        sameLanguage: true
      };
    }

    var key = cacheKey(trimmed, source, target);
    if (memoryCache.has(key)) {
      return {
        ok: true,
        translatedText: memoryCache.get(key),
        cached: true
      };
    }

    if (inFlight.has(key)) {
      return inFlight.get(key);
    }

    var pending = new Promise(function (resolve) {
      enqueueTranslateJob({
        priority: opts.priority === true || opts.priority === "high",
        run: function () {
          return (async function () {
      var token = await resolveAccessToken(opts);
      if (!token) {
        return {
          ok: false,
          error: "auth_required",
          message: "Authentication required."
        };
      }

      var response;
      try {
        response = await fetch(API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token
          },
          body: JSON.stringify({
            text: trimmed,
            sourceLanguage: source,
            targetLanguage: target
          })
        });
      } catch (networkError) {
        return {
          ok: false,
          error: "network",
          message: String(networkError && networkError.message || networkError)
        };
      }

      var data = {};
      try {
        data = await response.json();
      } catch (_e) {
        data = {};
      }

      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          error: "auth_required",
          message: data.error || "Authentication required."
        };
      }

      if (response.status === 429 || data.code === "rate_limited") {
        return {
          ok: false,
          error: "rate_limited",
          message: data.error || "Translation rate limit reached. Try again later."
        };
      }

      if (!response.ok || !data.ok) {
        return {
          ok: false,
          error: data.error || "translate_failed",
          message: data.error || "Translation failed."
        };
      }

      var translated =
        (data.translatedText && String(data.translatedText)) ||
        (Array.isArray(data.translations) &&
          data.translations[0] &&
          data.translations[0].translatedText) ||
        "";

      translated = String(translated || "").trim();
      if (!translated) {
        return { ok: false, error: "empty_result", translatedText: "" };
      }

      if (data.skipped || data.sameLanguage) {
        return {
          ok: true,
          translatedText: trimmed,
          detectedLanguage: null,
          cached: Boolean(data.cached),
          skipped: true,
          sameLanguage: true
        };
      }

      var detected =
        normalizeLang(
          data.detectedSourceLanguage ||
            data.detectedLanguageCode ||
            data.sourceLanguage ||
            null
        ) || null;

      if (
        (detected && detected === target) ||
        String(translated).replace(/\s+/g, " ").trim().toLowerCase() ===
          trimmed.replace(/\s+/g, " ").trim().toLowerCase()
      ) {
        return {
          ok: true,
          translatedText: trimmed,
          detectedLanguage: detected,
          cached: false,
          skipped: true,
          sameLanguage: true
        };
      }

      memoryCache.set(key, translated);
      savePersistentCache();

      return {
        ok: true,
        translatedText: translated,
        detectedLanguage: detected,
        cached: Boolean(data.cached),
        mocked: Boolean(data.mocked)
      };
    })().finally(function () {
      inFlight.delete(key);
    }).then(resolve, resolve);
        }
      });
    });

    inFlight.set(key, pending);
    return pending;
  }

  /**
   * Batch translate multiple texts in one POST when safe.
   */
  async function translateTextsBatch(texts, options) {
    var opts = options || {};
    var source = opts.sourceLanguage || "auto";
    var target = normalizeLang(opts.targetLanguage || getLanguage()) || "en";
    var list = Array.isArray(texts) ? texts.map(function (t) { return String(t || "").trim(); }).filter(Boolean) : [];
    if (!list.length) return [];

    var out = new Array(list.length);
    var missing = [];
    var missingIdx = [];

    list.forEach(function (trimmed, index) {
      var skipInfo = shouldSkipClientText(trimmed);
      if (skipInfo.skip) {
        out[index] = {
          ok: true,
          translatedText: trimmed,
          skipped: true,
          skipReason: skipInfo.reason
        };
        return;
      }
      var sourceNorm = normalizeLang(source) || guessScriptLang(trimmed);
      if (sourceNorm && sourceNorm === target) {
        out[index] = {
          ok: true,
          translatedText: trimmed,
          skipped: true,
          sameLanguage: true
        };
        return;
      }
      var key = cacheKey(trimmed, source, target);
      if (memoryCache.has(key)) {
        out[index] = {
          ok: true,
          translatedText: memoryCache.get(key),
          cached: true
        };
        return;
      }
      missing.push(trimmed);
      missingIdx.push(index);
    });

    if (!missing.length) return out;

    var token = await resolveAccessToken(opts);
    if (!token) {
      missingIdx.forEach(function (index) {
        out[index] = { ok: false, error: "auth_required", translatedText: "" };
      });
      return out;
    }

    var response;
    try {
      response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({
          texts: missing,
          sourceLanguage: source,
          targetLanguage: target
        })
      });
    } catch (_net) {
      missingIdx.forEach(function (index) {
        out[index] = { ok: false, error: "network", translatedText: "" };
      });
      return out;
    }

    var data = {};
    try {
      data = await response.json();
    } catch (_e) {
      data = {};
    }

    if (!response.ok || !data.ok || !Array.isArray(data.translations)) {
      // Fallback: sequential single calls (still deduped via inFlight).
      for (var i = 0; i < missing.length; i += 1) {
        out[missingIdx[i]] = await translateText(missing[i], opts);
      }
      return out;
    }

    data.translations.forEach(function (row, position) {
      var index = missingIdx[position];
      var original = missing[position];
      var translated = String(
        (row && (row.translatedText || row.text)) || ""
      ).trim();
      if (row && (row.skipped || row.sameLanguage)) {
        out[index] = {
          ok: true,
          translatedText: original,
          skipped: true,
          sameLanguage: Boolean(row.sameLanguage)
        };
        return;
      }
      if (!translated) {
        out[index] = { ok: false, error: "empty_result", translatedText: "" };
        return;
      }
      memoryCache.set(cacheKey(original, source, target), translated);
      out[index] = {
        ok: true,
        translatedText: translated,
        cached: Boolean(row && row.cached),
        mocked: Boolean(row && row.mocked)
      };
    });
    savePersistentCache();
    return out;
  }

  function ensureStyles() {
    if (document.getElementById("havkar-smart-translate-style")) return;
    var style = document.createElement("style");
    style.id = "havkar-smart-translate-style";
    style.textContent =
      ".hk-smart-translate-wrap{margin-top:8px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}" +
      ".hk-smart-translate-btn{appearance:none;border:1px solid #c8d6c4;background:#f4f8f2;color:#1b5e20;" +
      "border-radius:10px;padding:6px 12px;font:600 13px/1.2 inherit;cursor:pointer}" +
      ".hk-smart-translate-btn:disabled{opacity:.55;cursor:wait}" +
      ".hk-smart-translate-btn.active{background:#1b5e20;color:#fff;border-color:#1b5e20}" +
      ".hk-smart-translate-status{font-size:12px;color:#5f6b5c}" +
      ".hk-smart-translate-result{margin-top:8px;padding:10px 12px;border-radius:12px;" +
      "background:#f0f6ee;border:1px solid #d7e6d2;color:#243024;white-space:pre-wrap}" +
      /* Compact chat density — WhatsApp-like, no bulky listing card. */
      ".hk-smart-translate-wrap.hk-chat-compact{margin-top:4px;gap:4px;width:100%}" +
      ".hk-smart-translate-wrap.hk-chat-compact .hk-smart-translate-btn{" +
      "padding:2px 8px;font-size:11px;border-radius:8px;line-height:1.2}" +
      ".hk-smart-translate-wrap.hk-chat-compact .hk-smart-translate-status{font-size:11px}" +
      ".hk-smart-translate-wrap.hk-chat-compact .hk-smart-translate-result{" +
      "margin-top:3px;padding:4px 8px;font-size:12px;border-radius:8px;line-height:1.3}" +
      /* Bubble-swap: show ONLY one language at a time. */ +
      ".hk-chat-auto-translation{margin-top:2px;padding:0;border:0;font-size:inherit;" +
      "opacity:1;line-height:1.35}" +
      ".hk-chat-auto-translation .hk-chat-auto-label{display:none!important}" +
      ".hk-chat-auto-translation .hk-chat-auto-body{display:none!important}" +
      ".hk-chat-auto-translation .hk-chat-auto-toggle{appearance:none;border:0;background:transparent;" +
      "color:inherit;opacity:.72;font:600 11px/1.2 inherit;padding:0;margin-top:2px;cursor:pointer;" +
      "text-decoration:underline}" +
      ".message-text[data-hk-showing='translated'],.message-text[data-hk-showing='original']{" +
      "unicode-bidi:plaintext}";
    document.head.appendChild(style);
  }

  function applyBubbleDir(el, sample, langHint) {
    if (!el) return;
    var dir = "auto";
    try {
      if (typeof window.hmTextDir === "function") {
        dir = window.hmTextDir(langHint || "", sample || "");
      } else {
        var s = String(sample || "");
        if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(s)) dir = "rtl";
        else if (/[A-Za-zÀ-öø-ÿ]/.test(s)) dir = "ltr";
      }
    } catch (_d) {}
    el.setAttribute("dir", dir);
  }

  /**
   * Show ONLY translated text in the bubble (as if sender wrote in viewer language).
   * Original is hidden; a small "View original" control swaps the bubble text.
   * Never shows original and translation at the same time.
   */
  function paintCompactChatTranslation(textEl, original, translated, viewerLang) {
    if (!textEl || !translated) return null;
    ensureStyles();
    var orig = String(original || "").trim();
    var tr = String(translated || "").trim();
    if (!orig || !tr) return null;

    var existing = textEl.querySelector(".hk-chat-auto-translation");
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    try {
      textEl.querySelectorAll(".message-translation").forEach(function (n) {
        if (n && n.parentNode) n.parentNode.removeChild(n);
      });
    } catch (_rm) {}

    textEl.setAttribute("data-original-text", orig);
    textEl.setAttribute("data-translated-text", tr);
    textEl.setAttribute("data-hk-showing", "translated");
    textEl.textContent = tr;
    applyBubbleDir(textEl, tr, viewerLang);

    var block = document.createElement("div");
    block.className = "hk-chat-auto-translation notranslate";
    block.setAttribute("translate", "no");
    block.setAttribute("data-hk-viewer-lang", viewerLang || "");

    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "hk-chat-auto-toggle";
    var showingOriginal = false;
    toggle.textContent = t("View original");
    toggle.addEventListener("click", function (ev) {
      try {
        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
      } catch (_e) {}
      showingOriginal = !showingOriginal;
      if (showingOriginal) {
        textEl.textContent = orig;
        textEl.setAttribute("data-hk-showing", "original");
        applyBubbleDir(textEl, orig, "");
        textEl.appendChild(block);
        toggle.textContent = t("Show translation");
      } else {
        textEl.textContent = tr;
        textEl.setAttribute("data-hk-showing", "translated");
        applyBubbleDir(textEl, tr, viewerLang);
        textEl.appendChild(block);
        toggle.textContent = t("View original");
      }
    });

    block.appendChild(toggle);
    textEl.appendChild(block);
    return block;
  }

  /**
   * Mount Translate / View original controls next to a content element.
   * @param {HTMLElement} contentEl element whose textContent is the user content
   * @param {object} options { targetLanguage, sourceLanguage, confirmBefore }
   */
  function mountControls(contentEl, options) {
    if (!contentEl || contentEl.getAttribute("data-hk-smart-translate") === "1") {
      return null;
    }

    var opts = options || {};
    var originalText = String(
      opts.originalText != null ? opts.originalText : contentEl.textContent || ""
    ).trim();
    // Do not stamp the mount flag on empty nodes — listings often fill later.
    if (!originalText) return null;

    ensureStyles();
    contentEl.setAttribute("data-hk-smart-translate", "1");

    var wrap = document.createElement("div");
    wrap.className = "hk-smart-translate-wrap notranslate";
    wrap.setAttribute("translate", "no");
    wrap.setAttribute("data-i18n-ignore", "");

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hk-smart-translate-btn";
    btn.textContent = t("Translate");

    var status = document.createElement("span");
    status.className = "hk-smart-translate-status";

    var result = document.createElement("div");
    result.className = "hk-smart-translate-result";
    result.hidden = true;

    var showingTranslation = false;
    var lastTranslation = "";

    async function runTranslate() {
      if (showingTranslation && lastTranslation) {
        contentEl.textContent = originalText;
        result.hidden = true;
        showingTranslation = false;
        btn.textContent = t("Translate");
        btn.classList.remove("active");
        status.textContent = "";
        return;
      }

      if (opts.confirmBefore || (opts.kind === "listing" && askBeforeListings())) {
        var ok = window.confirm(
          t("Translate this content into your language?")
        );
        if (!ok) return;
      }

      btn.disabled = true;
      status.textContent = t("Translating…");
      var res = await translateText(originalText, {
        sourceLanguage: opts.sourceLanguage || "auto",
        targetLanguage: opts.targetLanguage || getLanguage(),
        getAccessToken: opts.getAccessToken
      });
      btn.disabled = false;

      if (!res.ok) {
        status.textContent =
          res.error === "rate_limited"
            ? t("Translation limit reached. Try again later.")
            : t("Translation failed.");
        return;
      }

      if (res.skipped || res.sameLanguage) {
        /* Same language as viewer — remove controls entirely (no fa→fa block). */
        try {
          if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
          contentEl.removeAttribute("data-hk-smart-translate");
        } catch (_rm) {
          status.textContent = t("Already in your language");
        }
        return;
      }

      lastTranslation = res.translatedText;
      contentEl.textContent = lastTranslation;
      result.textContent = t("View original") + ": " + originalText;
      result.hidden = false;
      showingTranslation = true;
      btn.textContent = t("View original");
      btn.classList.add("active");
      status.textContent = res.cached
        ? t("Cached translation")
        : t("Translated");
    }

    btn.addEventListener("click", function () {
      runTranslate();
    });

    wrap.appendChild(btn);
    wrap.appendChild(status);

    if (contentEl.parentNode) {
      contentEl.parentNode.insertBefore(wrap, contentEl.nextSibling);
      wrap.appendChild(result);
    }

    return {
      refreshOriginal: function (text) {
        originalText = String(text || "").trim();
        showingTranslation = false;
        lastTranslation = "";
        btn.textContent = t("Translate");
        btn.classList.remove("active");
        result.hidden = true;
        status.textContent = "";
      },
      translate: runTranslate
    };
  }

  /**
   * Mount translate on incoming chat bubbles.
   * Target language = THIS recipient device language (options.targetLanguage
   * or havkar_language) — never the sender's translationTarget.
   */
  function mountOnChatMessage(messageEl, message, options) {
    if (!messageEl || !message) return null;
    var opts = options || {};
    var viewerLang = normalizeLang(opts.targetLanguage || getLanguage()) || "en";
    var autoTranslate = opts.autoTranslate !== false;
    var compact = opts.compact !== false;
    var translated = String(message.translated_text || "").trim();
    var original = String(message.message_text || "").trim();
    if (!original) return null;

    var textEl =
      messageEl.querySelector(".message-text") ||
      messageEl.querySelector("[data-message-text]") ||
      null;
    if (!textEl) return null;

    if (shouldSkipClientText(original).skip) {
      return { mode: "structured-skip" };
    }

    var guessed = guessScriptLang(original);
    var storedTarget = normalizeLang(message.translation_target_lang);
    var storedSource =
      normalizeLang(message.translation_source_lang) || guessed;

    function textsNearEqual(a, b) {
      function norm(v) {
        var s = String(v || "");
        try {
          s = s.normalize("NFC");
        } catch (_n) {}
        return s
          .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, "")
          .replace(/[^\u0600-\u06FFa-zA-Z0-9]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
      }
      return !!norm(a) && norm(a) === norm(b);
    }

    /* Prefer useful stored/device-matched translation — never clear on remount. */
    var storedUseful =
      !!translated &&
      !textsNearEqual(translated, original) &&
      !(storedSource && storedTarget && storedSource === storedTarget) &&
      !(storedSource && storedSource === viewerLang) &&
      !(
        viewerLang === "fa" &&
        guessScriptLang(original) === "fa" &&
        guessScriptLang(translated) === "fa"
      ) &&
      (!storedTarget || storedTarget === viewerLang);

    /* Only skip when we confidently detect same language — empty guess uses API. */
    if (guessed && guessed === viewerLang) {
      return { mode: "same-language-skip" };
    }

    if (storedUseful) {
      if (messageEl.getAttribute("data-hk-view-original") === "1") {
        return { mode: "toggle-existing-already" };
      }
      messageEl.setAttribute("data-hk-view-original", "1");
      messageEl.setAttribute("data-hk-auto-translate", "1");
      paintCompactChatTranslation(textEl, original, translated, viewerLang);
      return { mode: "toggle-existing-compact" };
    }

    /* Local client cache hit — check auto + script-guess keys (no Google call). */
    function cachedForViewer() {
      var keys = ["auto"];
      if (guessed && keys.indexOf(guessed) < 0) keys.push(guessed);
      for (var ki = 0; ki < keys.length; ki += 1) {
        var ck = cacheKey(original, keys[ki], viewerLang);
        if (memoryCache.has(ck)) {
          var hit = memoryCache.get(ck);
          if (hit && !textsNearEqual(hit, original)) return hit;
        }
      }
      return "";
    }
    var localTranslated = cachedForViewer();
    if (localTranslated) {
      if (messageEl.getAttribute("data-hk-view-original") !== "1") {
        messageEl.setAttribute("data-hk-view-original", "1");
        messageEl.setAttribute("data-hk-auto-translate", "1");
        paintCompactChatTranslation(
          textEl,
          original,
          localTranslated,
          viewerLang
        );
      }
      return { mode: "local-cache" };
    }

    /* Auto path for recent / priority messages (caller sets autoTranslate). */
    if (autoTranslate) {
      var startedAt = Number(messageEl.getAttribute("data-hk-auto-started") || "0");
      var nowTs = Date.now();
      if (
        messageEl.getAttribute("data-hk-auto-translate") === "1" &&
        startedAt &&
        nowTs - startedAt < 20000
      ) {
        return { mode: "auto-inflight" };
      }
      messageEl.setAttribute("data-hk-auto-translate", "1");
      messageEl.setAttribute("data-hk-auto-started", String(nowTs));
      function runAuto(attempt) {
        return translateText(original, {
          sourceLanguage: opts.sourceLanguage || "auto",
          targetLanguage: viewerLang,
          getAccessToken: opts.getAccessToken,
          priority: opts.priority === true
        }).then(function (res) {
          if ((!res || !res.ok) && res && res.error === "auth_required" && attempt < 2) {
            return new Promise(function (resolve) {
              setTimeout(function () {
                resolve(runAuto(attempt + 1));
              }, AUTH_RETRY_MS * (attempt + 1));
            });
          }
          if (!res || !res.ok) {
            if (res && res.error === "rate_limited") {
              messageEl.removeAttribute("data-hk-auto-translate");
              messageEl.removeAttribute("data-hk-auto-started");
              return res;
            }
            if (attempt < 3) {
              return new Promise(function (resolve) {
                setTimeout(function () {
                  resolve(runAuto(attempt + 1));
                }, AUTH_RETRY_MS * (attempt + 1));
              });
            }
            messageEl.removeAttribute("data-hk-auto-translate");
            messageEl.removeAttribute("data-hk-auto-started");
            /* Default chat path stays automatic. Do not require a Translate tap. */
            return res;
          }
          if (res.skipped || res.sameLanguage || textsNearEqual(res.translatedText, original)) {
            messageEl.removeAttribute("data-hk-auto-started");
            return res;
          }
          messageEl.setAttribute("data-hk-view-original", "1");
          messageEl.removeAttribute("data-hk-auto-started");
          paintCompactChatTranslation(
            textEl,
            original,
            res.translatedText,
            viewerLang
          );
          return res;
        });
      }
      runAuto(0).catch(function () {
        messageEl.removeAttribute("data-hk-auto-translate");
        messageEl.removeAttribute("data-hk-auto-started");
      });
      return { mode: "auto-pending" };
    }

    var controls = mountControls(textEl, {
      originalText: original,
      kind: "chat",
      sourceLanguage: guessed || "auto",
      targetLanguage: viewerLang,
      getAccessToken: opts.getAccessToken
    });
    if (controls && compact) {
      try {
        var mountedWrap = textEl.parentNode &&
          textEl.parentNode.querySelector(".hk-smart-translate-wrap");
        if (mountedWrap) mountedWrap.classList.add("hk-chat-compact");
      } catch (_c) {}
    }
    return controls;
  }

  /**
   * Scan common listing/description selectors once (user must tap Translate).
   */
  function attachToSelectors(selectors, options) {
    var list = Array.isArray(selectors) ? selectors : [selectors];
    var mounted = [];
    list.forEach(function (sel) {
      if (!sel) return;
      document.querySelectorAll(sel).forEach(function (el) {
        var ctrl = mountControls(el, options || { kind: "listing" });
        if (ctrl) mounted.push(ctrl);
      });
    });
    return mounted;
  }

  /**
   * Keep mounting Translate controls on dynamically added listing nodes.
   * Never auto-translates — only attaches the user-initiated button.
   */
  function observeAndAttach(selectors, options) {
    var opts = options || { kind: "listing" };
    var mounted = attachToSelectors(selectors, opts);
    if (typeof MutationObserver !== "function") {
      return mounted;
    }
    var timer = null;
    function scan() {
      attachToSelectors(selectors, opts);
    }
    function scheduleScan() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(scan, 200);
    }
    function armObserver() {
      if (!document.body) return;
      var observer = new MutationObserver(scheduleScan);
      try {
        // childList + characterData: listing text often fills after first paint.
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true
        });
      } catch (_e) {
        try {
          observer.observe(document.body, { childList: true, subtree: true });
        } catch (_e2) {}
      }
      // Late-filled SPA content: a few deferred scans without API spend.
      setTimeout(scan, 500);
      setTimeout(scan, 1500);
      setTimeout(scan, 3500);
    }
    if (document.body) armObserver();
    else document.addEventListener("DOMContentLoaded", armObserver, { once: true });
    return mounted;
  }

  /**
   * Run after i18n is ready even if havkar:i18n-ready already fired
   * (race when Core initializes before page listeners register).
   */
  function onI18nReady(fn) {
    var ran = false;
    function run() {
      if (ran) return;
      ran = true;
      try {
        fn();
      } catch (_e) {}
    }
    document.addEventListener("havkar:i18n-ready", run);
    function maybe() {
      try {
        if (root.HAVKAR_I18N && typeof root.HAVKAR_I18N.getLanguage === "function") {
          run();
        }
      } catch (_e) {}
    }
    setTimeout(maybe, 0);
    setTimeout(maybe, 300);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        setTimeout(maybe, 0);
      });
    }
  }

  root.HAVKAR_SMART_TRANSLATE = {
    translateText: translateText,
    translateTextsBatch: translateTextsBatch,
    shouldSkipClientText: shouldSkipClientText,
    mountControls: mountControls,
    mountOnChatMessage: mountOnChatMessage,
    paintCompactChatTranslation: paintCompactChatTranslation,
    attachToSelectors: attachToSelectors,
    observeAndAttach: observeAndAttach,
    onI18nReady: onI18nReady,
    askBeforeListings: askBeforeListings,
    setAskBeforeListings: setAskBeforeListings,
    LISTINGS_ASK_KEY: LISTINGS_ASK_KEY,
    AUTO_RECENT_LIMIT: AUTO_RECENT_LIMIT,
    t: t
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
