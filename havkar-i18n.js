/**
 * HAVKAR Global i18n
 * =========================================================
 * Central language registry + shared translation engine.
 *
 * Storage:
 *   havkar_language
 *   havkar_language_dir
 *
 * Translation provider:
 *   /api/translate
 *
 * Google credentials remain server-side.
 * =========================================================
 */

(() => {
    "use strict";

    const STORAGE_KEY = "havkar_language";
    const STORAGE_DIR_KEY = "havkar_language_dir";
    const UI_LIVE_TRANSLATE_KEY = "havkar_ui_live_translate";
    const API_URL = "/api/translate";

    /*
     * HAVKAR CENTRAL LANGUAGE REGISTRY
     *
     * IMPORTANT:
     * Language names are self-names.
     * They must NOT be translated with the interface.
     *
     * Kurdî is one top-level option.
     * It contains:
     *   Sorani   = ckb / RTL
     *   Kurmanji = kmr / LTR
     */
    /*
     * Owner home-wide order (no language removed):
     * English, Italian, Swedish, German, French, Spanish,
     * other Latin langs, Kurdish Sorani, Kurdish Kurmanji Latin,
     * Turkish, Arabic, Persian, Urdu, Hindi, Russian, Chinese,
     * then any other supported.
     */
    const LANGUAGE_REGISTRY = Object.freeze([
        Object.freeze({
            code: "en",
            name: "English",
            dir: "ltr"
        }),

        Object.freeze({
            code: "it",
            name: "Italiano",
            dir: "ltr"
        }),

        Object.freeze({
            code: "sv",
            name: "Svenska",
            dir: "ltr"
        }),

        Object.freeze({
            code: "de",
            name: "Deutsch",
            dir: "ltr"
        }),

        Object.freeze({
            code: "fr",
            name: "Français",
            dir: "ltr"
        }),

        Object.freeze({
            code: "es",
            name: "Español",
            dir: "ltr"
        }),

        Object.freeze({
            code: "pt",
            name: "Português",
            dir: "ltr"
        }),

        Object.freeze({
            code: "nl",
            name: "Nederlands",
            dir: "ltr"
        }),

        Object.freeze({
            code: "pl",
            name: "Polski",
            dir: "ltr"
        }),

        Object.freeze({
            code: "id",
            name: "Bahasa Indonesia",
            dir: "ltr"
        }),

        Object.freeze({
            code: "ku",
            name: "Kurdî",
            dir: "ltr",
            selectable: false,

            variants: Object.freeze([
                Object.freeze({
                    code: "ckb",
                    name: "کوردی — سۆرانی",
                    dir: "rtl",
                    parent: "ku"
                }),

                Object.freeze({
                    code: "kmr",
                    name: "Kurdî — Kurmancî",
                    dir: "ltr",
                    parent: "ku"
                })
            ])
        }),

        Object.freeze({
            code: "tr",
            name: "Türkçe",
            dir: "ltr"
        }),

        Object.freeze({
            code: "ar",
            name: "العربية",
            dir: "rtl"
        }),

        Object.freeze({
            code: "fa",
            name: "فارسی",
            dir: "rtl"
        }),

        Object.freeze({
            code: "ur",
            name: "اردو",
            dir: "rtl"
        }),

        Object.freeze({
            code: "hi",
            name: "हिन्दी",
            dir: "ltr"
        }),

        Object.freeze({
            code: "ru",
            name: "Русский",
            dir: "ltr"
        }),

        Object.freeze({
            code: "zh",
            name: "中文",
            dir: "ltr"
        }),

        Object.freeze({
            code: "ja",
            name: "日本語",
            dir: "ltr"
        }),

        Object.freeze({
            code: "ko",
            name: "한국어",
            dir: "ltr"
        })
    ]);


    /* =====================================================
       SELECTABLE LANGUAGES
    ===================================================== */

    const SELECTABLE_LANGUAGES = Object.freeze(
        LANGUAGE_REGISTRY.flatMap(language => {

            if (
                Array.isArray(
                    language.variants
                )
            ) {
                return language.variants;
            }

            if (
                language.selectable === false
            ) {
                return [];
            }

            return [language];
        })
    );


    /* =====================================================
       LANGUAGE LOOKUP
    ===================================================== */

    const LANGUAGE_BY_CODE =
        new Map();

    LANGUAGE_REGISTRY.forEach(
        language => {

            LANGUAGE_BY_CODE.set(
                language.code,
                language
            );

            if (
                Array.isArray(
                    language.variants
                )
            ) {
                language.variants.forEach(
                    variant => {

                        LANGUAGE_BY_CODE.set(
                            variant.code,
                            variant
                        );
                    }
                );
            }
        }
    );


    const RTL_LANGUAGES =
        new Set([
            "fa",
            "ar",
            "ur",
            "ckb"
        ]);


    /* =====================================================
       DOM CONFIGURATION
    ===================================================== */

    const EXCLUDED_TAGS =
        new Set([
            "SCRIPT",
            "STYLE",
            "NOSCRIPT",
            "CODE",
            "PRE",
            "SVG",
            "PATH",
            "IFRAME",
            "CANVAS"
        ]);


    const TRANSLATABLE_ATTRIBUTES = [
        "placeholder",
        "title",
        "aria-label"
    ];


    const IGNORE_SELECTOR = [
        "[data-i18n-ignore]",
        "[translate='no']",
        ".notranslate",
        ".chat-item .name",
        "#chatPerson",
        "#hmActionPeerName",
        "#hmSettingsName",
        ".hm-person-meta strong"
    ].join(",");


    let translating = false;

    let observer = null;

    let observerTimer = null;


    const originalTextMap =
        new WeakMap();


    const originalAttributeMap =
        new WeakMap();


    /*
     * Session cache prevents the same
     * strings from being translated
     * repeatedly during the same session.
     */
    const sessionCache =
        new Map();


    /* =====================================================
       LANGUAGE REGISTRY API
    ===================================================== */

    function getLanguages() {

        return LANGUAGE_REGISTRY;
    }


    function getSelectableLanguages() {

        return SELECTABLE_LANGUAGES;
    }


    function getLanguageInfo(
        language
    ) {

        const code =
            String(
                language || ""
            ).trim();

        return (
            LANGUAGE_BY_CODE.get(
                code
            ) ||
            null
        );
    }


    function isSupportedLanguage(
        language
    ) {

        const info =
            getLanguageInfo(
                language
            );

        return Boolean(
            info &&
            info.selectable !== false
        );
    }


    /* =====================================================
       CURRENT LANGUAGE
    ===================================================== */

    function getLanguage() {

        const candidates = [

            localStorage.getItem(
                STORAGE_KEY
            ),

            localStorage.getItem(
                "selectedLanguage"
            ),

            localStorage.getItem(
                "language"
            )
        ];


        for (
            const candidate
            of candidates
        ) {

            const code =
                String(
                    candidate || ""
                ).trim();


            if (
                isSupportedLanguage(
                    code
                )
            ) {

                return code;
            }
        }


        return "en";
    }


    function hasSavedLanguage() {

        const keys = [
            STORAGE_KEY,
            "selectedLanguage",
            "language"
        ];


        return keys.some(
            key => {

                try {

                    return isSupportedLanguage(
                        localStorage.getItem(
                            key
                        )
                    );

                } catch (error) {

                    return false;
                }
            }
        );
    }


    function redirectForEntry() {

        const homeEntry =
            document.documentElement?.dataset?.havkarEntry ===
            "home";


        if (
            homeEntry &&
            !hasSavedLanguage()
        ) {

            window.location.replace(
                "language.html?entry=1"
            );

            return true;
        }


        const onLanguagePage =
            /(?:^|\/)language\.html$/i.test(
                window.location.pathname ||
                ""
            );

        const fromFirstEntry =
            new URLSearchParams(
                window.location.search
            ).get(
                "entry"
            ) === "1";


        if (
            onLanguagePage &&
            fromFirstEntry &&
            hasSavedLanguage()
        ) {

            window.location.replace(
                "index.html"
            );

            return true;
        }


        return false;
    }


    function getDirection(
        language = getLanguage()
    ) {

        const info =
            getLanguageInfo(
                language
            );


        if (
            info &&
            (
                info.dir === "rtl" ||
                info.dir === "ltr"
            )
        ) {

            return info.dir;
        }


        return (
            RTL_LANGUAGES.has(
                language
            )
                ? "rtl"
                : "ltr"
        );
    }


    function applyDocumentLanguage(
        language
    ) {

        const safeLanguage =
            isSupportedLanguage(
                language
            )
                ? language
                : "en";


        const dir =
            getDirection(
                safeLanguage
            );


        document.documentElement.lang =
            safeLanguage;


        document.documentElement.dir =
            dir;


        document.documentElement.setAttribute(
            "dir",
            dir
        );

        ensureBackArrowStyles();
    }


    function ensureBackArrowStyles() {

        const styleId =
            "havkar-back-arrow-direction";

        if (
            document.getElementById(
                styleId
            )
        ) {

            return;
        }


        const style =
            document.createElement(
                "style"
            );

        style.id =
            styleId;

        style.textContent =
            "html[dir=\"rtl\"] i.fa-arrow-left," +
            "html[dir=\"rtl\"] i.fa-solid.fa-arrow-left{" +
            "display:inline-block;" +
            "transform:scaleX(-1);" +
            "}" +
            "html[dir=\"ltr\"] i.fa-arrow-left," +
            "html[dir=\"ltr\"] i.fa-solid.fa-arrow-left{" +
            "transform:none;" +
            "}" +
            "html[dir=\"ltr\"] .havkar-back-glyph::before{content:\"\\2039\";}" +
            "html[dir=\"rtl\"] .havkar-back-glyph::before{content:\"\\203A\";}";

        document.head.appendChild(
            style
        );
    }


    /* =====================================================
       TEXT VALIDATION
    ===================================================== */

    function normalizeText(
        value
    ) {

        return String(
            value || ""
        )
            .replace(
                /\s+/g,
                " "
            )
            .trim();
    }


    function hasLetters(
        value
    ) {

        try {

            return /\p{L}/u.test(
                value
            );

        } catch {

            return /[A-Za-z\u0600-\u06FF]/.test(
                value
            );
        }
    }


    function shouldTranslateText(
        value
    ) {

        const text =
            normalizeText(
                value
            );


        if (!text) {

            return false;
        }


        if (
            !hasLetters(
                text
            )
        ) {

            return false;
        }


        /*
         * Do not translate URLs.
         */
        if (
            /^https?:\/\//i.test(
                text
            ) ||
            /^www\./i.test(
                text
            )
        ) {

            return false;
        }


        /*
         * Do not translate email addresses.
         */
        if (
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
                text
            )
        ) {

            return false;
        }


        return true;
    }


    /* =====================================================
       ELEMENT FILTERING
    ===================================================== */

    function isIgnoredElement(
        element
    ) {

        if (
            !element ||
            element.nodeType !== 1
        ) {

            return false;
        }


        if (
            EXCLUDED_TAGS.has(
                element.tagName
            )
        ) {

            return true;
        }


        /*
         * The transfer widget marks its own form translate="no".
         * When HAVKAR asks to translate that form, keep Sorani and
         * Kurmanji independent of the partner's English copy.
         */
        if (
            element.closest &&
            element.closest(
                "#welcomepickups[data-havkar-translate-widget='true']"
            )
        ) {

            return false;
        }


        if (
            element.matches &&
            element.matches(
                IGNORE_SELECTOR
            )
        ) {

            return true;
        }


        if (
            element.closest &&
            element.closest(
                IGNORE_SELECTOR
            )
        ) {

            return true;
        }


        return false;
    }


    function isIgnoredTextNode(
        node
    ) {

        if (
            !node ||
            node.nodeType !==
                Node.TEXT_NODE
        ) {

            return true;
        }


        const parent =
            node.parentElement;


        if (!parent) {

            return true;
        }


        return isIgnoredElement(
            parent
        );
    }


    /* =====================================================
       ORIGINAL TEXT STORAGE
    ===================================================== */

    function rememberOriginalText(
        node
    ) {

        if (
            !originalTextMap.has(
                node
            )
        ) {

            originalTextMap.set(
                node,
                node.nodeValue
            );
        }


        return originalTextMap.get(
            node
        );
    }


    function rememberOriginalAttribute(
        element,
        attribute
    ) {

        let attributes =
            originalAttributeMap.get(
                element
            );


        if (!attributes) {

            attributes = {};

            originalAttributeMap.set(
                element,
                attributes
            );
        }


        if (
            !Object.prototype
                .hasOwnProperty
                .call(
                    attributes,
                    attribute
                )
        ) {

            attributes[
                attribute
            ] =
                element.getAttribute(
                    attribute
                );
        }


        return attributes[
            attribute
        ];
    }


    /* =====================================================
       COLLECT TEXT
    ===================================================== */

    function collectTextNodes(
        root = document.body
    ) {

        const results = [];


        if (!root) {

            return results;
        }


        const walker =
            document.createTreeWalker(

                root,

                NodeFilter.SHOW_TEXT,

                {

                    acceptNode(
                        node
                    ) {

                        if (
                            isIgnoredTextNode(
                                node
                            )
                        ) {

                            return (
                                NodeFilter
                                    .FILTER_REJECT
                            );
                        }


                        const original =
                            rememberOriginalText(
                                node
                            );


                        if (
                            !shouldTranslateText(
                                original
                            )
                        ) {

                            return (
                                NodeFilter
                                    .FILTER_REJECT
                            );
                        }


                        return (
                            NodeFilter
                                .FILTER_ACCEPT
                        );
                    }
                }
            );


        let node;


        while (
            (
                node =
                    walker.nextNode()
            )
        ) {

            results.push(
                node
            );
        }


        return results;
    }


    /* =====================================================
       COLLECT ATTRIBUTES
    ===================================================== */

    function collectAttributes(
        root = document.body
    ) {

        const results = [];


        if (!root) {

            return results;
        }


        const elements = [];


        if (
            root.nodeType === 1 &&
            !isIgnoredElement(
                root
            )
        ) {

            elements.push(
                root
            );
        }


        if (
            root.querySelectorAll
        ) {

            root
                .querySelectorAll(
                    "*"
                )
                .forEach(
                    element => {

                        if (
                            !isIgnoredElement(
                                element
                            )
                        ) {

                            elements.push(
                                element
                            );
                        }
                    }
                );
        }


        elements.forEach(
            element => {

                TRANSLATABLE_ATTRIBUTES
                    .forEach(
                        attribute => {

                            if (
                                !element
                                    .hasAttribute(
                                        attribute
                                    )
                            ) {

                                return;
                            }


                            const original =
                                rememberOriginalAttribute(
                                    element,
                                    attribute
                                );


                            if (
                                !shouldTranslateText(
                                    original
                                )
                            ) {

                                return;
                            }


                            results.push({
                                element,
                                attribute,
                                original
                            });
                        }
                    );
            }
        );


        return results;
    }


    /* =====================================================
       CACHE
    ===================================================== */

    function cacheKey(
        text,
        targetLanguage
    ) {

        return (
            `${targetLanguage}::${text}`
        );
    }


    function getCached(
        text,
        targetLanguage
    ) {

        return sessionCache.get(
            cacheKey(
                text,
                targetLanguage
            )
        );
    }


    function setCached(
        text,
        targetLanguage,
        translation
    ) {

        sessionCache.set(

            cacheKey(
                text,
                targetLanguage
            ),

            translation
        );
    }


    /*
     * Homepage labels for Italian and German are fixed here.
     * The live page stayed in English when the translation
     * request had not returned, and "Services" was being
     * translated as "Fibre". These strings are applied
     * before that request and are not sent to it.
     */
    const HOMEPAGE_GLOSSARY = Object.freeze({
        it: Object.freeze({
            "Connect • Trade • Work • Help": "Connetti • Scambia • Lavora • Aiuta",
            "Buy & Sell": "Compra e vendi",
            "Jobs": "Lavori",
            "Services": "Servizi",
            "Wallet": "Portafoglio",
            "Tickets": "Biglietti",
            "Accommodation": "Alloggi",
            "Ads": "Annunci",
            "Delivery": "Consegne",
            "Events": "Eventi",
            "Chat": "Chat",
            "Languages": "Lingue",
            "Reviews": "Recensioni",
            "Doctors & Pharmacies": "Medici e farmacie",
            "Support": "Supporto",
            "HAVKAR AI": "HAVKAR AI",
            "About HAVKAR": "Informazioni su HAVKAR",
            "Create New Account": "Crea un nuovo account",
            "Already have an account?": "Hai già un account?",
            "Log In": "Accedi",
            "Safe • Secure • Trusted": "Sicuro • Protetto • Affidabile"
        }),
        de: Object.freeze({
            "Connect • Trade • Work • Help": "Verbinden • Handeln • Arbeiten • Helfen",
            "Buy & Sell": "Kaufen & Verkaufen",
            "Jobs": "Jobs",
            "Services": "Dienste",
            "Wallet": "Geldbörse",
            "Tickets": "Tickets",
            "Accommodation": "Unterkunft",
            "Ads": "Anzeigen",
            "Delivery": "Lieferung",
            "Events": "Veranstaltungen",
            "Chat": "Chat",
            "Languages": "Sprachen",
            "Reviews": "Bewertungen",
            "Doctors & Pharmacies": "Ärzte & Apotheken",
            "Support": "Support",
            "HAVKAR AI": "HAVKAR AI",
            "About HAVKAR": "Über HAVKAR",
            "Create New Account": "Neues Konto erstellen",
            "Already have an account?": "Schon ein Konto?",
            "Log In": "Anmelden",
            "Safe • Secure • Trusted": "Sicher • Geschützt • Vertrauenswürdig"
        }),
        fa: Object.freeze({
            "Signed in": "وارد شده‌اید",
            "Connect • Trade • Work • Help": "ارتباط • تجارت • کار • کمک",
            "Buy & Sell": "خرید و فروش",
            "Jobs": "مشاغل",
            "Services": "خدمات",
            "Wallet": "کیف پول",
            "Tickets": "بلیط",
            "Accommodation": "اقامت",
            "Ads": "آگهی‌ها",
            "Delivery": "ارسال",
            "Events": "رویدادها",
            "Chat": "گفتگو",
            "Languages": "زبان‌ها",
            "Reviews": "نظرات",
            "Doctors & Pharmacies": "پزشکان و داروخانه‌ها",
            "Support": "پشتیبانی",
            "HAVKAR AI": "HAVKAR AI",
            "About HAVKAR": "درباره HAVKAR",
            "Create New Account": "ایجاد حساب جدید",
            "Already have an account?": "حساب دارید؟",
            "Log In": "ورود",
            "Safe • Secure • Trusted": "ایمن • مطمئن • قابل اعتماد"
        }),
        ar: Object.freeze({
            "Connect • Trade • Work • Help": "تواصل • تجارة • عمل • مساعدة",
            "Buy & Sell": "بيع وشراء",
            "Jobs": "وظائف",
            "Services": "خدمات",
            "Wallet": "المحفظة",
            "Tickets": "التذاكر",
            "Accommodation": "الإقامة",
            "Ads": "الإعلانات",
            "Delivery": "التوصيل",
            "Events": "الفعاليات",
            "Chat": "الدردشة",
            "Languages": "اللغات",
            "Reviews": "المراجعات",
            "Doctors & Pharmacies": "الأطباء والصيدليات",
            "Support": "الدعم",
            "HAVKAR AI": "HAVKAR AI",
            "About HAVKAR": "حول HAVKAR",
            "Create New Account": "إنشاء حساب جديد",
            "Already have an account?": "هل لديك حساب؟",
            "Log In": "تسجيل الدخول",
            "Safe • Secure • Trusted": "آمن • محمي • موثوق"
        }),
        ckb: Object.freeze({
            "Connect • Trade • Work • Help": "پەیوەندی • بازرگانی • کار • یارمەتی",
            "Buy & Sell": "کڕین و فرۆشتن",
            "Jobs": "کارەکان",
            "Services": "خزمەتگوزارییەکان",
            "Wallet": "جزدان",
            "Tickets": "بلیت",
            "Accommodation": "نیشتەجێبوون",
            "Ads": "ڕیکلامەکان",
            "Delivery": "گەیاندن",
            "Events": "بۆنەکان",
            "Chat": "گفتوگۆ",
            "Languages": "زمانەکان",
            "Reviews": "پێداچوونەوەکان",
            "Doctors & Pharmacies": "پزیشکان و دەرمانخانەکان",
            "Support": "پشتگیری",
            "HAVKAR AI": "HAVKAR AI",
            "About HAVKAR": "دەربارەی HAVKAR",
            "Create New Account": "دروستکردنی هەژماری نوێ",
            "Already have an account?": "هەژمارت هەیە؟",
            "Log In": "چوونەژوورەوە",
            "Safe • Secure • Trusted": "پارێزراو • دڵنیا • متمانەپێکراو"
        }),
        kmr: Object.freeze({
            "Connect • Trade • Work • Help": "Girêdan • Bazirganî • Kar • Alîkarî",
            "Buy & Sell": "Kirîn û Firotin",
            "Jobs": "Kar",
            "Services": "Xizmet",
            "Wallet": "Cûzdan",
            "Tickets": "Bilêt",
            "Accommodation": "Cîwar",
            "Ads": "Reklam",
            "Delivery": "Radestkirin",
            "Events": "Bûyer",
            "Chat": "Chat",
            "Languages": "Ziman",
            "Reviews": "Nirxandin",
            "Doctors & Pharmacies": "Bijîşk û dermanxane",
            "Support": "Piştgirî",
            "HAVKAR AI": "HAVKAR AI",
            "About HAVKAR": "Der barê HAVKAR",
            "Create New Account": "Hesabekî nû çêke",
            "Already have an account?": "Hesabê te heye?",
            "Log In": "Têkeve",
            "Safe • Secure • Trusted": "Ewle • Parastî • Pêbawer"
        }),
        sv: Object.freeze({
            "Connect • Trade • Work • Help": "Anslut • Handla • Arbeta • Hjälp",
            "Buy & Sell": "Köp & sälj",
            "Jobs": "Jobb",
            "Services": "Tjänster",
            "Wallet": "Plånbok",
            "Tickets": "Biljetter",
            "Accommodation": "Boende",
            "Ads": "Annonser",
            "Delivery": "Leverans",
            "Events": "Evenemang",
            "Chat": "Chatt",
            "Languages": "Språk",
            "Reviews": "Recensioner",
            "Doctors & Pharmacies": "Läkare & apotek",
            "Support": "Support",
            "HAVKAR AI": "HAVKAR AI",
            "About HAVKAR": "Om HAVKAR",
            "Create New Account": "Skapa nytt konto",
            "Already have an account?": "Har du redan ett konto?",
            "Log In": "Logga in",
            "Safe • Secure • Trusted": "Säker • Trygg • Pålitlig"
        })
    });


    const MARKETPLACE_GLOSSARY = Object.freeze({
        fa: Object.freeze({
            "Buy & Sell": "خرید و فروش",
            "Search products, services...": "جستجوی کالا و خدمات...",
            "All countries": "همه کشورها",
            "All cities": "همه شهرها",
            "Min price": "حداقل قیمت",
            "Max price": "حداکثر قیمت",
            "Latest listings": "تازه‌ترین آگهی‌ها",
            "Search results": "نتایج جستجو",
            "Saved listings": "آگهی‌های ذخیره‌شده",
            "Home": "خانه",
            "Search": "جستجو",
            "Saved": "ذخیره‌شده",
            "Messages": "پیام‌ها",
            "Profile": "پروفایل",
            "Loading...": "در حال بارگذاری...",
            "All": "همه",
            "Electronics": "الکترونیک",
            "Mobile Phones": "موبایل",
            "Phones & Tablets": "تلفن و تبلت",
            "Computers": "رایانه",
            "Furniture": "مبلمان",
            "Clothing": "پوشاک",
            "Beauty & Personal Care": "زیبایی و مراقبت شخصی",
            "Fees & marketplace rules": "کارمزد و قوانین بازار",
            "Filters & categories": "فیلترها و دسته‌بندی‌ها",
            "Could not load listings": "بارگذاری آگهی‌ها ممکن نشد",
            "HAVKAR could not load the listings.": "هاوکار نتوانست آگهی‌ها را بارگذاری کند.",
            "Try again": "تلاش دوباره",
            "No listings found": "آگهی‌ای پیدا نشد",
            "There are no listings matching your search or category.": "آگهی‌ای مطابق جستجو یا دسته شما نیست.",
            "Load more listings": "آگهی‌های بیشتر",
            "Post a new ad": "ثبت آگهی جدید",
            "Go back": "بازگشت",
            "Notifications": "اعلان‌ها",
            "Clear search": "پاک کردن جستجو",
            "Find listings across Buy & Sell, Services, Jobs, Business Ads, and Events. Results come from live HAVKAR data only.": "جستجو در خریدوفروش، خدمات، کار، تبلیغات و رویدادها. نتایج فقط از داده زنده هاوکار هستند.",
            "Open full module": "باز کردن بخش کامل",
            "Business Ads": "تبلیغات کسب‌وکار",
            "Services": "خدمات",
            "Jobs": "کار",
            "Events": "رویدادها",
            "Enter a search query.": "یک عبارت جستجو وارد کنید.",
            "This page never invents results. Empty means nothing matched in the loaded live data.": "این صفحه نتیجه ساختگی نشان نمی‌دهد. خالی بودن یعنی در داده زنده موردی پیدا نشد.",
            "Filter by country": "فیلتر بر اساس کشور",
            "Filter by city": "فیلتر بر اساس شهر",
            "Minimum price": "حداقل قیمت",
            "Maximum price": "حداکثر قیمت",
            "Listing categories": "دسته‌بندی آگهی‌ها",
            "Buy and Sell navigation": "ناوبری خرید و فروش",
            "Signed in": "وارد شده‌اید",
            "Country": "کشور",
            "City": "شهر",
            "Publishing a listing is free. At checkout the buyer fee is 2% and the seller fee is 3%": "ثبت آگهی رایگان است. هنگام پرداخت، کارمزد خریدار ۲٪ و کارمزد فروشنده ۳٪ است",
            "(verified by havkar-marketplace.js / listing checkout). Taxes, shipping and processor fees are separate when applicable.": "(تأییدشده در havkar-marketplace.js / تسویه آگهی). مالیات، ارسال و کارمزد پردازشگر جداگانه است.",
            "Buy & Sell stays distinct from paid Ads.": "خرید و فروش از تبلیغات پولی جداست.",
            "Help for this section": "راهنمای این بخش",
            "Listing": "آگهی",
            "Listing unavailable": "آگهی در دسترس نیست",
            "This listing could not be loaded.": "بارگذاری این آگهی ممکن نشد.",
            "Try again": "تلاش دوباره",
            "Back to Buy & Sell": "بازگشت به خرید و فروش",
            "Message Seller": "پیام به فروشنده",
            "Save": "ذخیره",
            "Share": "اشتراک‌گذاری",
            "Report": "گزارش",
            "Settings": "تنظیمات",
            "Loading listing...": "در حال بارگذاری آگهی...",
            "Description": "توضیحات",
            "Your listing": "آگهی شما",
            "Edit": "ویرایش",
            "Delete": "حذف",
            "BUY NOW": "خرید الآن",
            "Mute": "بی‌صدا",
            "Unmute": "با صدا",
            "Pause": "توقف",
            "Pause listing": "توقف آگهی",
            "Publish again": "انتشار مجدد",
            "Listing paused. It is hidden from public Buy & Sell.": "آگهی متوقف شد و از خریدوفروش عمومی مخفی است.",
            "Listing published again.": "آگهی دوباره منتشر شد.",
            "This listing is paused (draft). It is not shown publicly until you publish again.": "این آگهی متوقف است (پیش‌نویس) و تا انتشار مجدد عمومی نیست.",
            "This listing is live. Pause hides it from Buy & Sell without deleting it.": "این آگهی فعال است. توقف آن را بدون حذف از خریدوفروش مخفی می‌کند.",
            "Play": "پخش",
            "Open": "باز کردن",
            "Close": "بستن",
            "Video": "ویدئو",
            "Report this listing?": "گزارش این آگهی؟",
            "Submit report": "ارسال گزارش",
            "Cancel": "لغو",
        }),
        ar: Object.freeze({
            "Buy & Sell": "بيع وشراء",
            "Search products, services...": "ابحث عن منتجات وخدمات...",
            "All countries": "كل البلدان",
            "All cities": "كل المدن",
            "Min price": "أقل سعر",
            "Max price": "أعلى سعر",
            "Latest listings": "أحدث الإعلانات",
            "Search results": "نتائج البحث",
            "Saved listings": "الإعلانات المحفوظة",
            "Home": "الرئيسية",
            "Search": "بحث",
            "Saved": "المحفوظ",
            "Messages": "الرسائل",
            "Profile": "الملف",
            "Loading...": "جارٍ التحميل...",
            "All": "الكل"
        }),
        ckb: Object.freeze({
            "Buy & Sell": "کڕین و فرۆشتن",
            "Search products, services...": "گەڕان بۆ کاڵا و خزمەتگوزاری...",
            "All countries": "هەموو وڵاتەکان",
            "All cities": "هەموو شارەکان",
            "Min price": "کەمترین نرخ",
            "Max price": "زۆرترین نرخ",
            "Latest listings": "نوێترین ئاگاهییەکان",
            "Search results": "ئەنجامی گەڕان",
            "Saved listings": "ئاگاهییە پاشەکەوتکراوەکان",
            "Home": "ماڵەوە",
            "Search": "گەڕان",
            "Saved": "پاشەکەوت",
            "Messages": "نامەکان",
            "Profile": "پرۆفایل",
            "Loading...": "بارکردن...",
            "All": "هەموو"
        }),
        kmr: Object.freeze({
            "Buy & Sell": "Kirîn û firotin",
            "Search products, services...": "Li berhem û xizmetan bigere...",
            "All countries": "Hemû welat",
            "All cities": "Hemû bajar",
            "Min price": "Biha herî kêm",
            "Max price": "Biha herî zêde",
            "Latest listings": "Ragihandinên nû",
            "Search results": "Encama lêgerînê",
            "Saved listings": "Ragihandinên tomarkirî",
            "Home": "Mal",
            "Search": "Lêgerîn",
            "Saved": "Tomarkirî",
            "Messages": "Peyam",
            "Profile": "Profîl",
            "Loading...": "Tê barkirin...",
            "All": "Hemû"
        }),
        it: Object.freeze({
            "Buy & Sell": "Compra e vendi",
            "Search products, services...": "Cerca prodotti, servizi...",
            "All countries": "Tutti i paesi",
            "All cities": "Tutte le città",
            "Min price": "Prezzo min",
            "Max price": "Prezzo max",
            "Latest listings": "Annunci recenti",
            "Search results": "Risultati di ricerca",
            "Saved listings": "Annunci salvati",
            "Home": "Home",
            "Search": "Cerca",
            "Saved": "Salvati",
            "Messages": "Messaggi",
            "Profile": "Profilo",
            "Loading...": "Caricamento...",
            "All": "Tutti",
            "Services": "Servizi",
            "Jobs": "Lavori",
            "Events": "Eventi",
            "Business Ads": "Annunci aziendali",
            "Ads": "Annunci",
            "Open full module": "Apri il modulo completo",
            "Find listings across Buy & Sell, Services, Jobs, Business Ads, and Events. Results come from live HAVKAR data only.":
                "Cerca annunci in Compra e vendi, Servizi, Lavori, Annunci aziendali ed Eventi. I risultati arrivano solo da dati live HAVKAR.",
            "Enter a search query.": "Inserisci una ricerca.",
            "This page never invents results. Empty means nothing matched in the loaded live data.":
                "Questa pagina non inventa risultati. Vuoto significa che nei dati live caricati non c’è corrispondenza.",
            "No listings found": "Nessun annuncio trovato",
            "There are no listings matching your search or category.":
                "Non ci sono annunci corrispondenti alla ricerca o alla categoria.",
            "Could not load listings": "Impossibile caricare gli annunci",
            "Search in": "Cerca in",
            "Delivery": "Consegne",
            "Clear search": "Cancella ricerca",
            "Try again": "Riprova",
            "Delete": "Elimina",
            "Edit": "Modifica",
            "Save": "Salva",
            "Share": "Condividi",
            "Your listing": "Il tuo annuncio",
            "Your Advertisement": "Il tuo annuncio",
            "Delete your listing": "Elimina il tuo annuncio",
            "Delete this advertisement?": "Eliminare questo annuncio?",
            "All currencies": "Tutte le valute",
            "Filter by listing currency": "Filtra per valuta dell’annuncio",
            "Currency for min/max price": "Valuta per prezzo min/max",
            "XLM payment rail": "Binario di pagamento XLM",
            "133 presentment currencies": "133 valute di presentment",
            "Change photo": "Cambia foto",
            "My listings": "I miei annunci",
            "My advertisements": "I miei annunci pubblicitari",
            "View": "Vedi",
            "Post a new ad": "Pubblica un annuncio"
        }),
        sv: Object.freeze({
            "Buy & Sell": "Köp & sälj",
            "Search products, services...": "Sök produkter, tjänster...",
            "All countries": "Alla länder",
            "All cities": "Alla städer",
            "Min price": "Lägsta pris",
            "Max price": "Högsta pris",
            "Latest listings": "Senaste annonser",
            "Search results": "Sökresultat",
            "Saved listings": "Sparade annonser",
            "Home": "Hem",
            "Search": "Sök",
            "Saved": "Sparat",
            "Messages": "Meddelanden",
            "Profile": "Profil",
            "Loading...": "Laddar...",
            "All": "Alla"
        })
    });


    const MESSAGING_GLOSSARY = Object.freeze({
        it: Object.freeze({
            "Auto Translate": "Traduzione automatica",
            "Auto Translate: Off": "Traduzione automatica: Off",
            "Auto Translate: On": "Traduzione automatica: On",
            "Block user": "Blocca utente",
            "No notifications": "Nessuna notifica"
        }),
        de: Object.freeze({
            "Auto Translate": "Automatische Übersetzung",
            "Auto Translate: Off": "Automatische Übersetzung: Aus",
            "Auto Translate: On": "Automatische Übersetzung: An",
            "Block user": "Benutzer blockieren",
            "No notifications": "Keine Benachrichtigungen"
        }),
        fa: Object.freeze({
            "Auto Translate": "ترجمه خودکار",
            "Auto Translate: Off": "ترجمه خودکار: خاموش",
            "Auto Translate: On": "ترجمه خودکار: روشن",
            "Block user": "مسدود کردن کاربر",
            "No notifications": "اعلانی نیست"
        }),
        ar: Object.freeze({
            "Auto Translate": "ترجمة تلقائية",
            "Auto Translate: Off": "ترجمة تلقائية: إيقاف",
            "Auto Translate: On": "ترجمة تلقائية: تشغيل",
            "Block user": "حظر المستخدم",
            "No notifications": "لا إشعارات"
        }),
        ckb: Object.freeze({
            "Auto Translate": "وەرگێڕانی خۆکار",
            "Auto Translate: Off": "وەرگێڕانی خۆکار: ناکارا",
            "Auto Translate: On": "وەرگێڕانی خۆکار: کارا",
            "Block user": "بلۆککردنی بەکارهێنەر",
            "No notifications": "ئاگادارکردنەوە نییە"
        }),
        kmr: Object.freeze({
            "Auto Translate": "Wergera otomatîk",
            "Auto Translate: Off": "Wergera otomatîk: Girtî",
            "Auto Translate: On": "Wergera otomatîk: Vekirî",
            "Block user": "Bikarhênerê asteng bike",
            "No notifications": "Agahdarî tune"
        }),
        sv: Object.freeze({
            "Auto Translate": "Automatisk översättning",
            "Auto Translate: Off": "Automatisk översättning: Av",
            "Auto Translate: On": "Automatisk översättning: På",
            "Block user": "Blockera användare",
            "No notifications": "Inga aviseringar"
        })
    });


    const ui21PackCache = {};

    function ui21Pack(language) {
        const cacheKey = String(language || "");
        if (ui21PackCache[cacheKey]) {
            return ui21PackCache[cacheKey];
        }
        try {
            if (
                typeof globalThis !== "undefined" &&
                globalThis.HAVKAR_UI_I18N21 &&
                typeof globalThis.HAVKAR_UI_I18N21.pack === "function"
            ) {
                const packed =
                    globalThis.HAVKAR_UI_I18N21.pack(language) || {};
                const cleaned = {};
                Object.keys(packed).forEach(function (k) {
                    if (String(k).indexOf("health.") !== 0) {
                        cleaned[k] = packed[k];
                    }
                });
                if (Object.keys(cleaned).length) {
                    ui21PackCache[cacheKey] = cleaned;
                }
                return cleaned;
            }
        } catch (_error) {
            /* ignore */
        }
        return {};
    }


    /*
     * Live UI translation via /api/translate is OPT-IN.
     * Default OFF so page loads never auto-spend Google Translation quota.
     * User content translation uses havkar-smart-translate.js (explicit tap).
     */
    function isUiLiveTranslateEnabled() {
        try {
            return (
                String(
                    localStorage.getItem(
                        UI_LIVE_TRANSLATE_KEY
                    ) || ""
                ).trim() === "1"
            );
        } catch (_error) {
            return false;
        }
    }


    function setUiLiveTranslateEnabled(
        enabled
    ) {
        try {
            localStorage.setItem(
                UI_LIVE_TRANSLATE_KEY,
                enabled ? "1" : "0"
            );
        } catch (_error) {
            /* ignore */
        }
    }


    function getKeyMap() {
        try {
            if (
                typeof globalThis !== "undefined" &&
                globalThis.HAVKAR_I18N_KEY_MAP
            ) {
                return globalThis.HAVKAR_I18N_KEY_MAP;
            }
        } catch (_error) {
            /* ignore */
        }
        return null;
    }


    function resolveEnglishPhrase(
        key
    ) {
        const map = getKeyMap();
        if (
            map &&
            typeof map.resolveEnglish === "function"
        ) {
            return map.resolveEnglish(key);
        }
        return String(key || "");
    }


    function isUnacceptableTranslation(
        english,
        translated
    ) {
        const map = getKeyMap();
        const value = String(
            translated || ""
        ).trim();
        if (!value) {
            return true;
        }
        if (
            map &&
            typeof map.looksLikeRawKey === "function" &&
            map.looksLikeRawKey(value)
        ) {
            return true;
        }
        if (
            map &&
            typeof map.looksStuck === "function" &&
            map.looksStuck(english, value)
        ) {
            return true;
        }
        return false;
    }


    function lookupPackPhrase(
        pack,
        english
    ) {
        if (
            !pack ||
            !english
        ) {
            return "";
        }
        if (
            Object.prototype.hasOwnProperty.call(
                pack,
                english
            ) &&
            typeof pack[english] === "string" &&
            pack[english].trim() &&
            !isUnacceptableTranslation(
                english,
                pack[english]
            )
        ) {
            return pack[english].trim();
        }
        return "";
    }


    function phrase(
        key,
        language
    ) {
        const rawKey =
            String(
                key || ""
            );

        const lang =
            language ||
            getLanguage();

        if (
            rawKey.indexOf("health.") === 0 &&
            typeof globalThis !== "undefined" &&
            globalThis.HAVKAR_HEALTH_I18N &&
            typeof globalThis.HAVKAR_HEALTH_I18N.t === "function"
        ) {
            const healthText =
                globalThis.HAVKAR_HEALTH_I18N.t(
                    rawKey
                );
            if (
                healthText &&
                healthText !== rawKey
            ) {
                return healthText;
            }
        }

        const english =
            resolveEnglishPhrase(
                rawKey
            );

        if (
            !rawKey
        ) {
            return "";
        }

        if (
            lang === "en"
        ) {
            /*
             * Never show camelCase keys in English UI either.
             */
            return english || rawKey;
        }

        const pack =
            Object.assign(
                {},
                homepageGlossary(
                    lang
                ) || {},
                marketplaceGlossary(
                    lang
                ) || {},
                messagingGlossary(
                    lang
                ) || {}
            );

        /*
         * Prefer English-phrase pack entries over camelCase key
         * entries (those were often machine-translated as opaque tokens).
         */
        const fromEnglish =
            lookupPackPhrase(
                pack,
                english
            );
        if (
            fromEnglish
        ) {
            return fromEnglish;
        }

        /*
         * Only consult pack[rawKey] when it is already an English phrase
         * key (no camelCase alias). Alias keys often held MT garbage.
         */
        if (
            english === rawKey
        ) {
            const fromKey =
                lookupPackPhrase(
                    pack,
                    rawKey
                );
            if (
                fromKey &&
                fromKey !== rawKey
            ) {
                return fromKey;
            }
        }

        /*
         * Fallback: English phrase, never a raw camelCase / opaque key.
         */
        return english || rawKey;
    }


    function applyDataI18nAttributes(
        root = document.body
    ) {
        if (
            !root ||
            typeof document === "undefined"
        ) {
            return;
        }

        const language =
            getLanguage();

        if (
            language === "en"
        ) {
            return;
        }

        const nodes =
            root.querySelectorAll(
                "[data-i18n], [data-i18n-placeholder], [data-i18n-aria]"
            );

        nodes.forEach(
            (el) => {
                if (
                    el.id === "inboxSectionTitle" ||
                    el.hasAttribute(
                        "data-i18n-ignore"
                    ) ||
                    el.getAttribute(
                        "translate"
                    ) === "no" ||
                    (
                        el.classList &&
                        el.classList.contains(
                            "notranslate"
                        )
                    )
                ) {
                    return;
                }

                const textKey =
                    el.getAttribute(
                        "data-i18n"
                    );

                if (
                    textKey &&
                    String(textKey).indexOf("health.") === 0
                ) {
                    const healthTranslated =
                        phrase(
                            textKey,
                            language
                        );
                    if (
                        healthTranslated &&
                        healthTranslated !== textKey &&
                        el.children.length === 0
                    ) {
                        el.textContent =
                            healthTranslated;
                    }
                } else if (
                    textKey
                ) {
                    const keyVariants = [
                        textKey,
                        textKey.replace(
                            /&amp;/g,
                            "&"
                        ),
                        textKey.replace(
                            /&/g,
                            "&amp;"
                        )
                    ];

                    let translated = "";
                    for (
                        let i = 0;
                        i < keyVariants.length;
                        i += 1
                    ) {
                        const candidate =
                            phrase(
                                keyVariants[i],
                                language
                            );
                        if (
                            candidate &&
                            candidate !== keyVariants[i]
                        ) {
                            translated =
                                candidate;
                            break;
                        }
                    }

                    if (
                        translated
                    ) {
                        /*
                         * Only replace when the element is a simple
                         * text carrier (no nested interactive markup).
                         */
                        if (
                            el.children.length === 0
                        ) {
                            el.textContent =
                                translated;
                        } else if (
                            el.children.length === 1 &&
                            el.children[0].tagName === "I"
                        ) {
                            const icon =
                                el.children[0];
                            el.textContent = "";
                            el.appendChild(
                                icon
                            );
                            el.append(
                                " " + translated
                            );
                        }
                    }
                }

                const placeholderKey =
                    el.getAttribute(
                        "data-i18n-placeholder"
                    );

                if (
                    placeholderKey
                ) {
                    const translated =
                        phrase(
                            placeholderKey,
                            language
                        );

                    if (
                        translated &&
                        translated !== placeholderKey
                    ) {
                        el.setAttribute(
                            "placeholder",
                            translated
                        );
                    }
                }

                const ariaKey =
                    el.getAttribute(
                        "data-i18n-aria"
                    );

                if (
                    ariaKey
                ) {
                    const translated =
                        phrase(
                            ariaKey,
                            language
                        );

                    if (
                        translated &&
                        translated !== ariaKey
                    ) {
                        el.setAttribute(
                            "aria-label",
                            translated
                        );
                    }
                }
            }
        );
    }

    function homepageGlossary(
        language
    ) {
        const base = HOMEPAGE_GLOSSARY[language] || {};
        const pack21 = ui21Pack(language);
        const merged = Object.assign({}, pack21, base);
        return Object.keys(merged).length ? merged : null;
    }


    function marketplaceGlossary(
        language
    ) {
        const base = MARKETPLACE_GLOSSARY[language] || {};
        const pack21 = ui21Pack(language);
        const merged = Object.assign({}, pack21, base);
        return Object.keys(merged).length ? merged : null;
    }


    function messagingGlossary(
        language
    ) {
        const base = MESSAGING_GLOSSARY[language] || {};
        const pack21 = ui21Pack(language);
        const merged = Object.assign({}, pack21, base);
        return Object.keys(merged).length ? merged : null;
    }

    const mergedUiGlossaryCache = {};

    function mergedUiGlossary(
        targetLanguage
    ) {
        const cacheKey = String(targetLanguage || "");
        if (mergedUiGlossaryCache[cacheKey]) {
            return mergedUiGlossaryCache[cacheKey];
        }
        const glossary = Object.assign(
            {},
            homepageGlossary(targetLanguage) || {},
            marketplaceGlossary(targetLanguage) || {},
            messagingGlossary(targetLanguage) || {}
        );
        if (Object.keys(ui21Pack(targetLanguage)).length) {
            mergedUiGlossaryCache[cacheKey] = glossary;
        }
        return glossary;
    }


    function applyHomepageGlossary(
        root
    ) {

        const language =
            getLanguage();

        const pack =
            Object.assign(
                {},
                homepageGlossary(
                    language
                ) || {},
                marketplaceGlossary(
                    language
                ) || {},
                messagingGlossary(
                    language
                ) || {}
            );


        if (
            !Object.keys(
                pack
            ).length ||
            !root ||
            typeof document === "undefined"
        ) {

            return;
        }


        const walker =
            document.createTreeWalker(
                root,
                NodeFilter.SHOW_TEXT,
                {
                    acceptNode: function (node) {

                        return isIgnoredTextNode(node)
                            ? NodeFilter.FILTER_REJECT
                            : NodeFilter.FILTER_ACCEPT;
                    }
                }
            );

        const nodes = [];

        while (walker.nextNode()) {
            nodes.push(walker.currentNode);
        }


        nodes.forEach(function (node) {

            const original =
                rememberOriginalText(node);

            const normalized =
                normalizeText(original);

            if (
                !Object.prototype.hasOwnProperty.call(
                    pack,
                    normalized
                )
            ) {

                return;
            }


            const translation =
                pack[normalized];

            setCached(
                normalized,
                getLanguage(),
                translation
            );

            const current =
                node.nodeValue || "";

            const leading =
                current.match(/^\s*/)?.[0] || "";

            const trailing =
                current.match(/\s*$/)?.[0] || "";

            node.nodeValue =
                leading +
                translation +
                trailing;
        });


        root
            .querySelectorAll(
                "[placeholder], [aria-label]"
            )
            .forEach(
                function (element) {

                    [
                        "placeholder",
                        "aria-label"
                    ]
                        .forEach(
                            function (attributeName) {

                                if (
                                    !element.hasAttribute(
                                        attributeName
                                    )
                                ) {

                                    return;
                                }


                                const value =
                                    normalizeText(
                                        element.getAttribute(
                                            attributeName
                                        )
                                    );

                                if (
                                    !Object.prototype.hasOwnProperty.call(
                                        pack,
                                        value
                                    )
                                ) {

                                    return;
                                }


                                element.setAttribute(
                                    attributeName,
                                    pack[value]
                                );
                            }
                        );
                }
            );
    }


    /* =====================================================
       TRANSLATION API
    ===================================================== */

    async function requestTranslations(
        texts,
        targetLanguage
    ) {

        if (
            !texts.length
        ) {

            return [];
        }


        if (
            !isSupportedLanguage(
                targetLanguage
            )
        ) {

            throw new Error(
                `Unsupported HAVKAR language: ${targetLanguage}`
            );
        }


        const response =
            await fetch(
                API_URL,
                {

                    method:
                        "POST",

                    headers: {

                        "Content-Type":
                            "application/json"
                    },

                    body:
                        JSON.stringify({
                            texts,
                            sourceLanguage:
                                "en",
                            targetLanguage
                        })
                }
            );


        const data =
            await response
                .json()
                .catch(
                    () => ({})
                );


        if (
            !response.ok ||
            !data.ok ||
            !Array.isArray(
                data.translations
            )
        ) {

            throw new Error(
                data.error ||
                "HAVKAR translation failed."
            );
        }


        if (
            data.translations.length !==
            texts.length
        ) {

            throw new Error(
                "Incomplete translation response."
            );
        }


        return (
            data.translations.map(
                item => {

                    if (
                        item &&
                        typeof (
                            item.translatedText
                        ) === "string"
                    ) {

                        return (
                            item.translatedText
                        );
                    }


                    return "";
                }
            )
        );
    }


    /* =====================================================
       TRANSLATE UNIQUE STRINGS
    ===================================================== */

    async function translateUniqueTexts(
        texts,
        targetLanguage
    ) {

        const uniqueTexts =
            [
                ...new Set(

                    texts
                        .map(
                            normalizeText
                        )
                        .filter(
                            Boolean
                        )
                )
            ];


        const resultMap =
            new Map();


        const missing = [];


        const glossary =
            mergedUiGlossary(
                targetLanguage
            );

        uniqueTexts.forEach(
            text => {

                const uiDictionary =
                    typeof window !== "undefined" &&
                    window.HAVKAR_UI_DICTIONARY &&
                    window.HAVKAR_UI_DICTIONARY[targetLanguage]
                        ? window.HAVKAR_UI_DICTIONARY[targetLanguage]
                        : null;

                if (
                    Object.prototype.hasOwnProperty.call(
                        glossary,
                        text
                    )
                ) {

                    const translation =
                        glossary[text];

                    resultMap.set(
                        text,
                        translation
                    );

                    setCached(
                        text,
                        targetLanguage,
                        translation
                    );

                    return;
                }

                if (
                    uiDictionary &&
                    Object.prototype.hasOwnProperty.call(
                        uiDictionary,
                        text
                    ) &&
                    typeof uiDictionary[text] === "string" &&
                    uiDictionary[text].trim()
                ) {
                    const translation = uiDictionary[text];
                    resultMap.set(text, translation);
                    setCached(text, targetLanguage, translation);
                    return;
                }


                const cached =
                    getCached(
                        text,
                        targetLanguage
                    );


                if (
                    typeof cached ===
                        "string"
                ) {

                    resultMap.set(
                        text,
                        cached
                    );

                } else {

                    missing.push(
                        text
                    );
                }
            }
        );


        /*
         * Offline-only by default: leave missing
         * strings in English. Live API batches run
         * only when havkar_ui_live_translate=1.
         */
        if (
            !missing.length ||
            !isUiLiveTranslateEnabled()
        ) {
            return resultMap;
        }


        /*
         * Translation endpoint supports
         * batches. Keep them moderate.
         */
        const BATCH_SIZE = 50;


        for (
            let start = 0;

            start <
            missing.length;

            start +=
                BATCH_SIZE
        ) {

            const batch =
                missing.slice(
                    start,
                    start +
                    BATCH_SIZE
                );


            const translations =
                await requestTranslations(
                    batch,
                    targetLanguage
                );


            batch.forEach(
                (
                    text,
                    index
                ) => {

                    const translated =
                        translations[
                            index
                        ] ||
                        text;


                    resultMap.set(
                        text,
                        translated
                    );


                    setCached(
                        text,
                        targetLanguage,
                        translated
                    );
                }
            );
        }


        return resultMap;
    }


    /* =====================================================
       RESTORE ENGLISH
    ===================================================== */

    function restoreEnglish(
        root = document.body
    ) {

        if (!root) {

            return;
        }


        const textNodes =
            collectTextNodes(
                root
            );


        textNodes.forEach(
            node => {

                const original =
                    originalTextMap.get(
                        node
                    );


                if (
                    typeof original ===
                        "string"
                ) {

                    node.nodeValue =
                        original;
                }
            }
        );


        const attributes =
            collectAttributes(
                root
            );


        attributes.forEach(
            item => {

                if (
                    typeof (
                        item.original
                    ) === "string"
                ) {

                    /* Messenger owns these placeholders; the HTML source is
                       Persian, and English restore must not put it back. */
                    if (
                        item.attribute === "placeholder" &&
                        item.element &&
                        item.element.hasAttribute &&
                        (
                            item.element.hasAttribute(
                                "data-hm-i18n-placeholder"
                            ) ||
                            item.element.id === "searchInput" ||
                            item.element.id === "messageInput"
                        )
                    ) {
                        return;
                    }

                    item.element
                        .setAttribute(
                            item.attribute,
                            item.original
                        );
                }
            }
        );
    }


    /* =====================================================
       TRANSLATE ROOT
    ===================================================== */

    async function translateRoot(
        root = document.body
    ) {

        const language =
            getLanguage();


        applyDocumentLanguage(
            language
        );


        if (!root) {

            return;
        }


        if (
            language === "en"
        ) {

            restoreEnglish(
                root
            );

            return;
        }


        applyHomepageGlossary(
            root
        );


        applyDataI18nAttributes(
            root
        );


        const textNodes =
            collectTextNodes(
                root
            );


        const attributes =
            collectAttributes(
                root
            );


        const originals = [];


        textNodes.forEach(
            node => {

                const original =
                    rememberOriginalText(
                        node
                    );


                const normalized =
                    normalizeText(
                        original
                    );


                if (
                    normalized
                ) {

                    originals.push(
                        normalized
                    );
                }
            }
        );


        attributes.forEach(
            item => {

                const normalized =
                    normalizeText(
                        item.original
                    );


                if (
                    normalized
                ) {

                    originals.push(
                        normalized
                    );
                }
            }
        );


        if (
            !originals.length
        ) {

            return;
        }


        const translations =
            await translateUniqueTexts(
                originals,
                language
            );


        textNodes.forEach(
            node => {

                const original =
                    rememberOriginalText(
                        node
                    );


                const normalized =
                    normalizeText(
                        original
                    );


                const translated =
                    translations.get(
                        normalized
                    );


                if (
                    typeof translated ===
                        "string" &&
                    translated
                ) {

                    const leading =
                        original.match(
                            /^\s*/
                        )?.[0] ||
                        "";


                    const trailing =
                        original.match(
                            /\s*$/
                        )?.[0] ||
                        "";


                    node.nodeValue =
                        leading +
                        translated +
                        trailing;
                }
            }
        );


        attributes.forEach(
            item => {

                const normalized =
                    normalizeText(
                        item.original
                    );


                const translated =
                    translations.get(
                        normalized
                    );


                if (
                    typeof translated ===
                        "string" &&
                    translated
                ) {

                    item.element
                        .setAttribute(
                            item.attribute,
                            translated
                        );
                }
            }
        );
    }


    /* =====================================================
       PAGE TRANSLATION
    ===================================================== */

    async function translatePage() {

        if (
            translating
        ) {

            return;
        }


        translating = true;


        try {

            await translateRoot(
                document.body
            );

        } catch (
            error
        ) {

            console.error(
                "[HAVKAR i18n]",
                error
            );

        } finally {

            translating = false;
        }
    }


    /* =====================================================
       DYNAMIC CONTENT
    ===================================================== */

    function scheduleDynamicTranslation() {

        if (
            observerTimer
        ) {

            clearTimeout(
                observerTimer
            );
        }


        observerTimer =
            setTimeout(

                async () => {

                    if (
                        translating
                    ) {

                        return;
                    }


                    await translatePage();
                },

                250
            );
    }


    function startObserver() {

        if (
            observer ||
            !document.body
        ) {

            return;
        }


        observer =
            new MutationObserver(

                mutations => {

                    if (
                        translating
                    ) {

                        return;
                    }


                    let relevant =
                        false;


                    for (
                        const mutation
                        of mutations
                    ) {

                        if (
                            mutation.type ===
                                "childList" &&
                            mutation
                                .addedNodes
                                .length
                        ) {

                            relevant =
                                true;

                            break;
                        }


                        if (
                            mutation.type ===
                                "characterData"
                        ) {

                            relevant =
                                true;

                            break;
                        }
                    }


                    if (
                        relevant
                    ) {

                        scheduleDynamicTranslation();
                    }
                }
            );


        observer.observe(

            document.body,

            {
                childList:
                    true,

                subtree:
                    true,

                characterData:
                    true
            }
        );
    }


    /* =====================================================
       LANGUAGE CHANGE
    ===================================================== */

    async function setLanguage(
        language,
        direction
    ) {

        const requestedLanguage =
            String(
                language || ""
            ).trim();


        const safeLanguage =
            isSupportedLanguage(
                requestedLanguage
            )
                ? requestedLanguage
                : "en";


        const info =
            getLanguageInfo(
                safeLanguage
            );


        /*
         * Direction comes from the
         * central registry.
         *
         * direction remains as a parameter
         * only for compatibility with
         * existing HAVKAR pages.
         */
        const safeDirection =

            info &&
            (
                info.dir === "rtl" ||
                info.dir === "ltr"
            )

                ? info.dir

                : (
                    direction === "rtl" ||
                    direction === "ltr"

                        ? direction

                        : "ltr"
                );


        localStorage.setItem(
            STORAGE_KEY,
            safeLanguage
        );


        localStorage.setItem(
            STORAGE_DIR_KEY,
            safeDirection
        );


        /*
         * Compatibility with existing
         * HAVKAR pages.
         */
        localStorage.setItem(
            "selectedLanguage",
            safeLanguage
        );


        localStorage.setItem(
            "language",
            safeLanguage
        );


        applyDocumentLanguage(
            safeLanguage
        );


        /*
         * Notify map / module i18n listeners before reload
         * so same-document UIs can refresh immediately.
         */
        try {
            document.dispatchEvent(
                new CustomEvent(
                    "havkar:language-changed",
                    {
                        detail: {
                            language: safeLanguage,
                            direction: safeDirection
                        }
                    }
                )
            );
        } catch (_e) {}

        /*
         * Reload is intentional.
         *
         * The original English DOM is loaded
         * again and translated cleanly into
         * the newly selected language.
         */
        window.location.reload();
    }


    /* =====================================================
       INITIALIZATION
    ===================================================== */

    async function initialize() {

        const language =
            getLanguage();


        applyDocumentLanguage(
            language
        );


        applyHomepageGlossary(
            document.body
        );


        applyDataI18nAttributes(
            document.body
        );


        await translatePage();


        startObserver();


        document.dispatchEvent(

            new CustomEvent(

                "havkar:i18n-ready",

                {

                    detail: {

                        language,

                        direction:
                            getDirection(
                                language
                            ),

                        languageInfo:
                            getLanguageInfo(
                                language
                            )
                    }
                }
            )
        );
    }


    /* =====================================================
       PUBLIC HAVKAR API
    ===================================================== */

    window.HAVKAR_I18N = {

        getLanguages,

        getSelectableLanguages,

        getLanguageInfo,

        isSupportedLanguage,

        hasSavedLanguage,

        getLanguage,

        getDirection,

        translatePage,

        translateRoot,

        setLanguage,

        t: phrase,

        phrase,

        applyDataI18nAttributes,

        isUiLiveTranslateEnabled,

        setUiLiveTranslateEnabled,

        UI_LIVE_TRANSLATE_KEY,

        refresh:
            translatePage
    };


    /* =====================================================
       START
    ===================================================== */

    if (
        !redirectForEntry()
    ) {

        if (
            document.readyState ===
            "loading"
        ) {

            document.addEventListener(

                "DOMContentLoaded",

                initialize,

                {
                    once:
                        true
                }
            );

        } else {

            initialize();
        }
    }

})();
