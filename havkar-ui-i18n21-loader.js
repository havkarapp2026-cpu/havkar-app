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
    it: { "Market inbox": "Posta del mercato", "Personal inbox": "Posta personale", "Owner Finance": "Finanza titolare", "Owner finance": "Finanza titolare", Ms: "Sig.ra" },
    de: { "Market inbox": "Markt-Posteingang", "Personal inbox": "Persönlicher Posteingang", "Owner Finance": "Inhaberfinanzen", "Owner finance": "Inhaberfinanzen", Ms: "Frau" },
    fr: { "Market inbox": "Boîte du marché", "Personal inbox": "Boîte personnelle", "Owner Finance": "Finances du propriétaire", "Owner finance": "Finances du propriétaire", Ms: "Mme", Back: "Retour", Kind: "Type", File: "Fichier" },
    es: { "Market inbox": "Bandeja del mercado", "Personal inbox": "Bandeja personal", "Owner Finance": "Finanzas del propietario", "Owner finance": "Finanzas del propietario", Ms: "Sra.", Kind: "Tipo" },
    pt: { "Market inbox": "Caixa do mercado", "Personal inbox": "Caixa pessoal", "Owner Finance": "Finanças do proprietário", "Owner finance": "Finanças do proprietário", Ms: "Sra.", Shop: "Loja" },
    nl: { "Market inbox": "Marktinbox", "Personal inbox": "Persoonlijke inbox", "Owner Finance": "Eigenaarsfinanciën", "Owner finance": "Eigenaarsfinanciën", Back: "Terug", Kind: "Type" },
    pl: { "Market inbox": "Skrzynka rynku", "Personal inbox": "Skrzynka osobista", "Owner Finance": "Finanse właściciela", "Owner finance": "Finanse właściciela", Ms: "Pani", Back: "Wstecz", Kind: "Rodzaj" },
    id: { "Market inbox": "Kotak masuk pasar", "Personal inbox": "Kotak masuk pribadi", "Owner Finance": "Keuangan pemilik", "Owner finance": "Keuangan pemilik", Ms: "Nyonya", Kind: "Jenis", File: "Berkas" },
    zh: { "Market inbox": "市集收件箱", "Personal inbox": "个人收件箱", "Owner Finance": "业主财务", "Owner finance": "业主财务", Ms: "女士", CIN: "CIN", FCO: "FCO" },
    ja: { "Market inbox": "マーケット受信箱", "Personal inbox": "個人受信箱", "Owner Finance": "オーナー財務", "Owner finance": "オーナー財務", Ms: "さん", Kind: "種類" },
    ko: { "Market inbox": "마켓 받은편지함", "Personal inbox": "개인 받은편지함", "Owner Finance": "소유자 재무", "Owner finance": "소유자 재무", Back: "뒤로", Kind: "종류" },
    hi: { "Market inbox": "बाज़ार इनबॉक्स", "Personal inbox": "व्यक्तिगत इनबॉक्स", "Owner Finance": "स्वामी वित्त", "Owner finance": "स्वामी वित्त", Ms: "सुश्री", Kind: "प्रकार" },
    ru: { "Market inbox": "Входящие рынка", "Personal inbox": "Личные входящие", "Owner Finance": "Финансы владельца", "Owner finance": "Финансы владельца", Ms: "Г-жа", Kind: "Тип" },
    ar: { "Market inbox": "صندوق السوق", "Personal inbox": "الصندوق الشخصي", "Owner Finance": "مالية المالك", "Owner finance": "مالية المالك", Back: "رجوع", Kind: "النوع" },
    fa: { "Market inbox": "صندوق بازار", "Personal inbox": "صندوق شخصی", "Owner Finance": "مالی مالک", "Owner finance": "مالی مالک", Ms: "خانم", Kind: "نوع", CIN: "CIN", FCO: "FCO", "B&B": "اقامت با صبحانه" },
    ur: { "Market inbox": "مارکیٹ ان باکس", "Personal inbox": "ذاتی ان باکس", "Owner Finance": "مالک مالیات", "Owner finance": "مالک مالیات", Ms: "محترمہ", Kind: "قسم" },
    sv: { "Market inbox": "Marknadsinkorg", "Personal inbox": "Personlig inkorg", "Owner Finance": "Ägarfinans", "Owner finance": "Ägarfinans" },
    ckb: { "Market inbox": "سندوقی بازاڕ", "Personal inbox": "سندوقی کەسی", "Owner Finance": "دارایی خاوەن", "Owner finance": "دارایی خاوەن" },
    kmr: { "Market inbox": "Qutiya bazarê", "Personal inbox": "Qutiya kesane", "Owner Finance": "Darayiya xwedî", "Owner finance": "Darayiya xwedî" },
    tr: { "Market inbox": "Pazar gelen kutusu", "Personal inbox": "Kişisel gelen kutusu", "Owner Finance": "Sahip finansı", "Owner finance": "Sahip finansı" }
  };

  var CLEAR_ALL = {
    it: "Cancella tutto", de: "Alles löschen", fr: "Tout effacer", es: "Borrar todo",
    pt: "Limpar tudo", nl: "Alles wissen", sv: "Rensa alla", pl: "Wyczyść wszystko",
    id: "Hapus semua", zh: "清除全部", ja: "すべてクリア", ko: "모두 지우기",
    hi: "सभी साफ़ करें", ru: "Очистить всё", ckb: "هەمووی پاک بکەرەوە", kmr: "Hemûyan paqij bike",
    tr: "Tümünü temizle", ar: "مسح الكل", fa: "پاک کردن همه", ur: "سب صاف کریں"
  };
  var CLEAR_FILTERS = {
    it: "Cancella filtri", de: "Filter löschen", fr: "Effacer les filtres", es: "Borrar filtros",
    pt: "Limpar filtros", nl: "Filters wissen", sv: "Rensa filter", pl: "Wyczyść filtry",
    id: "Hapus filter", zh: "清除筛选", ja: "フィルターをクリア", ko: "필터 지우기",
    hi: "फ़िल्टर साफ़ करें", ru: "Сбросить фильтры", ckb: "فلتەرەکان پاک بکەرەوە", kmr: "Fîlteran paqij bike",
    tr: "Filtreleri temizle", ar: "مسح عوامل التصفية", fa: "پاک کردن فیلترها", ur: "فلٹر صاف کریں"
  };
  var SELLER_SIGNIN = {
    it: "Accedi per vedere lo stato di ricezione del venditore, poi tocca Avvia / continua Stripe Connect.",
    de: "Melden Sie sich an, um den Empfangsstatus des Verkäufers zu sehen, und tippen Sie dann auf Stripe Connect starten / fortsetzen.",
    fr: "Connectez-vous pour voir le statut de réception du vendeur, puis touchez Démarrer / continuer Stripe Connect.",
    es: "Inicia sesión para ver el estado de cobro del vendedor y luego toca Iniciar / continuar Stripe Connect.",
    pt: "Inicie sessão para ver o estado de recebimento do vendedor e depois toque em Iniciar / continuar Stripe Connect.",
    nl: "Meld u aan om de ontvangststatus van de verkoper te zien en tik daarna op Stripe Connect starten / voortzetten.",
    sv: "Logga in för att se säljarens mottagningsstatus och tryck sedan på Starta / fortsätt Stripe Connect.",
    pl: "Zaloguj się, aby zobaczyć status odbioru sprzedawcy, a potem stuknij Uruchom / kontynuuj Stripe Connect.",
    id: "Masuk untuk melihat status penerimaan penjual, lalu ketuk Mulai / lanjutkan Stripe Connect.",
    zh: "登录后查看卖家收款状态，然后点按开始/继续 Stripe Connect。",
    ja: "販売者の受取状況を見るにはログインし、Stripe Connect の開始 / 続行をタップしてください。",
    ko: "판매자 수령 상태를 보려면 로그인한 뒤 Stripe Connect 시작/계속을 누르세요.",
    hi: "विक्रेता की प्राप्ति स्थिति देखने के लिए साइन इन करें, फिर Stripe Connect शुरू / जारी रखें पर टैप करें.",
    ru: "Войдите, чтобы увидеть статус получения продавца, затем нажмите Начать / продолжить Stripe Connect.",
    ckb: "بچۆ ژوورەوە بۆ بینینی دۆخی وەرگرتنی فرۆشیار، پاشان دەستپێکردن / بەردەوامبوونی Stripe Connect دابگرە.",
    kmr: "Ji bo dîtina rewşa wergirtina firoşkar têkeve, paşê Dest pê bike / bidomîne Stripe Connect bitikîne.",
    tr: "Satıcının alma durumunu görmek için giriş yapın, ardından Stripe Connect başlat / devam et seçeneğine dokunun.",
    ar: "سجّل الدخول لرؤية حالة استلام البائع، ثم اضغط بدء / متابعة Stripe Connect.",
    fa: "برای دیدن وضعیت دریافت فروشنده وارد شوید، سپس شروع / ادامه Stripe Connect را بزنید.",
    ur: "فروخت کنندہ کی وصولی حالت دیکھنے کے لیے سائن ان کریں، پھر Stripe Connect شروع / جاری رکھیں پر ٹیپ کریں۔"
  };
  var SELLER_ACCOUNT = {
    it: "Accedi con il tuo account venditore HAVKAR.",
    de: "Melden Sie sich mit Ihrem HAVKAR-Verkäuferkonto an.",
    fr: "Connectez-vous avec votre compte vendeur HAVKAR.",
    es: "Inicia sesión con tu cuenta de vendedor HAVKAR.",
    pt: "Inicie sessão com a sua conta de vendedor HAVKAR.",
    nl: "Meld u aan met uw HAVKAR-verkopersaccount.",
    sv: "Logga in med ditt HAVKAR-säljarkonto.",
    pl: "Zaloguj się na konto sprzedawcy HAVKAR.",
    id: "Masuk dengan akun penjual HAVKAR Anda.",
    zh: "使用您的 HAVKAR 卖家账户登录。",
    ja: "HAVKAR の販売者アカウントでログインしてください。",
    ko: "HAVKAR 판매자 계정으로 로그인하세요.",
    hi: "अपने HAVKAR विक्रेता खाते से साइन इन करें.",
    ru: "Войдите в аккаунт продавца HAVKAR.",
    ckb: "بە هەژماری فرۆشیاری HAVKAR بچۆ ژوورەوە.",
    kmr: "Bi hesabê firoşkar ê HAVKAR têkeve.",
    tr: "HAVKAR satıcı hesabınızla giriş yapın.",
    ar: "سجّل الدخول بحساب بائع HAVKAR.",
    fa: "با حساب فروشنده HAVKAR وارد شوید.",
    ur: "اپنے HAVKAR فروخت کنندہ اکاؤنٹ سے سائن ان کریں۔"
  };
  Object.keys(CLEAR_ALL).forEach(function (code) {
    FIXES[code] = FIXES[code] || {};
    FIXES[code]["Clear all"] = CLEAR_ALL[code];
    FIXES[code]["Clear filters"] = CLEAR_FILTERS[code];
    FIXES[code]["Sign in to see seller receive status, then tap Start / continue Stripe Connect."] = SELLER_SIGNIN[code];
    FIXES[code]["Sign in with your HAVKAR seller account."] = SELLER_ACCOUNT[code];
    FIXES[code]["Session required. Sign in again to load Stripe Connect status."] = {
      it: "Sessione richiesta. Accedi di nuovo per caricare lo stato di Stripe Connect.",
      de: "Sitzung erforderlich. Melden Sie sich erneut an, um den Stripe-Connect-Status zu laden.",
      fr: "Session requise. Reconnectez-vous pour charger le statut Stripe Connect.",
      es: "Sesión requerida. Vuelve a iniciar sesión para cargar el estado de Stripe Connect.",
      pt: "Sessão necessária. Inicie sessão novamente para carregar o estado do Stripe Connect.",
      nl: "Sessie vereist. Meld u opnieuw aan om de Stripe Connect-status te laden.",
      sv: "Session krävs. Logga in igen för att läsa in Stripe Connect-status.",
      pl: "Wymagana sesja. Zaloguj się ponownie, aby wczytać status Stripe Connect.",
      id: "Sesi diperlukan. Masuk lagi untuk memuat status Stripe Connect.",
      zh: "需要会话。请重新登录以加载 Stripe Connect 状态。",
      ja: "セッションが必要です。Stripe Connect の状態を読み込むには再度ログインしてください。",
      ko: "세션이 필요합니다. Stripe Connect 상태를 불러오려면 다시 로그인하세요.",
      hi: "सत्र आवश्यक है. Stripe Connect स्थिति लोड करने के लिए फिर साइन इन करें.",
      ru: "Требуется сессия. Войдите снова, чтобы загрузить статус Stripe Connect.",
      ckb: "دانیشتن پێویستە. دووبارە بچۆ ژوورەوە بۆ بارکردنی دۆخی Stripe Connect.",
      kmr: "Danişîn pêwîst e. Ji bo barkirina rewşa Stripe Connect dîsa têkeve.",
      tr: "Oturum gerekli. Stripe Connect durumunu yüklemek için yeniden giriş yapın.",
      ar: "الجلسة مطلوبة. سجّل الدخول مرة أخرى لتحميل حالة Stripe Connect.",
      fa: "نشست لازم است. برای بارگذاری وضعیت Stripe Connect دوباره وارد شوید.",
      ur: "سیشن درکار ہے۔ Stripe Connect حالت لوڈ کرنے کے لیے دوبارہ سائن ان کریں۔"
    }[code];
    FIXES[code]["Sign in and return to Buy & Sell"] = {
      it: "Accedi e torna a Compra e vendi",
      de: "Anmelden und zu Kaufen & Verkaufen zurückkehren",
      fr: "Connectez-vous et revenez à Acheter et vendre",
      es: "Inicia sesión y vuelve a Comprar y vender",
      pt: "Inicie sessão e volte a Comprar e vender",
      nl: "Meld u aan en keer terug naar Kopen en verkopen",
      sv: "Logga in och återgå till Köp och sälj",
      pl: "Zaloguj się i wróć do Kupna i sprzedaży",
      id: "Masuk dan kembali ke Beli & Jual",
      zh: "登录并返回买卖",
      ja: "ログインして売買に戻る",
      ko: "로그인하고 사고팔기로 돌아가기",
      hi: "साइन इन करें और खरीदें और बेचें पर लौटें",
      ru: "Войдите и вернитесь к Покупке и продаже",
      ckb: "بچۆ ژوورەوە و بگەڕێوە بۆ کڕین و فرۆشتن",
      kmr: "Têkeve û vegere Kirîn û Firotinê",
      tr: "Giriş yapın ve Al ve Sat'a dönün",
      ar: "سجّل الدخول وعد إلى البيع والشراء",
      fa: "وارد شوید و به خرید و فروش برگردید",
      ur: "سائن ان کریں اور خرید و فروخت پر واپس جائیں"
    }[code];
  });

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
