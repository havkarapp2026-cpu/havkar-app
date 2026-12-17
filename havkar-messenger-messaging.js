/**
 * HAVKAR Messenger — Workstream C messaging polish
 * Voice speed/waveform helpers, in-chat search, star/hide, notes-to-self,
 * advanced search, drafts, stickers, multi-file, recording presence.
 * Does not own call core or global theme internals.
 */
(function (global) {
  "use strict";

  var DRAFT_KEY = "havkar_chat_drafts_v1";
  var SETTINGS_KEY = "havkar_messenger_settings_v1";
  var STICKERS = [
    "😀", "😁", "😂", "🤣", "😊", "😍", "😘", "😎",
    "🤔", "😴", "😭", "😡", "👍", "👎", "🙏", "👏",
    "🔥", "✨", "💚", "🎉", "🌹", "☕", "🍕", "🚗",
    "🏠", "✈️", "📱", "📎", "📍", "✅", "⭐", "💚"
  ];

  var MSG_I18N = {
    en: {
      playbackSpeed: "Playback speed",
      searchPlaceholder: "Search this chat…",
      searchClose: "Close",
      searchOpen: "Search messages",
      noResults: "No results",
      searching: "Searching…",
      forwardTitle: "Forward to chat",
      forwardCancel: "Cancel",
      forwardLoading: "Loading…",
      notesLabel: "Notes to self",
      stickerNote: "Free HAVKAR pack (CC0) · upload your GIF/WebP/MP4 · no paid API",
      emojiTab: "Emoji",
      animatedTab: "Animated",
      gifUpload: "Upload GIF/WebP/MP4",
      stickerBtn: "Stickers / GIF",
      resendEmpty: "Nothing to resend",
      resendOk: "Resent",
      resendFail: "Resend failed",
      notesNeedLogin: "Sign in for notes",
      notesOpenFail: "Could not open notes",
      mediaSendFail: "Media send unavailable",
      stickerFail: "Sticker send failed",
      starSave: "Star / save",
      hideForMe: "Delete for me",
      forwardPick: "Forward to chat…",
      starOk: "Message starred",
      starFail: "Could not star",
      hideConfirm: "Hide this message only for you?",
      hideOk: "Hidden for you",
      hideFail: "Could not hide",
      noConvInMemory: "No chats in memory — open one from the list"
    },
    fa: {
      playbackSpeed: "سرعت پخش",
      searchPlaceholder: "جست‌وجو در این گفت‌وگو…",
      searchClose: "بستن",
      searchOpen: "جست‌وجوی پیام‌ها",
      noResults: "نتیجه‌ای نیست",
      searching: "در حال جست‌وجو…",
      forwardTitle: "ارسال به گفت‌وگو",
      forwardCancel: "لغو",
      forwardLoading: "در حال بارگذاری…",
      notesLabel: "یادداشت",
      stickerNote:
        "بستهٔ رایگان HAVKAR (CC0) · آپلود GIF/WebP/MP4 حلقه‌ای خودتان · بدون API پولی",
      emojiTab: "ایموجی",
      animatedTab: "متحرک",
      gifUpload: "آپلود GIF/WebP/MP4",
      stickerBtn: "استیکر / GIF",
      resendEmpty: "متنی برای ارسال مجدد نیست",
      resendOk: "ارسال مجدد انجام شد",
      resendFail: "ارسال مجدد ناموفق",
      notesNeedLogin: "برای یادداشت وارد شوید",
      notesOpenFail: "باز کردن یادداشت ممکن نشد",
      mediaSendFail: "ارسال رسانه در دسترس نیست",
      stickerFail: "ارسال استیکر ناموفق بود",
      starSave: "ستاره‌دار / ذخیره",
      hideForMe: "حذف برای من",
      forwardPick: "ارسال به گفت‌وگو…",
      starOk: "پیام ستاره‌دار شد",
      starFail: "ستاره‌دار کردن انجام نشد",
      hideConfirm: "این پیام فقط برای شما پنهان شود؟",
      hideOk: "پیام برای شما حذف شد",
      hideFail: "حذف برای من انجام نشد",
      noConvInMemory: "گفت‌وگویی در حافظه نیست — از فهرست اصلی یکی را باز کنید"
    },
    it: {
      playbackSpeed: "Velocità riproduzione",
      searchPlaceholder: "Cerca in questa chat…",
      searchClose: "Chiudi",
      searchOpen: "Cerca messaggi",
      noResults: "Nessun risultato",
      searching: "Ricerca…",
      forwardTitle: "Inoltra alla chat",
      forwardCancel: "Annulla",
      forwardLoading: "Caricamento…",
      notesLabel: "Note personali",
      stickerNote: "Pacchetto HAVKAR gratuito (CC0) · carica GIF/WebP/MP4 · nessuna API a pagamento",
      emojiTab: "Emoji",
      animatedTab: "Animati",
      gifUpload: "Carica GIF/WebP/MP4",
      stickerBtn: "Sticker / GIF",
      resendEmpty: "Niente da reinviare",
      resendOk: "Reinviato",
      resendFail: "Reinvio non riuscito",
      notesNeedLogin: "Accedi per le note",
      notesOpenFail: "Impossibile aprire le note",
      mediaSendFail: "Invio media non disponibile",
      stickerFail: "Invio sticker non riuscito",
      starSave: "Preferito / salva",
      hideForMe: "Elimina per me",
      forwardPick: "Inoltra…",
      starOk: "Messaggio in preferiti",
      starFail: "Impossibile salvare",
      hideConfirm: "Nascondere solo per te?",
      hideOk: "Nascosto per te",
      hideFail: "Impossibile nascondere",
      noConvInMemory: "Nessuna chat in memoria"
    },
    sv: {
      playbackSpeed: "Uppspelningshastighet",
      searchPlaceholder: "Sök i chatten…",
      searchClose: "Stäng",
      searchOpen: "Sök meddelanden",
      noResults: "Inga resultat",
      searching: "Söker…",
      forwardTitle: "Vidarebefordra till chatt",
      forwardCancel: "Avbryt",
      forwardLoading: "Laddar…",
      notesLabel: "Anteckningar",
      stickerNote: "Gratis HAVKAR-paket (CC0) · ladda upp GIF/WebP/MP4 · ingen betal-API",
      emojiTab: "Emoji",
      animatedTab: "Animerade",
      gifUpload: "Ladda upp GIF/WebP/MP4",
      stickerBtn: "Klistermärken / GIF",
      resendEmpty: "Inget att skicka igen",
      resendOk: "Skickat igen",
      resendFail: "Kunde inte skicka igen",
      notesNeedLogin: "Logga in för anteckningar",
      notesOpenFail: "Kunde inte öppna anteckningar",
      mediaSendFail: "Mediauppladdning otillgänglig",
      stickerFail: "Klistermärke misslyckades",
      starSave: "Stjärna / spara",
      hideForMe: "Radera för mig",
      forwardPick: "Vidarebefordra…",
      starOk: "Meddelande stjärnmarkerat",
      starFail: "Kunde inte spara",
      hideConfirm: "Dölj bara för dig?",
      hideOk: "Dolt för dig",
      hideFail: "Kunde inte dölja",
      noConvInMemory: "Inga chattar i minnet"
    },
    ckb: {
      playbackSpeed: "خێرایی لێدان",
      searchPlaceholder: "گەڕان لەم گفتوگۆیەدا…",
      searchClose: "داخستن",
      searchOpen: "گەڕانی پەیام",
      noResults: "ئەنجام نییە",
      searching: "گەڕان…",
      forwardTitle: "ناردن بۆ گفتوگۆ",
      forwardCancel: "هەڵوەشاندنەوە",
      forwardLoading: "بارکردن…",
      notesLabel: "تێبینی بۆ خۆم",
      stickerNote: "پاکێجی بێبەرامبەری HAVKAR (CC0)",
      emojiTab: "ئیمۆجی",
      animatedTab: "جووڵاو",
      gifUpload: "بارکردنی GIF/WebP/MP4",
      stickerBtn: "ستیکەر / GIF",
      resendEmpty: "شتێک نییە بۆ دووبارەکردنەوە",
      resendOk: "دووبارە نێردرا",
      resendFail: "دووبارەناردن سەرکەوتوو نەبوو",
      notesNeedLogin: "بۆ تێبینی بچۆ ژوورەوە",
      notesOpenFail: "کردنەوەی تێبینی سەرکەوتوو نەبوو",
      mediaSendFail: "ناردنی میدیا بەردەست نییە",
      stickerFail: "ناردنی ستیکەر سەرکەوتوو نەبوو",
      starSave: "ئەستێرە / پاشەکەوت",
      hideForMe: "سڕینەوە بۆ من",
      forwardPick: "ناردن…",
      starOk: "پەیام نیشانەکرا",
      starFail: "نیشانەکردن سەرکەوتوو نەبوو",
      hideConfirm: "تەنها بۆ تۆ بشاردرێتەوە؟",
      hideOk: "بۆ تۆ شاردرایەوە",
      hideFail: "شاردنەوە سەرکەوتوو نەبوو",
      noConvInMemory: "گفتوگۆ لە بیرگەدا نییە"
    },
    kmr: {
      playbackSpeed: "Leza lêdanê",
      searchPlaceholder: "Di vê sohbetê de bigere…",
      searchClose: "Bigire",
      searchOpen: "Peyaman bigere",
      noResults: "Encam tune",
      searching: "Digere…",
      forwardTitle: "Bişîne sohbetê",
      forwardCancel: "Betal",
      forwardLoading: "Barkirin…",
      notesLabel: "Notên min",
      stickerNote: "Peyka HAVKAR-a belaş (CC0)",
      emojiTab: "Emoji",
      animatedTab: "Animated",
      gifUpload: "GIF/WebP/MP4 bar bike",
      stickerBtn: "Sticker / GIF",
      resendEmpty: "Tiştek ji bo dîsa şandinê tune",
      resendOk: "Dîsa hate şandin",
      resendFail: "Dîsa şandin bi ser neket",
      notesNeedLogin: "Ji bo notan têkeve",
      notesOpenFail: "Not nehat vekirin",
      mediaSendFail: "Şandina medyayê tune",
      stickerFail: "Sticker bi ser neket",
      starSave: "Stêrk / tomar",
      hideForMe: "Ji min rake",
      forwardPick: "Bişîne…",
      starOk: "Peyam hate tomarkirin",
      starFail: "Tomarkirin bi ser neket",
      hideConfirm: "Tenê ji te veşêre?",
      hideOk: "Ji te veşartî",
      hideFail: "Veşartin bi ser neket",
      noConvInMemory: "Di bîrê de sohbet tune"
    }
  };

  function msgLang() {
    try {
      if (typeof global.hmUiLang === "function") return global.hmUiLang();
    } catch (_e) {}
    return "en";
  }

  function mt(key) {
    var pack = MSG_I18N[msgLang()] || MSG_I18N.en;
    return (pack && pack[key]) || MSG_I18N.en[key] || key;
  }

  function $(id) {
    return document.getElementById(id);
  }

  function toast(msg, kind) {
    if (typeof global.showToast === "function") global.showToast(msg, kind || "info");
  }

  function getClient() {
    return global.supabaseClient || null;
  }

  function getState() {
    return global.state || null;
  }

  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_e) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_e) {}
  }

  function loadSettings() {
    return loadJson(SETTINGS_KEY, {}) || {};
  }

  function saveSettings(next) {
    saveJson(SETTINGS_KEY, next || {});
  }

  /* ---------- Drafts (per conversation) ---------- */
  function draftMap() {
    var m = loadJson(DRAFT_KEY, {});
    return m && typeof m === "object" ? m : {};
  }

  function saveDraft(conversationId, text) {
    if (!conversationId) return;
    var m = draftMap();
    var t = String(text || "");
    if (!t.trim()) delete m[conversationId];
    else m[conversationId] = t.slice(0, 4000);
    saveJson(DRAFT_KEY, m);
  }

  function restoreDraft(conversationId) {
    var input = $("messageInput");
    if (!input || !conversationId) return;
    var m = draftMap();
    if (m[conversationId] != null) {
      input.value = String(m[conversationId]);
      try {
        input.dispatchEvent(new Event("input", { bubbles: true }));
      } catch (_e) {}
      try {
        if (typeof global.autoSizeMessageInput === "function") {
          global.autoSizeMessageInput();
        }
      } catch (_sz) {}
    }
  }

  function wireDrafts() {
    var input = $("messageInput");
    if (!input || input.dataset.hmDraftWired === "1") return;
    input.dataset.hmDraftWired = "1";
    var timer = null;
    input.addEventListener("input", function () {
      var st = getState();
      var cid = st && st.currentConversationId;
      if (!cid) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        saveDraft(cid, input.value);
      }, 250);
    });
    var prevOpen = global.openConversation;
    if (typeof prevOpen === "function" && !prevOpen._hmDraftWrap) {
      var wrapped = function () {
        var st = getState();
        var prevId = st && st.currentConversationId;
        if (prevId && input) saveDraft(prevId, input.value);
        var ret = prevOpen.apply(this, arguments);
        Promise.resolve(ret).then(function () {
          var st2 = getState();
          if (st2 && st2.currentConversationId) restoreDraft(st2.currentConversationId);
        });
        return ret;
      };
      wrapped._hmDraftWrap = true;
      global.openConversation = wrapped;
    }
  }

  /* ---------- Voice playback speed + bars ---------- */
  function enhanceVoiceCard(card) {
    if (!card || card.dataset.hmVoiceEnhanced === "1") return;
    var aud = card.querySelector("audio");
    if (!aud) return;
    card.dataset.hmVoiceEnhanced = "1";
    var speeds = [1, 1.5, 2];
    var idx = 0;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hm-voice-speed";
    btn.textContent = "1×";
    btn.setAttribute("aria-label", mt("playbackSpeed"));
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      idx = (idx + 1) % speeds.length;
      aud.playbackRate = speeds[idx];
      btn.textContent = speeds[idx] + "×";
    });
    var bars = document.createElement("div");
    bars.className = "hm-voice-bars";
    bars.setAttribute("aria-hidden", "true");
    for (var i = 0; i < 16; i++) {
      var s = document.createElement("span");
      s.style.setProperty("--hm-h", String(20 + ((i * 37) % 70)) + "%");
      bars.appendChild(s);
    }
    card.insertBefore(bars, aud);
    card.appendChild(btn);
  }

  function scanVoiceNotes(root) {
    (root || document)
      .querySelectorAll(".havkar-voice-note")
      .forEach(enhanceVoiceCard);
  }

  function wireVoiceObserver() {
    var box = $("chatMessages");
    if (!box || box.dataset.hmVoiceObs === "1") return;
    box.dataset.hmVoiceObs = "1";
    scanVoiceNotes(box);
    var mo = new MutationObserver(function () {
      scanVoiceNotes(box);
    });
    mo.observe(box, { childList: true, subtree: true });
  }

  /* ---------- In-chat search ---------- */
  function ensureInChatSearch() {
    var header =
      document.querySelector("#chatScreen .chat-screen-header") ||
      document.querySelector(".chat-screen-header") ||
      document.querySelector("#conversationView .chat-header") ||
      document.querySelector(".chat-header") ||
      $("conversationView");
    if (!header) return;

    var wrap = $("hmInChatSearch");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "hmInChatSearch";
      wrap.className = "hm-inchat-search";
      wrap.hidden = true;
      wrap.innerHTML =
        '<input id="hmInChatSearchInput" type="search" autocomplete="off" />' +
        '<button type="button" id="hmInChatSearchClose">×</button>' +
        '<div id="hmInChatSearchHits" class="hm-inchat-hits" hidden></div>';
      header.appendChild(wrap);
    } else if (wrap.parentNode !== header) {
      // Older builds attached this to a list-row .chat-header — move it.
      header.appendChild(wrap);
    }

    var openBtn = $("hmInChatSearchOpen");
    if (!openBtn) {
      openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.id = "hmInChatSearchOpen";
      openBtn.className = "chat-header-action";
      openBtn.setAttribute("aria-label", mt("searchOpen"));
      openBtn.innerHTML = '<i class="fas fa-magnifying-glass"></i>';
      header.appendChild(openBtn);
    }
    if (openBtn.dataset.hmSearchWired === "1") return;
    openBtn.dataset.hmSearchWired = "1";
    var inp0 = $("hmInChatSearchInput");
    if (inp0) inp0.placeholder = mt("searchPlaceholder");
    var cls0 = $("hmInChatSearchClose");
    if (cls0) cls0.setAttribute("aria-label", mt("searchClose"));

    openBtn.addEventListener("click", function () {
      wrap.hidden = false;
      var inp = $("hmInChatSearchInput");
      if (inp) inp.focus();
    });
    $("hmInChatSearchClose").addEventListener("click", function () {
      wrap.hidden = true;
      clearInChatHighlights();
      var hits = $("hmInChatSearchHits");
      if (hits) {
        hits.hidden = true;
        hits.innerHTML = "";
      }
    });
    $("hmInChatSearchInput").addEventListener("input", function (ev) {
      runInChatSearch(ev.target.value);
    });
  }

  function clearInChatHighlights() {
    document.querySelectorAll(".message.hm-search-hit").forEach(function (el) {
      el.classList.remove("hm-search-hit");
    });
  }

  function runInChatSearch(raw) {
    var q = String(raw || "").trim().toLowerCase();
    var hitsBox = $("hmInChatSearchHits");
    clearInChatHighlights();
    if (!hitsBox) return;
    if (q.length < 1) {
      hitsBox.hidden = true;
      hitsBox.innerHTML = "";
      return;
    }
    var rows = [];
    document.querySelectorAll("#chatMessages .message[data-message-id]").forEach(function (el) {
      var text = (el.innerText || "").toLowerCase();
      if (text.indexOf(q) === -1) return;
      el.classList.add("hm-search-hit");
      rows.push({
        id: el.getAttribute("data-message-id"),
        preview: (el.innerText || "").trim().slice(0, 80)
      });
    });
    hitsBox.hidden = false;
    if (!rows.length) {
      hitsBox.textContent = mt("noResults");
      return;
    }
    hitsBox.innerHTML = rows
      .slice(0, 30)
      .map(function (r) {
        return (
          '<button type="button" class="hm-inchat-hit" data-hm-jump="' +
          r.id +
          '">' +
          escapeHtml(r.preview) +
          "</button>"
        );
      })
      .join("");
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------- Advanced home search ---------- */
  var searchTimer = null;
  function wireAdvancedSearch() {
    var input = $("searchInput");
    if (!input || input.dataset.hmAdvWired === "1") return;
    input.dataset.hmAdvWired = "1";
    ensureSearchResultsPanel();
    input.addEventListener("input", function () {
      if (searchTimer) clearTimeout(searchTimer);
      var q = input.value;
      searchTimer = setTimeout(function () {
        runAdvancedSearch(q);
      }, 280);
    });
  }

  function ensureSearchResultsPanel() {
    if ($("hmAdvSearchPanel")) return;
    var list = $("conversationList");
    if (!list || !list.parentNode) return;
    var panel = document.createElement("div");
    panel.id = "hmAdvSearchPanel";
    panel.className = "hm-adv-search-panel";
    panel.hidden = true;
    list.parentNode.insertBefore(panel, list.nextSibling);
  }

  async function runAdvancedSearch(raw) {
    var q = String(raw || "").trim();
    var panel = $("hmAdvSearchPanel");
    if (!panel) return;
    if (q.length < 2) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    var client = getClient();
    if (!client) {
      panel.hidden = false;
      panel.innerHTML = "<p class=\"hm-adv-empty\">برای جست‌وجوی پیام وارد شوید</p>";
      return;
    }
    panel.hidden = false;
    panel.innerHTML = "<p class=\"hm-adv-empty\">" + mt("searching") + "</p>";
    try {
      var res = await client.rpc("havkar_search_messenger_content", {
        p_query: q,
        p_limit: 40
      });
      if (res.error) throw res.error;
      var rows = Array.isArray(res.data) ? res.data : [];
      if (!rows.length) {
        panel.innerHTML = "<p class=\"hm-adv-empty\">نتیجه‌ای برای «" + escapeHtml(q) + "» نیست</p>";
        return;
      }
      panel.innerHTML =
        '<div class="hm-adv-head">نتایج پیام و گفت‌وگو</div>' +
        rows
          .map(function (r) {
            var kind = r.hit_kind === "conversation" ? "گفت‌وگو" : r.media_kind || "پیام";
            return (
              '<button type="button" class="hm-adv-hit" data-hm-adv-conv="' +
              escapeHtml(r.conversation_id || "") +
              '" data-hm-adv-msg="' +
              escapeHtml(r.message_id || "") +
              '"><strong>' +
              escapeHtml(r.title || kind) +
              '</strong><span class="hm-adv-kind">' +
              escapeHtml(kind) +
              "</span><span>" +
              escapeHtml(r.snippet || "") +
              "</span></button>"
            );
          })
          .join("");
    } catch (err) {
      panel.innerHTML =
        "<p class=\"hm-adv-empty\">جست‌وجوی پیشرفته در دسترس نیست — فیلتر محلی گفت‌وگوها فعال است</p>";
    }
  }

  /* ---------- Message menu: star / delete for me / forward picker ---------- */
  function wireMessageMenuExtras() {
    document.addEventListener(
      "click",
      function (ev) {
        var t = ev.target;
        if (!t || !t.closest) return;

        var jump = t.closest("[data-hm-jump]");
        if (jump) {
          var mid = jump.getAttribute("data-hm-jump");
          var el = document.querySelector('.message[data-message-id="' + mid + '"]');
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("hm-search-hit");
          }
          return;
        }

        var adv = t.closest("[data-hm-adv-conv]");
        if (adv) {
          var cid = adv.getAttribute("data-hm-adv-conv");
          if (cid && typeof global.openConversation === "function") {
            global.openConversation(cid);
          }
          return;
        }

        var starBtn = t.closest("[data-hm-star]");
        if (starBtn) {
          toggleStar(starBtn.getAttribute("data-hm-star"));
          return;
        }

        var hideBtn = t.closest("[data-hm-hide]");
        if (hideBtn) {
          hideForMe(hideBtn.getAttribute("data-hm-hide"));
          return;
        }

        var fwdPick = t.closest("[data-hm-forward-pick]");
        if (fwdPick) {
          openForwardPicker(
            fwdPick.getAttribute("data-hm-forward-pick"),
            fwdPick.getAttribute("data-hm-preview") || ""
          );
          return;
        }
      },
      true
    );

    var prevOpen = global.openHmMessageMenu;
    if (typeof prevOpen === "function" && !prevOpen._hmMsgExtras) {
      global.openHmMessageMenu = function (messageId, bubble, clientX, clientY) {
        prevOpen(messageId, bubble, clientX, clientY);
        var menu = $("hmMsgMenu");
        if (!menu || !messageId) return;
        var mid = String(messageId);
        if (!menu.querySelector("[data-hm-star]")) {
          var star = document.createElement("button");
          star.type = "button";
          star.className = "hm-msg-menu-item";
          star.textContent = mt("starSave");
          star.setAttribute("data-hm-star", mid);
          menu.appendChild(star);
        }
        if (!menu.querySelector("[data-hm-hide]")) {
          var hide = document.createElement("button");
          hide.type = "button";
          hide.className = "hm-msg-menu-item danger";
          hide.textContent = mt("hideForMe");
          hide.setAttribute("data-hm-hide", mid);
          menu.appendChild(hide);
        }
        var oldFwd = menu.querySelector("[data-hm-forward]");
        if (oldFwd && !menu.querySelector("[data-hm-forward-pick]")) {
          oldFwd.setAttribute("data-hm-forward-pick", mid);
          oldFwd.removeAttribute("data-hm-forward");
          oldFwd.textContent = mt("forwardPick");
        }
      };
      global.openHmMessageMenu._hmMsgExtras = true;
    }
  }

  async function toggleStar(messageId) {
    var client = getClient();
    if (!client || !messageId) return;
    try {
      var res = await client.rpc("havkar_star_chat_message", {
        p_message_id: messageId,
        p_star: true
      });
      if (res.error) throw res.error;
      toast(mt("starOk"), "success");
    } catch (err) {
      toast((err && err.message) || mt("starFail"), "error");
    }
  }

  async function hideForMe(messageId) {
    var client = getClient();
    if (!client || !messageId) return;
    if (!global.confirm(mt("hideConfirm"))) return;
    try {
      var res = await client.rpc("havkar_hide_chat_message_for_me", {
        p_message_id: messageId
      });
      if (res.error) throw res.error;
      var row = document.querySelector('.message[data-message-id="' + messageId + '"]');
      if (row) {
        var wrap = row.closest(".message-row") || row;
        wrap.remove();
      }
      toast(mt("hideOk"), "success");
    } catch (err) {
      toast((err && err.message) || mt("hideFail"), "error");
    }
  }

  function openForwardPicker(messageId, preview) {
    var existing = $("hmForwardPicker");
    if (existing) existing.remove();
    if (!preview) {
      try {
        if (global.__hmBulkForwardText) {
          preview = String(global.__hmBulkForwardText);
          global.__hmBulkForwardText = "";
        }
      } catch (_bulk) {}
    }
    if (!preview && messageId) {
      var row = document.querySelector('[data-message-id="' + messageId + '"]');
      var t = row && row.querySelector(".message-text");
      preview = t ? String(t.textContent || "").trim() : "";
    }
    var panel = document.createElement("div");
    panel.id = "hmForwardPicker";
    panel.className = "hm-forward-picker";
    var chromeDir =
      typeof global.hmUiChromeDir === "function" ? global.hmUiChromeDir() : "ltr";
    panel.innerHTML =
      '<div class="hm-forward-card" dir="' +
      chromeDir +
      '">' +
      "<strong>" +
      mt("forwardTitle") +
      "</strong>" +
      '<p class="hm-forward-preview">' +
      escapeHtml(preview).slice(0, 160) +
      "</p>" +
      '<div id="hmForwardList" class="hm-forward-list">' +
      mt("forwardLoading") +
      "</div>" +
      '<button type="button" id="hmForwardCancel">' +
      mt("forwardCancel") +
      "</button></div>";
    document.body.appendChild(panel);
    $("hmForwardCancel").onclick = function () {
      panel.remove();
    };
    var st = getState();
    var list = (st && st.conversations) || [];
    var box = $("hmForwardList");
    if (!list.length) {
      box.textContent = mt("noConvInMemory");
      return;
    }
    box.innerHTML = list
      .slice(0, 40)
      .map(function (c) {
        var title =
          c.title ||
          c.peer_name ||
          c.display_name ||
          (c.kind === "notes" ? "یادداشت برای خودم" : "گفت‌وگو");
        return (
          '<button type="button" data-hm-fwd-to="' +
          escapeHtml(c.id) +
          '">' +
          escapeHtml(title) +
          "</button>"
        );
      })
      .join("");
    box.onclick = function (ev) {
      var btn = ev.target && ev.target.closest && ev.target.closest("[data-hm-fwd-to]");
      if (!btn) return;
      var toId = btn.getAttribute("data-hm-fwd-to");
      panel.remove();
      forwardToConversation(toId, preview);
    };
  }

  async function forwardToConversation(conversationId, preview) {
    var client = getClient();
    if (!client || !conversationId) return;
    var text = "↪️ " + String(preview || "").trim();
    if (!text || text === "↪️") {
      toast(mt("resendEmpty"), "error");
      return;
    }
    try {
      var res = await client.rpc("havkar_send_chat_message", {
        p_conversation_id: conversationId,
        p_message_text: text.slice(0, 4000),
        p_client_message_id: global.crypto && crypto.randomUUID ? crypto.randomUUID() : null
      });
      if (res.error) throw res.error;
      toast(mt("resendOk"), "success");
      if (typeof global.openConversation === "function") {
        global.openConversation(conversationId);
      }
    } catch (err) {
      toast((err && err.message) || mt("resendFail"), "error");
    }
  }

  /* ---------- Notes to self ---------- */
  async function openNotesToSelf() {
    var client = getClient();
    if (!client) {
      toast(mt("notesNeedLogin"), "error");
      return;
    }
    try {
      var res = await client.rpc("havkar_get_or_create_notes_to_self");
      if (res.error) throw res.error;
      var conv = Array.isArray(res.data) ? res.data[0] : res.data;
      if (!conv || !conv.id) throw new Error("notes_unavailable");
      if (typeof global.openConversation === "function") {
        await global.openConversation(conv.id);
      }
      toast("یادداشت برای خودم", "success");
    } catch (err) {
      toast((err && err.message) || mt("notesOpenFail"), "error");
    }
  }

  function ensureNotesButton() {
    if ($("hmNotesToSelfBtn")) return;
    var strip = document.querySelector(".messenger-action-strip");
    if (!strip) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "hmNotesToSelfBtn";
    btn.className = "messenger-action-btn";
    btn.innerHTML =
      '<i class="fas fa-book" aria-hidden="true"></i><span>' + mt("notesLabel") + "</span>";
    btn.addEventListener("click", openNotesToSelf);
    strip.appendChild(btn);
  }

  /* ---------- Stickers + legal zero-cost animated media (no paid GIF API) ---------- */
  var ANIMATED_PACK_URL = "/assets/messenger-animated/pack.json";
  var ANIMATED_PACK = null;

  function ensureStickerStyles() {
    if ($("hmStickerStyleV2")) return;
    var style = document.createElement("style");
    style.id = "hmStickerStyleV2";
    style.textContent =
      ".hm-sticker-panel{background:var(--hm-surface,#f4fff8);border-top:1px solid rgba(26,127,75,.18);padding:8px 10px 12px;max-height:42vh;overflow:auto}" +
      ".hm-sticker-note{font-size:.78rem;opacity:.85;margin:0 0 8px}" +
      ".hm-sticker-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px}" +
      ".hm-sticker-tabs button{border:1px solid rgba(26,127,75,.25);background:#fff;border-radius:999px;padding:6px 10px;font:inherit;cursor:pointer}" +
      ".hm-sticker-tabs button.on{outline:2px solid var(--hm-accent,#1a7f4b);background:#e8fff2}" +
      ".hm-sticker-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:6px}" +
      ".hm-sticker-grid button{border:0;background:#fff;border-radius:12px;aspect-ratio:1;font-size:1.45rem;cursor:pointer;padding:4px}" +
      ".hm-sticker-grid img,.hm-sticker-grid object{width:100%;height:100%;object-fit:contain;pointer-events:none}" +
      ".hm-sticker-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}";
    document.head.appendChild(style);
  }

  function loadAnimatedPack() {
    if (ANIMATED_PACK) return Promise.resolve(ANIMATED_PACK);
    return fetch(ANIMATED_PACK_URL, { cache: "force-cache" })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (j) {
        ANIMATED_PACK = j || { stickers: [] };
        return ANIMATED_PACK;
      })
      .catch(function () {
        ANIMATED_PACK = { stickers: [] };
        return ANIMATED_PACK;
      });
  }

  function sendAnimatedAsset(url, name, mime, kindHint) {
    // Open pack assets are public static files — send by URL (no Storage upload).
    try {
      var abs =
        String(url || "").indexOf("http") === 0
          ? url
          : (location.origin || "") + url;
      if (
        global.HAVKAR_MESSENGER_RICH &&
        typeof global.HAVKAR_MESSENGER_RICH.encodeMedia === "function" &&
        typeof global.sendEncodedMessengerPayload === "function"
      ) {
        var encoded = global.HAVKAR_MESSENGER_RICH.encodeMedia({
          kind: kindHint || "gif",
          url: abs,
          name: name || "sticker.svg",
          mime: mime || "image/svg+xml"
        });
        return Promise.resolve(global.sendEncodedMessengerPayload(encoded));
      }
    } catch (_e) {}
    if (typeof global.pickAndSendMedia !== "function") {
      toast(mt("mediaSendFail"), "error");
      return Promise.resolve();
    }
    return fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error("pack_fetch_failed");
        return r.blob();
      })
      .then(function (blob) {
        var file = new File([blob], name || "sticker.svg", {
          type: mime || blob.type || "image/svg+xml"
        });
        return global.pickAndSendMedia(file, kindHint || "gif");
      })
      .catch(function (err) {
        toast((err && err.message) || mt("stickerFail"), "error");
      });
  }

  function renderStickerTab(tab) {
    var grid = $("hmStickerGrid");
    if (!grid) return;
    grid.innerHTML = "";
    if (tab === "emoji") {
      STICKERS.forEach(function (emo) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = emo;
        b.addEventListener("click", function () {
          var input = $("messageInput");
          if (input) {
            input.value = (input.value || "") + emo;
            input.focus();
            try {
              input.dispatchEvent(new Event("input", { bubbles: true }));
            } catch (_e) {}
          }
          var panel = $("hmStickerPanel");
          if (panel) panel.hidden = true;
        });
        grid.appendChild(b);
      });
      return;
    }
    loadAnimatedPack().then(function (pack) {
      (pack.stickers || []).forEach(function (st) {
        var b = document.createElement("button");
        b.type = "button";
        b.title = st.id || "sticker";
        var img = document.createElement("img");
        img.src = st.file;
        img.alt = st.id || "sticker";
        img.loading = "lazy";
        b.appendChild(img);
        b.addEventListener("click", function () {
          sendAnimatedAsset(st.file, (st.id || "sticker") + ".svg", "image/svg+xml", "gif");
          var panel = $("hmStickerPanel");
          if (panel) panel.hidden = true;
        });
        grid.appendChild(b);
      });
    });
  }

  function ensureStickerPanel() {
    ensureStickerStyles();
    if ($("hmStickerPanel")) return;
    var area = document.querySelector(".message-input-area");
    if (!area) return;
    var panel = document.createElement("div");
    panel.id = "hmStickerPanel";
    panel.className = "hm-sticker-panel";
    panel.hidden = true;
    panel.innerHTML =
      '<div class="hm-sticker-note">' +
      mt("stickerNote") +
      '</div><div class="hm-sticker-tabs">' +
      '<button type="button" class="on" data-hm-sticker-tab="emoji">' +
      mt("emojiTab") +
      '</button><button type="button" data-hm-sticker-tab="animated">' +
      mt("animatedTab") +
      '</button></div><div class="hm-sticker-grid" id="hmStickerGrid"></div>' +
      '<div class="hm-sticker-actions">' +
      '<button type="button" class="messenger-cta secondary" id="hmGifUploadBtn">' +
      mt("gifUpload") +
      "</button>" +
      '<input id="hmGifUploadInput" type="file" accept="image/gif,image/webp,video/mp4,video/webm,.gif,.webp,.mp4,.webm" hidden />' +
      "</div>";
    area.parentNode.insertBefore(panel, area);
    renderStickerTab("emoji");
    panel.querySelectorAll("[data-hm-sticker-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        panel.querySelectorAll("[data-hm-sticker-tab]").forEach(function (x) {
          x.classList.toggle("on", x === btn);
        });
        renderStickerTab(btn.getAttribute("data-hm-sticker-tab") || "emoji");
      });
    });
    var uploadBtn = $("hmGifUploadBtn");
    var uploadInput = $("hmGifUploadInput");
    if (uploadBtn && uploadInput) {
      uploadBtn.addEventListener("click", function () {
        uploadInput.click();
      });
      uploadInput.addEventListener("change", function (ev) {
        var file = ev.target.files && ev.target.files[0];
        if (!file) return;
        if (typeof global.pickAndSendMedia === "function") {
          global.pickAndSendMedia(file, "gif");
        }
        panel.hidden = true;
        uploadInput.value = "";
      });
    }
    var emojiBtn = $("emojiPickerButton");
    if (emojiBtn && !emojiBtn.dataset.hmStickerHook) {
      emojiBtn.dataset.hmStickerHook = "1";
      emojiBtn.addEventListener(
        "contextmenu",
        function (ev) {
          ev.preventDefault();
          panel.hidden = !panel.hidden;
        },
        true
      );
      /* Owner Dec 16 follow-up: never create the pink ribbon / gift composer button. */
      var leftoverRibbon = document.getElementById("hmStickerButton");
      if (leftoverRibbon && leftoverRibbon.parentNode) {
        leftoverRibbon.parentNode.removeChild(leftoverRibbon);
      }
    }
  }

  /* ---------- Multi-file ---------- */
  function enableMultiFile() {
    ["attachGalleryInput", "attachImageInput", "attachFileInput", "attachVideoInput"].forEach(
      function (id) {
        var el = $(id);
        if (el) el.setAttribute("multiple", "multiple");
      }
    );
    ["attachGalleryInput", "attachImageInput", "attachFileInput", "attachVideoInput", "attachAudioInput"].forEach(
      function (id) {
        var el = $(id);
        if (!el || el.dataset.hmMultiWired === "1") return;
        el.dataset.hmMultiWired = "1";
        el.addEventListener(
          "change",
          function (ev) {
            var files = ev.target.files;
            if (!files || files.length <= 1) return;
            // Let the original single-file handler run for [0]; send the rest after.
            var rest = Array.prototype.slice.call(files, 1, 8);
            var kindHint =
              id.indexOf("Video") >= 0
                ? "video"
                : id.indexOf("Audio") >= 0
                  ? "audio"
                  : id.indexOf("File") >= 0
                    ? "file"
                    : "image";
            setTimeout(function () {
              rest.forEach(function (file, i) {
                setTimeout(function () {
                  if (typeof global.pickAndSendMedia === "function") {
                    global.pickAndSendMedia(file, kindHint);
                  }
                }, 400 * (i + 1));
              });
            }, 50);
          },
          true
        );
      }
    );
  }

  /* ---------- Recording presence ---------- */
  function broadcastRecording(isRecording) {
    var st = getState();
    if (!st || !st.realtimeChannel || !st.currentUser) return;
    try {
      st.realtimeChannel.send({
        type: "broadcast",
        event: "typing",
        payload: {
          user_id: String(st.currentUser.id),
          typing: false,
          recording: !!isRecording
        }
      });
    } catch (_e) {}
  }

  function wireRecordingPresence() {
    var prevStart = null;
    var screens = global.HAVKAR_MESSENGER_SCREENS;
    // Hook via voice recorder DOM attributes
    var ov = $("hmVoiceRecorder");
    if (!ov || ov.dataset.hmRecPresence === "1") return;
    ov.dataset.hmRecPresence = "1";
    var mo = new MutationObserver(function () {
      var on = ov.getAttribute("data-recording") === "1" && !ov.hidden;
      broadcastRecording(on);
      if (!on && ov.hidden) broadcastRecording(false);
    });
    mo.observe(ov, { attributes: true, attributeFilter: ["data-recording", "hidden"] });

    // Peer recording label
    var prevAppendTyping = null;
    document.addEventListener("havkar-peer-presence", function () {});
    var st = getState();
    if (!st) return;
    // Patch typing handler display via peerTyping flag observers in open chat
    var statusEl = $("chatPeerStatus") || $("hmPeerStatus") || document.querySelector(".chat-peer-status");
    if (statusEl && !statusEl.dataset.hmRecLabel) {
      statusEl.dataset.hmRecLabel = "1";
    }
  }

  function applyPeerRecordingLabel(recording) {
    var st = getState();
    if (!st) return;
    st.peerRecording = !!recording;
    var el =
      $("chatStatusText") ||
      document.querySelector("#conversationView .peer-status") ||
      document.querySelector(".chat-header .status");
    if (!el) return;
    if (recording) {
      el.textContent =
        typeof global.hmUiText === "function"
          ? global.hmUiText("recording", "در حال ضبط صدا…")
          : "در حال ضبط صدا…";
    }
  }

  function patchTypingPayload() {
    // Extend existing realtime typing listener by wrapping channel handler if present
    var st = getState();
    if (!st || st._hmRecPatch) return;
    st._hmRecPatch = true;
    var orig = global.handlePeerTypingPayload;
    // Intercept via Mutation of peerTyping usage — listen on document for broadcast re-dispatch
    var box = document.body;
    if (!box || box.dataset.hmTypingHook === "1") return;
    box.dataset.hmTypingHook = "1";
    // Monkey-patch state peerTyping setter is hard; instead observe chat status after broadcasts
    var prevSend = null;
  }

  /* ---------- Settings extras (local, real effects) ---------- */
  var TEXT_SIZE_LABELS = {
    en: { sm: "Small", md: "Normal", lg: "Large", xl: "Extra large", title: "Conversation text size", preview: "Sample message preview", vibrate: "Notification vibration", chatBg: "Chat background", bgDefault: "Default", bgMint: "Mint", bgSoft: "Soft", clearCache: "Clear media cache", clearCacheHint: "Local previews on this device", starred: "Starred messages", starredHint: "Saved messages", notes: "Notes to self", notesHint: "Personal notes", cacheCleared: "Local cache cleared" },
    fa: { sm: "کوچک", md: "عادی", lg: "بزرگ", xl: "خیلی بزرگ", title: "اندازه متن گفت‌وگو", preview: "پیش‌نمایش نمونه پیام", vibrate: "لرزش اعلان (دستگاه)", chatBg: "پس‌زمینه گفت‌وگو", bgDefault: "پیش‌فرض", bgMint: "نعنایی", bgSoft: "ملایم", clearCache: "پاک‌سازی کش رسانه", clearCacheHint: "پیش‌نمایش‌های محلی این دستگاه", starred: "پیام‌های ستاره‌دار", starredHint: "ذخیره‌شده‌ها", notes: "یادداشت برای خودم", notesHint: "یادداشت شخصی", cacheCleared: "کش محلی پاک شد" },
    hi: { sm: "छोटा", md: "सामान्य", lg: "बड़ा", xl: "बहुत बड़ा", title: "बातचीत का पाठ आकार", preview: "नमूना संदेश पूर्वावलोकन", vibrate: "सूचना कंपन", chatBg: "चैट पृष्ठभूमि", bgDefault: "डिफ़ॉल्ट", bgMint: "पुदीना", bgSoft: "हल्का", clearCache: "मीडिया कैश साफ़ करें", clearCacheHint: "इस डिवाइस पर स्थानीय पूर्वावलोकन", starred: "तारांकित संदेश", starredHint: "सहेजे गए", notes: "स्वयं के लिए नोट्स", notesHint: "व्यक्तिगत नोट्स", cacheCleared: "स्थानीय कैश साफ़ हो गया" },
    it: { sm: "Piccolo", md: "Normale", lg: "Grande", xl: "Molto grande", title: "Dimensione testo chat", preview: "Anteprima messaggio di esempio", vibrate: "Vibrazione notifiche", chatBg: "Sfondo chat", bgDefault: "Predefinito", bgMint: "Menta", bgSoft: "Soft", clearCache: "Svuota cache media", clearCacheHint: "Anteprime locali su questo dispositivo", starred: "Messaggi speciali", starredHint: "Salvati", notes: "Note personali", notesHint: "Note a me stesso", cacheCleared: "Cache locale svuotata" }
  };

  function settingsExtraT(key) {
    var lang = "en";
    try {
      if (typeof global.hmUiLang === "function") lang = global.hmUiLang();
    } catch (_e) {}
    var pack = TEXT_SIZE_LABELS[lang] || TEXT_SIZE_LABELS.en;
    return (pack && pack[key]) || (TEXT_SIZE_LABELS.en && TEXT_SIZE_LABELS.en[key]) || key;
  }

  function ensureSettingsExtras() {
    var screen = $("hmSettingsScreen");
    if (!screen) return;
    var card = $("hmMsgSettingsExtra");
    if (!card) {
      card = document.createElement("div");
      card.className = "hm-settings-card";
      card.id = "hmMsgSettingsExtra";
      var privacyCard = $("hmPrivacyThemeCard");
      if (privacyCard && privacyCard.parentNode) {
        privacyCard.parentNode.insertBefore(card, privacyCard);
      } else {
        var lastCard = screen.querySelector(".hm-settings-card:last-of-type");
        if (lastCard) lastCard.parentNode.insertBefore(card, lastCard);
        else screen.appendChild(card);
      }
    }

    card.innerHTML =
      "<div class=\"hm-settings-section-title\">" +
      settingsExtraT("title") +
      "</div>" +
      /* Hidden legacy duplicates — data-media owns low-data + photo/PDF autodl */
      "<label class=\"hm-settings-toggle\" hidden aria-hidden=\"true\" style=\"display:none\"><span>Low data</span><input type=\"checkbox\" id=\"hmSetLowData\"></label>" +
      "<label class=\"hm-settings-toggle\" hidden aria-hidden=\"true\" style=\"display:none\"><span>Autodl</span><input type=\"checkbox\" id=\"hmSetAutodl\" checked></label>" +
      "<div class=\"hm-settings-row hm-text-size-block\" style=\"cursor:default;flex-direction:column;align-items:flex-start;gap:8px\">" +
      "<label><strong>" +
      settingsExtraT("title") +
      "</strong>" +
      "<select id=\"hmTextSizeSelect\" class=\"hm-compact-select\" aria-label=\"" +
      settingsExtraT("title") +
      "\">" +
      "<option value=\"sm\">" + settingsExtraT("sm") + "</option>" +
      "<option value=\"md\" selected>" + settingsExtraT("md") + "</option>" +
      "<option value=\"lg\">" + settingsExtraT("lg") + "</option>" +
      "<option value=\"xl\">" + settingsExtraT("xl") + "</option>" +
      "</select></label>" +
      "<div class=\"hm-text-size-preview\" id=\"hmTextSizePreview\" aria-live=\"polite\">" +
      "<div class=\"hm-text-size-preview-bubble\">" +
      settingsExtraT("preview") +
      "</div></div></div>" +
      "<div class=\"hm-settings-row\" style=\"cursor:default;flex-direction:column;align-items:flex-start;gap:8px\">" +
      "<label><strong>" +
      settingsExtraT("chatBg") +
      "</strong>" +
      "<select id=\"hmChatBgSelect\" class=\"hm-compact-select\" aria-label=\"" +
      settingsExtraT("chatBg") +
      "\">" +
      "<option value=\"default\">" + settingsExtraT("bgDefault") + "</option>" +
      "<option value=\"mint\">" + settingsExtraT("bgMint") + "</option>" +
      "<option value=\"soft\">" + settingsExtraT("bgSoft") + "</option>" +
      "</select></label></div>" +
      "<button type=\"button\" class=\"hm-settings-row\" id=\"hmClearCacheBtn\"><div><strong>" +
      settingsExtraT("clearCache") +
      "</strong><span>" +
      settingsExtraT("clearCacheHint") +
      "</span></div><i class=\"fas fa-broom\" style=\"color:var(--hm-muted)\"></i></button>" +
      "<button type=\"button\" class=\"hm-settings-row\" id=\"hmOpenStarredBtn\"><div><strong>" +
      settingsExtraT("starred") +
      "</strong><span>" +
      settingsExtraT("starredHint") +
      "</span></div><i class=\"fas fa-star\" style=\"color:var(--hm-muted)\"></i></button>" +
      "<button type=\"button\" class=\"hm-settings-row\" id=\"hmOpenNotesFromSettings\"><div><strong>" +
      settingsExtraT("notes") +
      "</strong><span>" +
      settingsExtraT("notesHint") +
      "</span></div><i class=\"fas fa-book\" style=\"color:var(--hm-muted)\"></i></button>";

    var s = loadSettings();
    var vib = $("hmSetVibrate");
    if (vib) vib.checked = s.vibrate !== false;
    applyTextSize(s.textSize || "md");
    applyChatBg(s.chatBg || "default");
    var sizeSel = $("hmTextSizeSelect");
    if (sizeSel) sizeSel.value = s.textSize || "md";
    var bgSel = $("hmChatBgSelect");
    if (bgSel) bgSel.value = s.chatBg || "default";

    if (vib && !vib.dataset.hmBound) {
      vib.dataset.hmBound = "1";
      vib.addEventListener("change", function () {
        var next = loadSettings();
        next.vibrate = !!vib.checked;
        saveSettings(next);
        try {
          localStorage.setItem("havkar_msg_vibrate", next.vibrate ? "1" : "0");
        } catch (_lsv) {}
        try {
          if (navigator.serviceWorker && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({
              type: "havkar_vibrate_pref",
              on: !!next.vibrate
            });
          }
        } catch (_swv) {}
        if (next.vibrate && navigator.vibrate) {
          try {
            navigator.vibrate(40);
          } catch (_v) {}
        }
      });
    }
    if (sizeSel && !sizeSel.dataset.hmBound) {
      sizeSel.dataset.hmBound = "1";
      var onSize = function () {
        var size = sizeSel.value || "md";
        applyTextSize(size);
        var next = loadSettings();
        next.textSize = size;
        saveSettings(next);
      };
      sizeSel.addEventListener("change", onSize);
      sizeSel.addEventListener("input", onSize);
    }
    if (bgSel && !bgSel.dataset.hmBound) {
      bgSel.dataset.hmBound = "1";
      var onBg = function () {
        var bg = bgSel.value || "default";
        applyChatBg(bg);
        var nextBg = loadSettings();
        nextBg.chatBg = bg;
        saveSettings(nextBg);
      };
      bgSel.addEventListener("change", onBg);
      bgSel.addEventListener("input", onBg);
    }
    /* Direct binds: settings card innerHTML is rewritten, so delegated-only
       clicks were not reliably opening notes or starred. */
    var notesBtn = $("hmOpenNotesFromSettings");
    if (notesBtn) {
      notesBtn.onclick = function () {
        openNotesToSelf();
      };
    }
    var starredBtn = $("hmOpenStarredBtn");
    if (starredBtn) {
      starredBtn.onclick = function () {
        openStarredPanel();
      };
    }

    if (!card.dataset.hmBound) {
      card.dataset.hmBound = "1";
      card.addEventListener("click", function (ev) {
        var sizeBtn =
          ev.target.closest &&
          ev.target.closest("button[data-hm-text-size], .hm-lang-btn[data-hm-text-size]");
        if (sizeBtn) {
          var size = sizeBtn.getAttribute("data-hm-text-size");
          applyTextSize(size);
          var next = loadSettings();
          next.textSize = size;
          saveSettings(next);
          return;
        }
        var bgBtn =
          ev.target.closest &&
          ev.target.closest("button[data-hm-chat-bg], .hm-lang-btn[data-hm-chat-bg]");
        if (bgBtn) {
          var bg = bgBtn.getAttribute("data-hm-chat-bg");
          applyChatBg(bg);
          var next2 = loadSettings();
          next2.chatBg = bg;
          saveSettings(next2);
          return;
        }
        if (ev.target.closest && ev.target.closest("#hmClearCacheBtn")) {
          try {
            Object.keys(localStorage).forEach(function (k) {
              if (/havkar_.*preview|hm_media_cache|hm_signed_media/i.test(k)) localStorage.removeItem(k);
            });
          } catch (_e) {}
          try {
            if (window.caches && caches.keys) {
              caches.keys().then(function (keys) {
                keys.forEach(function (k) {
                  if (/media|preview|hm-media/i.test(String(k))) caches.delete(k);
                });
              }).catch(function () {});
            }
          } catch (_c) {}
          toast(settingsExtraT("cacheCleared"), "success");
        }
        if (ev.target.closest && ev.target.closest("#hmOpenNotesFromSettings")) {
          openNotesToSelf();
        }
        if (ev.target.closest && ev.target.closest("#hmOpenStarredBtn")) {
          openStarredPanel();
        }
      });
    }
  }

  var TEXT_SIZE_PX = { sm: "14px", md: "18px", lg: "24px", xl: "30px" };
  var CHAT_BG_PAINT = {
    dark: {
      default:
        "radial-gradient(circle at 20% 10%, rgba(46,229,77,.05), transparent 40%), radial-gradient(circle at 80% 90%, rgba(20,80,40,.12), transparent 45%), #0d3b2e",
      mint:
        "radial-gradient(circle at 16% 10%, rgba(80,255,160,.42), transparent 46%), linear-gradient(180deg,#1f9a5c 0%,#0d6a40 100%)",
      soft: "linear-gradient(180deg,#2b3344 0%,#151b26 100%)"
    },
    light: {
      default:
        "radial-gradient(circle at 20% 10%, rgba(46,229,77,.05), transparent 40%), radial-gradient(circle at 80% 90%, rgba(20,80,40,.12), transparent 45%), #f7fbf6",
      mint:
        "radial-gradient(circle at 16% 10%, rgba(20,160,80,.28), transparent 48%), linear-gradient(180deg,#57d48d 0%,#b7f0cc 100%)",
      soft: "linear-gradient(180deg,#f6efe2 0%,#e2d3bb 100%)"
    }
  };

  function currentChatTheme() {
    var t =
      document.documentElement.getAttribute("data-hm-theme") ||
      (document.body && document.body.getAttribute("data-hm-theme")) ||
      "dark";
    return t === "light" ? "light" : "dark";
  }

  function paintChatTextSize(size) {
    var px = TEXT_SIZE_PX[size] || TEXT_SIZE_PX.md;
    document.documentElement.style.setProperty("--hm-chat-font-size", px);
    if (document.body) document.body.style.setProperty("--hm-chat-font-size", px);
    var chat = $("chatMessages");
    if (chat) {
      chat.setAttribute("data-hm-text-size", size);
      chat.style.setProperty("--hm-chat-font-size", px);
    }
    document.querySelectorAll("#chatMessages .message, #chatMessages .message-text, #chatMessages .message-text-translated, #chatMessages .hk-chat-auto-body").forEach(function (el) {
      el.style.setProperty("font-size", px, "important");
      el.style.setProperty("line-height", "1.35", "important");
    });
  }

  function paintChatBackground(bg) {
    var theme = currentChatTheme();
    var paint = (CHAT_BG_PAINT[theme] && CHAT_BG_PAINT[theme][bg]) || CHAT_BG_PAINT.dark.default;
    ["chatMessages", "chatScreen"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.setAttribute("data-hm-chat-bg", bg);
      el.style.setProperty("background", paint, "important");
    });
  }

  function applyTextSize(size) {
    var s = size || "md";
    if (s !== "sm" && s !== "md" && s !== "lg" && s !== "xl") s = "md";
    document.documentElement.setAttribute("data-hm-text-size", s);
    if (document.body) document.body.setAttribute("data-hm-text-size", s);
    document.querySelectorAll("button[data-hm-text-size], .hm-lang-btn[data-hm-text-size]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-hm-text-size") === s);
    });
    var preview = $("hmTextSizePreview");
    if (preview) {
      preview.setAttribute("data-hm-text-size", s);
      var bubble = preview.querySelector(".hm-text-size-preview-bubble");
      if (bubble) {
        bubble.textContent = settingsExtraT("preview");
        bubble.style.setProperty("font-size", TEXT_SIZE_PX[s], "important");
        bubble.style.setProperty("line-height", "1.35", "important");
      }
    }
    paintChatTextSize(s);
  }

  function applyChatBg(bg) {
    var nextBg = bg === "mint" || bg === "soft" ? bg : "default";
    document.documentElement.setAttribute("data-hm-chat-bg", nextBg);
    if (document.body) document.body.setAttribute("data-hm-chat-bg", nextBg);
    document.querySelectorAll("button[data-hm-chat-bg], .hm-lang-btn[data-hm-chat-bg]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-hm-chat-bg") === nextBg);
    });
    paintChatBackground(nextBg);
  }

  async function openStarredPanel() {
    var client = getClient();
    if (!client) {
      toast("وارد شوید", "error");
      return;
    }
    try {
      var res = await client
        .from("messenger_message_stars")
        .select("message_id, conversation_id, starred_at")
        .order("starred_at", { ascending: false })
        .limit(40);
      if (res.error) throw res.error;
      var rows = res.data || [];
      if (!rows.length) {
        toast("پیام ستاره‌داری نیست", "info");
        return;
      }
      var first = rows[0];
      if (first.conversation_id && typeof global.openConversation === "function") {
        await global.openConversation(first.conversation_id);
      }
      toast(rows.length + " پیام ستاره‌دار", "success");
    } catch (err) {
      toast((err && err.message) || "ستاره‌دارها در دسترس نیست", "error");
    }
  }

  /* ---------- Languages: searchable collapsible dropdown (Owner order) ---------- */
  function getOrderedSelectableLanguages() {
    try {
      if (global.HAVKAR_I18N && typeof global.HAVKAR_I18N.getSelectableLanguages === "function") {
        return global.HAVKAR_I18N.getSelectableLanguages().slice();
      }
    } catch (_e) {}
    /* Fallback mirrors havkar-i18n.js Owner order */
    return [
      { code: "en", name: "English", dir: "ltr" },
      { code: "it", name: "Italiano", dir: "ltr" },
      { code: "sv", name: "Svenska", dir: "ltr" },
      { code: "de", name: "Deutsch", dir: "ltr" },
      { code: "fr", name: "Français", dir: "ltr" },
      { code: "es", name: "Español", dir: "ltr" },
      { code: "pt", name: "Português", dir: "ltr" },
      { code: "nl", name: "Nederlands", dir: "ltr" },
      { code: "pl", name: "Polski", dir: "ltr" },
      { code: "id", name: "Bahasa Indonesia", dir: "ltr" },
      { code: "ckb", name: "کوردی — سۆرانی (Kurdish)", dir: "rtl" },
      { code: "kmr", name: "Kurdî — Kurmancî (Kurdish)", dir: "ltr" },
      { code: "tr", name: "Türkçe", dir: "ltr" },
      { code: "ar", name: "العربية", dir: "rtl" },
      { code: "fa", name: "فارسی", dir: "rtl" },
      { code: "ur", name: "اردو", dir: "rtl" },
      { code: "hi", name: "हिन्दी (Hindi)", dir: "ltr" },
      { code: "ru", name: "Русский", dir: "ltr" },
      { code: "zh", name: "中文", dir: "ltr" },
      { code: "ja", name: "日本語", dir: "ltr" },
      { code: "ko", name: "한국어", dir: "ltr" }
    ];
  }

  function currentLangCode() {
    try {
      if (typeof global.hmUiLang === "function") return global.hmUiLang();
    } catch (_e) {}
    try {
      return (
        localStorage.getItem("havkar_language") ||
        localStorage.getItem("selectedLanguage") ||
        "en"
      );
    } catch (_e2) {}
    return "en";
  }

  function applyMessengerLanguage(code) {
    var lang = String(code || "").toLowerCase();
    var langs = getOrderedSelectableLanguages();
    var info = null;
    for (var i = 0; i < langs.length; i++) {
      if (langs[i].code === lang) {
        info = langs[i];
        break;
      }
    }
    if (!info) return;
    var dir = info.dir || "ltr";
    try {
      localStorage.setItem("havkar_language", lang);
      localStorage.setItem("selectedLanguage", lang);
      localStorage.setItem("language", lang);
      localStorage.setItem("havkar_language_dir", dir);
      sessionStorage.setItem("havkar_language", lang);
    } catch (_e) {}
    document.documentElement.setAttribute("lang", lang);
    document.documentElement.setAttribute("dir", dir);
    try {
      if (document.body) {
        document.body.setAttribute("dir", dir);
        document.body.setAttribute("lang", lang);
      }
    } catch (_b) {}
    try {
      if (global.HAVKAR_I18N && typeof global.HAVKAR_I18N.setLanguage === "function") {
        global.HAVKAR_I18N.setLanguage(lang);
      }
    } catch (_i18n) {}
    /* Keep hidden legacy buttons in sync for screens.js handlers */
    document.querySelectorAll("[data-hm-lang]").forEach(function (btn) {
      var on = btn.getAttribute("data-hm-lang") === lang;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    try {
      if (global.HAVKAR_MESSENGER_SCREENS && typeof global.HAVKAR_MESSENGER_SCREENS.syncLanguageButtons === "function") {
        global.HAVKAR_MESSENGER_SCREENS.syncLanguageButtons(lang);
      }
    } catch (_sync) {}
    ensureSettingsExtras();
    expandLanguageSwitch();
  }

  function expandLanguageSwitch() {
    var host = $("hmLangDropdown");
    if (!host) return;
    var langs = getOrderedSelectableLanguages();
    var current = currentLangCode();
    var currentInfo = null;
    for (var i = 0; i < langs.length; i++) {
      if (langs[i].code === current) {
        currentInfo = langs[i];
        break;
      }
    }
    if (!currentInfo) currentInfo = langs[0];

    var open = host.classList.contains("open");
    host.innerHTML =
      '<button type="button" class="hm-lang-dd-trigger" id="hmLangDdTrigger" aria-expanded="' +
      (open ? "true" : "false") +
      '" aria-haspopup="listbox">' +
      '<span class="hm-lang-dd-current notranslate" translate="no">' +
      (currentInfo.name || current) +
      "</span>" +
      '<i class="fas fa-chevron-down" aria-hidden="true"></i></button>' +
      '<div class="hm-lang-dd-panel" id="hmLangDdPanel" role="listbox" ' +
      (open ? "" : "hidden") +
      ">" +
      '<input type="search" class="hm-lang-dd-search" id="hmLangDdSearch" placeholder="Search language…" autocomplete="off" enterkeyhint="search">' +
      '<div class="hm-lang-dd-list" id="hmLangDdList"></div></div>';

    var list = $("hmLangDdList");
    if (list) {
      langs.forEach(function (l) {
        var opt = document.createElement("button");
        opt.type = "button";
        opt.className =
          "hm-lang-dd-option notranslate" + (l.code === current ? " on" : "");
        opt.setAttribute("role", "option");
        opt.setAttribute("data-hm-lang", l.code);
        opt.setAttribute("data-hm-lang-name", l.name || l.code);
        opt.setAttribute("aria-selected", l.code === current ? "true" : "false");
        opt.setAttribute("translate", "no");
        opt.textContent = l.name || l.code;
        if (l.dir === "rtl") opt.classList.add("rtl");
        list.appendChild(opt);
      });
    }

    var trigger = $("hmLangDdTrigger");
    var panel = $("hmLangDdPanel");
    var search = $("hmLangDdSearch");
    if (trigger && !trigger.dataset.hmBound) {
      trigger.dataset.hmBound = "1";
      trigger.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var isOpen = host.classList.toggle("open");
        trigger.setAttribute("aria-expanded", isOpen ? "true" : "false");
        if (panel) panel.hidden = !isOpen;
        if (isOpen && search) {
          try {
            search.focus();
          } catch (_f) {}
        }
      });
    }
    if (search && !search.dataset.hmBound) {
      search.dataset.hmBound = "1";
      search.addEventListener("input", function () {
        var q = String(search.value || "")
          .trim()
          .toLowerCase();
        host.querySelectorAll(".hm-lang-dd-option").forEach(function (opt) {
          var name = String(opt.getAttribute("data-hm-lang-name") || "").toLowerCase();
          var code = String(opt.getAttribute("data-hm-lang") || "").toLowerCase();
          var aliases = {
            ckb: "kurdish kurdi kurdî sorani ckb کوردی سۆرانی",
            kmr: "kurdish kurdi kurdî kurmanji kurmancî kmr ku",
            ku: "kurdish kurdi kurdî",
            hi: "hindi hindī हिन्दी हिंदी hi",
            fa: "persian farsi فارسی",
            en: "english",
            it: "italian italiano",
            ar: "arabic العربية"
          };
          var extra = String(aliases[code] || "").toLowerCase();
          var show =
            !q ||
            name.indexOf(q) !== -1 ||
            code.indexOf(q) !== -1 ||
            extra.indexOf(q) !== -1;
          opt.hidden = !show;
        });
      });
      search.addEventListener("click", function (ev) {
        ev.stopPropagation();
      });
    }
    if (list && !list.dataset.hmBound) {
      list.dataset.hmBound = "1";
      list.addEventListener("click", function (ev) {
        var opt = ev.target.closest && ev.target.closest(".hm-lang-dd-option");
        if (!opt) return;
        ev.preventDefault();
        ev.stopPropagation();
        var code = opt.getAttribute("data-hm-lang");
        host.classList.remove("open");
        if (panel) panel.hidden = true;
        applyMessengerLanguage(code);
      });
    }
    if (!host.dataset.hmOutside) {
      host.dataset.hmOutside = "1";
      document.addEventListener("click", function (ev) {
        if (!host.classList.contains("open")) return;
        if (host.contains(ev.target)) return;
        host.classList.remove("open");
        var p = $("hmLangDdPanel");
        var t = $("hmLangDdTrigger");
        if (p) p.hidden = true;
        if (t) t.setAttribute("aria-expanded", "false");
      });
    }
  }

  /* ---------- Paid/external GIF search UI stays hidden; local/user upload is live ---------- */
  function hideDeadGifUi() {
    document.querySelectorAll("[data-hm-gif-paid], #hmSheetGifPaid").forEach(function (el) {
      el.hidden = true;
      el.setAttribute("aria-hidden", "true");
    });
  }

  /* ---------- Apply hide filter when loading messages ---------- */
  async function filterHiddenMessages(messages) {
    var client = getClient();
    var st = getState();
    if (!client || !st || !st.currentUser || !Array.isArray(messages) || !messages.length) {
      return messages;
    }
    try {
      var ids = messages.map(function (m) {
        return m.id;
      });
      var res = await client
        .from("messenger_message_hides")
        .select("message_id")
        .in("message_id", ids);
      if (res.error || !res.data) return messages;
      var hidden = {};
      res.data.forEach(function (r) {
        hidden[String(r.message_id)] = true;
      });
      return messages.filter(function (m) {
        return !hidden[String(m.id)];
      });
    } catch (_e) {
      return messages;
    }
  }

  function wrapLoadMessages() {
    var prev = global.loadMessages;
    if (typeof prev !== "function" || prev._hmHideWrap) return;
    var wrapped = async function () {
      var ret = await prev.apply(this, arguments);
      var st = getState();
      if (st && Array.isArray(st.messages)) {
        st.messages = await filterHiddenMessages(st.messages);
        // Re-render if a render helper exists and list grew filtered
        document.querySelectorAll("#chatMessages .message[data-message-id]").forEach(function (el) {
          var mid = el.getAttribute("data-message-id");
          var still = st.messages.some(function (m) {
            return String(m.id) === String(mid);
          });
          if (!still) {
            var row = el.closest(".message-row") || el;
            row.remove();
          }
        });
      }
      applySavedChatAppearance();
      return ret;
    };
    wrapped._hmHideWrap = true;
    global.loadMessages = wrapped;
  }

  function watchChatAppearance() {
    if (watchChatAppearance._bound) return;
    watchChatAppearance._bound = true;
    try {
      var obs = new MutationObserver(function () {
        applySavedChatAppearance();
      });
      obs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-hm-theme"]
      });
    } catch (_obs) {}
    var chat = $("chatMessages");
    if (chat && !chat._hmAppearanceObs) {
      chat._hmAppearanceObs = true;
      try {
        new MutationObserver(function () {
          var s = loadSettings();
          paintChatTextSize(s.textSize || "md");
        }).observe(chat, { childList: true, subtree: true });
      } catch (_chatObs) {}
    }
  }

  /* ---------- Deep link ?panel=settings / #hm-settings ---------- */
  function handleDeepLink() {
    try {
      var u = new URL(location.href);
      var panel = u.searchParams.get("hm_panel") || u.searchParams.get("panel");
      if (u.hash === "#hm-settings") panel = "settings";
      if (panel === "settings" && global.HAVKAR_MESSENGER_SCREENS) {
        setTimeout(function () {
          global.HAVKAR_MESSENGER_SCREENS.showPanel("hmSettingsScreen", "hmNavSettings");
        }, 400);
      }
      if (panel === "notes") {
        setTimeout(openNotesToSelf, 600);
      }
    } catch (_e) {}
  }

  /* ---------- Real waveform on recorder ---------- */
  var voiceAnalyser = null;
  var voiceRaf = null;
  function ensureVoiceWaveCanvas() {
    var ov = $("hmVoiceRecorder");
    if (!ov) return null;
    var existing = $("hmVoiceWaveCanvas");
    if (existing) return existing;
    var wave = ov.querySelector(".hm-voice-wave");
    if (!wave) return null;
    wave.innerHTML = "";
    var canvas = document.createElement("canvas");
    canvas.id = "hmVoiceWaveCanvas";
    canvas.width = 280;
    canvas.height = 48;
    canvas.setAttribute("aria-hidden", "true");
    wave.appendChild(canvas);
    return canvas;
  }

  function startLiveWaveform(stream) {
    stopLiveWaveform();
    var canvas = ensureVoiceWaveCanvas();
    if (!canvas || !stream || !global.AudioContext && !global.webkitAudioContext) return;
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      var ctx = new AC();
      var src = ctx.createMediaStreamSource(stream);
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      voiceAnalyser = { ctx: ctx, analyser: analyser, canvas: canvas };
      var data = new Uint8Array(analyser.frequencyBinCount);
      var draw = function () {
        voiceRaf = requestAnimationFrame(draw);
        analyser.getByteFrequencyData(data);
        var g = canvas.getContext("2d");
        g.clearRect(0, 0, canvas.width, canvas.height);
        var n = data.length;
        var w = canvas.width / n;
        for (var i = 0; i < n; i++) {
          var h = (data[i] / 255) * canvas.height;
          g.fillStyle = "rgba(46,229,77,0.85)";
          g.fillRect(i * w + 1, canvas.height - h, Math.max(2, w - 2), h);
        }
      };
      draw();
    } catch (_e) {}
  }

  function stopLiveWaveform() {
    if (voiceRaf) cancelAnimationFrame(voiceRaf);
    voiceRaf = null;
    if (voiceAnalyser && voiceAnalyser.ctx) {
      try {
        voiceAnalyser.ctx.close();
      } catch (_e) {}
    }
    voiceAnalyser = null;
  }

  function wireVoiceWaveformHooks() {
    /* Waveform is started from screens.js with the real MediaRecorder stream. */
    ["hmVoiceRecClose", "hmVoiceRecDelete", "hmVoiceRecSend"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener("click", stopLiveWaveform, true);
    });
  }

  function patchScreensVoiceWaveform() {
    var api = global.HAVKAR_MESSENGER_SCREENS;
    if (!api || api._hmWavePatched) return;
    api._hmWavePatched = true;
    api.startLiveWaveform = startLiveWaveform;
    api.stopLiveWaveform = stopLiveWaveform;
  }

  function applySavedChatAppearance() {
    var s = loadSettings();
    applyTextSize(s.textSize || "md");
    applyChatBg(s.chatBg || "default");
  }

  function init() {
    try {
      applySavedChatAppearance();
      watchChatAppearance();
      try {
        window.addEventListener("pageshow", applySavedChatAppearance);
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") applySavedChatAppearance();
        });
      } catch (_appearResume) {}
      enableMultiFile();
      ensureInChatSearch();
      wireAdvancedSearch();
      wireMessageMenuExtras();
      ensureNotesButton();
      ensureStickerPanel();
      ensureSettingsExtras();
      expandLanguageSwitch();
      hideDeadGifUi();
      wireDrafts();
      wireVoiceObserver();
      wrapLoadMessages();
      wireRecordingPresence();
      wireVoiceWaveformHooks();
      patchScreensVoiceWaveform();
      handleDeepLink();
      // Expose for screens / tests
      global.HAVKAR_MESSENGER_MESSAGING = {
        openNotesToSelf: openNotesToSelf,
        openForwardPicker: openForwardPicker,
        forwardToConversation: forwardToConversation,
        saveDraft: saveDraft,
        restoreDraft: restoreDraft,
        runAdvancedSearch: runAdvancedSearch,
        startLiveWaveform: startLiveWaveform,
        stopLiveWaveform: stopLiveWaveform,
        applyPeerRecordingLabel: applyPeerRecordingLabel,
        filterHiddenMessages: filterHiddenMessages,
        ensureSettingsExtras: ensureSettingsExtras,
        expandLanguageSwitch: expandLanguageSwitch,
        applyMessengerLanguage: applyMessengerLanguage,
        applyTextSize: applyTextSize,
        applyChatBg: applyChatBg,
        applySavedChatAppearance: applySavedChatAppearance,
        STICKERS: STICKERS
      };
      // Expose pickAndSendMedia if defined later
      if (typeof global.pickAndSendMedia === "function") {
        /* already global from chat.html */
      }
    } catch (err) {
      console.warn("[HAVKAR] messaging init", err);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      setTimeout(init, 200);
    });
  } else {
    setTimeout(init, 200);
  }
})(typeof window !== "undefined" ? window : globalThis);
