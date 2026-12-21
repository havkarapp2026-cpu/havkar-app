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
  function errorText(code, fallbackKey) {
    var raw = String(code || "").trim();
    var key = {
      provider_not_found: "health.provider_not_found",
      provider_not_available: "health.provider_not_available",
      appointment_not_found: "health.appointment_not_found",
      owner_only: "health.owner_only",
      forbidden: "health.forbidden",
      telehealth_blocked: "health.telehealth_voice_blocked",
      sign_in_required: "health.sign_in_required",
      auth_required: "health.sign_in_required",
      unauthorized: "health.sign_in_required"
    }[raw];
    if (!key && /uuid|invalid input/i.test(raw)) key = "health.provider_not_found";
    if (key) {
      var translated = ht(key);
      if (translated && translated !== key) return translated;
    }
    return ht(fallbackKey || "health.failed");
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
  var COUNTRY_NAMES = {"ckb":{"AF":"ئەفغانستان","AX":"دوورگەکانی ئالاند","AL":"ئەڵبانیا","DZ":"جەزایر","AS":"ساموای ئەمەریکایی","AD":"ئاندۆرا","AO":"ئەنگۆلا","AI":"ئانگویلا","AQ":"ئانتارکتیکا","AG":"ئانتیگوا و باربودا","AR":"ئەرژەنتین","AM":"ئەرمەنستان","AW":"ئارووبا","AU":"ئوسترالیا","AT":"نەمسا","AZ":"ئازەربایجان","BS":"بەھاما","BH":"بەحرەین","BD":"بەنگلادیش","BB":"باربادۆس","BY":"بیلاڕووس","BE":"بەلژیک","BZ":"بەلیز","BJ":"بێنین","BM":"بێرموودا","BT":"بووتان","BO":"بۆلیڤیا","BQ":"دوورگە کاریبیەکانی هۆڵەندا","BA":"بۆسنیا و ھەرزەگۆڤینا","BW":"بۆتسوانا","BV":"دوورگەی بووڤێ","BR":"برازیل","IO":"هەرێمی ئۆقیانووسی هیندی بەریتانی","BN":"بروونای","BG":"بولگاریا","BF":"بورکینافاسۆ","BI":"بوروندی","CV":"کەیپڤەرد","KH":"کەمبۆدیا","CM":"کامیرۆن","CA":"کەنەدا","KY":"دوورگەکانی کایمان","CF":"کۆماری ئەفریقای ناوەڕاست","TD":"چاد","CL":"چیلی","CN":"چین","CX":"دوورگەی کریسمس","CC":"دوورگەکانی کیلینگ","CO":"کۆلۆمبیا","KM":"دوورگەکانی کۆمۆر","CG":"کۆنگۆ برازاڤیل","CD":"کۆنگۆ کینشاسا","CK":"دوورگەکانی کوک","CR":"کۆستاریکا","CI":"کۆتدیڤوار","HR":"کرۆواتیا","CU":"کووبا","CW":"کوراچاو","CY":"قیبرس","CZ":"کۆماری چیک","DK":"دانمارک","DJ":"جیبووتی","DM":"دۆمینیکا","DO":"کۆماری دۆمینیکا","EC":"ئیکوادۆر","EG":"میسر","SV":"ئێلسالڤادۆر","GQ":"گینێی ئیستوایی","ER":"ئەریتریا","EE":"ئیستۆنیا","SZ":"سوازیلاند","ET":"ئەتیۆپیا","FK":"دوورگەکانی مالڤیناس (دوورگەکانی فاڵکلاند)","FO":"دوورگەکانی فارەو","FJ":"فیجی","FI":"فینلاند","FR":"فەڕەنسا","GF":"گیانای فەرەنسا","PF":"پۆلینیسیای فەرەنسا","TF":"هەرێمە باشووریەکانی فەرەنسا","GA":"گابۆن","GM":"گامبیا","GE":"گورجستان","DE":"ئەڵمانیا","GH":"غەنا","GI":"گیبرالتار","GR":"یۆنان","GL":"گرینلاند","GD":"گرینادا","GP":"گوادێلۆپ","GU":"گوام","GT":"گواتیمالا","GG":"گێرنزی","GN":"گینێ","GW":"گینێ بیساو","GY":"گویانا","HT":"ھایتی","HM":"دوورگەکانی هێرد و مەکدانڵد","VA":"ڤاتیکان","HN":"ھۆندووراس","HK":"هۆنگ کۆنگ","HU":"هەنگاریا","IS":"ئایسلەند","IN":"ھیندستان","ID":"ئیندۆنیزیا","IR":"ئێران","IQ":"عێراق","IE":"ئیرلەند","IM":"دوورگەی مان","IL":"ئیسرائیل","IT":"ئیتالیا","JM":"جامایکا","JP":"ژاپۆن","JE":"جێرسی","JO":"ئوردن","KZ":"کازاخستان","KE":"کینیا","KI":"کیریباس","KP":"کۆریای باکوور","KR":"کۆریای باشوور","KW":"کوەیت","KG":"کرگیزستان","LA":"لاوس","LV":"لاتڤیا","LB":"لوبنان","LS":"لەسۆتۆ","LR":"لیبەریا","LY":"لیبیا","LI":"لیختنشتاین","LT":"لیتوانایا","LU":"لوکسەمبورگ","MO":"ماکائۆ","MG":"ماداگاسکار","MW":"مالاوی","MY":"مالیزیا","MV":"مالدیڤ","ML":"مالی","MT":"ماڵتا","MH":"دوورگەکانی مارشاڵ","MQ":"مارتینیک","MR":"مۆریتانیا","MU":"مووریتیووس","YT":"مایۆت","MX":"مەکسیک","FM":"مایکرۆنیزیا","MD":"مۆلدۆڤا","MC":"مۆناکۆ","MN":"مەنگۆلیا","ME":"مۆنتینیگرۆ","MS":"مۆنتسێرات","MA":"مەغریب","MZ":"مۆزامبیک","MM":"میانمار","NA":"نامیبیا","NR":"نائوروو","NP":"نیپال","NL":"ھۆڵەندا","NC":"نیووکالێدۆنیا","NZ":"نیوزیلاند","NI":"نیکاراگوا","NE":"نیجەر","NG":"نیجریا","NU":"نیووئی","NF":"دوورگەی نۆرفۆڵک","MK":"مەکدۆنیای باکوور","MP":"دوورگەکانی ماریانای باکوور","NO":"نۆرویژ","OM":"عومان","PK":"پاکستان","PW":"پالاو","PS":"ناوچە فەلەستینیەکان","PA":"پاناما","PG":"پاپوا گینێی نوێ","PY":"پاراگوای","PE":"پێروو","PH":"فلیپین","PN":"دوورگەکانی پیتکەرن","PL":"پۆڵەندا","PT":"پورتوگال","PR":"پۆرتۆڕیکۆ","QA":"قەتەر","RE":"ڕییوونیەن","RO":"ڕۆمانیا","RU":"ڕووسیا","RW":"ڕواندا","BL":"سەن بارتێلێمی","SH":"سەن هێلێنا","KN":"سەن کیتس و نیڤیس","LC":"سەن لووسیا","MF":"سەن مارتین","PM":"سەن پیێر و میکێلۆن","VC":"سەینت ڤینسەنت و گرینادینز","WS":"ساموا","SM":"سان مارینۆ","ST":"ساوتۆمێ و پرینسیپی","SA":"عەرەبستانی سەعوودی","SN":"سێنێگاڵ","RS":"سربیا","SC":"سیشێل","SL":"سیەرالیۆن","SG":"سینگاپور","SX":"سینت مارتن","SK":"سلۆڤاکیا","SI":"سلۆڤێنیا","SB":"دوورگەکانی سلێمان","SO":"سۆمالیا","ZA":"ئەفریقای باشوور","GS":"دوورگەکانی جۆرجیا و ساندویچی باشوور","SS":"سوودانی باشوور","ES":"ئیسپانیا","LK":"سریلانکا","SD":"سوودان","SR":"سورینام","SJ":"سڤالبارد و یان مایەن","SE":"سوید","CH":"سویسڕا","SY":"سووریا","TW":"تایوان","TJ":"تاجیکستان","TZ":"تانزانیا","TH":"تایلەند","TL":"تیمۆری ڕۆژھەڵات","TG":"تۆگۆ","TK":"تۆکێلاو","TO":"تۆنگا","TT":"ترینیداد و تۆباگو","TN":"توونس","TR":"تورکیا","TM":"تورکمانستان","TC":"دوورگەکانی تورکس و کایکۆس","TV":"تووڤالوو","UG":"ئوگاندا","UA":"ئۆکرانیا","AE":"میرنشینە یەکگرتووە عەرەبییەکان","GB":"شانشینی یەکگرتوو","US":"ویلایەتە یەکگرتووەکان","UM":"دوورگەکانی دەرەوەی ئەمریکا","UY":"ئوروگوای","UZ":"ئوزبەکستان","VU":"ڤانوواتوو","VE":"ڤەنزوێلا","VN":"ڤیەتنام","VG":"دوورگەکانی ڤیرجنی بەریتانیا","VI":"دوورگەکانی ڤیرجنی ئەمەریکا","WF":"والیس و فوتونا","EH":"سەحرای ڕۆژاوا","YE":"یەمەن","ZM":"زامبیا","ZW":"زیمبابوی"},"kmr":{"AF":"Efxanistan","AX":"Giravên Alandê","AL":"Albanya","DZ":"Cezayîr","AS":"Samoaya Amerîkanî","AD":"Andorra","AO":"Angola","AI":"Anguîla","AQ":"Antarktîka","AG":"Antîgua û Berbûda","AR":"Arjantîn","AM":"Ermenistan","AW":"Arûba","AU":"Awistralya","AT":"Awistirya","AZ":"Azerbeycan","BS":"Bahama","BH":"Behreyn","BD":"Bengladeş","BB":"Barbados","BY":"Belarûs","BE":"Belçîka","BZ":"Belîze","BJ":"Bênîn","BM":"Bermûda","BT":"Bûtan","BO":"Bolîvya","BQ":"Holendaya Karayîbê","BA":"Bosna û Hersek","BW":"Botswana","BV":"Girava Bouvetê","BR":"Brezîlya","IO":"Herêma Okyanûsa Hindî ya Brîtanyayê","BN":"Brûney","BG":"Bulgaristan","BF":"Burkîna Faso","BI":"Bûrûndî","CV":"Kap Verde","KH":"Kamboçya","CM":"Kamerûn","CA":"Kanada","KY":"Giravên Kaymanê","CF":"Cimhûrîyeta Afrîkaya Navîn","TD":"Çad","CL":"Şîlî","CN":"Çîn","CX":"Girava Christmasê","CC":"Giravên Kokosê (Keeling)","CO":"Kolombîya","KM":"Komor","CG":"Kongo - Brazzaville","CD":"Kongo - Kînşasa","CK":"Giravên Cookê","CR":"Kosta Rîka","CI":"Côte d’Ivoire","HR":"Xirwatistan","CU":"Kuba","CW":"Curaçao","CY":"Qibris","CZ":"Çekya","DK":"Danîmarka","DJ":"Cîbûtî","DM":"Domînîka","DO":"Cimhûrîyeta Domînîkê","EC":"Ekwador","EG":"Misir","SV":"El Salvador","GQ":"Gîneya Ekwadorê","ER":"Erître","EE":"Estonya","SZ":"Eswatînî","ET":"Etîyopya","FK":"Giravên Falklandê","FO":"Giravên Faroeyê","FJ":"Fîjî","FI":"Fînlenda","FR":"Fransa","GF":"Guyanaya Fransî","PF":"Polînezyaya Fransizî","TF":"Herêmên Başûr ên Fransayê","GA":"Gabon","GM":"Gambîya","GE":"Gurcistan","DE":"Almanya","GH":"Gana","GI":"Cebelîtariq","GR":"Yûnanistan","GL":"Grînlanda","GD":"Grenada","GP":"Guadeloupe","GU":"Guam","GT":"Guatemala","GG":"Guernsey","GN":"Gîne","GW":"Gîne-Bissau","GY":"Guyana","HT":"Haîtî","HM":"Giravên Heard û MacDonaldê","VA":"Vatîkan","HN":"Hondûras","HK":"Hong Konga HîT ya Çînê","HU":"Macaristan","IS":"Îslanda","IN":"Hindistan","ID":"Endonezya","IR":"Îran","IQ":"Îraq","IE":"Îrlanda","IM":"Girava Manê","IL":"Îsraîl","IT":"Îtalya","JM":"Jamaîka","JP":"Japonya","JE":"Jersey","JO":"Urdun","KZ":"Qazaxistan","KE":"Kenya","KI":"Kirîbatî","KP":"Koreya Bakur","KR":"Koreya Başûr","KW":"Kuweyt","KG":"Qirgizistan","LA":"Laos","LV":"Letonya","LB":"Libnan","LS":"Lesoto","LR":"Lîberya","LY":"Lîbya","LI":"Liechtenstein","LT":"Lîtvanya","LU":"Luksembûrg","MO":"Makaoya Hît ya Çînê","MG":"Madagaskar","MW":"Malawî","MY":"Malezya","MV":"Maldîv","ML":"Malî","MT":"Malta","MH":"Giravên Marşalê","MQ":"Martînîk","MR":"Morîtanya","MU":"Mauritius","YT":"Mayotte","MX":"Meksîka","FM":"Mîkronezya","MD":"Moldova","MC":"Monako","MN":"Moxolistan","ME":"Qeredax","MS":"Montserat","MA":"Fas","MZ":"Mozambîk","MM":"Myanmar (Bûrma)","NA":"Namîbya","NR":"Naûrû","NP":"Nepal","NL":"Holanda","NC":"Kaledonyaya Nû","NZ":"Zelandaya Nû","NI":"Nîkaragua","NE":"Nîjer","NG":"Nîjerya","NU":"Niûe","NF":"Girava Norfolkê","MK":"Makedonyaya Bakur","MP":"Giravên Bakurê Marianan","NO":"Norwec","OM":"Uman","PK":"Pakistan","PW":"Palau","PS":"Herêmên Filistînî","PA":"Panama","PG":"Papua Gîneya Nû","PY":"Paragûay","PE":"Perû","PH":"Fîlîpîn","PN":"Giravên Pitcairnê","PL":"Polonya","PT":"Portugal","PR":"Porto Rîko","QA":"Qeter","RE":"Réunion","RO":"Romanya","RU":"Rûsya","RW":"Rwanda","BL":"Saint Barthelemy","SH":"Saint Helena","KN":"Saint Kitts û Nevîs","LC":"Saint Lucia","MF":"Saint Martin","PM":"Saint-Pierre û Miquelon","VC":"Saint Vincent û Giravên Grenadînê","WS":"Samoa","SM":"San Marîno","ST":"Sao Tome û Prînsîpe","SA":"Erebistana Siûdî","SN":"Senegal","RS":"Sirbistan","SC":"Seyşel","SL":"Sierra Leone","SG":"Sîngapûr","SX":"Sint Marteen","SK":"Slovakya","SI":"Slovenya","SB":"Giravên Solomonê","SO":"Somalya","ZA":"Afrîkaya Başûr","GS":"Giravên Georgîyaya Başûr û Sandwicha Başûr","SS":"Sûdana Başûr","ES":"Spanya","LK":"Srî Lanka","SD":"Sûdan","SR":"Surînam","SJ":"Svalbard û Jan Mayen","SE":"Swêd","CH":"Swîsre","SY":"Sûrîye","TW":"Taywan","TJ":"Tacikistan","TZ":"Tanzanya","TH":"Tayland","TL":"Tîmor-Leste","TG":"Togo","TK":"Tokelau","TO":"Tonga","TT":"Trînîdad û Tobago","TN":"Tûnis","TR":"Türkiye","TM":"Tirkmenistan","TC":"Giravên Turks û Kaîkosê","TV":"Tûvalû","UG":"Ûganda","UA":"Ûkrayna","AE":"Mîrgehên Erebî yên Yekbûyî","GB":"Qiralîyeta Yekbûyî","US":"Dewletên Amerîkayê yên Yekbûyî","UM":"Giravên Biçûk ên Derveyî DAYê","UY":"Ûrûguay","UZ":"Ozbekistan","VU":"Vanûatû","VE":"Venezuela","VN":"Vîetnam","VG":"Giravên Vîrjînê yên Brîtanyayê","VI":"Giravên Vîrjînê yên Amerîkayê","WF":"Wallis û Futuna","EH":"Sahraya Rojava","YE":"Yemen","ZM":"Zambîya","ZW":"Zîmbabwe"}};
  function countryName(code) {
    var raw = String(code || "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(raw)) return "";
    var lang = activeLang();
    if (COUNTRY_NAMES[lang] && COUNTRY_NAMES[lang][raw]) return COUNTRY_NAMES[lang][raw];
    var tag = lang === "kmr" ? "ku" : lang;
    try {
      var localized = new Intl.DisplayNames([tag, "en"], { type: "region" }).of(raw);
      if (localized && localized !== raw && localized !== new Intl.DisplayNames(["en"], { type: "region" }).of(raw)) return localized;
      if (localized && localized !== raw && lang === "en") return localized;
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
  function ensureChromeRow() {
    if (!document || !document.body || typeof document.querySelector !== "function") return;
    if (!document.body.getAttribute || document.body.getAttribute("data-health-page") == null) return;
    var header = document.querySelector("body[data-health-page] header .wrap, body[data-health-page] .header-inner");
    if (!header || typeof header.insertBefore !== "function") return;
    if (header.querySelector && header.querySelector(".health-chrome-row")) return;
    var back = null;
    var logo = null;
    var theme = null;
    var kids = header.children || [];
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (!back && el.id === "backButton" && el.classList && el.classList.contains("back")) back = el;
      else if (!logo && el.classList && el.classList.contains("hk-health-logo")) logo = el;
      else if (!theme && el.getAttribute && el.getAttribute("data-hk-theme-slot") != null) theme = el;
    }
    if (!back || !logo || !theme || typeof document.createElement !== "function") return;
    var row = document.createElement("div");
    row.className = "health-chrome-row";
    row.appendChild(back);
    row.appendChild(logo);
    row.appendChild(theme);
    header.insertBefore(row, header.firstChild);
  }
  function ensureBackButton() {
    if (!document || !document.body || typeof document.getElementById !== "function") return;
    if (!document.body.getAttribute || document.body.getAttribute("data-health-page") == null) return;
    if (document.getElementById("backButton")) return;
    var header = document.querySelector("body[data-health-page] header .wrap, body[data-health-page] .header-inner");
    if (!header || typeof header.insertBefore !== "function") return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "back";
    btn.id = "backButton";
    btn.setAttribute("data-i18n-aria", "health.back");
    btn.setAttribute("aria-label", ht("health.back") || "Back");
    btn.innerHTML = '<i class="fas fa-arrow-left" aria-hidden="true"></i>';
    header.insertBefore(btn, header.firstChild);
    btn.addEventListener("click", function () {
      if (typeof root.havkarNavigateBack === "function") root.havkarNavigateBack();
      else root.location.href = "health.html";
    });
  }
  function bootPickers() {
    if (!document || typeof document.querySelectorAll !== "function") return;
    ensureBackButton();
    ensureChromeRow();
    document.querySelectorAll("select[data-health-country]").forEach(fillCountrySelect);
    document.querySelectorAll("select[data-health-languages]").forEach(fillLanguageSelect);
    var back = document.getElementById("backButton");
    if (back && back.classList && back.classList.contains("back")) {
      back.setAttribute("aria-label", ht("health.back") || "Back");
    }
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
  function loginHref(nextPath) {
    return "login.html?next=" + encodeURIComponent(nextPath || "health-dashboard.html");
  }
  async function readSession(client, timeoutMs) {
    var wait = Number(timeoutMs) > 0 ? Number(timeoutMs) : 8000;
    var timed = new Promise(function (resolve) {
      setTimeout(function () {
        resolve({ session: null, timedOut: true });
      }, wait);
    });
    var live = Promise.resolve()
      .then(function () {
        return client.auth.getSession();
      })
      .then(function (result) {
        return {
          session: result && result.data ? result.data.session : null,
          timedOut: false
        };
      })
      .catch(function () {
        return { session: null, timedOut: true };
      });
    return Promise.race([live, timed]);
  }
  function nearbyBlob(place) {
    var row = place || {};
    return [row.name, row.address, (row.tomtom_categories || []).join(" "), (row.tomtom_category_codes || []).join(" ")]
      .join(" ")
      .toLowerCase();
  }
  function isUnrelatedNearbyPlace(place) {
    var blob = nearbyBlob(place);
    return /carabinieri|polizia|police|questura|gendarmerie|commissariat|guardia di finanza|municipio|comune di|town hall|city hall/.test(blob);
  }
  function nearbyKind(place, requested) {
    var blob = nearbyBlob(place);
    var placeName = String(place && place.name || "").toLowerCase();
    if (isUnrelatedNearbyPlace(place)) return "";
    if (/supermarket|ipermercato|hypermarket|grocery/.test(placeName)) return "";
    if (requested === "pharmacy") {
      if (/parafarmac|erborister|herbal shop/.test(blob) && !/\bfarmacia\b|\bpharmacy\b/.test(placeName)) {
        return "";
      }
      if (/farmac|pharmac|pharma|farma|apotek|drugstore|chemist/.test(placeName)) return "pharmacy";
      if (/\bpharmacy\b|\bfarmacia\b|\bfarmacie\b|7326/.test(blob) && /farmac|pharmac|pharma|farma|apotek/.test(placeName)) {
        return "pharmacy";
      }
      return "";
    }
    if (requested === "hospital") {
      if (/hospital|ospedale|casa di cura|polyclinic|policlinico|7321/.test(blob)) return "hospital";
      return "";
    }
    return "";
  }
  function nearbyStreetKey(address) {
    return String(address || "")
      .toLowerCase()
      .replace(/\b\d+[a-z]?\b/g, " ")
      .replace(/\b\d{4,}\b/g, " ")
      .replace(/[^a-z0-9àèéìòù]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  function nearbyNameTokens(name) {
    var stop = {
      hospital: 1, hospitals: 1, ospedale: 1, civile: 1, casa: 1, cura: 1,
      istituto: 1, clinic: 1, clinica: 1, pharmacy: 1, farmacia: 1, farmacie: 1,
      the: 1, and: 1, del: 1, della: 1, di: 1, da: 1, san: 1, santa: 1
    };
    return String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9àèéìòù]+/g, " ")
      .split(" ")
      .filter(function (token) {
        return token.length >= 3 && !stop[token];
      });
  }
  function nearbyNamesOverlap(a, b) {
    var left = nearbyNameTokens(a);
    var right = nearbyNameTokens(b);
    if (!left.length || !right.length) return false;
    var shared = left.filter(function (token) { return right.indexOf(token) !== -1; });
    return shared.length >= 2 || (shared.length === 1 && shared[0].length >= 6);
  }
  function dedupeNearbyPlaces(places) {
    var seen = {};
    var out = [];
    var ranked = (places || []).slice().sort(function (a, b) {
      var score = function (place) {
        var name = String(place.name || "");
        var official = /\bfarmacia\b|\bpharmacy\b|\bospedale\b|\bhospital\b/i.test(name) ? 0 : 1;
        return official * 1000 - name.length;
      };
      return score(a) - score(b);
    });
    ranked.forEach(function (place) {
      var key = [
        String(place.name || "").trim().toLowerCase(),
        String(place.address || "").trim().toLowerCase()
      ].join("|");
      var addrKey = String(place.address || "").trim().toLowerCase();
      var streetKey = nearbyStreetKey(place.address);
      if (seen[key]) return;
      if (addrKey && seen["addr:" + addrKey]) return;
      var duplicate = out.some(function (kept) {
        return streetKey &&
          streetKey === nearbyStreetKey(kept.address) &&
          nearbyNamesOverlap(place.name, kept.name);
      });
      if (duplicate) return;
      seen[key] = true;
      if (addrKey) seen["addr:" + addrKey] = true;
      out.push(place);
    });
    return out;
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
    errorText: errorText,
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
    selfReportedLabel: selfReportedLabel,
    loginHref: loginHref,
    readSession: readSession,
    nearbyKind: nearbyKind,
    isUnrelatedNearbyPlace: isUnrelatedNearbyPlace,
    dedupeNearbyPlaces: dedupeNearbyPlaces
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootPickers);
  else bootPickers();
  document.addEventListener("havkar:i18n-ready", bootPickers);
  document.addEventListener("havkar:language-changed", bootPickers);
})(typeof globalThis !== "undefined" ? globalThis : this);
