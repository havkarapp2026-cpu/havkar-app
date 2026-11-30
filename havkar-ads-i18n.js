/*
 * HAVKAR Ads platform UI strings — FA + base EN, RTL-aware hooks.
 * Extends page copy without inventing ads inventory.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.HAVKAR_ADS_I18N = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STRINGS = {
    en: {
      clear_all: "Clear all",
      no_ads_found: "No advertisements found",
      no_campaigns_yet: "No campaigns yet",
      empty_public_hint:
        "No published business advertisements yet. When advertisers publish and Owner approves, they appear here.",
      empty_campaigns_hint:
        "Create an advertisement with the + button. Pending, active and expired campaigns you own appear here.",
      empty_search_hint:
        "Try another search or category, or create a new advertisement.",
      advertiser_required:
        "Approved advertiser account required. Register as an advertiser to continue.",
      advertiser_verify_failed:
        "Could not verify advertiser account. Try again.",
      advertiser_cta: "Register as advertiser",
      advertiser_pending:
        "Your advertiser application is pending Owner review.",
      advertiser_rejected: "Advertiser application rejected",
      loading_ads: "Loading advertisements...",
      available_ads: "Available Ads",
      my_campaigns: "My Campaigns",
      advertiser_dashboard: "Advertiser dashboard",
      owner_dashboard: "Owner Ads console",
      checkout_off:
        "Checkout is OFF until Owner approves tariff prices.",
      tariff_draft_only:
        "Tariff amounts are Owner proposals — not payable yet.",
      payment_not_ready:
        "No proven payable Ads route is armed. Displayable currencies are not payable.",
      create_ad: "Create Advertisement",
      filter_all: "All",
      search_placeholder: "Search ads, categories or cities...",
      honest_metrics: "Metrics shown only from recorded events — no fake stats.",
      phase_draft: "Draft",
      phase_review: "In review",
      phase_tariff: "Tariff",
      phase_pay: "Awaiting payment",
      phase_publish: "Published",
      phase_rejected: "Rejected",
      phase_archived: "Archived",
      pause: "Pause",
      extend: "Extend",
      archive: "Archive",
      apply_profile: "Open advertiser registration"
    },
    fa: {
      clear_all: "پاک کردن همه",
      no_ads_found: "هیچ تبلیغی پیدا نشد",
      no_campaigns_yet: "هنوز کمپینی نیست",
      empty_public_hint:
        "هنوز تبلیغ کسب‌وکار منتشرشده‌ای نیست. پس از انتشار تبلیغ‌کننده و تأیید Owner اینجا دیده می‌شود.",
      empty_campaigns_hint:
        "با دکمه + تبلیغ بسازید. کمپین‌های در انتظار، فعال و منقضی خودتان اینجا می‌آید.",
      empty_search_hint:
        "جستجو یا دسته دیگری را امتحان کنید، یا تبلیغ جدید بسازید.",
      advertiser_required:
        "حساب تبلیغ‌کننده تأییدشده لازم است. برای ادامه به‌عنوان تبلیغ‌کننده ثبت‌نام کنید.",
      advertiser_verify_failed:
        "تأیید حساب تبلیغ‌کننده ممکن نشد. دوباره تلاش کنید.",
      advertiser_cta: "ثبت‌نام تبلیغ‌کننده",
      advertiser_pending: "درخواست تبلیغ‌کننده شما در انتظار بررسی Owner است.",
      advertiser_rejected: "درخواست تبلیغ‌کننده رد شد",
      loading_ads: "در حال بارگذاری تبلیغات...",
      available_ads: "تبلیغات موجود",
      my_campaigns: "کمپین‌های من",
      advertiser_dashboard: "داشبورد تبلیغ‌کننده",
      owner_dashboard: "کنسول Ads مالک",
      checkout_off:
        "تسویه‌حساب تا تأیید تعرفه‌ها توسط Owner خاموش است.",
      tariff_draft_only:
        "مبالغ تعرفه پیشنهاد Owner است — هنوز قابل پرداخت نیست.",
      payment_not_ready:
        "هیچ مسیر پرداخت اثبات‌شده Ads مسلح نیست. ارزهای نمایش‌پذیر قابل پرداخت نیستند.",
      create_ad: "ایجاد تبلیغ",
      filter_all: "همه",
      search_placeholder: "جستجوی تبلیغ، دسته یا شهر...",
      honest_metrics: "آمار فقط از رویدادهای ثبت‌شده — بدون آمار ساختگی.",
      phase_draft: "پیش‌نویس",
      phase_review: "در بررسی",
      phase_tariff: "تعرفه",
      phase_pay: "در انتظار پرداخت",
      phase_publish: "منتشرشده",
      phase_rejected: "ردشده",
      phase_archived: "بایگانی",
      pause: "توقف",
      extend: "تمدید",
      archive: "بایگانی",
      apply_profile: "باز کردن ثبت‌نام تبلیغ‌کننده"
    }
  };

  function currentLang() {
    try {
      const raw = String(
        localStorage.getItem("havkar_language") ||
          localStorage.getItem("selectedLanguage") ||
          localStorage.getItem("language") ||
          document.documentElement.lang ||
          "en"
      ).toLowerCase();
      if (raw === "fa" || raw.indexOf("fa-") === 0 || raw === "persian" || raw === "farsi") {
        return "fa";
      }
      return "en";
    } catch (_e) {
      return "en";
    }
  }

  function t(key) {
    const lang = currentLang();
    const pack = STRINGS[lang] || STRINGS.en;
    if (pack[key]) return pack[key];
    return STRINGS.en[key] || key;
  }

  function applyRtl() {
    const lang = currentLang();
    const rtl = lang === "fa";
    document.documentElement.setAttribute("dir", rtl ? "rtl" : "ltr");
    document.documentElement.lang = lang === "fa" ? "fa" : document.documentElement.lang || "en";
    document.body && document.body.classList.toggle("hk-ads-rtl", rtl);
  }

  function applyStaticLabels(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-ads-i18n]").forEach(function (el) {
      const key = el.getAttribute("data-ads-i18n");
      if (!key) return;
      const value = t(key);
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
        el.setAttribute("placeholder", value);
      } else {
        el.textContent = value;
      }
    });
  }

  return {
    STRINGS: STRINGS,
    t: t,
    currentLang: currentLang,
    applyRtl: applyRtl,
    applyStaticLabels: applyStaticLabels
  };
});
