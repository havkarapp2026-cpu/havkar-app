/**
 * Offline UI phrase glossaries for all 21 HAVKAR selectable languages.
 * Merged by havkar-i18n.js before runtime /api/translate.
 * Keep Sorani (ckb) and Kurmanji (kmr) distinct. RTL: fa, ar, ckb, ur.
 */
(function (root) {
  "use strict";
  /* Owner home-wide order — keep in sync with havkar-i18n.js LANGUAGE_REGISTRY */
  var SELECTABLE = ["en","it","sv","de","fr","es","pt","nl","pl","id","ckb","kmr","tr","ar","fa","ur","hi","ru","zh","ja","ko"];
  var GLOSSARIES = {"homepage":{"it":{"Connect • Trade • Work • Help":"Connetti • Scambia • Lavora • Aiuta","Buy & Sell":"Compra e vendi","Jobs":"Lavori","Services":"Servizi","Wallet":"Portafoglio","Tickets":"Biglietti","Accommodation":"Alloggi","Ads":"Annunci","Delivery":"Consegne","Events":"Eventi","Chat":"Chat","Languages":"Lingue","Reviews":"Recensioni","Doctors & Pharmacies":"Medici e farmacie","Support":"Supporto","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Informazioni su HAVKAR","Create New Account":"Crea un nuovo account","Already have an account?":"Hai già un account?","Log In":"Accedi","Safe • Secure • Trusted":"Sicuro • Protetto • Affidabile","Home":"Home","Profile":"Profilo","Search":"Cerca","Loading...":"Caricamento...","Messages":"Messaggi","Saved":"Salvati","All":"Tutti"},"de":{"Connect • Trade • Work • Help":"Verbinden • Handeln • Arbeiten • Helfen","Buy & Sell":"Kaufen & Verkaufen","Jobs":"Jobs","Services":"Dienste","Wallet":"Geldbörse","Tickets":"Tickets","Accommodation":"Unterkunft","Ads":"Anzeigen","Delivery":"Lieferung","Events":"Veranstaltungen","Chat":"Chat","Languages":"Sprachen","Reviews":"Bewertungen","Doctors & Pharmacies":"Ärzte & Apotheken","Support":"Support","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Über HAVKAR","Create New Account":"Neues Konto erstellen","Already have an account?":"Schon ein Konto?","Log In":"Anmelden","Safe • Secure • Trusted":"Sicher • Geschützt • Vertrauenswürdig","Home":"Start","Profile":"Profil","Search":"Suchen","Loading...":"Wird geladen...","Messages":"Nachrichten","Saved":"Gespeichert","All":"Alle"},"fr":{"Connect • Trade • Work • Help":"Connecter • Échanger • Travailler • Aider","Buy & Sell":"Acheter et vendre","Jobs":"Emplois","Services":"Services","Wallet":"Portefeuille","Tickets":"Billets","Accommodation":"Hébergement","Ads":"Annonces","Delivery":"Livraison","Events":"Événements","Chat":"Discussion","Languages":"Langues","Reviews":"Avis","Doctors & Pharmacies":"Médecins et pharmacies","Support":"Assistance","HAVKAR AI":"HAVKAR AI","About HAVKAR":"À propos de HAVKAR","Create New Account":"Créer un nouveau compte","Already have an account?":"Vous avez déjà un compte ?","Log In":"Connexion","Safe • Secure • Trusted":"Sûr • Sécurisé • Fiable","Home":"Accueil","Profile":"Profil","Search":"Rechercher","Loading...":"Chargement...","Messages":"Messages","Saved":"Enregistrés","All":"Tous"},"es":{"Connect • Trade • Work • Help":"Conectar • Comerciar • Trabajar • Ayudar","Buy & Sell":"Comprar y vender","Jobs":"Empleos","Services":"Servicios","Wallet":"Cartera","Tickets":"Entradas","Accommodation":"Alojamiento","Ads":"Anuncios","Delivery":"Entrega","Events":"Eventos","Chat":"Chat","Languages":"Idiomas","Reviews":"Reseñas","Doctors & Pharmacies":"Médicos y farmacias","Support":"Soporte","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Acerca de HAVKAR","Create New Account":"Crear cuenta nueva","Already have an account?":"¿Ya tienes una cuenta?","Log In":"Iniciar sesión","Safe • Secure • Trusted":"Seguro • Protegido • Confiable","Home":"Inicio","Profile":"Perfil","Search":"Buscar","Loading...":"Cargando...","Messages":"Mensajes","Saved":"Guardados","All":"Todos"},"pt":{"Connect • Trade • Work • Help":"Conectar • Negociar • Trabalhar • Ajudar","Buy & Sell":"Comprar e vender","Jobs":"Empregos","Services":"Serviços","Wallet":"Carteira","Tickets":"Bilhetes","Accommodation":"Acomodação","Ads":"Anúncios","Delivery":"Entrega","Events":"Eventos","Chat":"Chat","Languages":"Idiomas","Reviews":"Avaliações","Doctors & Pharmacies":"Médicos e farmácias","Support":"Suporte","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Sobre o HAVKAR","Create New Account":"Criar nova conta","Already have an account?":"Já tem uma conta?","Log In":"Entrar","Safe • Secure • Trusted":"Seguro • Protegido • Confiável","Home":"Início","Profile":"Perfil","Search":"Pesquisar","Loading...":"Carregando...","Messages":"Mensagens","Saved":"Salvos","All":"Todos"},"nl":{"Connect • Trade • Work • Help":"Verbinden • Handelen • Werken • Helpen","Buy & Sell":"Kopen & verkopen","Jobs":"Banen","Services":"Diensten","Wallet":"Portemonnee","Tickets":"Tickets","Accommodation":"Accommodatie","Ads":"Advertenties","Delivery":"Bezorging","Events":"Evenementen","Chat":"Chat","Languages":"Talen","Reviews":"Beoordelingen","Doctors & Pharmacies":"Artsen & apotheken","Support":"Ondersteuning","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Over HAVKAR","Create New Account":"Nieuw account maken","Already have an account?":"Heb je al een account?","Log In":"Inloggen","Safe • Secure • Trusted":"Veilig • Beveiligd • Vertrouwd","Home":"Home","Profile":"Profiel","Search":"Zoeken","Loading...":"Laden...","Messages":"Berichten","Saved":"Opgeslagen","All":"Alles"},"sv":{"Connect • Trade • Work • Help":"Anslut • Handla • Arbeta • Hjälp","Buy & Sell":"Köp & sälj","Jobs":"Jobb","Services":"Tjänster","Wallet":"Plånbok","Tickets":"Biljetter","Accommodation":"Boende","Ads":"Annonser","Delivery":"Leverans","Events":"Evenemang","Chat":"Chatt","Languages":"Språk","Reviews":"Recensioner","Doctors & Pharmacies":"Läkare & apotek","Support":"Support","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Om HAVKAR","Create New Account":"Skapa nytt konto","Already have an account?":"Har du redan ett konto?","Log In":"Logga in","Safe • Secure • Trusted":"Säker • Trygg • Pålitlig","Home":"Hem","Profile":"Profil","Search":"Sök","Loading...":"Laddar...","Messages":"Meddelanden","Saved":"Sparat","All":"Alla"},"pl":{"Connect • Trade • Work • Help":"Połącz • Handluj • Pracuj • Pomagaj","Buy & Sell":"Kup i sprzedaj","Jobs":"Praca","Services":"Usługi","Wallet":"Portfel","Tickets":"Bilety","Accommodation":"Zakwaterowanie","Ads":"Ogłoszenia","Delivery":"Dostawa","Events":"Wydarzenia","Chat":"Czat","Languages":"Języki","Reviews":"Opinie","Doctors & Pharmacies":"Lekarze i apteki","Support":"Wsparcie","HAVKAR AI":"HAVKAR AI","About HAVKAR":"O HAVKAR","Create New Account":"Utwórz nowe konto","Already have an account?":"Masz już konto?","Log In":"Zaloguj się","Safe • Secure • Trusted":"Bezpieczny • Chroniony • Zaufany","Home":"Strona główna","Profile":"Profil","Search":"Szukaj","Loading...":"Ładowanie...","Messages":"Wiadomości","Saved":"Zapisane","All":"Wszystkie"},"id":{"Connect • Trade • Work • Help":"Hubungkan • Dagang • Kerja • Bantu","Buy & Sell":"Beli & jual","Jobs":"Pekerjaan","Services":"Layanan","Wallet":"Dompet","Tickets":"Tiket","Accommodation":"Akomodasi","Ads":"Iklan","Delivery":"Pengiriman","Events":"Acara","Chat":"Obrolan","Languages":"Bahasa","Reviews":"Ulasan","Doctors & Pharmacies":"Dokter & apotek","Support":"Dukungan","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Tentang HAVKAR","Create New Account":"Buat akun baru","Already have an account?":"Sudah punya akun?","Log In":"Masuk","Safe • Secure • Trusted":"Aman • Terlindungi • Terpercaya","Home":"Beranda","Profile":"Profil","Search":"Cari","Loading...":"Memuat...","Messages":"Pesan","Saved":"Tersimpan","All":"Semua"},"zh":{"Connect • Trade • Work • Help":"连接 • 交易 • 工作 • 帮助","Buy & Sell":"买卖","Jobs":"工作","Services":"服务","Wallet":"钱包","Tickets":"票务","Accommodation":"住宿","Ads":"广告","Delivery":"配送","Events":"活动","Chat":"聊天","Languages":"语言","Reviews":"评价","Doctors & Pharmacies":"医生与药店","Support":"支持","HAVKAR AI":"HAVKAR AI","About HAVKAR":"关于 HAVKAR","Create New Account":"创建新账户","Already have an account?":"已有账户？","Log In":"登录","Safe • Secure • Trusted":"安全 • 可靠 • 可信","Home":"首页","Profile":"个人资料","Search":"搜索","Loading...":"加载中...","Messages":"消息","Saved":"已保存","All":"全部"},"ja":{"Connect • Trade • Work • Help":"つながる • 取引 • 働く • 助ける","Buy & Sell":"売買","Jobs":"求人","Services":"サービス","Wallet":"ウォレット","Tickets":"チケット","Accommodation":"宿泊","Ads":"広告","Delivery":"配達","Events":"イベント","Chat":"チャット","Languages":"言語","Reviews":"レビュー","Doctors & Pharmacies":"医師と薬局","Support":"サポート","HAVKAR AI":"HAVKAR AI","About HAVKAR":"HAVKARについて","Create New Account":"新しいアカウントを作成","Already have an account?":"すでにアカウントがありますか？","Log In":"ログイン","Safe • Secure • Trusted":"安全 • 安心 • 信頼","Home":"ホーム","Profile":"プロフィール","Search":"検索","Loading...":"読み込み中...","Messages":"メッセージ","Saved":"保存済み","All":"すべて"},"ko":{"Connect • Trade • Work • Help":"연결 • 거래 • 일 • 도움","Buy & Sell":"사고팔기","Jobs":"채용","Services":"서비스","Wallet":"지갑","Tickets":"티켓","Accommodation":"숙소","Ads":"광고","Delivery":"배송","Events":"이벤트","Chat":"채팅","Languages":"언어","Reviews":"리뷰","Doctors & Pharmacies":"의사 및 약국","Support":"지원","HAVKAR AI":"HAVKAR AI","About HAVKAR":"HAVKAR 소개","Create New Account":"새 계정 만들기","Already have an account?":"이미 계정이 있나요?","Log In":"로그인","Safe • Secure • Trusted":"안전 • 보안 • 신뢰","Home":"홈","Profile":"프로필","Search":"검색","Loading...":"로딩 중...","Messages":"메시지","Saved":"저장됨","All":"전체"},"hi":{"Connect • Trade • Work • Help":"जुड़ें • व्यापार • काम • मदद","Buy & Sell":"खरीदें और बेचें","Jobs":"नौकरियाँ","Services":"सेवाएँ","Wallet":"वॉलेट","Tickets":"टिकट","Accommodation":"आवास","Ads":"विज्ञापन","Delivery":"डिलीवरी","Events":"इवेंट","Chat":"चैट","Languages":"भाषाएँ","Reviews":"समीक्षाएँ","Doctors & Pharmacies":"डॉक्टर और फार्मेसी","Support":"सहायता","HAVKAR AI":"HAVKAR AI","About HAVKAR":"HAVKAR के बारे में","Create New Account":"नया खाता बनाएँ","Already have an account?":"पहले से खाता है?","Log In":"लॉग इन","Safe • Secure • Trusted":"सुरक्षित • सुरक्षित • भरोसेमंद","Home":"होम","Profile":"प्रोफ़ाइल","Search":"खोजें","Loading...":"लोड हो रहा है...","Messages":"संदेश","Saved":"सहेजा गया","All":"सभी"},"ru":{"Connect • Trade • Work • Help":"Связь • Торговля • Работа • Помощь","Buy & Sell":"Купить и продать","Jobs":"Работа","Services":"Услуги","Wallet":"Кошелёк","Tickets":"Билеты","Accommodation":"Жильё","Ads":"Объявления","Delivery":"Доставка","Events":"События","Chat":"Чат","Languages":"Языки","Reviews":"Отзывы","Doctors & Pharmacies":"Врачи и аптеки","Support":"Поддержка","HAVKAR AI":"HAVKAR AI","About HAVKAR":"О HAVKAR","Create New Account":"Создать новый аккаунт","Already have an account?":"Уже есть аккаунт?","Log In":"Войти","Safe • Secure • Trusted":"Безопасно • Защищено • Надёжно","Home":"Главная","Profile":"Профиль","Search":"Поиск","Loading...":"Загрузка...","Messages":"Сообщения","Saved":"Сохранено","All":"Все"},"ckb":{"Connect • Trade • Work • Help":"پەیوەندی • بازرگانی • کار • یارمەتی","Buy & Sell":"کڕین و فرۆشتن","Jobs":"کارەکان","Services":"خزمەتگوزارییەکان","Wallet":"جزدان","Tickets":"بلیت","Accommodation":"نیشتەجێبوون","Ads":"ڕیکلامەکان","Delivery":"گەیاندن","Events":"بۆنەکان","Chat":"گفتوگۆ","Languages":"زمانەکان","Reviews":"پێداچوونەوەکان","Doctors & Pharmacies":"پزیشکان و دەرمانخانەکان","Support":"پشتگیری","HAVKAR AI":"HAVKAR AI","About HAVKAR":"دەربارەی HAVKAR","Create New Account":"دروستکردنی هەژماری نوێ","Already have an account?":"هەژمارت هەیە؟","Log In":"چوونەژوورەوە","Safe • Secure • Trusted":"پارێزراو • دڵنیا • متمانەپێکراو","Home":"ماڵەوە","Profile":"پرۆفایل","Search":"گەڕان","Loading...":"بارکردن...","Messages":"نامەکان","Saved":"پاشەکەوت","All":"هەموو"},"kmr":{"Connect • Trade • Work • Help":"Girêdan • Bazirganî • Kar • Alîkarî","Buy & Sell":"Kirîn û Firotin","Jobs":"Kar","Services":"Xizmet","Wallet":"Cûzdan","Tickets":"Bilêt","Accommodation":"Cîwar","Ads":"Reklam","Delivery":"Radestkirin","Events":"Bûyer","Chat":"Chat","Languages":"Ziman","Reviews":"Nirxandin","Doctors & Pharmacies":"Bijîşk û dermanxane","Support":"Piştgirî","HAVKAR AI":"HAVKAR AI","About HAVKAR":"Der barê HAVKAR","Create New Account":"Hesabekî nû çêke","Already have an account?":"Hesabê te heye?","Log In":"Têkeve","Safe • Secure • Trusted":"Ewle • Parastî • Pêbawer","Home":"Mal","Profile":"Profîl","Search":"Lêgerîn","Loading...":"Tê barkirin...","Messages":"Peyam","Saved":"Tomarkirî","All":"Hemû"},"tr":{"Connect • Trade • Work • Help":"Bağlan • Ticaret • Çalış • Yardım","Buy & Sell":"Al & Sat","Jobs":"İşler","Services":"Hizmetler","Wallet":"Cüzdan","Tickets":"Biletler","Accommodation":"Konaklama","Ads":"İlanlar","Delivery":"Teslimat","Events":"Etkinlikler","Chat":"Sohbet","Languages":"Diller","Reviews":"Yorumlar","Doctors & Pharmacies":"Doktorlar ve eczaneler","Support":"Destek","HAVKAR AI":"HAVKAR AI","About HAVKAR":"HAVKAR hakkında","Create New Account":"Yeni hesap oluştur","Already have an account?":"Zaten hesabın var mı?","Log In":"Giriş yap","Safe • Secure • Trusted":"Güvenli • Korumalı • Güvenilir","Home":"Ana sayfa","Profile":"Profil","Search":"Ara","Loading...":"Yükleniyor...","Messages":"Mesajlar","Saved":"Kaydedilenler","All":"Tümü"},"ar":{"Connect • Trade • Work • Help":"تواصل • تجارة • عمل • مساعدة","Buy & Sell":"بيع وشراء","Jobs":"وظائف","Services":"خدمات","Wallet":"المحفظة","Tickets":"التذاكر","Accommodation":"الإقامة","Ads":"الإعلانات","Delivery":"التوصيل","Events":"الفعاليات","Chat":"الدردشة","Languages":"اللغات","Reviews":"المراجعات","Doctors & Pharmacies":"الأطباء والصيدليات","Support":"الدعم","HAVKAR AI":"HAVKAR AI","About HAVKAR":"حول HAVKAR","Create New Account":"إنشاء حساب جديد","Already have an account?":"هل لديك حساب؟","Log In":"تسجيل الدخول","Safe • Secure • Trusted":"آمن • محمي • موثوق","Home":"الرئيسية","Profile":"الملف","Search":"بحث","Loading...":"جارٍ التحميل...","Messages":"الرسائل","Saved":"المحفوظ","All":"الكل"},"fa":{"Connect • Trade • Work • Help":"ارتباط • تجارت • کار • کمک","Buy & Sell":"خرید و فروش","Jobs":"مشاغل","Services":"خدمات","Wallet":"کیف پول","Tickets":"بلیط","Accommodation":"اقامت","Ads":"آگهی‌ها","Delivery":"ارسال","Events":"رویدادها","Chat":"گفتگو","Languages":"زبان‌ها","Reviews":"نظرات","Doctors & Pharmacies":"پزشکان و داروخانه‌ها","Support":"پشتیبانی","HAVKAR AI":"HAVKAR AI","About HAVKAR":"درباره HAVKAR","Create New Account":"ایجاد حساب جدید","Already have an account?":"حساب دارید؟","Log In":"ورود","Safe • Secure • Trusted":"ایمن • مطمئن • قابل اعتماد","Home":"خانه","Profile":"پروفایل","Search":"جستجو","Loading...":"در حال بارگذاری...","Messages":"پیام‌ها","Saved":"ذخیره‌شده","All":"همه"},"ur":{"Connect • Trade • Work • Help":"رابطہ • تجارت • کام • مدد","Buy & Sell":"خرید و فروخت","Jobs":"نوکریاں","Services":"خدمات","Wallet":"والٹ","Tickets":"ٹکٹس","Accommodation":"رہائش","Ads":"اشتہارات","Delivery":"ڈیلیوری","Events":"ایونٹس","Chat":"چیٹ","Languages":"زبانیں","Reviews":"جائزے","Doctors & Pharmacies":"ڈاکٹرز اور فارمیسیز","Support":"سپورٹ","HAVKAR AI":"HAVKAR AI","About HAVKAR":"HAVKAR کے بارے میں","Create New Account":"نیا اکاؤنٹ بنائیں","Already have an account?":"پہلے سے اکاؤنٹ ہے؟","Log In":"لاگ ان","Safe • Secure • Trusted":"محفوظ • محفوظ • قابل اعتماد","Home":"ہوم","Profile":"پروفائل","Search":"تلاش","Loading...":"لوڈ ہو رہا ہے...","Messages":"پیغامات","Saved":"محفوظ","All":"سب"}},"marketplace":{"it":{"Search products, services...":"Cerca prodotti, servizi...","All countries":"Tutti i paesi","All cities":"Tutte le città","Min price":"Prezzo min","Max price":"Prezzo max","Latest listings":"Annunci recenti","Search results":"Risultati di ricerca","Saved listings":"Annunci salvati","Electronics":"Elettronica","Mobile Phones":"Telefoni cellulari"},"de":{"Search products, services...":"Produkte, Dienste suchen...","All countries":"Alle Länder","All cities":"Alle Städte","Min price":"Mindestpreis","Max price":"Höchstpreis","Latest listings":"Neueste Anzeigen","Search results":"Suchergebnisse","Saved listings":"Gespeicherte Anzeigen","Electronics":"Elektronik","Mobile Phones":"Handys"},"fr":{"Search products, services...":"Rechercher produits, services...","All countries":"Tous les pays","All cities":"Toutes les villes","Min price":"Prix min","Max price":"Prix max","Latest listings":"Annonces récentes","Search results":"Résultats de recherche","Saved listings":"Annonces enregistrées","Electronics":"Électronique","Mobile Phones":"Téléphones mobiles"},"es":{"Search products, services...":"Buscar productos, servicios...","All countries":"Todos los países","All cities":"Todas las ciudades","Min price":"Precio mín","Max price":"Precio máx","Latest listings":"Anuncios recientes","Search results":"Resultados de búsqueda","Saved listings":"Anuncios guardados","Electronics":"Electrónica","Mobile Phones":"Teléfonos móviles"},"pt":{"Search products, services...":"Pesquisar produtos, serviços...","All countries":"Todos os países","All cities":"Todas as cidades","Min price":"Preço mín","Max price":"Preço máx","Latest listings":"Anúncios recentes","Search results":"Resultados da pesquisa","Saved listings":"Anúncios salvos","Electronics":"Eletrônicos","Mobile Phones":"Telemóveis"},"nl":{"Search products, services...":"Zoek producten, diensten...","All countries":"Alle landen","All cities":"Alle steden","Min price":"Min. prijs","Max price":"Max. prijs","Latest listings":"Nieuwste advertenties","Search results":"Zoekresultaten","Saved listings":"Opgeslagen advertenties","Electronics":"Elektronica","Mobile Phones":"Mobiele telefoons"},"sv":{"Search products, services...":"Sök produkter, tjänster...","All countries":"Alla länder","All cities":"Alla städer","Min price":"Lägsta pris","Max price":"Högsta pris","Latest listings":"Senaste annonser","Search results":"Sökresultat","Saved listings":"Sparade annonser","Electronics":"Elektronik","Mobile Phones":"Mobiltelefoner"},"pl":{"Search products, services...":"Szukaj produktów, usług...","All countries":"Wszystkie kraje","All cities":"Wszystkie miasta","Min price":"Cena min","Max price":"Cena maks","Latest listings":"Najnowsze ogłoszenia","Search results":"Wyniki wyszukiwania","Saved listings":"Zapisane ogłoszenia","Electronics":"Elektronika","Mobile Phones":"Telefony komórkowe"},"id":{"Search products, services...":"Cari produk, layanan...","All countries":"Semua negara","All cities":"Semua kota","Min price":"Harga min","Max price":"Harga maks","Latest listings":"Listing terbaru","Search results":"Hasil pencarian","Saved listings":"Listing tersimpan","Electronics":"Elektronik","Mobile Phones":"Ponsel"},"zh":{"Search products, services...":"搜索产品、服务...","All countries":"所有国家","All cities":"所有城市","Min price":"最低价","Max price":"最高价","Latest listings":"最新列表","Search results":"搜索结果","Saved listings":"已保存列表","Electronics":"电子产品","Mobile Phones":"手机"},"ja":{"Search products, services...":"製品・サービスを検索...","All countries":"すべての国","All cities":"すべての都市","Min price":"最低価格","Max price":"最高価格","Latest listings":"最新の掲載","Search results":"検索結果","Saved listings":"保存した掲載","Electronics":"電子機器","Mobile Phones":"携帯電話"},"ko":{"Search products, services...":"제품, 서비스 검색...","All countries":"모든 국가","All cities":"모든 도시","Min price":"최저가","Max price":"최고가","Latest listings":"최신 목록","Search results":"검색 결과","Saved listings":"저장된 목록","Electronics":"전자제품","Mobile Phones":"휴대전화"},"hi":{"Search products, services...":"उत्पाद, सेवाएँ खोजें...","All countries":"सभी देश","All cities":"सभी शहर","Min price":"न्यूनतम मूल्य","Max price":"अधिकतम मूल्य","Latest listings":"नवीनतम सूची","Search results":"खोज परिणाम","Saved listings":"सहेजी गई सूची","Electronics":"इलेक्ट्रॉनिक्स","Mobile Phones":"मोबाइल फ़ोन"},"ru":{"Search products, services...":"Поиск товаров, услуг...","All countries":"Все страны","All cities":"Все города","Min price":"Мин. цена","Max price":"Макс. цена","Latest listings":"Последние объявления","Search results":"Результаты поиска","Saved listings":"Сохранённые объявления","Electronics":"Электроника","Mobile Phones":"Мобильные телефоны"},"ckb":{"Search products, services...":"گەڕان بۆ کاڵا و خزمەتگوزاری...","All countries":"هەموو وڵاتەکان","All cities":"هەموو شارەکان","Min price":"کەمترین نرخ","Max price":"زۆرترین نرخ","Latest listings":"نوێترین ئاگاهییەکان","Search results":"ئەنجامی گەڕان","Saved listings":"ئاگاهییە پاشەکەوتکراوەکان","Electronics":"ئەلیکترۆنیک","Mobile Phones":"مۆبایل"},"kmr":{"Search products, services...":"Li berhem û xizmetan bigere...","All countries":"Hemû welat","All cities":"Hemû bajar","Min price":"Biha herî kêm","Max price":"Biha herî zêde","Latest listings":"Ragihandinên nû","Search results":"Encama lêgerînê","Saved listings":"Ragihandinên tomarkirî","Electronics":"Elektronîk","Mobile Phones":"Telefonên destan"},"tr":{"Search products, services...":"Ürün, hizmet ara...","All countries":"Tüm ülkeler","All cities":"Tüm şehirler","Min price":"Min fiyat","Max price":"Maks fiyat","Latest listings":"Son ilanlar","Search results":"Arama sonuçları","Saved listings":"Kaydedilen ilanlar","Electronics":"Elektronik","Mobile Phones":"Cep telefonları"},"ar":{"Search products, services...":"ابحث عن منتجات وخدمات...","All countries":"كل البلدان","All cities":"كل المدن","Min price":"أقل سعر","Max price":"أعلى سعر","Latest listings":"أحدث الإعلانات","Search results":"نتائج البحث","Saved listings":"الإعلانات المحفوظة","Electronics":"إلكترونيات","Mobile Phones":"هواتف محمولة"},"fa":{"Search products, services...":"جستجوی کالا و خدمات...","All countries":"همه کشورها","All cities":"همه شهرها","Min price":"حداقل قیمت","Max price":"حداکثر قیمت","Latest listings":"تازه‌ترین آگهی‌ها","Search results":"نتایج جستجو","Saved listings":"آگهی‌های ذخیره‌شده","Electronics":"الکترونیک","Mobile Phones":"موبایل"},"ur":{"Search products, services...":"مصنوعات، خدمات تلاش کریں...","All countries":"تمام ممالک","All cities":"تمام شہر","Min price":"کم از کم قیمت","Max price":"زیادہ سے زیادہ قیمت","Latest listings":"تازہ ترین فہرستیں","Search results":"تلاش کے نتائج","Saved listings":"محفوظ فہرستیں","Electronics":"الیکٹرانکس","Mobile Phones":"موبائل فونز"}},"messaging":{"it":{"Auto Translate":"Traduzione automatica","Auto Translate: Off":"Traduzione automatica: Off","Auto Translate: On":"Traduzione automatica: On","Block user":"Blocca utente","No notifications":"Nessuna notifica"},"de":{"Auto Translate":"Automatische Übersetzung","Auto Translate: Off":"Automatische Übersetzung: Aus","Auto Translate: On":"Automatische Übersetzung: An","Block user":"Benutzer blockieren","No notifications":"Keine Benachrichtigungen"},"fr":{"Auto Translate":"Traduction automatique","Auto Translate: Off":"Traduction automatique : Off","Auto Translate: On":"Traduction automatique : On","Block user":"Bloquer l’utilisateur","No notifications":"Aucune notification"},"es":{"Auto Translate":"Traducción automática","Auto Translate: Off":"Traducción automática: Off","Auto Translate: On":"Traducción automática: On","Block user":"Bloquear usuario","No notifications":"Sin notificaciones"},"pt":{"Auto Translate":"Tradução automática","Auto Translate: Off":"Tradução automática: Off","Auto Translate: On":"Tradução automática: On","Block user":"Bloquear usuário","No notifications":"Sem notificações"},"nl":{"Auto Translate":"Automatische vertaling","Auto Translate: Off":"Automatische vertaling: Uit","Auto Translate: On":"Automatische vertaling: Aan","Block user":"Gebruiker blokkeren","No notifications":"Geen meldingen"},"sv":{"Auto Translate":"Automatisk översättning","Auto Translate: Off":"Automatisk översättning: Av","Auto Translate: On":"Automatisk översättning: På","Block user":"Blockera användare","No notifications":"Inga aviseringar"},"pl":{"Auto Translate":"Automatyczne tłumaczenie","Auto Translate: Off":"Automatyczne tłumaczenie: Wył.","Auto Translate: On":"Automatyczne tłumaczenie: Wł.","Block user":"Zablokuj użytkownika","No notifications":"Brak powiadomień"},"id":{"Auto Translate":"Terjemahan otomatis","Auto Translate: Off":"Terjemahan otomatis: Mati","Auto Translate: On":"Terjemahan otomatis: Aktif","Block user":"Blokir pengguna","No notifications":"Tidak ada notifikasi"},"zh":{"Auto Translate":"自动翻译","Auto Translate: Off":"自动翻译：关","Auto Translate: On":"自动翻译：开","Block user":"屏蔽用户","No notifications":"无通知"},"ja":{"Auto Translate":"自動翻訳","Auto Translate: Off":"自動翻訳：オフ","Auto Translate: On":"自動翻訳：オン","Block user":"ユーザーをブロック","No notifications":"通知なし"},"ko":{"Auto Translate":"자동 번역","Auto Translate: Off":"자동 번역: 끔","Auto Translate: On":"자동 번역: 켬","Block user":"사용자 차단","No notifications":"알림 없음"},"hi":{"Auto Translate":"स्वचालित अनुवाद","Auto Translate: Off":"स्वचालित अनुवाद: बंद","Auto Translate: On":"स्वचालित अनुवाद: चालू","Block user":"उपयोगकर्ता ब्लॉक करें","No notifications":"कोई सूचना नहीं"},"ru":{"Auto Translate":"Автоперевод","Auto Translate: Off":"Автоперевод: Выкл","Auto Translate: On":"Автоперевод: Вкл","Block user":"Заблокировать пользователя","No notifications":"Нет уведомлений"},"ckb":{"Auto Translate":"وەرگێڕانی خۆکار","Auto Translate: Off":"وەرگێڕانی خۆکار: ناکارا","Auto Translate: On":"وەرگێڕانی خۆکار: کارا","Block user":"بلۆککردنی بەکارهێنەر","No notifications":"ئاگادارکردنەوە نییە"},"kmr":{"Auto Translate":"Wergera otomatîk","Auto Translate: Off":"Wergera otomatîk: Girtî","Auto Translate: On":"Wergera otomatîk: Vekirî","Block user":"Bikarhênerê asteng bike","No notifications":"Agahdarî tune"},"tr":{"Auto Translate":"Otomatik çeviri","Auto Translate: Off":"Otomatik çeviri: Kapalı","Auto Translate: On":"Otomatik çeviri: Açık","Block user":"Kullanıcıyı engelle","No notifications":"Bildirim yok"},"ar":{"Auto Translate":"ترجمة تلقائية","Auto Translate: Off":"ترجمة تلقائية: إيقاف","Auto Translate: On":"ترجمة تلقائية: تشغيل","Block user":"حظر المستخدم","No notifications":"لا إشعارات"},"fa":{"Auto Translate":"ترجمه خودکار","Auto Translate: Off":"ترجمه خودکار: خاموش","Auto Translate: On":"ترجمه خودکار: روشن","Block user":"مسدود کردن کاربر","No notifications":"اعلانی نیست"},"ur":{"Auto Translate":"خودکار ترجمہ","Auto Translate: Off":"خودکار ترجمہ: بند","Auto Translate: On":"خودکار ترجمہ: آن","Block user":"صارف کو بلاک کریں","No notifications":"کوئی اطلاع نہیں"}},"map":{"it":{"Map":"Mappa","Search this area":"Cerca in quest’area","Use my location":"Usa la mia posizione","Search place":"Cerca luogo","Directions":"Indicazioni","No mapped results in this view":"Nessun risultato mappato in questa vista","Location permission denied":"Permesso posizione negato","OpenStreetMap tiles":"Tessere OpenStreetMap","Display currency":"Valuta visualizzata","Charge currency":"Valuta di addebito","Settlement currency":"Valuta di regolamento","Live payments paused":"Pagamenti live in pausa","Help for this section":"Aiuto per questa sezione","Targeting radius (km)":"Raggio di targeting (km)"},"de":{"Map":"Karte","Search this area":"In diesem Bereich suchen","Use my location":"Meinen Standort verwenden","Search place":"Ort suchen","Directions":"Wegbeschreibung","No mapped results in this view":"Keine kartierten Ergebnisse in dieser Ansicht","Location permission denied":"Standortberechtigung verweigert","OpenStreetMap tiles":"OpenStreetMap-Kacheln","Display currency":"Anzeigewährung","Charge currency":"Abrechnungswährung","Settlement currency":"Abwicklungswährung","Live payments paused":"Live-Zahlungen pausiert","Help for this section":"Hilfe zu diesem Bereich","Targeting radius (km)":"Zielradius (km)"},"fr":{"Map":"Carte","Search this area":"Rechercher dans cette zone","Use my location":"Utiliser ma position","Search place":"Rechercher un lieu","Directions":"Itinéraire","No mapped results in this view":"Aucun résultat cartographié dans cette vue","Location permission denied":"Permission de localisation refusée","OpenStreetMap tiles":"Tuiles OpenStreetMap","Display currency":"Devise d’affichage","Charge currency":"Devise de facturation","Settlement currency":"Devise de règlement","Live payments paused":"Paiements live en pause","Help for this section":"Aide pour cette section","Targeting radius (km)":"Rayon de ciblage (km)"},"es":{"Map":"Mapa","Search this area":"Buscar en esta zona","Use my location":"Usar mi ubicación","Search place":"Buscar lugar","Directions":"Indicaciones","No mapped results in this view":"No hay resultados en el mapa en esta vista","Location permission denied":"Permiso de ubicación denegado","OpenStreetMap tiles":"Teselas OpenStreetMap","Display currency":"Moneda de visualización","Charge currency":"Moneda de cargo","Settlement currency":"Moneda de liquidación","Live payments paused":"Pagos en vivo en pausa","Help for this section":"Ayuda para esta sección","Targeting radius (km)":"Radio de segmentación (km)"},"pt":{"Map":"Mapa","Search this area":"Pesquisar nesta área","Use my location":"Usar minha localização","Search place":"Pesquisar local","Directions":"Direções","No mapped results in this view":"Sem resultados mapeados nesta vista","Location permission denied":"Permissão de localização negada","OpenStreetMap tiles":"Tiles OpenStreetMap","Display currency":"Moeda de exibição","Charge currency":"Moeda de cobrança","Settlement currency":"Moeda de liquidação","Live payments paused":"Pagamentos ao vivo pausados","Help for this section":"Ajuda para esta secção","Targeting radius (km)":"Raio de segmentação (km)"},"nl":{"Map":"Kaart","Search this area":"Zoek in dit gebied","Use my location":"Mijn locatie gebruiken","Search place":"Plaats zoeken","Directions":"Route","No mapped results in this view":"Geen kaartresultaten in deze weergave","Location permission denied":"Locatietoestemming geweigerd","OpenStreetMap tiles":"OpenStreetMap-tegels","Display currency":"Weergavevaluta","Charge currency":"Afrekeningsvaluta","Settlement currency":"Afwikkelingsvaluta","Live payments paused":"Live betalingen gepauzeerd","Help for this section":"Help voor dit gedeelte","Targeting radius (km)":"Targetingstraal (km)"},"sv":{"Map":"Karta","Search this area":"Sök i detta område","Use my location":"Använd min plats","Search place":"Sök plats","Directions":"Vägbeskrivning","No mapped results in this view":"Inga kartlagda resultat i den här vyn","Location permission denied":"Platsbehörighet nekad","OpenStreetMap tiles":"OpenStreetMap-rutor","Display currency":"Visningsvaluta","Charge currency":"Debiteringsvaluta","Settlement currency":"Avräkningsvaluta","Live payments paused":"Livebetalningar pausade","Help for this section":"Hjälp för det här avsnittet","Targeting radius (km)":"Inriktningsradie (km)"},"pl":{"Map":"Mapa","Search this area":"Szukaj w tym obszarze","Use my location":"Użyj mojej lokalizacji","Search place":"Szukaj miejsca","Directions":"Trasa","No mapped results in this view":"Brak wyników na mapie w tym widoku","Location permission denied":"Odmowa lokalizacji","OpenStreetMap tiles":"Kafelki OpenStreetMap","Display currency":"Waluta wyświetlana","Charge currency":"Waluta obciążenia","Settlement currency":"Waluta rozliczenia","Live payments paused":"Płatności na żywo wstrzymane","Help for this section":"Pomoc do tej sekcji","Targeting radius (km)":"Promień targetowania (km)"},"id":{"Map":"Peta","Search this area":"Cari di area ini","Use my location":"Gunakan lokasi saya","Search place":"Cari tempat","Directions":"Petunjuk arah","No mapped results in this view":"Tidak ada hasil peta di tampilan ini","Location permission denied":"Izin lokasi ditolak","OpenStreetMap tiles":"Tile OpenStreetMap","Display currency":"Mata uang tampilan","Charge currency":"Mata uang penagihan","Settlement currency":"Mata uang settlement","Live payments paused":"Pembayaran langsung dijeda","Help for this section":"Bantuan untuk bagian ini","Targeting radius (km)":"Radius penargetan (km)"},"zh":{"Map":"地图","Search this area":"在此区域搜索","Use my location":"使用我的位置","Search place":"搜索地点","Directions":"路线","No mapped results in this view":"此视图没有地图结果","Location permission denied":"位置权限被拒绝","OpenStreetMap tiles":"OpenStreetMap 图块","Display currency":"显示货币","Charge currency":"扣款货币","Settlement currency":"结算货币","Live payments paused":"实时支付已暂停","Help for this section":"本版块帮助","Targeting radius (km)":"定向半径（公里）"},"ja":{"Map":"地図","Search this area":"この範囲で検索","Use my location":"現在地を使う","Search place":"場所を検索","Directions":"道案内","No mapped results in this view":"この表示に地図結果はありません","Location permission denied":"位置情報の許可が拒否されました","OpenStreetMap tiles":"OpenStreetMapタイル","Display currency":"表示通貨","Charge currency":"課金通貨","Settlement currency":"決済通貨","Live payments paused":"ライブ決済は一時停止中","Help for this section":"このセクションのヘルプ","Targeting radius (km)":"ターゲティング半径（km）"},"ko":{"Map":"지도","Search this area":"이 영역에서 검색","Use my location":"내 위치 사용","Search place":"장소 검색","Directions":"길찾기","No mapped results in this view":"이 보기에 지도 결과가 없습니다","Location permission denied":"위치 권한이 거부됨","OpenStreetMap tiles":"OpenStreetMap 타일","Display currency":"표시 통화","Charge currency":"청구 통화","Settlement currency":"정산 통화","Live payments paused":"실시간 결제 일시중지","Help for this section":"이 섹션 도움말","Targeting radius (km)":"타겟팅 반경(km)"},"hi":{"Map":"मानचित्र","Search this area":"इस क्षेत्र में खोजें","Use my location":"मेरी लोकेशन उपयोग करें","Search place":"स्थान खोजें","Directions":"दिशा-निर्देश","No mapped results in this view":"इस दृश्य में कोई मानचित्र परिणाम नहीं","Location permission denied":"लोकेशन अनुमति अस्वीकृत","OpenStreetMap tiles":"OpenStreetMap टाइल","Display currency":"प्रदर्शन मुद्रा","Charge currency":"चार्ज मुद्रा","Settlement currency":"निपटान मुद्रा","Live payments paused":"लाइव भुगतान रोके गए","Help for this section":"इस अनुभाग के लिए सहायता","Targeting radius (km)":"टार्गेटिंग त्रिज्या (किमी)"},"ru":{"Map":"Карта","Search this area":"Искать в этой области","Use my location":"Использовать моё местоположение","Search place":"Поиск места","Directions":"Маршрут","No mapped results in this view":"В этом виде нет отмеченных на карте результатов","Location permission denied":"Разрешение на геолокацию отклонено","OpenStreetMap tiles":"Тайлы OpenStreetMap","Display currency":"Валюта отображения","Charge currency":"Валюта списания","Settlement currency":"Валюта расчёта","Live payments paused":"Живые платежи приостановлены","Help for this section":"Справка по этому разделу","Targeting radius (km)":"Радиус таргетинга (км)"},"ckb":{"Map":"نەخشە","Search this area":"لەم ناوچەیە بگەڕێ","Use my location":"شوێنی من بەکاربهێنە","Search place":"گەڕان بۆ شوێن","Directions":"ڕێنیشاندان","No mapped results in this view":"هیچ ئەنجامی نەخشە لەم بینینەدا نییە","Location permission denied":"مۆڵەتی شوێن ڕەتکرایەوە","OpenStreetMap tiles":"تایلەکانی OpenStreetMap","Display currency":"دراوی پیشاندان","Charge currency":"دراوی وەرگرتن","Settlement currency":"دراوی یەکلاکردنەوە","Live payments paused":"پارەدانی زیندوو وەستێنراوە","Help for this section":"یارمەتی بۆ ئەم بەشە","Targeting radius (km)":"نیوەتیرەی ئامانج (کم)"},"kmr":{"Map":"Nexşe","Search this area":"Li vê herêmê bigere","Use my location":"Cihê min bikar bîne","Search place":"Cih bigere","Directions":"Rêberî","No mapped results in this view":"Di vê dîtinê de encamên nexşeyê nîn in","Location permission denied":"Destûra cihê hate redkirin","OpenStreetMap tiles":"Pelên OpenStreetMap","Display currency":"Diravê nîşandanê","Charge currency":"Diravê stendinê","Settlement currency":"Diravê hesabkirinê","Live payments paused":"Dayinên zindî rawestandî ne","Help for this section":"Alîkarî ji bo vê beşê","Targeting radius (km)":"Nîvê çembera hedefê (km)"},"tr":{"Map":"Harita","Search this area":"Bu alanda ara","Use my location":"Konumumu kullan","Search place":"Yer ara","Directions":"Yol tarifi","No mapped results in this view":"Bu görünümde haritalanmış sonuç yok","Location permission denied":"Konum izni reddedildi","OpenStreetMap tiles":"OpenStreetMap döşemeleri","Display currency":"Görüntüleme para birimi","Charge currency":"Tahsilat para birimi","Settlement currency":"Uzlaşma para birimi","Live payments paused":"Canlı ödemeler duraklatıldı","Help for this section":"Bu bölüm için yardım","Targeting radius (km)":"Hedefleme yarıçapı (km)"},"ar":{"Map":"الخريطة","Search this area":"ابحث في هذه المنطقة","Use my location":"استخدم موقعي","Search place":"ابحث عن مكان","Directions":"الاتجاهات","No mapped results in this view":"لا توجد نتائج على الخريطة في هذا العرض","Location permission denied":"تم رفض إذن الموقع","OpenStreetMap tiles":"بلاطات OpenStreetMap","Display currency":"عملة العرض","Charge currency":"عملة التحصيل","Settlement currency":"عملة التسوية","Live payments paused":"المدفوعات المباشرة متوقفة","Help for this section":"مساعدة لهذا القسم","Targeting radius (km)":"نصف قطر الاستهداف (كم)"},"fa":{"Map":"نقشه","Search this area":"جستجو در این محدوده","Use my location":"از موقعیت من استفاده کن","Search place":"جستجوی مکان","Directions":"مسیریابی","No mapped results in this view":"در این نما نتیجه‌ای روی نقشه نیست","Location permission denied":"مجوز موقعیت رد شد","OpenStreetMap tiles":"کاشی‌های OpenStreetMap","Display currency":"ارز نمایشی","Charge currency":"ارز برداشت","Settlement currency":"ارز تسویه","Live payments paused":"پرداخت‌های زنده متوقف است","Help for this section":"راهنمای این بخش","Targeting radius (km)":"شعاع هدف‌گیری (کیلومتر)"},"ur":{"Map":"نقشہ","Search this area":"اس علاقے میں تلاش کریں","Use my location":"میری لوکیشن استعمال کریں","Search place":"جگہ تلاش کریں","Directions":"راستے","No mapped results in this view":"اس منظر میں کوئی نقشہ نتیجہ نہیں","Location permission denied":"مقام کی اجازت مسترد","OpenStreetMap tiles":"OpenStreetMap ٹائلز","Display currency":"ڈسپلے کرنسی","Charge currency":"چارج کرنسی","Settlement currency":"سیٹلمنٹ کرنسی","Live payments paused":"لائیو ادائیگیاں معطل","Help for this section":"اس سیکشن کے لیے مدد","Targeting radius (km)":"ٹارگٹنگ رداس (کلومیٹر)"}},"delivery":{"it":{"Request Delivery":"Richiedi consegna","Pickup Address *":"Indirizzo di ritiro *","Delivery Address *":"Indirizzo di consegna *","Active Deliveries":"Consegne attive","Recent Deliveries":"Consegne recenti","Become a Driver":"Diventa un corriere","History":"Cronologia","Accept job":"Accetta incarico","Picked up":"Ritirato","In transit":"In transito","Delivered":"Consegnato","Cancelled":"Annullato"},"de":{"Request Delivery":"Lieferung anfordern","Pickup Address *":"Abholadresse *","Delivery Address *":"Lieferadresse *","Active Deliveries":"Aktive Lieferungen","Recent Deliveries":"Letzte Lieferungen","Become a Driver":"Fahrer werden","History":"Verlauf","Accept job":"Auftrag annehmen","Picked up":"Abgeholt","In transit":"Unterwegs","Delivered":"Zugestellt","Cancelled":"Storniert"},"fr":{"Request Delivery":"Demander une livraison","Pickup Address *":"Adresse de ramassage *","Delivery Address *":"Adresse de livraison *","Active Deliveries":"Livraisons actives","Recent Deliveries":"Livraisons récentes","Become a Driver":"Devenir livreur","History":"Historique","Accept job":"Accepter la course","Picked up":"Récupéré","In transit":"En transit","Delivered":"Livré","Cancelled":"Annulé"},"es":{"Request Delivery":"Solicitar entrega","Pickup Address *":"Dirección de recogida *","Delivery Address *":"Dirección de entrega *","Active Deliveries":"Entregas activas","Recent Deliveries":"Entregas recientes","Become a Driver":"Conviértete en conductor","History":"Historial","Accept job":"Aceptar trabajo","Picked up":"Recogido","In transit":"En tránsito","Delivered":"Entregado","Cancelled":"Cancelado"},"pt":{"Request Delivery":"Solicitar entrega","Pickup Address *":"Endereço de coleta *","Delivery Address *":"Endereço de entrega *","Active Deliveries":"Entregas ativas","Recent Deliveries":"Entregas recentes","Become a Driver":"Torne-se motorista","History":"Histórico","Accept job":"Aceitar trabalho","Picked up":"Recolhido","In transit":"Em trânsito","Delivered":"Entregue","Cancelled":"Cancelado"},"nl":{"Request Delivery":"Bezorging aanvragen","Pickup Address *":"Ophaaladres *","Delivery Address *":"Bezorgadres *","Active Deliveries":"Actieve bezorgingen","Recent Deliveries":"Recente bezorgingen","Become a Driver":"Word bezorger","History":"Geschiedenis","Accept job":"Opdracht accepteren","Picked up":"Opgehaald","In transit":"Onderweg","Delivered":"Bezorgd","Cancelled":"Geannuleerd"},"sv":{"Request Delivery":"Beställ leverans","Pickup Address *":"Upphämtningsadress *","Delivery Address *":"Leveransadress *","Active Deliveries":"Aktiva leveranser","Recent Deliveries":"Senaste leveranser","Become a Driver":"Bli förare","History":"Historik","Accept job":"Acceptera jobb","Picked up":"Upphämtad","In transit":"Under transport","Delivered":"Levererad","Cancelled":"Avbruten"},"pl":{"Request Delivery":"Zamów dostawę","Pickup Address *":"Adres odbioru *","Delivery Address *":"Adres dostawy *","Active Deliveries":"Aktywne dostawy","Recent Deliveries":"Ostatnie dostawy","Become a Driver":"Zostań kierowcą","History":"Historia","Accept job":"Przyjmij zlecenie","Picked up":"Odebrane","In transit":"W drodze","Delivered":"Dostarczono","Cancelled":"Anulowano"},"id":{"Request Delivery":"Minta pengiriman","Pickup Address *":"Alamat penjemputan *","Delivery Address *":"Alamat pengiriman *","Active Deliveries":"Pengiriman aktif","Recent Deliveries":"Pengiriman terbaru","Become a Driver":"Jadi pengemudi","History":"Riwayat","Accept job":"Terima pekerjaan","Picked up":"Diambil","In transit":"Dalam perjalanan","Delivered":"Terkirim","Cancelled":"Dibatalkan"},"zh":{"Request Delivery":"请求配送","Pickup Address *":"取件地址 *","Delivery Address *":"送达地址 *","Active Deliveries":"进行中的配送","Recent Deliveries":"最近配送","Become a Driver":"成为司机","History":"历史","Accept job":"接受任务","Picked up":"已取件","In transit":"运送中","Delivered":"已送达","Cancelled":"已取消"},"ja":{"Request Delivery":"配達を依頼","Pickup Address *":"集荷住所 *","Delivery Address *":"配達先住所 *","Active Deliveries":"進行中の配達","Recent Deliveries":"最近の配達","Become a Driver":"ドライバーになる","History":"履歴","Accept job":"依頼を受ける","Picked up":"集荷済み","In transit":"配送中","Delivered":"配達完了","Cancelled":"キャンセル済み"},"ko":{"Request Delivery":"배송 요청","Pickup Address *":"픽업 주소 *","Delivery Address *":"배송 주소 *","Active Deliveries":"진행 중 배송","Recent Deliveries":"최근 배송","Become a Driver":"드라이버 되기","History":"기록","Accept job":"작업 수락","Picked up":"픽업 완료","In transit":"배송 중","Delivered":"배송 완료","Cancelled":"취소됨"},"hi":{"Request Delivery":"डिलीवरी अनुरोध","Pickup Address *":"पिकअप पता *","Delivery Address *":"डिलीवरी पता *","Active Deliveries":"सक्रिय डिलीवरी","Recent Deliveries":"हाल की डिलीवरी","Become a Driver":"ड्राइवर बनें","History":"इतिहास","Accept job":"जॉब स्वीकारें","Picked up":"पिकअप हो गया","In transit":"रास्ते में","Delivered":"डिलीवर हो गया","Cancelled":"रद्द"},"ru":{"Request Delivery":"Заказать доставку","Pickup Address *":"Адрес получения *","Delivery Address *":"Адрес доставки *","Active Deliveries":"Активные доставки","Recent Deliveries":"Недавние доставки","Become a Driver":"Стать водителем","History":"История","Accept job":"Принять заказ","Picked up":"Забрано","In transit":"В пути","Delivered":"Доставлено","Cancelled":"Отменено"},"ckb":{"Request Delivery":"داواکردنی گەیاندن","Pickup Address *":"ناونیشانی وەرگرتن *","Delivery Address *":"ناونیشانی گەیاندن *","Active Deliveries":"گەیاندنی چالاک","Recent Deliveries":"گەیاندنی دوایی","Become a Driver":"ببە بە شۆفێر","History":"مێژوو","Accept job":"قبوڵکردنی کار","Picked up":"وەرگیرا","In transit":"لە ڕێگادایە","Delivered":"گەیەندرا","Cancelled":"هەڵوەشێنرایەوە"},"kmr":{"Request Delivery":"Radestkirinê bixwaze","Pickup Address *":"Navnîşana stendinê *","Delivery Address *":"Navnîşana radestkirinê *","Active Deliveries":"Radestkirinên çalak","Recent Deliveries":"Radestkirinên dawî","Become a Driver":"Bibe ajoker","History":"Dîrok","Accept job":"Karê qebûl bike","Picked up":"Hate stendin","In transit":"Di rê de ye","Delivered":"Hate radestkirin","Cancelled":"Hate betalkirin"},"tr":{"Request Delivery":"Teslimat iste","Pickup Address *":"Alım adresi *","Delivery Address *":"Teslimat adresi *","Active Deliveries":"Aktif teslimatlar","Recent Deliveries":"Son teslimatlar","Become a Driver":"Sürücü ol","History":"Geçmiş","Accept job":"İşi kabul et","Picked up":"Alındı","In transit":"Yolda","Delivered":"Teslim edildi","Cancelled":"İptal edildi"},"ar":{"Request Delivery":"طلب توصيل","Pickup Address *":"عنوان الاستلام *","Delivery Address *":"عنوان التسليم *","Active Deliveries":"عمليات التوصيل النشطة","Recent Deliveries":"عمليات التوصيل الأخيرة","Become a Driver":"كن سائقًا","History":"السجل","Accept job":"قبول المهمة","Picked up":"تم الاستلام","In transit":"قيد النقل","Delivered":"تم التسليم","Cancelled":"ملغى"},"fa":{"Request Delivery":"درخواست ارسال","Pickup Address *":"آدرس برداشت *","Delivery Address *":"آدرس تحویل *","Active Deliveries":"ارسال‌های فعال","Recent Deliveries":"ارسال‌های اخیر","Become a Driver":"راننده شو","History":"تاریخچه","Accept job":"پذیرش کار","Picked up":"برداشت شد","In transit":"در مسیر","Delivered":"تحویل شد","Cancelled":"لغو شد"},"ur":{"Request Delivery":"ڈیلیوری کی درخواست","Pickup Address *":"پک اپ پتہ *","Delivery Address *":"ڈیلیوری پتہ *","Active Deliveries":"فعال ڈیلیوریز","Recent Deliveries":"حالیہ ڈیلیوریز","Become a Driver":"ڈرائیور بنیں","History":"تاریخچہ","Accept job":"جاب قبول کریں","Picked up":"پک اپ ہو گیا","In transit":"راستے میں","Delivered":"ڈیلیور ہو گیا","Cancelled":"منسوخ"}},"payments":{"it":{"133 presentment currencies":"133 valute di visualizzazione","XLM rail separate":"Binario XLM separato"},"de":{"133 presentment currencies":"133 Anzeigewährungen","XLM rail separate":"Separates XLM-Gleis"},"fr":{"133 presentment currencies":"133 devises d’affichage","XLM rail separate":"Rail XLM séparé"},"es":{"133 presentment currencies":"133 monedas de visualización","XLM rail separate":"Carril XLM separado"},"pt":{"133 presentment currencies":"133 moedas de exibição","XLM rail separate":"Trilho XLM separado"},"nl":{"133 presentment currencies":"133 weergavevaluta’s","XLM rail separate":"Aparte XLM-rail"},"sv":{"133 presentment currencies":"133 visningsvalutor","XLM rail separate":"Separat XLM-spår"},"pl":{"133 presentment currencies":"133 waluty wyświetlane","XLM rail separate":"Osobna szyna XLM"},"id":{"133 presentment currencies":"133 mata uang tampilan","XLM rail separate":"Jalur XLM terpisah"},"zh":{"133 presentment currencies":"133 种显示货币","XLM rail separate":"独立 XLM 通道"},"ja":{"133 presentment currencies":"133の表示通貨","XLM rail separate":"XLMレールは別"},"ko":{"133 presentment currencies":"133개 표시 통화","XLM rail separate":"별도 XLM 레일"},"hi":{"133 presentment currencies":"133 प्रदर्शन मुद्राएँ","XLM rail separate":"अलग XLM रेल"},"ru":{"133 presentment currencies":"133 валюты отображения","XLM rail separate":"Отдельный рельс XLM"},"ckb":{"133 presentment currencies":"١٣٣ دراوی پیشاندان","XLM rail separate":"ڕێڕەوی XLM جیاواز"},"kmr":{"133 presentment currencies":"133 diravên nîşandanê","XLM rail separate":"Rêça XLM ya cuda"},"tr":{"133 presentment currencies":"133 görüntüleme para birimi","XLM rail separate":"Ayrı XLM rayı"},"ar":{"133 presentment currencies":"133 عملة عرض","XLM rail separate":"مسار XLM منفصل"},"fa":{"133 presentment currencies":"۱۳۳ ارز نمایشی","XLM rail separate":"ریل جداگانه XLM"},"ur":{"133 presentment currencies":"۱۳۳ ڈسپلے کرنسیز","XLM rail separate":"علیحدہ XLM ریل"}},"tickets":{"it":{"Flights":"Voli","Train":"Treno","Bus":"Bus","Ferry":"Traghetto","Awaiting partner access":"In attesa di accesso partner","From":"Da","To":"A","Departure date":"Data di partenza","Search journeys":"Cerca viaggi","Partner booking gated":"Prenotazione partner bloccata","Open Omio affiliate search":"Apri ricerca affiliato Omio"},"de":{"Flights":"Flüge","Train":"Zug","Bus":"Bus","Ferry":"Fähre","Awaiting partner access":"Wartet auf Partnerzugang","From":"Von","To":"Nach","Departure date":"Abfahrtsdatum","Search journeys":"Fahrten suchen","Partner booking gated":"Partnerbuchung gesperrt","Open Omio affiliate search":"Omio-Affiliate-Suche öffnen"},"fr":{"Flights":"Vols","Train":"Train","Bus":"Bus","Ferry":"Ferry","Awaiting partner access":"En attente d’accès partenaire","From":"De","To":"Vers","Departure date":"Date de départ","Search journeys":"Rechercher des trajets","Partner booking gated":"Réservation partenaire bloquée","Open Omio affiliate search":"Ouvrir la recherche affiliée Omio"},"es":{"Flights":"Vuelos","Train":"Tren","Bus":"Autobús","Ferry":"Ferry","Awaiting partner access":"Esperando acceso de socio","From":"Desde","To":"Hasta","Departure date":"Fecha de salida","Search journeys":"Buscar viajes","Partner booking gated":"Reserva de socio bloqueada","Open Omio affiliate search":"Abrir búsqueda de afiliado Omio"},"pt":{"Flights":"Voos","Train":"Comboio","Bus":"Autocarro","Ferry":"Ferry","Awaiting partner access":"Aguardando acesso do parceiro","From":"De","To":"Para","Departure date":"Data de partida","Search journeys":"Pesquisar viagens","Partner booking gated":"Reserva de parceiro bloqueada","Open Omio affiliate search":"Abrir pesquisa de afiliado Omio"},"nl":{"Flights":"Vluchten","Train":"Trein","Bus":"Bus","Ferry":"Veerboot","Awaiting partner access":"Wacht op partnertoegang","From":"Van","To":"Naar","Departure date":"Vertrekdatum","Search journeys":"Reizen zoeken","Partner booking gated":"Partnerboeking geblokkeerd","Open Omio affiliate search":"Omio-partnerzoeken openen"},"sv":{"Flights":"Flyg","Train":"Tåg","Bus":"Buss","Ferry":"Färja","Awaiting partner access":"Väntar på partneråtkomst","From":"Från","To":"Till","Departure date":"Avresedatum","Search journeys":"Sök resor","Partner booking gated":"Partnerbokning spärrad","Open Omio affiliate search":"Öppna Omio-affiliatesökning"},"pl":{"Flights":"Loty","Train":"Pociąg","Bus":"Autobus","Ferry":"Prom","Awaiting partner access":"Oczekiwanie na dostęp partnera","From":"Z","To":"Do","Departure date":"Data wyjazdu","Search journeys":"Szukaj połączeń","Partner booking gated":"Rezerwacja partnera zablokowana","Open Omio affiliate search":"Otwórz wyszukiwanie partnerskie Omio"},"id":{"Flights":"Penerbangan","Train":"Kereta","Bus":"Bus","Ferry":"Feri","Awaiting partner access":"Menunggu akses mitra","From":"Dari","To":"Ke","Departure date":"Tanggal keberangkatan","Search journeys":"Cari perjalanan","Partner booking gated":"Pemesanan mitra diblokir","Open Omio affiliate search":"Buka pencarian afiliasi Omio"},"zh":{"Flights":"航班","Train":"火车","Bus":"巴士","Ferry":"渡轮","Awaiting partner access":"等待合作伙伴接入","From":"出发地","To":"目的地","Departure date":"出发日期","Search journeys":"搜索行程","Partner booking gated":"合作伙伴预订已门控","Open Omio affiliate search":"打开 Omio 联盟搜索"},"ja":{"Flights":"フライト","Train":"電車","Bus":"バス","Ferry":"フェリー","Awaiting partner access":"パートナーアクセス待ち","From":"出発地","To":"到着地","Departure date":"出発日","Search journeys":"旅程を検索","Partner booking gated":"パートナー予約はゲート中","Open Omio affiliate search":"Omioアフィリエイト検索を開く"},"ko":{"Flights":"항공편","Train":"기차","Bus":"버스","Ferry":"페리","Awaiting partner access":"파트너 액세스 대기 중","From":"출발","To":"도착","Departure date":"출발일","Search journeys":"여정 검색","Partner booking gated":"파트너 예약 제한됨","Open Omio affiliate search":"Omio 제휴 검색 열기"},"hi":{"Flights":"उड़ानें","Train":"ट्रेन","Bus":"बस","Ferry":"फेरी","Awaiting partner access":"पार्टनर पहुँच की प्रतीक्षा","From":"से","To":"तक","Departure date":"प्रस्थान तिथि","Search journeys":"यात्रा खोजें","Partner booking gated":"पार्टनर बुकिंग गेटेड","Open Omio affiliate search":"Omio अफ़िलिएट खोज खोलें"},"ru":{"Flights":"Рейсы","Train":"Поезд","Bus":"Автобус","Ferry":"Паром","Awaiting partner access":"Ожидание доступа партнёра","From":"Откуда","To":"Куда","Departure date":"Дата отправления","Search journeys":"Искать маршруты","Partner booking gated":"Бронирование партнёра ограничено","Open Omio affiliate search":"Открыть партнёрский поиск Omio"},"ckb":{"Flights":"گەشتە ئاسمانییەکان","Train":"شەمەندەفەر","Bus":"پاس","Ferry":"کەشتی","Awaiting partner access":"چاوەڕوانی دەستگەیشتنی هاوبەش","From":"لە","To":"بۆ","Departure date":"بەرواری ڕۆشتن","Search journeys":"گەڕان بۆ گەشتەکان","Partner booking gated":"حیجزکردنی هاوبەش داخراوە","Open Omio affiliate search":"گەڕانی هاوبەشی Omio بکەوە"},"kmr":{"Flights":"Firrîn","Train":"Tren","Bus":"Otobus","Ferry":"Ferîbot","Awaiting partner access":"Li benda gihîştina hevkar","From":"Ji","To":"Bo","Departure date":"Dîroka çûyînê","Search journeys":"Li rêwîtiyan bigere","Partner booking gated":"Rezervasyona hevkar astengkirî ye","Open Omio affiliate search":"Lêgerîna hevkariya Omio veke"},"tr":{"Flights":"Uçuşlar","Train":"Tren","Bus":"Otobüs","Ferry":"Feribot","Awaiting partner access":"Ortak erişimi bekleniyor","From":"Nereden","To":"Nereye","Departure date":"Kalkış tarihi","Search journeys":"Sefer ara","Partner booking gated":"Partner rezervasyonu kapalı","Open Omio affiliate search":"Omio ortak aramasını aç"},"ar":{"Flights":"رحلات جوية","Train":"قطار","Bus":"حافلة","Ferry":"عبّارة","Awaiting partner access":"بانتظار وصول الشريك","From":"من","To":"إلى","Departure date":"تاريخ المغادرة","Search journeys":"ابحث عن الرحلات","Partner booking gated":"حجز الشريك مقيد","Open Omio affiliate search":"افتح بحث شريك Omio"},"fa":{"Flights":"پروازها","Train":"قطار","Bus":"اتوبوس","Ferry":"کشتی","Awaiting partner access":"در انتظار دسترسی شریک","From":"از","To":"به","Departure date":"تاریخ حرکت","Search journeys":"جستجوی سفرها","Partner booking gated":"رزرو شریک محدود است","Open Omio affiliate search":"باز کردن جستجوی وابسته Omio"},"ur":{"Flights":"پروازیں","Train":"ٹرین","Bus":"بس","Ferry":"فیری","Awaiting partner access":"پارٹنر رسائی کا انتظار","From":"سے","To":"تک","Departure date":"روانگی کی تاریخ","Search journeys":"سفر تلاش کریں","Partner booking gated":"پارٹنر بکنگ محدود","Open Omio affiliate search":"Omio الحاقی تلاش کھولیں"}},"wallet":{"it":{"Connect Stellar Wallet":"Collega wallet Stellar","Disconnect Wallet":"Disconnetti wallet","My Wallets":"I miei wallet"},"de":{"Connect Stellar Wallet":"Stellar-Wallet verbinden","Disconnect Wallet":"Wallet trennen","My Wallets":"Meine Wallets"},"fr":{"Connect Stellar Wallet":"Connecter le portefeuille Stellar","Disconnect Wallet":"Déconnecter le portefeuille","My Wallets":"Mes portefeuilles"},"es":{"Connect Stellar Wallet":"Conectar billetera Stellar","Disconnect Wallet":"Desconectar billetera","My Wallets":"Mis billeteras"},"pt":{"Connect Stellar Wallet":"Ligar carteira Stellar","Disconnect Wallet":"Desligar carteira","My Wallets":"As minhas carteiras"},"nl":{"Connect Stellar Wallet":"Stellar-wallet verbinden","Disconnect Wallet":"Wallet ontkoppelen","My Wallets":"Mijn wallets"},"sv":{"Connect Stellar Wallet":"Anslut Stellar-plånbok","Disconnect Wallet":"Koppla från plånbok","My Wallets":"Mina plånböcker"},"pl":{"Connect Stellar Wallet":"Połącz portfel Stellar","Disconnect Wallet":"Odłącz portfel","My Wallets":"Moje portfele"},"id":{"Connect Stellar Wallet":"Hubungkan dompet Stellar","Disconnect Wallet":"Putuskan dompet","My Wallets":"Dompet saya"},"zh":{"Connect Stellar Wallet":"连接 Stellar 钱包","Disconnect Wallet":"断开钱包","My Wallets":"我的钱包"},"ja":{"Connect Stellar Wallet":"Stellarウォレットを接続","Disconnect Wallet":"ウォレットを切断","My Wallets":"マイウォレット"},"ko":{"Connect Stellar Wallet":"Stellar 지갑 연결","Disconnect Wallet":"지갑 연결 해제","My Wallets":"내 지갑"},"hi":{"Connect Stellar Wallet":"स्टेलर वॉलेट कनेक्ट करें","Disconnect Wallet":"वॉलेट डिस्कनेक्ट करें","My Wallets":"मेरे वॉलेट"},"ru":{"Connect Stellar Wallet":"Подключить кошелёк Stellar","Disconnect Wallet":"Отключить кошелёк","My Wallets":"Мои кошельки"},"ckb":{"Connect Stellar Wallet":"پەیوەندیکردنی جزدانى Stellar","Disconnect Wallet":"جیاکردنەوەی جزدان","My Wallets":"جزدانەکانم"},"kmr":{"Connect Stellar Wallet":"Cûzdana Stellar girêde","Disconnect Wallet":"Cûzdanê qut bike","My Wallets":"Cûzdanên min"},"tr":{"Connect Stellar Wallet":"Stellar cüzdanını bağla","Disconnect Wallet":"Cüzdanı ayır","My Wallets":"Cüzdanlarım"},"ar":{"Connect Stellar Wallet":"ربط محفظة Stellar","Disconnect Wallet":"فصل المحفظة","My Wallets":"محافظي"},"fa":{"Connect Stellar Wallet":"اتصال کیف پول Stellar","Disconnect Wallet":"قطع اتصال کیف پول","My Wallets":"کیف‌پول‌های من"},"ur":{"Connect Stellar Wallet":"Stellar والیٹ جوڑیں","Disconnect Wallet":"والیٹ منقطع کریں","My Wallets":"میرے والیٹس"}},"chat":{"it":{"Type a message…":"Scrivi un messaggio…","Send":"Invia"},"de":{"Type a message…":"Nachricht eingeben…","Send":"Senden"},"fr":{"Type a message…":"Écrire un message…","Send":"Envoyer"},"es":{"Type a message…":"Escribe un mensaje…","Send":"Enviar"},"pt":{"Type a message…":"Escreva uma mensagem…","Send":"Enviar"},"nl":{"Type a message…":"Typ een bericht…","Send":"Versturen"},"sv":{"Type a message…":"Skriv ett meddelande…","Send":"Skicka"},"pl":{"Type a message…":"Napisz wiadomość…","Send":"Wyślij"},"id":{"Type a message…":"Ketik pesan…","Send":"Kirim"},"zh":{"Type a message…":"输入消息…","Send":"发送"},"ja":{"Type a message…":"メッセージを入力…","Send":"送信"},"ko":{"Type a message…":"메시지 입력…","Send":"보내기"},"hi":{"Type a message…":"संदेश लिखें…","Send":"भेजें"},"ru":{"Type a message…":"Введите сообщение…","Send":"Отправить"},"ckb":{"Type a message…":"نامەیەک بنووسە…","Send":"ناردن"},"kmr":{"Type a message…":"Peyamekê binivîse…","Send":"Şandin"},"tr":{"Type a message…":"Mesaj yaz…","Send":"Gönder"},"ar":{"Type a message…":"اكتب رسالة…","Send":"إرسال"},"fa":{"Type a message…":"پیامی بنویسید…","Send":"ارسال"},"ur":{"Type a message…":"پیغام لکھیں…","Send":"بھیجیں"}},"ads":{"it":{"Post an ad":"Pubblica un annuncio","Boost":"Potenzia","Targeting radius (km)":"Raggio di targeting (km)"},"de":{"Post an ad":"Anzeige aufgeben","Boost":"Boosten","Targeting radius (km)":"Zielradius (km)"},"fr":{"Post an ad":"Publier une annonce","Boost":"Booster","Targeting radius (km)":"Rayon de ciblage (km)"},"es":{"Post an ad":"Publicar un anuncio","Boost":"Impulsar","Targeting radius (km)":"Radio de segmentación (km)"},"pt":{"Post an ad":"Publicar um anúncio","Boost":"Impulsionar","Targeting radius (km)":"Raio de segmentação (km)"},"nl":{"Post an ad":"Plaats een advertentie","Boost":"Boosten","Targeting radius (km)":"Targetingstraal (km)"},"sv":{"Post an ad":"Lägg upp en annons","Boost":"Boosta","Targeting radius (km)":"Inriktningsradie (km)"},"pl":{"Post an ad":"Dodaj ogłoszenie","Boost":"Doładuj","Targeting radius (km)":"Promień targetowania (km)"},"id":{"Post an ad":"Pasang iklan","Boost":"Boost","Targeting radius (km)":"Radius penargetan (km)"},"zh":{"Post an ad":"发布广告","Boost":"推广","Targeting radius (km)":"定向半径（公里）"},"ja":{"Post an ad":"広告を投稿","Boost":"ブースト","Targeting radius (km)":"ターゲティング半径（km）"},"ko":{"Post an ad":"광고 게시","Boost":"부스트","Targeting radius (km)":"타겟팅 반경(km)"},"hi":{"Post an ad":"विज्ञापन पोस्ट करें","Boost":"बूस्ट","Targeting radius (km)":"टार्गेटिंग त्रिज्या (किमी)"},"ru":{"Post an ad":"Разместить объявление","Boost":"Продвинуть","Targeting radius (km)":"Радиус таргетинга (км)"},"ckb":{"Post an ad":"بڵاوکردنەوەی ڕیکلام","Boost":"بەهێزکردن","Targeting radius (km)":"نیوەتیرەی ئامانج (کم)"},"kmr":{"Post an ad":"Reklamekê belav bike","Boost":"Hêz bike","Targeting radius (km)":"Nîvê çembera hedefê (km)"},"tr":{"Post an ad":"İlan ver","Boost":"Öne çıkar","Targeting radius (km)":"Hedefleme yarıçapı (km)"},"ar":{"Post an ad":"انشر إعلانًا","Boost":"تعزيز","Targeting radius (km)":"نصف قطر الاستهداف (كم)"},"fa":{"Post an ad":"ثبت آگهی","Boost":"تقویت","Targeting radius (km)":"شعاع هدف‌گیری (کیلومتر)"},"ur":{"Post an ad":"اشتہار پوسٹ کریں","Boost":"بوسٹ","Targeting radius (km)":"ٹارگٹنگ رداس (کلومیٹر)"}},"events":{"it":{"Create event":"Crea evento","Buy tickets":"Acquista biglietti"},"de":{"Create event":"Event erstellen","Buy tickets":"Tickets kaufen"},"fr":{"Create event":"Créer un événement","Buy tickets":"Acheter des billets"},"es":{"Create event":"Crear evento","Buy tickets":"Comprar entradas"},"pt":{"Create event":"Criar evento","Buy tickets":"Comprar bilhetes"},"nl":{"Create event":"Evenement maken","Buy tickets":"Tickets kopen"},"sv":{"Create event":"Skapa evenemang","Buy tickets":"Köp biljetter"},"pl":{"Create event":"Utwórz wydarzenie","Buy tickets":"Kup bilety"},"id":{"Create event":"Buat acara","Buy tickets":"Beli tiket"},"zh":{"Create event":"创建活动","Buy tickets":"购票"},"ja":{"Create event":"イベントを作成","Buy tickets":"チケットを購入"},"ko":{"Create event":"이벤트 만들기","Buy tickets":"티켓 구매"},"hi":{"Create event":"इवेंट बनाएँ","Buy tickets":"टिकट खरीदें"},"ru":{"Create event":"Создать событие","Buy tickets":"Купить билеты"},"ckb":{"Create event":"دروستکردنی بۆنە","Buy tickets":"کڕینی بلیت"},"kmr":{"Create event":"Bûyerekê çêke","Buy tickets":"Bilêtan bikirin"},"tr":{"Create event":"Etkinlik oluştur","Buy tickets":"Bilet al"},"ar":{"Create event":"إنشاء فعالية","Buy tickets":"شراء تذاكر"},"fa":{"Create event":"ایجاد رویداد","Buy tickets":"خرید بلیت"},"ur":{"Create event":"ایونٹ بنائیں","Buy tickets":"ٹکٹ خریدیں"}},"support":{"it":{"Contact support":"Contatta il supporto","Help for this section":"Aiuto per questa sezione","Account deletion":"Eliminazione account","Privacy request":"Richiesta privacy"},"de":{"Contact support":"Support kontaktieren","Help for this section":"Hilfe zu diesem Bereich","Account deletion":"Kontolöschung","Privacy request":"Datenschutzanfrage"},"fr":{"Contact support":"Contacter l’assistance","Help for this section":"Aide pour cette section","Account deletion":"Suppression du compte","Privacy request":"Demande de confidentialité"},"es":{"Contact support":"Contactar soporte","Help for this section":"Ayuda para esta sección","Account deletion":"Eliminación de cuenta","Privacy request":"Solicitud de privacidad"},"pt":{"Contact support":"Contactar suporte","Help for this section":"Ajuda para esta secção","Account deletion":"Eliminação de conta","Privacy request":"Pedido de privacidade"},"nl":{"Contact support":"Contact opnemen met support","Help for this section":"Help voor dit gedeelte","Account deletion":"Account verwijderen","Privacy request":"Privacyverzoek"},"sv":{"Contact support":"Kontakta support","Help for this section":"Hjälp för det här avsnittet","Account deletion":"Radera konto","Privacy request":"Integritetsbegäran"},"pl":{"Contact support":"Skontaktuj się z pomocą","Help for this section":"Pomoc do tej sekcji","Account deletion":"Usuwanie konta","Privacy request":"Wniosek o prywatność"},"id":{"Contact support":"Hubungi dukungan","Help for this section":"Bantuan untuk bagian ini","Account deletion":"Penghapusan akun","Privacy request":"Permintaan privasi"},"zh":{"Contact support":"联系支持","Help for this section":"本版块帮助","Account deletion":"删除账户","Privacy request":"隐私请求"},"ja":{"Contact support":"サポートに連絡","Help for this section":"このセクションのヘルプ","Account deletion":"アカウント削除","Privacy request":"プライバシー請求"},"ko":{"Contact support":"지원팀에 문의","Help for this section":"이 섹션 도움말","Account deletion":"계정 삭제","Privacy request":"개인정보 요청"},"hi":{"Contact support":"सहायता से संपर्क करें","Help for this section":"इस अनुभाग के लिए सहायता","Account deletion":"खाता हटाना","Privacy request":"गोपनीयता अनुरोध"},"ru":{"Contact support":"Связаться с поддержкой","Help for this section":"Справка по этому разделу","Account deletion":"Удаление аккаунта","Privacy request":"Запрос о конфиденциальности"},"ckb":{"Contact support":"پەیوەندی بە پشتگیری","Help for this section":"یارمەتی بۆ ئەم بەشە","Account deletion":"سڕینەوەی هەژمار","Privacy request":"داواکاری پاراستنی نهێنی"},"kmr":{"Contact support":"Bi piştgiriyê re têkilî daynin","Help for this section":"Alîkarî ji bo vê beşê","Account deletion":"Jêbirina hesabê","Privacy request":"Daxwaza nepenîtiyê"},"tr":{"Contact support":"Destekle iletişime geç","Help for this section":"Bu bölüm için yardım","Account deletion":"Hesap silme","Privacy request":"Gizlilik talebi"},"ar":{"Contact support":"اتصل بالدعم","Help for this section":"مساعدة لهذا القسم","Account deletion":"حذف الحساب","Privacy request":"طلب الخصوصية"},"fa":{"Contact support":"تماس با پشتیبانی","Help for this section":"راهنمای این بخش","Account deletion":"حذف حساب","Privacy request":"درخواست حریم خصوصی"},"ur":{"Contact support":"سپورٹ سے رابطہ کریں","Help for this section":"اس سیکشن کے لیے مدد","Account deletion":"اکاؤنٹ حذف کرنا","Privacy request":"رازداری کی درخواست"}},"jobs":{"it":{"Post a job":"Pubblica un lavoro","Apply":"Candidati"},"de":{"Post a job":"Job inserieren","Apply":"Bewerben"},"fr":{"Post a job":"Publier une offre","Apply":"Postuler"},"es":{"Post a job":"Publicar empleo","Apply":"Solicitar"},"pt":{"Post a job":"Publicar vaga","Apply":"Candidatar-se"},"nl":{"Post a job":"Vacature plaatsen","Apply":"Solliciteren"},"sv":{"Post a job":"Lägg upp jobb","Apply":"Ansök"},"pl":{"Post a job":"Dodaj ofertę pracy","Apply":"Aplikuj"},"id":{"Post a job":"Pasang lowongan","Apply":"Lamar"},"zh":{"Post a job":"发布职位","Apply":"申请"},"ja":{"Post a job":"求人を掲載","Apply":"応募"},"ko":{"Post a job":"채용 공고","Apply":"지원"},"hi":{"Post a job":"नौकरी पोस्ट करें","Apply":"आवेदन करें"},"ru":{"Post a job":"Разместить вакансию","Apply":"Откликнуться"},"ckb":{"Post a job":"بڵاوکردنەوەی کار","Apply":"داواکاری"},"kmr":{"Post a job":"Karekî belav bike","Apply":"Serlêdan bike"},"tr":{"Post a job":"İş ilanı ver","Apply":"Başvur"},"ar":{"Post a job":"انشر وظيفة","Apply":"قدّم"},"fa":{"Post a job":"ثبت شغل","Apply":"درخواست"},"ur":{"Post a job":"نوکری پوسٹ کریں","Apply":"درخواست دیں"}},"services":{"it":{"Book service":"Prenota servizio"},"de":{"Book service":"Service buchen"},"fr":{"Book service":"Réserver un service"},"es":{"Book service":"Reservar servicio"},"pt":{"Book service":"Reservar serviço"},"nl":{"Book service":"Dienst boeken"},"sv":{"Book service":"Boka tjänst"},"pl":{"Book service":"Zarezerwuj usługę"},"id":{"Book service":"Pesan layanan"},"zh":{"Book service":"预约服务"},"ja":{"Book service":"サービスを予約"},"ko":{"Book service":"서비스 예약"},"hi":{"Book service":"सेवा बुक करें"},"ru":{"Book service":"Заказать услугу"},"ckb":{"Book service":"حیجزکردنی خزمەتگوزاری"},"kmr":{"Book service":"Xizmetê rezerv bike"},"tr":{"Book service":"Hizmet ayırt"},"ar":{"Book service":"احجز خدمة"},"fa":{"Book service":"رزرو خدمت"},"ur":{"Book service":"سروس بک کریں"}},"profile":{"it":{"Edit profile":"Modifica profilo","Sign out":"Esci","Account Information":"Informazioni account","Personal Information":"Informazioni personali","Settings":"Impostazioni","Notifications":"Notifiche","Language":"Lingua","Full Name":"Nome completo","Change password":"Cambia password","Administration":"Amministrazione","Staff Workspace":"Area staff","Transaction History":"Cronologia transazioni"},"de":{"Edit profile":"Profil bearbeiten","Sign out":"Abmelden","Account Information":"Kontoinformationen","Personal Information":"Persönliche Daten","Settings":"Einstellungen","Notifications":"Benachrichtigungen","Language":"Sprache","Full Name":"Vollständiger Name","Change password":"Passwort ändern","Administration":"Administration","Staff Workspace":"Mitarbeiterbereich","Transaction History":"Transaktionsverlauf"},"fr":{"Edit profile":"Modifier le profil","Sign out":"Se déconnecter","Account Information":"Informations du compte","Personal Information":"Informations personnelles","Settings":"Paramètres","Notifications":"Notifications","Language":"Langue","Full Name":"Nom complet","Change password":"Changer le mot de passe","Administration":"Administration","Staff Workspace":"Espace du personnel","Transaction History":"Historique des transactions"},"es":{"Edit profile":"Editar perfil","Sign out":"Cerrar sesión","Account Information":"Información de la cuenta","Personal Information":"Información personal","Settings":"Ajustes","Notifications":"Notificaciones","Language":"Idioma","Full Name":"Nombre completo","Change password":"Cambiar contraseña","Administration":"Administración","Staff Workspace":"Espacio del personal","Transaction History":"Historial de transacciones"},"pt":{"Edit profile":"Editar perfil","Sign out":"Terminar sessão","Account Information":"Informações da conta","Personal Information":"Informações pessoais","Settings":"Definições","Notifications":"Notificações","Language":"Idioma","Full Name":"Nome completo","Change password":"Alterar palavra-passe","Administration":"Administração","Staff Workspace":"Área da equipa","Transaction History":"Histórico de transações"},"nl":{"Edit profile":"Profiel bewerken","Sign out":"Uitloggen","Account Information":"Accountgegevens","Personal Information":"Persoonlijke gegevens","Settings":"Instellingen","Notifications":"Meldingen","Language":"Taal","Full Name":"Volledige naam","Change password":"Wachtwoord wijzigen","Administration":"Beheer","Staff Workspace":"Medewerkersruimte","Transaction History":"Transactiegeschiedenis"},"sv":{"Edit profile":"Redigera profil","Sign out":"Logga ut","Account Information":"Kontoinformation","Personal Information":"Personlig information","Settings":"Inställningar","Notifications":"Aviseringar","Language":"Språk","Full Name":"Fullständigt namn","Change password":"Byt lösenord","Administration":"Administration","Staff Workspace":"Personalutrymme","Transaction History":"Transaktionshistorik"},"pl":{"Edit profile":"Edytuj profil","Sign out":"Wyloguj","Account Information":"Informacje o koncie","Personal Information":"Dane osobowe","Settings":"Ustawienia","Notifications":"Powiadomienia","Language":"Język","Full Name":"Pełne imię i nazwisko","Change password":"Zmień hasło","Administration":"Administracja","Staff Workspace":"Przestrzeń personelu","Transaction History":"Historia transakcji"},"id":{"Edit profile":"Edit profil","Sign out":"Keluar","Account Information":"Informasi akun","Personal Information":"Informasi pribadi","Settings":"Pengaturan","Notifications":"Notifikasi","Language":"Bahasa","Full Name":"Nama lengkap","Change password":"Ubah kata sandi","Administration":"Administrasi","Staff Workspace":"Ruang staf","Transaction History":"Riwayat transaksi"},"zh":{"Edit profile":"编辑资料","Sign out":"退出登录","Account Information":"账户信息","Personal Information":"个人信息","Settings":"设置","Notifications":"通知","Language":"语言","Full Name":"全名","Change password":"更改密码","Administration":"管理","Staff Workspace":"员工工作区","Transaction History":"交易历史"},"ja":{"Edit profile":"プロフィールを編集","Sign out":"ログアウト","Account Information":"アカウント情報","Personal Information":"個人情報","Settings":"設定","Notifications":"通知","Language":"言語","Full Name":"氏名","Change password":"パスワードを変更","Administration":"管理","Staff Workspace":"スタッフルーム","Transaction History":"取引履歴"},"ko":{"Edit profile":"프로필 편집","Sign out":"로그아웃","Account Information":"계정 정보","Personal Information":"개인 정보","Settings":"설정","Notifications":"알림","Language":"언어","Full Name":"전체 이름","Change password":"비밀번호 변경","Administration":"관리","Staff Workspace":"스태프 작업 공간","Transaction History":"거래 내역"},"hi":{"Edit profile":"प्रोफ़ाइल संपादित करें","Sign out":"साइन आउट","Account Information":"खाता जानकारी","Personal Information":"व्यक्तिगत जानकारी","Settings":"सेटिंग्स","Notifications":"सूचनाएँ","Language":"भाषा","Full Name":"पूरा नाम","Change password":"पासवर्ड बदलें","Administration":"प्रशासन","Staff Workspace":"स्टाफ़ कार्यक्षेत्र","Transaction History":"लेनदेन इतिहास"},"ru":{"Edit profile":"Редактировать профиль","Sign out":"Выйти","Account Information":"Информация об аккаунте","Personal Information":"Личные данные","Settings":"Настройки","Notifications":"Уведомления","Language":"Язык","Full Name":"Полное имя","Change password":"Сменить пароль","Administration":"Администрирование","Staff Workspace":"Рабочая область персонала","Transaction History":"История транзакций"},"ckb":{"Edit profile":"دەستکاری پرۆفایل","Sign out":"چوونەدەرەوە","Account Information":"زانیاری هەژمار","Personal Information":"زانیاری کەسی","Settings":"ڕێکخستنەکان","Notifications":"ئاگادارکردنەوەکان","Language":"زمان","Full Name":"ناوی تەواو","Change password":"گۆڕینی وشەی نهێنی","Administration":"بەڕێوەبردن","Staff Workspace":"شوێنی کارمەندان","Transaction History":"مێژووی مامەڵەکان"},"kmr":{"Edit profile":"Profîlê biguherîne","Sign out":"Derkeve","Account Information":"Agahiyên hesabê","Personal Information":"Agahiyên kesane","Settings":"Mîheng","Notifications":"Agahdarî","Language":"Ziman","Full Name":"Navê tevahî","Change password":"Şîfreyê biguherîne","Administration":"Rêveberî","Staff Workspace":"Cihê karmendan","Transaction History":"Dîroka danûstandinan"},"tr":{"Edit profile":"Profili düzenle","Sign out":"Çıkış yap","Account Information":"Hesap bilgileri","Personal Information":"Kişisel bilgiler","Settings":"Ayarlar","Notifications":"Bildirimler","Language":"Dil","Full Name":"Ad soyad","Change password":"Şifreyi değiştir","Administration":"Yönetim","Staff Workspace":"Personel alanı","Transaction History":"İşlem geçmişi"},"ar":{"Edit profile":"تعديل الملف","Sign out":"تسجيل الخروج","Account Information":"معلومات الحساب","Personal Information":"المعلومات الشخصية","Settings":"الإعدادات","Notifications":"الإشعارات","Language":"اللغة","Full Name":"الاسم الكامل","Change password":"تغيير كلمة المرور","Administration":"الإدارة","Staff Workspace":"مساحة الموظفين","Transaction History":"سجل المعاملات"},"fa":{"Edit profile":"ویرایش پروفایل","Sign out":"خروج","Account Information":"اطلاعات حساب","Personal Information":"اطلاعات شخصی","Settings":"تنظیمات","Notifications":"اعلان‌ها","Language":"زبان","Full Name":"نام کامل","Change password":"تغییر رمز عبور","Administration":"مدیریت","Staff Workspace":"فضای کارکنان","Transaction History":"تاریخچه تراکنش‌ها"},"ur":{"Edit profile":"پروفائل میں ترمیم","Sign out":"سائن آؤٹ","Account Information":"اکاؤنٹ کی معلومات","Personal Information":"ذاتی معلومات","Settings":"ترتیبات","Notifications":"اطلاعات","Language":"زبان","Full Name":"پورا نام","Change password":"پاس ورڈ تبدیل کریں","Administration":"انتظامیہ","Staff Workspace":"اسٹاف ورک اسپیس","Transaction History":"لین دین کی تاریخ"}},"forms":{"it":{"Required field":"Campo obbligatorio","Save":"Salva","Cancel":"Annulla","Continue":"Continua","Submit":"Invia","Error":"Errore","Success":"Operazione riuscita"},"de":{"Required field":"Pflichtfeld","Save":"Speichern","Cancel":"Abbrechen","Continue":"Weiter","Submit":"Absenden","Error":"Fehler","Success":"Erfolg"},"fr":{"Required field":"Champ obligatoire","Save":"Enregistrer","Cancel":"Annuler","Continue":"Continuer","Submit":"Envoyer","Error":"Erreur","Success":"Succès"},"es":{"Required field":"Campo obligatorio","Save":"Guardar","Cancel":"Cancelar","Continue":"Continuar","Submit":"Enviar","Error":"Error","Success":"Éxito"},"pt":{"Required field":"Campo obrigatório","Save":"Guardar","Cancel":"Cancelar","Continue":"Continuar","Submit":"Enviar","Error":"Erro","Success":"Sucesso"},"nl":{"Required field":"Verplicht veld","Save":"Opslaan","Cancel":"Annuleren","Continue":"Doorgaan","Submit":"Verzenden","Error":"Fout","Success":"Geslaagd"},"sv":{"Required field":"Obligatoriskt fält","Save":"Spara","Cancel":"Avbryt","Continue":"Fortsätt","Submit":"Skicka","Error":"Fel","Success":"Klart"},"pl":{"Required field":"Pole wymagane","Save":"Zapisz","Cancel":"Anuluj","Continue":"Kontynuuj","Submit":"Wyślij","Error":"Błąd","Success":"Sukces"},"id":{"Required field":"Wajib diisi","Save":"Simpan","Cancel":"Batal","Continue":"Lanjut","Submit":"Kirim","Error":"Kesalahan","Success":"Berhasil"},"zh":{"Required field":"必填字段","Save":"保存","Cancel":"取消","Continue":"继续","Submit":"提交","Error":"错误","Success":"成功"},"ja":{"Required field":"必須項目","Save":"保存","Cancel":"キャンセル","Continue":"続行","Submit":"送信","Error":"エラー","Success":"成功"},"ko":{"Required field":"필수 항목","Save":"저장","Cancel":"취소","Continue":"계속","Submit":"제출","Error":"오류","Success":"성공"},"hi":{"Required field":"आवश्यक फ़ील्ड","Save":"सहेजें","Cancel":"रद्द करें","Continue":"जारी रखें","Submit":"जमा करें","Error":"त्रुटि","Success":"सफल"},"ru":{"Required field":"Обязательное поле","Save":"Сохранить","Cancel":"Отмена","Continue":"Продолжить","Submit":"Отправить","Error":"Ошибка","Success":"Успешно"},"ckb":{"Required field":"خانەی پێویست","Save":"پاشەکەوت","Cancel":"هەڵوەشاندنەوە","Continue":"بەردەوامبە","Submit":"ناردن","Error":"هەڵە","Success":"سەرکەوتوو"},"kmr":{"Required field":"Qada pêwîst","Save":"Tomar bike","Cancel":"Betal bike","Continue":"Berdewam bike","Submit":"Şandin","Error":"Çewtî","Success":"Serkeftî"},"tr":{"Required field":"Zorunlu alan","Save":"Kaydet","Cancel":"İptal","Continue":"Devam","Submit":"Gönder","Error":"Hata","Success":"Başarılı"},"ar":{"Required field":"حقل مطلوب","Save":"حفظ","Cancel":"إلغاء","Continue":"متابعة","Submit":"إرسال","Error":"خطأ","Success":"نجاح"},"fa":{"Required field":"فیلد الزامی","Save":"ذخیره","Cancel":"لغو","Continue":"ادامه","Submit":"ارسال","Error":"خطا","Success":"موفق"},"ur":{"Required field":"مطلوبہ فیلڈ","Save":"محفوظ کریں","Cancel":"منسوخ","Continue":"جاری رکھیں","Submit":"جمع کرائیں","Error":"خرابی","Success":"کامیاب"}},"ai":{"it":{"Ask HAVKAR AI":"Chiedi a HAVKAR AI","Create a Logo":"Crea un logo","Logo and image generation require a paid plan.":"Logo e immagini richiedono un piano a pagamento."},"de":{"Ask HAVKAR AI":"HAVKAR AI fragen","Create a Logo":"Logo erstellen","Logo and image generation require a paid plan.":"Logo- und Bildgenerierung erfordern einen bezahlten Plan."},"fr":{"Ask HAVKAR AI":"Demander à HAVKAR AI","Create a Logo":"Créer un logo","Logo and image generation require a paid plan.":"La génération de logo et d'images nécessite un forfait payant."},"es":{"Ask HAVKAR AI":"Preguntar a HAVKAR AI","Create a Logo":"Crear un logotipo","Logo and image generation require a paid plan.":"La generación de logotipos e imágenes requiere un plan de pago."},"pt":{"Ask HAVKAR AI":"Perguntar ao HAVKAR AI","Create a Logo":"Criar um logótipo","Logo and image generation require a paid plan.":"Geração de logótipo e imagens exige um plano pago."},"nl":{"Ask HAVKAR AI":"Vraag HAVKAR AI","Create a Logo":"Een logo maken","Logo and image generation require a paid plan.":"Logo- en afbeeldingsgeneratie vereist een betaald plan."},"sv":{"Ask HAVKAR AI":"Fråga HAVKAR AI","Create a Logo":"Skapa en logotyp","Logo and image generation require a paid plan.":"Logotyp- och bildgenerering kräver en betald plan."},"pl":{"Ask HAVKAR AI":"Zapytaj HAVKAR AI","Create a Logo":"Utwórz logo","Logo and image generation require a paid plan.":"Generowanie logo i obrazów wymaga płatnego planu."},"id":{"Ask HAVKAR AI":"Tanya HAVKAR AI","Create a Logo":"Buat logo","Logo and image generation require a paid plan.":"Pembuatan logo dan gambar memerlukan paket berbayar."},"zh":{"Ask HAVKAR AI":"询问 HAVKAR AI","Create a Logo":"创建徽标","Logo and image generation require a paid plan.":"徽标和图像生成需要付费方案。"},"ja":{"Ask HAVKAR AI":"HAVKAR AIに聞く","Create a Logo":"ロゴを作成","Logo and image generation require a paid plan.":"ロゴと画像生成には有料プランが必要です。"},"ko":{"Ask HAVKAR AI":"HAVKAR AI에게 묻기","Create a Logo":"로고 만들기","Logo and image generation require a paid plan.":"로고 및 이미지 생성에는 유료 플랜이 필요합니다."},"hi":{"Ask HAVKAR AI":"HAVKAR AI से पूछें","Create a Logo":"लोगो बनाएँ","Logo and image generation require a paid plan.":"लोगो और छवि निर्माण के लिए भुगतान योजना आवश्यक है।"},"ru":{"Ask HAVKAR AI":"Спросить HAVKAR AI","Create a Logo":"Создать логотип","Logo and image generation require a paid plan.":"Генерация логотипа и изображений требует платного плана."},"ckb":{"Ask HAVKAR AI":"لە HAVKAR AI بپرسە","Create a Logo":"لۆگۆ دروست بکە","Logo and image generation require a paid plan.":"دروستکردنی لۆگۆ و وێنە پێویستی بە پلانی پارەدان هەیە."},"kmr":{"Ask HAVKAR AI":"Ji HAVKAR AI bipirse","Create a Logo":"Logo çêke","Logo and image generation require a paid plan.":"Çêkirina logo û wêneyan plana dayînê dixwaze."},"tr":{"Ask HAVKAR AI":"HAVKAR AI’ya sor","Create a Logo":"Logo oluştur","Logo and image generation require a paid plan.":"Logo ve görüntü oluşturma ücretli plan gerektirir."},"ar":{"Ask HAVKAR AI":"اسأل HAVKAR AI","Create a Logo":"إنشاء شعار","Logo and image generation require a paid plan.":"يتطلب إنشاء الشعار والصور خطة مدفوعة."},"fa":{"Ask HAVKAR AI":"از HAVKAR AI بپرس","Create a Logo":"ساخت لوگو","Logo and image generation require a paid plan.":"ساخت لوگو و تصویر نیازمند پلن پولی است."},"ur":{"Ask HAVKAR AI":"HAVKAR AI سے پوچھیں","Create a Logo":"لوگو بنائیں","Logo and image generation require a paid plan.":"لوگو اور تصویر بنانے کے لیے ادا شدہ پلان درکار ہے۔"}},"legal":{"it":{"Terms":"Termini","Privacy":"Privacy","Company information":"Informazioni aziendali","Account deletion":"Eliminazione account","Privacy request":"Richiesta privacy"},"de":{"Terms":"Bedingungen","Privacy":"Datenschutz","Company information":"Unternehmensinformationen","Account deletion":"Kontolöschung","Privacy request":"Datenschutzanfrage"},"fr":{"Terms":"Conditions","Privacy":"Confidentialité","Company information":"Informations sur l’entreprise","Account deletion":"Suppression du compte","Privacy request":"Demande de confidentialité"},"es":{"Terms":"Términos","Privacy":"Privacidad","Company information":"Información de la empresa","Account deletion":"Eliminación de cuenta","Privacy request":"Solicitud de privacidad"},"pt":{"Terms":"Termos","Privacy":"Privacidade","Company information":"Informação da empresa","Account deletion":"Eliminação de conta","Privacy request":"Pedido de privacidade"},"nl":{"Terms":"Voorwaarden","Privacy":"Privacy","Company information":"Bedrijfsinformatie","Account deletion":"Account verwijderen","Privacy request":"Privacyverzoek"},"sv":{"Terms":"Villkor","Privacy":"Integritet","Company information":"Företagsinformation","Account deletion":"Radera konto","Privacy request":"Integritetsbegäran"},"pl":{"Terms":"Regulamin","Privacy":"Prywatność","Company information":"Informacje o firmie","Account deletion":"Usuwanie konta","Privacy request":"Wniosek o prywatność"},"id":{"Terms":"Ketentuan","Privacy":"Privasi","Company information":"Informasi perusahaan","Account deletion":"Penghapusan akun","Privacy request":"Permintaan privasi"},"zh":{"Terms":"条款","Privacy":"隐私","Company information":"公司信息","Account deletion":"删除账户","Privacy request":"隐私请求"},"ja":{"Terms":"利用規約","Privacy":"プライバシー","Company information":"企業情報","Account deletion":"アカウント削除","Privacy request":"プライバシー請求"},"ko":{"Terms":"약관","Privacy":"개인정보","Company information":"회사 정보","Account deletion":"계정 삭제","Privacy request":"개인정보 요청"},"hi":{"Terms":"नियम","Privacy":"गोपनीयता","Company information":"कंपनी जानकारी","Account deletion":"खाता हटाना","Privacy request":"गोपनीयता अनुरोध"},"ru":{"Terms":"Условия","Privacy":"Конфиденциальность","Company information":"Сведения о компании","Account deletion":"Удаление аккаунта","Privacy request":"Запрос о конфиденциальности"},"ckb":{"Terms":"مەرجەکان","Privacy":"تایبەتمەندی","Company information":"زانیاری کۆمپانیا","Account deletion":"سڕینەوەی هەژمار","Privacy request":"داواکاری پاراستنی نهێنی"},"kmr":{"Terms":"Merc","Privacy":"Taybetî","Company information":"Agahiyên pargîdaniyê","Account deletion":"Jêbirina hesabê","Privacy request":"Daxwaza nepenîtiyê"},"tr":{"Terms":"Şartlar","Privacy":"Gizlilik","Company information":"Şirket bilgileri","Account deletion":"Hesap silme","Privacy request":"Gizlilik talebi"},"ar":{"Terms":"الشروط","Privacy":"الخصوصية","Company information":"معلومات الشركة","Account deletion":"حذف الحساب","Privacy request":"طلب الخصوصية"},"fa":{"Terms":"شرایط","Privacy":"حریم خصوصی","Company information":"اطلاعات شرکت","Account deletion":"حذف حساب","Privacy request":"درخواست حریم خصوصی"},"ur":{"Terms":"شرائط","Privacy":"رازداری","Company information":"کمپنی کی معلومات","Account deletion":"اکاؤنٹ حذف کرنا","Privacy request":"رازداری کی درخواست"}},"hotels":{"it":{"Hotels & Accommodation":"Hotel e alloggi","Check-in":"Check-in","Check-out":"Check-out","Guests":"Ospiti","Book now":"Prenota ora","Compare stays":"Confronta soggiorni","Favorites":"Preferiti"},"de":{"Hotels & Accommodation":"Hotels & Unterkünfte","Check-in":"Check-in","Check-out":"Check-out","Guests":"Gäste","Book now":"Jetzt buchen","Compare stays":"Aufenthalte vergleichen","Favorites":"Favoriten"},"fr":{"Hotels & Accommodation":"Hôtels et hébergement","Check-in":"Arrivée","Check-out":"Départ","Guests":"Voyageurs","Book now":"Réserver maintenant","Compare stays":"Comparer les séjours","Favorites":"Favoris"},"es":{"Hotels & Accommodation":"Hoteles y alojamiento","Check-in":"Entrada","Check-out":"Salida","Guests":"Huéspedes","Book now":"Reservar ahora","Compare stays":"Comparar estancias","Favorites":"Favoritos"},"pt":{"Hotels & Accommodation":"Hotéis e acomodação","Check-in":"Check-in","Check-out":"Check-out","Guests":"Hóspedes","Book now":"Reservar agora","Compare stays":"Comparar estadias","Favorites":"Favoritos"},"nl":{"Hotels & Accommodation":"Hotels & accommodatie","Check-in":"Check-in","Check-out":"Check-out","Guests":"Gasten","Book now":"Nu boeken","Compare stays":"Verblijven vergelijken","Favorites":"Favorieten"},"sv":{"Hotels & Accommodation":"Hotell & boende","Check-in":"Incheckning","Check-out":"Utcheckning","Guests":"Gäster","Book now":"Boka nu","Compare stays":"Jämför vistelser","Favorites":"Favoriter"},"pl":{"Hotels & Accommodation":"Hotele i zakwaterowanie","Check-in":"Zameldowanie","Check-out":"Wymeldowanie","Guests":"Goście","Book now":"Zarezerwuj teraz","Compare stays":"Porównaj pobyty","Favorites":"Ulubione"},"id":{"Hotels & Accommodation":"Hotel & akomodasi","Check-in":"Check-in","Check-out":"Check-out","Guests":"Tamu","Book now":"Pesan sekarang","Compare stays":"Bandingkan menginap","Favorites":"Favorit"},"zh":{"Hotels & Accommodation":"酒店与住宿","Check-in":"入住","Check-out":"退房","Guests":"住客","Book now":"立即预订","Compare stays":"比较住宿","Favorites":"收藏"},"ja":{"Hotels & Accommodation":"ホテル・宿泊","Check-in":"チェックイン","Check-out":"チェックアウト","Guests":"ゲスト","Book now":"今すぐ予約","Compare stays":"滞在を比較","Favorites":"お気に入り"},"ko":{"Hotels & Accommodation":"호텔 및 숙소","Check-in":"체크인","Check-out":"체크아웃","Guests":"투숙객","Book now":"지금 예약","Compare stays":"숙소 비교","Favorites":"즐겨찾기"},"hi":{"Hotels & Accommodation":"होटल और आवास","Check-in":"चेक-इन","Check-out":"चेक-आउट","Guests":"मेहमान","Book now":"अभी बुक करें","Compare stays":"ठहर की तुलना करें","Favorites":"पसंदीदा"},"ru":{"Hotels & Accommodation":"Отели и жильё","Check-in":"Заезд","Check-out":"Выезд","Guests":"Гости","Book now":"Забронировать","Compare stays":"Сравнить варианты","Favorites":"Избранное"},"ckb":{"Hotels & Accommodation":"هۆتێل و نیشتەجێبوون","Check-in":"چێکئین","Check-out":"چێکئاوت","Guests":"میوانان","Book now":"ئێستا حیجز بکە","Compare stays":"بەراوردکردنی مانەوە","Favorites":"دڵخوازەکان"},"kmr":{"Hotels & Accommodation":"Otel û cîwar","Check-in":"Check-in","Check-out":"Check-out","Guests":"Mêvan","Book now":"Niha rezerv bike","Compare stays":"Mayînan berawird bike","Favorites":"Bijare"},"tr":{"Hotels & Accommodation":"Oteller ve konaklama","Check-in":"Giriş","Check-out":"Çıkış","Guests":"Misafirler","Book now":"Şimdi rezervasyon yap","Compare stays":"Konaklamaları karşılaştır","Favorites":"Favoriler"},"ar":{"Hotels & Accommodation":"الفنادق والإقامة","Check-in":"تسجيل الوصول","Check-out":"تسجيل المغادرة","Guests":"الضيوف","Book now":"احجز الآن","Compare stays":"قارن الإقامات","Favorites":"المفضلة"},"fa":{"Hotels & Accommodation":"هتل و اقامت","Check-in":"ورود","Check-out":"خروج","Guests":"مهمانان","Book now":"همین حالا رزرو کن","Compare stays":"مقایسه اقامت‌ها","Favorites":"علاقه‌مندی‌ها"},"ur":{"Hotels & Accommodation":"ہوٹلز اور رہائش","Check-in":"چیک اِن","Check-out":"چیک آؤٹ","Guests":"مہمان","Book now":"ابھی بک کریں","Compare stays":"قیام کا موازنہ کریں","Favorites":"پسندیدہ"}},"health":{"it":{"Health categories":"Categorie salute","Find providers":"Trova professionisti","Apply as provider":"Candidati come professionista","Owner review":"Revisione Owner","Telehealth voice/video blocked":"Voce/video telemedicina bloccati"},"de":{"Health categories":"Gesundheitskategorien","Find providers":"Anbieter finden","Apply as provider":"Als Anbieter bewerben","Owner review":"Owner-Prüfung","Telehealth voice/video blocked":"Telemedizin Sprache/Video gesperrt"},"fr":{"Health categories":"Catégories santé","Find providers":"Trouver des professionnels","Apply as provider":"Postuler comme professionnel","Owner review":"Examen Owner","Telehealth voice/video blocked":"Voix/vidéo télésanté bloquées"},"es":{"Health categories":"Categorías de salud","Find providers":"Buscar profesionales","Apply as provider":"Solicitar como profesional","Owner review":"Revisión del Owner","Telehealth voice/video blocked":"Voz/vídeo de telesalud bloqueados"},"pt":{"Health categories":"Categorias de saúde","Find providers":"Encontrar profissionais","Apply as provider":"Candidatar-se como profissional","Owner review":"Revisão do Owner","Telehealth voice/video blocked":"Voz/vídeo de telehealth bloqueados"},"nl":{"Health categories":"Gezondheidscategorieën","Find providers":"Aanbieders vinden","Apply as provider":"Aanmelden als aanbieder","Owner review":"Owner-beoordeling","Telehealth voice/video blocked":"Telehealth spraak/video geblokkeerd"},"sv":{"Health categories":"Hälsokategorier","Find providers":"Hitta vårdgivare","Apply as provider":"Ansök som vårdgivare","Owner review":"Owner-granskning","Telehealth voice/video blocked":"Telehälsa röst/video blockerad"},"pl":{"Health categories":"Kategorie zdrowia","Find providers":"Znajdź specjalistów","Apply as provider":"Zgłoś się jako specjalista","Owner review":"Przegląd Owner","Telehealth voice/video blocked":"Głos/wideo telezdrowia zablokowane"},"id":{"Health categories":"Kategori kesehatan","Find providers":"Temukan penyedia","Apply as provider":"Daftar sebagai penyedia","Owner review":"Tinjauan Owner","Telehealth voice/video blocked":"Suara/video telehealth diblokir"},"zh":{"Health categories":"健康分类","Find providers":"查找服务方","Apply as provider":"申请成为服务方","Owner review":"Owner 审核","Telehealth voice/video blocked":"远程医疗语音/视频已封锁"},"ja":{"Health categories":"ヘルスケアテゴリ","Find providers":"提供者を探す","Apply as provider":"提供者として申請","Owner review":"Owner審査","Telehealth voice/video blocked":"遠隔医療の音声/動画はブロック中"},"ko":{"Health categories":"건강 카테고리","Find providers":"제공자 찾기","Apply as provider":"제공자로 신청","Owner review":"Owner 검토","Telehealth voice/video blocked":"원격의료 음성/영상 차단됨"},"hi":{"Health categories":"स्वास्थ्य श्रेणियाँ","Find providers":"प्रदाता खोजें","Apply as provider":"प्रदाता के रूप में आवेदन करें","Owner review":"Owner समीक्षा","Telehealth voice/video blocked":"टेलीहेल्थ आवाज़/वीडियो अवरुद्ध"},"ru":{"Health categories":"Категории здоровья","Find providers":"Найти специалистов","Apply as provider":"Подать заявку как специалист","Owner review":"Проверка Owner","Telehealth voice/video blocked":"Голос/видео телемедицины заблокированы"},"ckb":{"Health categories":"پۆلەکانی تەندروستی","Find providers":"دۆزینەوەی دابینکەر","Apply as provider":"وەک دابینکەر داواکاری بکە","Owner review":"پێداچوونەوەی Owner","Telehealth voice/video blocked":"دەنگ/ڤیدیۆی تێلەهێڵس بلۆککراوە"},"kmr":{"Health categories":"Kategoriyên tenduristiyê","Find providers":"Pêşkêşkaran bibîne","Apply as provider":"Wekî pêşkêşkar serlêdan bike","Owner review":"Nirxandina Owner","Telehealth voice/video blocked":"Deng/vîdyoya telehealth astengkirî ye"},"tr":{"Health categories":"Sağlık kategorileri","Find providers":"Sağlayıcı bul","Apply as provider":"Sağlayıcı olarak başvur","Owner review":"Owner incelemesi","Telehealth voice/video blocked":"Telehealth ses/görüntü engelli"},"ar":{"Health categories":"فئات الصحة","Find providers":"البحث عن مقدمي الخدمة","Apply as provider":"قدّم كمقدم خدمة","Owner review":"مراجعة المالك","Telehealth voice/video blocked":"الصوت/الفيديو للتطبيب عن بُعد محظوران"},"fa":{"Health categories":"دسته‌های سلامت","Find providers":"یافتن ارائه‌دهندگان","Apply as provider":"درخواست به‌عنوان ارائه‌دهنده","Owner review":"بازبینی مالک","Telehealth voice/video blocked":"صدا/تصویر تله‌هلث مسدود است"},"ur":{"Health categories":"صحت کی اقسام","Find providers":"فراہم کنندگان تلاش کریں","Apply as provider":"بطور فراہم کنندہ درخواست دیں","Owner review":"مالک کا جائزہ","Telehealth voice/video blocked":"ٹیلی ہیلتھ آواز/ویڈیو مسدود"}},"filters":{"it":{"Filter":"Filtro","Sort by":"Ordina per","Reset filters":"Reimposta filtri","No results":"Nessun risultato","Price":"Prezzo","Location":"Posizione"},"de":{"Filter":"Filter","Sort by":"Sortieren nach","Reset filters":"Filter zurücksetzen","No results":"Keine Ergebnisse","Price":"Preis","Location":"Standort"},"fr":{"Filter":"Filtrer","Sort by":"Trier par","Reset filters":"Réinitialiser les filtres","No results":"Aucun résultat","Price":"Prix","Location":"Lieu"},"es":{"Filter":"Filtrar","Sort by":"Ordenar por","Reset filters":"Restablecer filtros","No results":"Sin resultados","Price":"Precio","Location":"Ubicación"},"pt":{"Filter":"Filtrar","Sort by":"Ordenar por","Reset filters":"Repor filtros","No results":"Sem resultados","Price":"Preço","Location":"Localização"},"nl":{"Filter":"Filter","Sort by":"Sorteren op","Reset filters":"Filters resetten","No results":"Geen resultaten","Price":"Prijs","Location":"Locatie"},"sv":{"Filter":"Filter","Sort by":"Sortera efter","Reset filters":"Återställ filter","No results":"Inga resultat","Price":"Pris","Location":"Plats"},"pl":{"Filter":"Filtr","Sort by":"Sortuj według","Reset filters":"Resetuj filtry","No results":"Brak wyników","Price":"Cena","Location":"Lokalizacja"},"id":{"Filter":"Filter","Sort by":"Urutkan berdasarkan","Reset filters":"Atur ulang filter","No results":"Tidak ada hasil","Price":"Harga","Location":"Lokasi"},"zh":{"Filter":"筛选","Sort by":"排序方式","Reset filters":"重置筛选","No results":"无结果","Price":"价格","Location":"位置"},"ja":{"Filter":"フィルター","Sort by":"並び替え","Reset filters":"フィルターをリセット","No results":"結果なし","Price":"価格","Location":"場所"},"ko":{"Filter":"필터","Sort by":"정렬 기준","Reset filters":"필터 초기화","No results":"결과 없음","Price":"가격","Location":"위치"},"hi":{"Filter":"फ़िल्टर","Sort by":"इसके अनुसार क्रमबद्ध करें","Reset filters":"फ़िल्टर रीसेट करें","No results":"कोई परिणाम नहीं","Price":"मूल्य","Location":"स्थान"},"ru":{"Filter":"Фильтр","Sort by":"Сортировать по","Reset filters":"Сбросить фильтры","No results":"Нет результатов","Price":"Цена","Location":"Местоположение"},"ckb":{"Filter":"فلتەر","Sort by":"ڕیزکردن بەپێی","Reset filters":"ڕێکخستنەوەی فلتەرەکان","No results":"ئەنجام نییە","Price":"نرخ","Location":"شوێن"},"kmr":{"Filter":"Parzûn","Sort by":"Li gorî rêz bike","Reset filters":"Parzûnan reset bike","No results":"Encam tune","Price":"Biha","Location":"Cih"},"tr":{"Filter":"Filtre","Sort by":"Sırala","Reset filters":"Filtreleri sıfırla","No results":"Sonuç yok","Price":"Fiyat","Location":"Konum"},"ar":{"Filter":"تصفية","Sort by":"ترتيب حسب","Reset filters":"إعادة تعيين عوامل التصفية","No results":"لا نتائج","Price":"السعر","Location":"الموقع"},"fa":{"Filter":"فیلتر","Sort by":"مرتب‌سازی بر اساس","Reset filters":"بازنشانی فیلترها","No results":"نتیجه‌ای نیست","Price":"قیمت","Location":"موقعیت"},"ur":{"Filter":"فلٹر","Sort by":"ترتیب دیں بلحاظ","Reset filters":"فلٹرز ری سیٹ کریں","No results":"کوئی نتیجہ نہیں","Price":"قیمت","Location":"مقام"}},"admin":{"it":{"Dashboard":"Dashboard","Users":"Utenti","Reports":"Segnalazioni","Approve":"Approva","Reject":"Rifiuta"},"de":{"Dashboard":"Dashboard","Users":"Benutzer","Reports":"Meldungen","Approve":"Genehmigen","Reject":"Ablehnen"},"fr":{"Dashboard":"Tableau de bord","Users":"Utilisateurs","Reports":"Signalements","Approve":"Approuver","Reject":"Rejeter"},"es":{"Dashboard":"Panel","Users":"Usuarios","Reports":"Informes","Approve":"Aprobar","Reject":"Rechazar"},"pt":{"Dashboard":"Painel","Users":"Utilizadores","Reports":"Relatórios","Approve":"Aprovar","Reject":"Rejeitar"},"nl":{"Dashboard":"Dashboard","Users":"Gebruikers","Reports":"Rapporten","Approve":"Goedkeuren","Reject":"Afwijzen"},"sv":{"Dashboard":"Instrumentpanel","Users":"Användare","Reports":"Rapporter","Approve":"Godkänn","Reject":"Avvisa"},"pl":{"Dashboard":"Panel","Users":"Użytkownicy","Reports":"Zgłoszenia","Approve":"Zatwierdź","Reject":"Odrzuć"},"id":{"Dashboard":"Dasbor","Users":"Pengguna","Reports":"Laporan","Approve":"Setujui","Reject":"Tolak"},"zh":{"Dashboard":"仪表板","Users":"用户","Reports":"报告","Approve":"批准","Reject":"拒绝"},"ja":{"Dashboard":"ダッシュボード","Users":"ユーザー","Reports":"レポート","Approve":"承認","Reject":"却下"},"ko":{"Dashboard":"대시보드","Users":"사용자","Reports":"신고","Approve":"승인","Reject":"거절"},"hi":{"Dashboard":"डैशबोर्ड","Users":"उपयोगकर्ता","Reports":"रिपोर्ट","Approve":"स्वीकृत करें","Reject":"अस्वीकार करें"},"ru":{"Dashboard":"Панель","Users":"Пользователи","Reports":"Жалобы","Approve":"Одобрить","Reject":"Отклонить"},"ckb":{"Dashboard":"داشبۆرد","Users":"بەکارهێنەران","Reports":"ڕاپۆرتەکان","Approve":"پەسەندکردن","Reject":"ڕەتکردنەوە"},"kmr":{"Dashboard":"Dashboard","Users":"Bikarhêner","Reports":"Rapor","Approve":"Pejirandin","Reject":"Red bike"},"tr":{"Dashboard":"Kontrol paneli","Users":"Kullanıcılar","Reports":"Raporlar","Approve":"Onayla","Reject":"Reddet"},"ar":{"Dashboard":"لوحة التحكم","Users":"المستخدمون","Reports":"التقارير","Approve":"موافقة","Reject":"رفض"},"fa":{"Dashboard":"داشبورد","Users":"کاربران","Reports":"گزارش‌ها","Approve":"تأیید","Reject":"رد"},"ur":{"Dashboard":"ڈیش بورڈ","Users":"صارفین","Reports":"رپورٹس","Approve":"منظور کریں","Reject":"مسترد کریں"}},"notifications":{"it":{"New message":"Nuovo messaggio","Payment received":"Pagamento ricevuto","Action required":"Azione richiesta"},"de":{"New message":"Neue Nachricht","Payment received":"Zahlung erhalten","Action required":"Aktion erforderlich"},"fr":{"New message":"Nouveau message","Payment received":"Paiement reçu","Action required":"Action requise"},"es":{"New message":"Nuevo mensaje","Payment received":"Pago recibido","Action required":"Acción requerida"},"pt":{"New message":"Nova mensagem","Payment received":"Pagamento recebido","Action required":"Ação necessária"},"nl":{"New message":"Nieuw bericht","Payment received":"Betaling ontvangen","Action required":"Actie vereist"},"sv":{"New message":"Nytt meddelande","Payment received":"Betalning mottagen","Action required":"Åtgärd krävs"},"pl":{"New message":"Nowa wiadomość","Payment received":"Otrzymano płatność","Action required":"Wymagane działanie"},"id":{"New message":"Pesan baru","Payment received":"Pembayaran diterima","Action required":"Tindakan diperlukan"},"zh":{"New message":"新消息","Payment received":"已收到付款","Action required":"需要操作"},"ja":{"New message":"新しいメッセージ","Payment received":"支払いを受け取りました","Action required":"対応が必要です"},"ko":{"New message":"새 메시지","Payment received":"결제 수신됨","Action required":"조치 필요"},"hi":{"New message":"नया संदेश","Payment received":"भुगतान प्राप्त","Action required":"कार्रवाई आवश्यक"},"ru":{"New message":"Новое сообщение","Payment received":"Платёж получен","Action required":"Требуется действие"},"ckb":{"New message":"نامەی نوێ","Payment received":"پارە وەرگیرا","Action required":"کردار پێویستە"},"kmr":{"New message":"Peyama nû","Payment received":"Dayîn hat stendin","Action required":"Çalakî pêwîst e"},"tr":{"New message":"Yeni mesaj","Payment received":"Ödeme alındı","Action required":"İşlem gerekli"},"ar":{"New message":"رسالة جديدة","Payment received":"تم استلام الدفعة","Action required":"إجراء مطلوب"},"fa":{"New message":"پیام جدید","Payment received":"پرداخت دریافت شد","Action required":"اقدام لازم است"},"ur":{"New message":"نیا پیغام","Payment received":"ادائیگی موصول ہوئی","Action required":"کارروائی درکار ہے"}},"telehealth":{"it":{"Telehealth consultation":"Consulto telemedicina","Secure appointment-linked voice and video":"Voce e video collegati all’appuntamento","Enter waiting room":"Entra in sala d’attesa","Mute":"Disattiva audio","Unmute":"Riattiva audio","Camera off":"Camera off","Camera on":"Camera on","Switch camera":"Cambia camera","End call":"Termina chiamata","Waiting room — waiting for admission":"Sala d’attesa — in attesa di ammissione","I consent to a secure telehealth session. This is not for emergencies.":"Acconsento a una sessione telemedicina sicura. Non è per emergenze.","Admit / start media":"Ammetti / avvia media"},"de":{"Telehealth consultation":"Telemedizin-Konsultation","Secure appointment-linked voice and video":"Termingebundene Sprache und Video","Enter waiting room":"Warteraum betreten","Mute":"Stummschalten","Unmute":"Stummschaltung aufheben","Camera off":"Kamera aus","Camera on":"Kamera an","Switch camera":"Kamera wechseln","End call":"Anruf beenden","Waiting room — waiting for admission":"Warteraum — Warte auf Zulassung","I consent to a secure telehealth session. This is not for emergencies.":"Ich stimme einer sicheren Telemedizin-Sitzung zu. Nicht für Notfälle.","Admit / start media":"Zulassen / Medien starten"},"fr":{"Telehealth consultation":"Consultation télésanté","Secure appointment-linked voice and video":"Voix et vidéo liées au rendez-vous","Enter waiting room":"Entrer en salle d’attente","Mute":"Couper le micro","Unmute":"Réactiver le micro","Camera off":"Caméra off","Camera on":"Caméra on","Switch camera":"Changer de caméra","End call":"Terminer l’appel","Waiting room — waiting for admission":"Salle d’attente — en attente d’admission","I consent to a secure telehealth session. This is not for emergencies.":"J’accepte une session télésanté sécurisée. Pas pour les urgences.","Admit / start media":"Admettre / démarrer le média"},"es":{"Telehealth consultation":"Consulta de telesalud","Secure appointment-linked voice and video":"Voz y vídeo vinculados a la cita","Enter waiting room":"Entrar a la sala de espera","Mute":"Silenciar","Unmute":"Activar sonido","Camera off":"Cámara apagada","Camera on":"Cámara encendida","Switch camera":"Cambiar cámara","End call":"Finalizar llamada","Waiting room — waiting for admission":"Sala de espera — esperando admisión","I consent to a secure telehealth session. This is not for emergencies.":"Acepto una sesión de telesalud segura. No es para emergencias.","Admit / start media":"Admitir / iniciar medios"},"pt":{"Telehealth consultation":"Consulta de telehealth","Secure appointment-linked voice and video":"Voz e vídeo ligados à consulta","Enter waiting room":"Entrar na sala de espera","Mute":"Silenciar","Unmute":"Reativar som","Camera off":"Câmara desligada","Camera on":"Câmara ligada","Switch camera":"Mudar câmara","End call":"Terminar chamada","Waiting room — waiting for admission":"Sala de espera — a aguardar admissão","I consent to a secure telehealth session. This is not for emergencies.":"Consento uma sessão de telehealth segura. Não é para emergências.","Admit / start media":"Admitir / iniciar média"},"nl":{"Telehealth consultation":"Telehealth-consult","Secure appointment-linked voice and video":"Spraak en video gekoppeld aan afspraak","Enter waiting room":"Wachtruimte betreden","Mute":"Dempen","Unmute":"Dempen opheffen","Camera off":"Camera uit","Camera on":"Camera aan","Switch camera":"Camera wisselen","End call":"Gesprek beëindigen","Waiting room — waiting for admission":"Wachtruimte — wachten op toelating","I consent to a secure telehealth session. This is not for emergencies.":"Ik stem in met een veilige telehealth-sessie. Niet voor noodgevallen.","Admit / start media":"Toelaten / media starten"},"sv":{"Telehealth consultation":"Telehälsa-konsultation","Secure appointment-linked voice and video":"Röst och video kopplad till tidbokning","Enter waiting room":"Gå in i väntrum","Mute":"Tysta","Unmute":"Ljud på","Camera off":"Kamera av","Camera on":"Kamera på","Switch camera":"Byt kamera","End call":"Avsluta samtal","Waiting room — waiting for admission":"Väntrum — väntar på insläpp","I consent to a secure telehealth session. This is not for emergencies.":"Jag samtycker till en säker telehälsa-session. Inte för nödsituationer.","Admit / start media":"Släpp in / starta media"},"pl":{"Telehealth consultation":"Konsultacja telezdrowia","Secure appointment-linked voice and video":"Głos i wideo powiązane z wizytą","Enter waiting room":"Wejdź do poczekalni","Mute":"Wycisz","Unmute":"Włącz dźwięk","Camera off":"Kamera wyłączona","Camera on":"Kamera włączona","Switch camera":"Przełącz kamerę","End call":"Zakończ rozmowę","Waiting room — waiting for admission":"Poczekalnia — oczekiwanie na wpuszczenie","I consent to a secure telehealth session. This is not for emergencies.":"Wyrażam zgodę na bezpieczną sesję telezdrowia. To nie jest do nagłych wypadków.","Admit / start media":"Wpuść / uruchom media"},"id":{"Telehealth consultation":"Konsultasi telehealth","Secure appointment-linked voice and video":"Suara dan video terkait janji temu","Enter waiting room":"Masuk ruang tunggu","Mute":"Bisukan","Unmute":"Suarakan","Camera off":"Kamera mati","Camera on":"Kamera aktif","Switch camera":"Ganti kamera","End call":"Akhiri panggilan","Waiting room — waiting for admission":"Ruang tunggu — menunggu penerimaan","I consent to a secure telehealth session. This is not for emergencies.":"Saya menyetujui sesi telehealth yang aman. Bukan untuk darurat.","Admit / start media":"Izinkan / mulai media"},"zh":{"Telehealth consultation":"远程医疗咨询","Secure appointment-linked voice and video":"与预约关联的语音和视频","Enter waiting room":"进入候诊室","Mute":"静音","Unmute":"取消静音","Camera off":"关闭摄像头","Camera on":"打开摄像头","Switch camera":"切换摄像头","End call":"结束通话","Waiting room — waiting for admission":"候诊室 — 等待准入","I consent to a secure telehealth session. This is not for emergencies.":"我同意进行安全的远程医疗会话。不适用于紧急情况。","Admit / start media":"准入 / 开始媒体"},"ja":{"Telehealth consultation":"遠隔医療相談","Secure appointment-linked voice and video":"予約に紐づく音声と動画","Enter waiting room":"待合室に入る","Mute":"ミュート","Unmute":"ミュート解除","Camera off":"カメラオフ","Camera on":"カメラオン","Switch camera":"カメラ切替","End call":"通話終了","Waiting room — waiting for admission":"待合室 — 入場待ち","I consent to a secure telehealth session. This is not for emergencies.":"安全な遠隔医療セッションに同意します。緊急時には使用しません。","Admit / start media":"入場許可 / メディア開始"},"ko":{"Telehealth consultation":"원격의료 상담","Secure appointment-linked voice and video":"예약 연동 음성 및 영상","Enter waiting room":"대기실 입장","Mute":"음소거","Unmute":"음소거 해제","Camera off":"카메라 끄기","Camera on":"카메라 켜기","Switch camera":"카메라 전환","End call":"통화 종료","Waiting room — waiting for admission":"대기실 — 입장 대기","I consent to a secure telehealth session. This is not for emergencies.":"안전한 원격의료 세션에 동의합니다. 응급용이 아닙니다.","Admit / start media":"입장 허용 / 미디어 시작"},"hi":{"Telehealth consultation":"टेलीहेल्थ परामर्श","Secure appointment-linked voice and video":"अपॉइंटमेंट से जुड़ी आवाज़ और वीडियो","Enter waiting room":"प्रतीक्षालय में प्रवेश करें","Mute":"म्यूट","Unmute":"अनम्यूट","Camera off":"कैमरा बंद","Camera on":"कैमरा चालू","Switch camera":"कैमरा बदलें","End call":"कॉल समाप्त करें","Waiting room — waiting for admission":"प्रतीक्षालय — प्रवेश की प्रतीक्षा","I consent to a secure telehealth session. This is not for emergencies.":"मैं सुरक्षित टेलीहेल्थ सत्र के लिए सहमति देता/देती हूँ। यह आपात स्थितियों के लिए नहीं है।","Admit / start media":"प्रवेश दें / मीडिया शुरू करें"},"ru":{"Telehealth consultation":"Телемедицинская консультация","Secure appointment-linked voice and video":"Голос и видео, привязанные к записи","Enter waiting room":"Войти в комнату ожидания","Mute":"Выкл. звук","Unmute":"Вкл. звук","Camera off":"Камера выкл.","Camera on":"Камера вкл.","Switch camera":"Сменить камеру","End call":"Завершить звонок","Waiting room — waiting for admission":"Комната ожидания — ожидание допуска","I consent to a secure telehealth session. This is not for emergencies.":"Я соглашаюсь на безопасный телемедицинский сеанс. Не для экстренных случаев.","Admit / start media":"Допустить / запустить медиа"},"ckb":{"Telehealth consultation":"ڕاوێژکاری تێلەهێڵس","Secure appointment-linked voice and video":"دەنگ و ڤیدیۆی بەستراو بە چاوپێکەوتن","Enter waiting room":"چوونە ژووری چاوەڕوانی","Mute":"بێدەنگ","Unmute":"دەنگ بکەرەوە","Camera off":"کامێرا ناکارا","Camera on":"کامێرا کارا","Switch camera":"گۆڕینی کامێرا","End call":"کۆتایی پەیوەندی","Waiting room — waiting for admission":"ژووری چاوەڕوانی — چاوەڕوانی وەرگرتن","I consent to a secure telehealth session. This is not for emergencies.":"ڕازیم بە دانیشتنی پارێزراوی تێلەهێڵس. ئەمە بۆ فریاکەوتن نییە.","Admit / start media":"وەرگرتن / دەستپێکردنی میدیا"},"kmr":{"Telehealth consultation":"Şêwirdariya telehealth","Secure appointment-linked voice and video":"Deng û vîdyoya girêdayî randevûyê","Enter waiting room":"Bikeve odeya bendê","Mute":"Bêdeng bike","Unmute":"Dengê veke","Camera off":"Kamera girtî","Camera on":"Kamera vekirî","Switch camera":"Kamerayê biguherîne","End call":"Axaftinê biqedîne","Waiting room — waiting for admission":"Odeya bendê — li benda pejirandinê","I consent to a secure telehealth session. This is not for emergencies.":"Ez razî me ji bo danişîneke telehealth a ewle. Ev ne ji bo acîlan e.","Admit / start media":"Pejirandin / medyayê bide destpêkirin"},"tr":{"Telehealth consultation":"Telehealth danışması","Secure appointment-linked voice and video":"Randevuya bağlı ses ve görüntü","Enter waiting room":"Bekleme odasına gir","Mute":"Sessize al","Unmute":"Sesi aç","Camera off":"Kamera kapalı","Camera on":"Kamera açık","Switch camera":"Kamerayı değiştir","End call":"Aramayı bitir","Waiting room — waiting for admission":"Bekleme odası — kabul bekleniyor","I consent to a secure telehealth session. This is not for emergencies.":"Güvenli bir telehealth oturumuna onay veriyorum. Acil durumlar için değildir.","Admit / start media":"Kabul et / medyayı başlat"},"ar":{"Telehealth consultation":"استشارة تطبيب عن بُعد","Secure appointment-linked voice and video":"صوت وفيديو مرتبطان بالموعد","Enter waiting room":"ادخل غرفة الانتظار","Mute":"كتم الصوت","Unmute":"إلغاء الكتم","Camera off":"إيقاف الكاميرا","Camera on":"تشغيل الكاميرا","Switch camera":"تبديل الكاميرا","End call":"إنهاء المكالمة","Waiting room — waiting for admission":"غرفة الانتظار — بانتظار الإدخال","I consent to a secure telehealth session. This is not for emergencies.":"أوافق على جلسة تطبيب عن بُعد آمنة. ليست للطوارئ.","Admit / start media":"إدخال / بدء الوسائط"},"fa":{"Telehealth consultation":"مشاوره تله‌هلث","Secure appointment-linked voice and video":"صدا و تصویر متصل به نوبت","Enter waiting room":"ورود به اتاق انتظار","Mute":"بی‌صدا","Unmute":"باصدا","Camera off":"دوربین خاموش","Camera on":"دوربین روشن","Switch camera":"تعویض دوربین","End call":"پایان تماس","Waiting room — waiting for admission":"اتاق انتظار — در انتظار پذیرش","I consent to a secure telehealth session. This is not for emergencies.":"با جلسهٔ امن تله‌هلث موافقم. برای اورژانس نیست.","Admit / start media":"پذیرش / شروع رسانه"},"ur":{"Telehealth consultation":"ٹیلی ہیلتھ مشاورت","Secure appointment-linked voice and video":"اپائنٹمنٹ سے منسلک آواز اور ویڈیو","Enter waiting room":"ویٹنگ روم میں داخل ہوں","Mute":"خاموش","Unmute":"آواز آن","Camera off":"کیمرہ بند","Camera on":"کیمرہ آن","Switch camera":"کیمرہ تبدیل کریں","End call":"کال ختم کریں","Waiting room — waiting for admission":"ویٹنگ روم — داخلے کا انتظار","I consent to a secure telehealth session. This is not for emergencies.":"میں محفوظ ٹیلی ہیلتھ سیشن کی رضامندی دیتا/دیتی ہوں۔ یہ ایمرجنسی کے لیے نہیں ہے۔","Admit / start media":"داخلہ دیں / میڈیا شروع کریں"}}};
  
  // Home tile labels for Calls / Coming soon (21-lang packs fall back to English).
  (function augmentHomeTiles(){
    try {
      var extra = {
        Calls: {
          it:"Chiamate", de:"Anrufe", fr:"Appels", es:"Llamadas", pt:"Chamadas", nl:"Oproepen",
          sv:"Samtal", pl:"Połączenia", id:"Panggilan", zh:"通话", ja:"通話", ko:"통화", hi:"कॉल",
          ru:"Звонки", ckb:"پەیوەندییەکان", kmr:"Telefon", tr:"Aramalar", ar:"المكالمات", fa:"تماس‌ها", ur:"کالز"
        },
        Messenger: {
          it:"Messaggi", de:"Nachrichten", fr:"Messages", es:"Mensajes", pt:"Mensagens", nl:"Berichten",
          sv:"Meddelanden", pl:"Wiadomości", id:"Pesan", zh:"消息", ja:"メッセージ", ko:"메시지", hi:"संदेश",
          ru:"Сообщения", ckb:"پەیامەکان", kmr:"Peyam", tr:"Mesajlar", ar:"الرسائل", fa:"پیام‌ها", ur:"پیغامات"
        },
        Chat: {
          it:"Messaggi", de:"Nachrichten", fr:"Messages", es:"Mensajes", pt:"Mensagens", nl:"Berichten",
          sv:"Meddelanden", pl:"Wiadomości", id:"Pesan", zh:"消息", ja:"メッセージ", ko:"메시지", hi:"संदेश",
          ru:"Сообщения", ckb:"پەیامەکان", kmr:"Peyam", tr:"Mesajlar", ar:"الرسائل", fa:"پیام‌ها", ur:"پیغامات"
        },
        Messages: {
          it:"Messaggi", de:"Nachrichten", fr:"Messages", es:"Mensajes", pt:"Mensagens", nl:"Berichten",
          sv:"Meddelanden", pl:"Wiadomości", id:"Pesan", zh:"消息", ja:"メッセージ", ko:"메시지", hi:"संदेश",
          ru:"Сообщения", ckb:"پەیامەکان", kmr:"Peyam", tr:"Mesajlar", ar:"الرسائل", fa:"پیام‌ها", ur:"پیغامات"
        },
        "Coming soon": {
          it:"Prossimamente", de:"Demnächst", fr:"Bientôt", es:"Próximamente", pt:"Em breve", nl:"Binnenkort",
          sv:"Kommer snart", pl:"Wkrótce", id:"Segera hadir", zh:"即将推出", ja:"近日公開", ko:"곧 제공", hi:"जल्द आ रहा है",
          ru:"Скоро", ckb:"بەمزوانە", kmr:"Di nêzîk de", tr:"Yakında", ar:"قريبًا", fa:"به‌زودی", ur:"جلد آرہا ہے"
        }
      };
      var api = root.HAVKAR_UI_I18N21;
      if(!api || !api.pack) return;
      var orig = api.pack.bind(api);
      api.pack = function(lang){
        var base = orig(lang) || {};
        var code = String(lang||'en');
        Object.keys(extra).forEach(function(en){
          if(!base[en] && extra[en][code]) base[en] = extra[en][code];
        });
        return base;
      };
    } catch(_e){}
  })();

  root.HAVKAR_UI_I18N21 = {
    selectable: SELECTABLE,
    glossaries: GLOSSARIES,
    pack: function (language) {
      var code = String(language || "en");
      if (code === "en") return {};
      var out = {};
      Object.keys(GLOSSARIES).forEach(function (section) {
        var row = GLOSSARIES[section][code];
        if (row) Object.assign(out, row);
      });
      try {
        var generated =
          root.HAVKAR_UI_I18N21_GENERATED &&
          root.HAVKAR_UI_I18N21_GENERATED[code];
        if (generated) {
          Object.keys(generated).forEach(function (key) {
            if (generated[key]) out[key] = generated[key];
          });
        }
      } catch (_generated) {}
      return out;
    }
  };

  // Activation strings: Tickets category-first + Buy&Sell fee honesty (21 langs).
  (function augmentActivationPhrases(){
    try {
      var extra = {
        "Plane": {
          it:"Aereo", de:"Flugzeug", fr:"Avion", es:"Avión", pt:"Avião", nl:"Vliegtuig",
          sv:"Flyg", pl:"Samolot", id:"Pesawat", zh:"飞机", ja:"飛行機", ko:"비행기",
          hi:"विमान", ru:"Самолёт", ckb:"فڕۆکە", kmr:"Balafir", tr:"Uçak", ar:"طائرة",
          fa:"هواپیما", ur:"ہوائی جہاز"
        },
        "Train": {
          it:"Treno", de:"Zug", fr:"Train", es:"Tren", pt:"Comboio", nl:"Trein",
          sv:"Tåg", pl:"Pociąg", id:"Kereta", zh:"火车", ja:"列車", ko:"기차",
          hi:"ट्रेन", ru:"Поезд", ckb:"شەمەندەفەر", kmr:"Trên", tr:"Tren", ar:"قطار",
          fa:"قطار", ur:"ٹرین"
        },
        "Bus": {
          it:"Autobus", de:"Bus", fr:"Bus", es:"Autobús", pt:"Autocarro", nl:"Bus",
          sv:"Buss", pl:"Autobus", id:"Bus", zh:"巴士", ja:"バス", ko:"버스",
          hi:"बस", ru:"Автобус", ckb:"پاس", kmr:"Otobus", tr:"Otobüs", ar:"حافلة",
          fa:"اتوبوس", ur:"بس"
        },
        "Ship": {
          it:"Nave", de:"Schiff", fr:"Navire", es:"Barco", pt:"Navio", nl:"Schip",
          sv:"Fartyg", pl:"Statek", id:"Kapal", zh:"轮船", ja:"船", ko:"선박",
          hi:"जहाज़", ru:"Корабль", ckb:"کەشتی", kmr:"Keştî", tr:"Gemi", ar:"سفينة",
          fa:"کشتی", ur:"جہاز"
        },
        "Search and buy": {
          it:"Cerca e acquista", de:"Suchen und kaufen", fr:"Rechercher et acheter",
          es:"Buscar y comprar", pt:"Pesquisar e comprar", nl:"Zoeken en kopen",
          sv:"Sök och köp", pl:"Szukaj i kup", id:"Cari dan beli", zh:"搜索并购买",
          ja:"検索して購入", ko:"검색 및 구매", hi:"खोजें और खरीदें", ru:"Найти и купить",
          ckb:"بگەڕێ و بکڕە", kmr:"Bigere û bikire", tr:"Ara ve satın al", ar:"ابحث واشترِ",
          fa:"جستجو و خرید", ur:"تلاش اور خرید"
        },
        "My tickets": {
          it:"I miei biglietti", de:"Meine Tickets", fr:"Mes billets", es:"Mis billetes",
          pt:"Os meus bilhetes", nl:"Mijn tickets", sv:"Mina biljetter", pl:"Moje bilety",
          id:"Tiket saya", zh:"我的车票", ja:"マイチケット", ko:"내 티켓", hi:"मेरे टिकट",
          ru:"Мои билеты", ckb:"بلیتەکانم", kmr:"Bilêtên min", tr:"Biletlerim",
          ar:"تذاكري", fa:"بلیت‌های من", ur:"میرے ٹکٹ"
        },
        "My bookings": {
          it:"Le mie prenotazioni", de:"Meine Buchungen", fr:"Mes réservations",
          es:"Mis reservas", pt:"As minhas reservas", nl:"Mijn boekingen",
          sv:"Mina bokningar", pl:"Moje rezerwacje", id:"Pemesanan saya", zh:"我的预订",
          ja:"マイ予約", ko:"내 예약", hi:"मेरी बुकिंग", ru:"Мои бронирования",
          ckb:"حجزەکانم", kmr:"Rezervasyonên min", tr:"Rezervasyonlarım",
          ar:"حجوزاتي", fa:"رزروهای من", ur:"میری بکنگز"
        },
        "Choose a travel category": {
          it:"Scegli una categoria di viaggio", de:"Reisekategorie wählen", fr:"Choisissez une catégorie de voyage",
          es:"Elige una categoría de viaje", pt:"Escolha uma categoria de viagem", nl:"Kies een reiscategorie",
          sv:"Välj en rese kategori", pl:"Wybierz kategorię podróży", id:"Pilih kategori perjalanan",
          zh:"选择出行类别", ja:"旅行カテゴリを選択", ko:"여행 카테고리 선택", hi:"यात्रा श्रेणी चुनें",
          ru:"Выберите категорию поездки", ckb:"پۆلی گەشت هەڵبژێرە", kmr:"Kategoriyeke rêwîtiyê hilbijêre",
          tr:"Bir seyahat kategorisi seçin", ar:"اختر فئة السفر", fa:"یک دستهٔ سفر را انتخاب کنید", ur:"سفر کی قسم منتخب کریں"
        },
        "About this search": {
          it:"Informazioni su questa ricerca", de:"Über diese Suche", fr:"À propos de cette recherche",
          es:"Acerca de esta búsqueda", pt:"Sobre esta pesquisa", nl:"Over deze zoekopdracht",
          sv:"Om denna sökning", pl:"O tym wyszukiwaniu", id:"Tentang pencarian ini",
          zh:"关于此搜索", ja:"この検索について", ko:"이 검색 정보", hi:"इस खोज के बारे में",
          ru:"Об этом поиске", ckb:"دەربارەی ئەم گەڕانە", kmr:"Der barê vê lêgerînê",
          tr:"Bu arama hakkında", ar:"حول هذا البحث", fa:"دربارهٔ این جستجو", ur:"اس تلاش کے بارے میں"
        },
        "Ferries / Ships": {
          it:"Traghetti / Navi", de:"Fähren / Schiffe", fr:"Ferries / Navires",
          es:"Ferris / Barcos", pt:"Ferries / Navios", nl:"Ferries / Schepen",
          sv:"Färjor / Fartyg", pl:"Promy / Statki", id:"Feri / Kapal",
          zh:"渡轮 / 船舶", ja:"フェリー / 船舶", ko:"페리 / 선박", hi:"फेरी / जहाज़",
          ru:"Паромы / Суда", ckb:"کەشتی / کەشتی گەورە", kmr:"Ferîbot / Keştî",
          tr:"Feribotlar / Gemiler", ar:"العبارات / السفن", fa:"فری / کشتی‌ها", ur:"فیری / جہاز"
        },
        "Fees & marketplace rules": {
          it:"Commissioni e regole del marketplace", de:"Gebühren & Marktplatzregeln", fr:"Frais et règles du marketplace",
          es:"Tarifas y reglas del marketplace", pt:"Taxas e regras do marketplace", nl:"Kosten en marktplaatsregels",
          sv:"Avgifter och marknadsplatsregler", pl:"Opłaty i zasady marketplace", id:"Biaya & aturan marketplace",
          zh:"费用与市场规则", ja:"手数料とマーケットルール", ko:"수수료 및 마켓 규칙", hi:"शुल्क और मार्केट नियम",
          ru:"Комиссии и правила маркетплейса", ckb:"کرێ و یاساکانی بازاڕ", kmr:"Xerc û rêzikên bazarê",
          tr:"Ücretler ve pazar kuralları", ar:"الرسوم وقواعد السوق", fa:"کارمزد و قوانین بازار", ur:"فیس اور مارکیٹ پلیس قواعد"
        },
        "Filters & categories": {
          it:"Filtri e categorie", de:"Filter & Kategorien", fr:"Filtres et catégories",
          es:"Filtros y categorías", pt:"Filtros e categorias", nl:"Filters en categorieën",
          sv:"Filter och kategorier", pl:"Filtry i kategorie", id:"Filter & kategori",
          zh:"筛选与分类", ja:"フィルターとカテゴリ", ko:"필터 및 카테고리", hi:"फ़िल्टर और श्रेणियाँ",
          ru:"Фильтры и категории", ckb:"فلتەر و پۆلەکان", kmr:"Parzûn û kategorî",
          tr:"Filtreler ve kategoriler", ar:" عوامل التصفية والفئات", fa:"فیلترها و دسته‌ها", ur:"فلٹرز اور اقسام"
        },
        "Search tickets": {
          it:"Cerca biglietti", de:"Tickets suchen", fr:"Rechercher des billets", es:"Buscar billetes",
          pt:"Pesquisar bilhetes", nl:"Tickets zoeken", sv:"Sök biljetter", pl:"Szukaj biletów",
          id:"Cari tiket", zh:"搜索车票", ja:"チケットを検索", ko:"티켓 검색", hi:"टिकट खोजें",
          ru:"Найти билеты", ckb:"بلیت بگەڕێ", kmr:"Bilêtan bigere", tr:"Bilet ara",
          ar:"ابحث عن التذاكر", fa:"جستجوی بلیت", ur:"ٹکٹ تلاش کریں"
        },
        "Origin country": {
          it:"Paese di origine", de:"Abreiseland", fr:"Pays d’origine", es:"País de origen",
          pt:"País de origem", nl:"Land van vertrek", sv:"Avreseland", pl:"Kraj wyjazdu",
          id:"Negara asal", zh:"出发国家", ja:"出発国", ko:"출발 국가", hi:"प्रस्थान देश",
          ru:"Страна отправления", ckb:"وڵاتی سەرچاوە", kmr:"Welatê destpêkê", tr:"Kalkış ülkesi",
          ar:"بلد المغادرة", fa:"کشور مبدأ", ur:"روانگی کا ملک"
        },
        "Origin city": {
          it:"Città di origine", de:"Abreisestadt", fr:"Ville d’origine", es:"Ciudad de origen",
          pt:"Cidade de origem", nl:"Vertrekstad", sv:"Avresestad", pl:"Miasto wyjazdu",
          id:"Kota asal", zh:"出发城市", ja:"出発都市", ko:"출발 도시", hi:"प्रस्थान शहर",
          ru:"Город отправления", ckb:"شاری سەرچاوە", kmr:"Bajarê destpêkê", tr:"Kalkış şehri",
          ar:"مدينة المغادرة", fa:"شهر مبدأ", ur:"روانگی کا شہر"
        },
        "Destination country": {
          it:"Paese di destinazione", de:"Zielland", fr:"Pays de destination", es:"País de destino",
          pt:"País de destino", nl:"Land van bestemming", sv:"Destinationsland", pl:"Kraj docelowy",
          id:"Negara tujuan", zh:"目的国家", ja:"目的国", ko:"도착 국가", hi:"गंतव्य देश",
          ru:"Страна назначения", ckb:"وڵاتی مەبەست", kmr:"Welatê armancê", tr:"Varış ülkesi",
          ar:"بلد الوصول", fa:"کشور مقصد", ur:"منزل کا ملک"
        },
        "Destination city": {
          it:"Città di destinazione", de:"Zielstadt", fr:"Ville de destination", es:"Ciudad de destino",
          pt:"Cidade de destino", nl:"Bestemmingsstad", sv:"Destinationsstad", pl:"Miasto docelowe",
          id:"Kota tujuan", zh:"目的城市", ja:"目的都市", ko:"도착 도시", hi:"गंतव्य शहर",
          ru:"Город назначения", ckb:"شاری مەبەست", kmr:"Bajarê armancê", tr:"Varış şehri",
          ar:"مدينة الوصول", fa:"شهر مقصد", ur:"منزل کا شہر"
        },
        "One-way": {
          it:"Solo andata", de:"Einfach", fr:"Aller simple", es:"Solo ida", pt:"Só ida", nl:"Enkele reis",
          sv:"Enkelresa", pl:"W jedną stronę", id:"Sekali jalan", zh:"单程", ja:"片道", ko:"편도",
          hi:"एक तरफ़ा", ru:"В одну сторону", ckb:"یەک ئاراستە", kmr:"Yek alî", tr:"Tek yön",
          ar:"ذهاب فقط", fa:"یک‌طرفه", ur:"یک طرفہ"
        },
        "Round-trip": {
          it:"Andata e ritorno", de:"Hin und zurück", fr:"Aller-retour", es:"Ida y vuelta",
          pt:"Ida e volta", nl:"Retour", sv:"Tur och retur", pl:"W obie strony", id:"Pulang pergi",
          zh:"往返", ja:"往復", ko:"왕복", hi:"आना-जाना", ru:"Туда и обратно",
          ckb:"چوون و هاتنەوە", kmr:"Çûn û veger", tr:"Gidiş dönüş", ar:"ذهاب وعودة",
          fa:"رفت‌وبرگشت", ur:"آمد و رفت"
        },
        "Departure date": {
          it:"Data di partenza", de:"Abreisedatum", fr:"Date de départ", es:"Fecha de salida",
          pt:"Data de partida", nl:"Vertrekdatum", sv:"Avresedatum", pl:"Data wyjazdu",
          id:"Tanggal berangkat", zh:"出发日期", ja:"出発日", ko:"출발일", hi:"प्रस्थान तिथि",
          ru:"Дата отправления", ckb:"بەرواری ڕۆیشتن", kmr:"Dîroka çûnê", tr:"Kalkış tarihi",
          ar:"تاريخ المغادرة", fa:"تاریخ حرکت", ur:"روانگی کی تاریخ"
        },
        "Return date (optional)": {
          it:"Data di ritorno (facoltativa)", de:"Rückreisedatum (optional)", fr:"Date de retour (facultatif)",
          es:"Fecha de regreso (opcional)", pt:"Data de regresso (opcional)", nl:"Retourdatum (optioneel)",
          sv:"Returdatum (valfritt)", pl:"Data powrotu (opcjonalnie)", id:"Tanggal pulang (opsional)",
          zh:"返程日期（可选）", ja:"復路日（任意）", ko:"귀국일(선택)", hi:"वापसी तिथि (वैकल्पिक)",
          ru:"Дата возвращения (необязательно)", ckb:"بەرواری گەڕانەوە (ئارەزوومەندانە)",
          kmr:"Dîroka vegerê (bijarte)", tr:"Dönüş tarihi (isteğe bağlı)", ar:"تاريخ العودة (اختياري)",
          fa:"تاریخ بازگشت (اختیاری)", ur:"واپسی کی تاریخ (اختیاری)"
        },
        "Adults": {
          it:"Adulti", de:"Erwachsene", fr:"Adultes", es:"Adultos", pt:"Adultos", nl:"Volwassenen",
          sv:"Vuxna", pl:"Dorośli", id:"Dewasa", zh:"成人", ja:"大人", ko:"성인", hi:"वयस्क",
          ru:"Взрослые", ckb:"گەورەکان", kmr:"Mezin", tr:"Yetişkinler", ar:"بالغون", fa:"بزرگسال", ur:"بالغ"
        },
        "Children": {
          it:"Bambini", de:"Kinder", fr:"Enfants", es:"Niños", pt:"Crianças", nl:"Kinderen",
          sv:"Barn", pl:"Dzieci", id:"Anak", zh:"儿童", ja:"子供", ko:"어린이", hi:"बच्चे",
          ru:"Дети", ckb:"منداڵان", kmr:"Zarok", tr:"Çocuklar", ar:"أطفال", fa:"کودک", ur:"بچے"
        },
        "Infants": {
          it:"Neonati", de:"Kleinkinder", fr:"Bébés", es:"Bebés", pt:"Bebés", nl:"Baby’s",
          sv:"Spädbarn", pl:"Niemowlęta", id:"Bayi", zh:"婴儿", ja:"乳児", ko:"유아", hi:"शिशु",
          ru:"Младенцы", ckb:"ساوا", kmr:"Pitik", tr:"Bebekler", ar:"رضّع", fa:"نوزاد", ur:"شیرخوار"
        },
        "Travel class": {
          it:"Classe di viaggio", de:"Reiseklasse", fr:"Classe de voyage", es:"Clase de viaje",
          pt:"Classe de viagem", nl:"Reisklasse", sv:"Reseklass", pl:"Klasa podróży",
          id:"Kelas perjalanan", zh:"舱位等级", ja:"旅行クラス", ko:"여행 등급", hi:"यात्रा श्रेणी",
          ru:"Класс поездки", ckb:"پۆلی گەشت", kmr:"Pola rêwîtiyê", tr:"Seyahat sınıfı",
          ar:"درجة السفر", fa:"کلاس سفر", ur:"سفر کا درجہ"
        },
        "Search flights": {
          it:"Cerca voli", de:"Flüge suchen", fr:"Rechercher des vols", es:"Buscar vuelos",
          pt:"Pesquisar voos", nl:"Vluchten zoeken", sv:"Sök flyg", pl:"Szukaj lotów",
          id:"Cari penerbangan", zh:"搜索航班", ja:"航空券を検索", ko:"항공편 검색", hi:"उड़ान खोजें",
          ru:"Найти рейсы", ckb:"فڕین بگەڕێ", kmr:"Firînan bigere", tr:"Uçuş ara",
          ar:"ابحث عن الرحلات", fa:"جستجوی پرواز", ur:"پروازیں تلاش کریں"
        },
        "Search trains": {
          it:"Cerca treni", de:"Züge suchen", fr:"Rechercher des trains", es:"Buscar trenes",
          pt:"Pesquisar comboios", nl:"Treinen zoeken", sv:"Sök tåg", pl:"Szukaj pociągów",
          id:"Cari kereta", zh:"搜索火车", ja:"列車を検索", ko:"기차 검색", hi:"ट्रेन खोजें",
          ru:"Найти поезда", ckb:"شەمەندەفەر بگەڕێ", kmr:"Trênan bigere", tr:"Tren ara",
          ar:"ابحث عن القطارات", fa:"جستجوی قطار", ur:"ٹرینیں تلاش کریں"
        },
        "Search buses": {
          it:"Cerca autobus", de:"Busse suchen", fr:"Rechercher des bus", es:"Buscar autobuses",
          pt:"Pesquisar autocarros", nl:"Bussen zoeken", sv:"Sök bussar", pl:"Szukaj autobusów",
          id:"Cari bus", zh:"搜索巴士", ja:"バスを検索", ko:"버스 검색", hi:"बस खोजें",
          ru:"Найти автобусы", ckb:"پاس بگەڕێ", kmr:"Otobusan bigere", tr:"Otobüs ara",
          ar:"ابحث عن الحافلات", fa:"جستجوی اتوبوس", ur:"بسیں تلاش کریں"
        },
        "Search ships": {
          it:"Cerca navi", de:"Schiffe suchen", fr:"Rechercher des navires", es:"Buscar barcos",
          pt:"Pesquisar navios", nl:"Schepen zoeken", sv:"Sök fartyg", pl:"Szukaj statków",
          id:"Cari kapal", zh:"搜索轮船", ja:"船を検索", ko:"선박 검색", hi:"जहाज़ खोजें",
          ru:"Найти суда", ckb:"کەشتی بگەڕێ", kmr:"Keştiyan bigere", tr:"Gemi ara",
          ar:"ابحث عن السفن", fa:"جستجوی کشتی", ur:"جہاز تلاش کریں"
        },
        "E-tickets": {
          it:"Biglietti elettronici", de:"E-Tickets", fr:"Billets électroniques", es:"Billetes electrónicos",
          pt:"Bilhetes eletrónicos", nl:"E-tickets", sv:"E-biljetter", pl:"E-bilety",
          id:"E-tiket", zh:"电子票", ja:"電子チケット", ko:"전자 티켓", hi:"ई-टिकट",
          ru:"Электронные билеты", ckb:"بلیتی ئەلیکترۆنی", kmr:"Bilêtên elektronîk", tr:"E-biletler",
          ar:"تذاكر إلكترونية", fa:"بلیت الکترونیکی", ur:"ای ٹکٹ"
        },
        "Purchase history": {
          it:"Cronologia acquisti", de:"Kaufverlauf", fr:"Historique d’achats", es:"Historial de compras",
          pt:"Histórico de compras", nl:"Aankoopgeschiedenis", sv:"Köphistorik", pl:"Historia zakupów",
          id:"Riwayat pembelian", zh:"购买记录", ja:"購入履歴", ko:"구매 내역", hi:"खरीद इतिहास",
          ru:"История покупок", ckb:"مێژووی کڕین", kmr:"Dîroka kirînan", tr:"Satın alma geçmişi",
          ar:"سجل المشتريات", fa:"تاریخچه خرید", ur:"خریداری کی تاریخ"
        },
        "Booking status": {
          it:"Stato prenotazione", de:"Buchungsstatus", fr:"Statut de réservation", es:"Estado de la reserva",
          pt:"Estado da reserva", nl:"Boekingsstatus", sv:"Bokningsstatus", pl:"Status rezerwacji",
          id:"Status pemesanan", zh:"预订状态", ja:"予約状況", ko:"예약 상태", hi:"बुकिंग स्थिति",
          ru:"Статус бронирования", ckb:"دۆخی حجز", kmr:"Rewşa rezervasyonê", tr:"Rezervasyon durumu",
          ar:"حالة الحجز", fa:"وضعیت رزرو", ur:"بکنگ کی حیثیت"
        },
        "Change/cancel terms": {
          it:"Condizioni di modifica/cancellazione", de:"Änderungs-/Stornobedingungen",
          fr:"Conditions de modification/annulation", es:"Condiciones de cambio/cancelación",
          pt:"Condições de alteração/cancelamento", nl:"Wijzigings-/annuleringsvoorwaarden",
          sv:"Villkor för ändring/avbokning", pl:"Warunki zmiany/anulowania",
          id:"Syarat ubah/batal", zh:"改签/取消条款", ja:"変更・取消条件", ko:"변경/취소 조건",
          hi:"बदलाव/रद्द शर्तें", ru:"Условия изменения/отмены", ckb:"مەرجەکانی گۆڕین/هەڵوەشاندنەوە",
          kmr:"Şertên guhertin/betalê", tr:"Değişiklik/iptal koşulları", ar:"شروط التغيير/الإلغاء",
          fa:"شرایط تغییر/لغو", ur:"تبدیلی/منسوخی کی شرائط"
        },
        "Refund request": {
          it:"Richiesta di rimborso", de:"Erstattungsantrag", fr:"Demande de remboursement",
          es:"Solicitud de reembolso", pt:"Pedido de reembolso", nl:"Terugbetalingsverzoek",
          sv:"Återbetalningsbegäran", pl:"Wniosek o zwrot", id:"Permintaan pengembalian dana",
          zh:"退款申请", ja:"返金リクエスト", ko:"환불 요청", hi:"धनवापसी अनुरोध",
          ru:"Запрос на возврат", ckb:"داواکاری گەڕاندنەوەی پارە", kmr:"Daxwaza vegerandina drav",
          tr:"İade talebi", ar:"طلب استرداد", fa:"درخواست بازپرداخت", ur:"رقم واپسی کی درخواست"
        },
        "Buying guide": {
          it:"Guida all’acquisto", de:"Kaufanleitung", fr:"Guide d’achat", es:"Guía de compra",
          pt:"Guia de compra", nl:"Koopgids", sv:"Köpguide", pl:"Przewodnik zakupu",
          id:"Panduan pembelian", zh:"购买指南", ja:"購入ガイド", ko:"구매 안내", hi:"खरीद गाइड",
          ru:"Руководство по покупке", ckb:"ڕێنمایی کڕین", kmr:"Rêbera kirînê", tr:"Satın alma rehberi",
          ar:"دليل الشراء", fa:"راهنمای خرید", ur:"خریداری گائیڈ"
        },
        "My tickets and booking help": {
          it:"I miei biglietti e assistenza prenotazioni", de:"Meine Tickets und Buchungshilfe",
          fr:"Mes billets et aide à la réservation", es:"Mis billetes y ayuda de reserva",
          pt:"Os meus bilhetes e ajuda de reserva", nl:"Mijn tickets en boekingshulp",
          sv:"Mina biljetter och bokningshjälp", pl:"Moje bilety i pomoc przy rezerwacji",
          id:"Tiket saya dan bantuan pemesanan", zh:"我的车票与预订帮助", ja:"マイチケットと予約ヘルプ",
          ko:"내 티켓 및 예약 도움", hi:"मेरे टिकट और बुकिंग सहायता", ru:"Мои билеты и помощь с бронированием",
          ckb:"بلیتەکانم و یارمەتی حجز", kmr:"Bilêtên min û alîkariya rezervasyonê",
          tr:"Biletlerim ve rezervasyon yardımı", ar:"تذاكري ومساعدة الحجز",
          fa:"بلیت‌های من و راهنمای رزرو", ur:"میرے ٹکٹ اور بکنگ مدد"
        },
        "More travel tools": {
          it:"Altri strumenti di viaggio", de:"Weitere Reisewerkzeuge", fr:"Autres outils de voyage",
          es:"Más herramientas de viaje", pt:"Mais ferramentas de viagem", nl:"Meer reistools",
          sv:"Fler reseverktyg", pl:"Więcej narzędzi podróży", id:"Alat perjalanan lainnya",
          zh:"更多出行工具", ja:"その他の旅行ツール", ko:"추가 여행 도구", hi:"अन्य यात्रा उपकरण",
          ru:"Другие инструменты поездки", ckb:"ئامرازەکانی تری گەشت", kmr:"Amûrên rêwîtiyê yên din",
          tr:"Diğer seyahat araçları", ar:"أدوات سفر أخرى", fa:"ابزارهای بیشتر سفر", ur:"مزید سفری اوزار"
        },
        "Travel tickets cover plane, train, bus and ship, plus the live map.": {
          it:"I biglietti di viaggio coprono aereo, treno, autobus e nave, più la mappa live.",
          de:"Reisetickets umfassen Flugzeug, Zug, Bus und Schiff sowie die Live-Karte.",
          fr:"Les billets de voyage couvrent l’avion, le train, le bus et le navire, plus la carte en direct.",
          es:"Los billetes de viaje cubren avión, tren, autobús y barco, además del mapa en vivo.",
          pt:"Os bilhetes de viagem cobrem avião, comboio, autocarro e navio, além do mapa em direto.",
          nl:"Reistickets dekken vliegtuig, trein, bus en schip, plus de live kaart.",
          sv:"Resebiljetter omfattar flyg, tåg, buss och fartyg, plus livekartan.",
          pl:"Bilety podróżne obejmują samolot, pociąg, autobus i statek oraz mapę na żywo.",
          id:"Tiket perjalanan mencakup pesawat, kereta, bus, dan kapal, plus peta langsung.",
          zh:"旅行票涵盖飞机、火车、巴士和轮船，以及实时地图。",
          ja:"旅行チケットは飛行機、列車、バス、船とライブ地図を対象にします。",
          ko:"여행 티켓은 비행기, 기차, 버스, 배와 실시간 지도를 포함합니다.",
          hi:"यात्रा टिकट में विमान, ट्रेन, बस और जहाज़ तथा लाइव मानचित्र शामिल हैं।",
          ru:"Проездные билеты охватывают самолёт, поезд, автобус и судно, а также живую карту.",
          ckb:"بلیتەکانی گەشت فڕۆکە، شەمەندەفەر، پاس و کەشتی و نەخشەی ڕاستەوخۆ دەگرنەوە.",
          kmr:"Bilêtên rêwîtiyê balafir, trên, otobus û keştî û nexşeya zindî digirin.",
          tr:"Seyahat biletleri uçak, tren, otobüs ve gemiyi ve canlı haritayı kapsar.",
          ar:"تشمل تذاكر السفر الطائرة والقطار والحافلة والسفينة، إضافة إلى الخريطة المباشرة.",
          fa:"بلیت‌های سفر هواپیما، قطار، اتوبوس و کشتی را همراه با نقشه زنده پوشش می‌دهند.",
          ur:"سفری ٹکٹ ہوائی جہاز، ٹرین، بس اور جہاز اور لائیو نقشہ پر محیط ہیں۔"
        },
        "Event tickets stay in the separate Events module and are not mixed into travel checkout.": {
          it:"I biglietti evento restano nel modulo Eventi separato e non entrano nel checkout di viaggio.",
          de:"Event-Tickets bleiben im separaten Events-Modul und werden nicht in den Reise-Checkout gemischt.",
          fr:"Les billets d’événement restent dans le module Événements séparé et ne sont pas mélangés au paiement voyage.",
          es:"Los billetes de evento permanecen en el módulo Eventos separado y no se mezclan con el pago de viaje.",
          pt:"Os bilhetes de evento ficam no módulo Eventos separado e não entram no checkout de viagem.",
          nl:"Eventtickets blijven in de aparte Events-module en worden niet gemengd met reischekout.",
          sv:"Evenemangsbiljetter stannar i den separata Events-modulen och blandas inte in i reseutcheckningen.",
          pl:"Bilety na wydarzenia zostają w osobnym module Wydarzenia i nie trafiają do rozliczenia podróży.",
          id:"Tiket acara tetap di modul Acara terpisah dan tidak dicampur ke checkout perjalanan.",
          zh:"活动门票留在独立的活动模块中，不会混入旅行结账。",
          ja:"イベントチケットは別のイベントモジュールに残り、旅行の会計には混ざりません。",
          ko:"이벤트 티켓은 별도 이벤트 모듈에 남으며 여행 결제에 섞이지 않습니다.",
          hi:"इवेंट टिकट अलग इवेंट मॉड्यूल में रहते हैं और यात्रा चेकआउट में नहीं मिलते।",
          ru:"Билеты на события остаются в отдельном модуле событий и не смешиваются с оплатой поездки.",
          ckb:"بلیتەکانی ڕووداو لە مۆدیوڵی جیاوازی ڕووداوەکان دەمێننەوە و تێکەڵی پارەدانی گەشت نابن.",
          kmr:"Bilêtên bûyerê di modula Bûyeran a cuda de dimînin û tevli checkout a rêwîtiyê nabin.",
          tr:"Etkinlik biletleri ayrı Etkinlikler modülünde kalır ve seyahat ödemesine karışmaz.",
          ar:"تبقى تذاكر الفعاليات في وحدة الفعاليات المنفصلة ولا تُخلط مع دفع السفر.",
          fa:"بلیت رویداد در ماژول جداگانه رویدادها می‌ماند و با پرداخت سفر مخلوط نمی‌شود.",
          ur:"ایونٹ ٹکٹ الگ ایونٹس ماڈیول میں رہتے ہیں اور سفری چیک آؤٹ میں شامل نہیں ہوتے۔"
        },
        "Taxi and passenger transfer belong to Delivery.": {
          it:"Taxi e transfer passeggeri appartengono a Consegna.",
          de:"Taxi und Personentransfer gehören zu Lieferung.",
          fr:"Le taxi et le transfert de passagers appartiennent à Livraison.",
          es:"El taxi y el traslado de pasajeros pertenecen a Entrega.",
          pt:"O táxi e a transferência de passageiros pertencem a Entrega.",
          nl:"Taxi en passagiersvervoer horen bij Bezorging.",
          sv:"Taxi och passagerartransfer hör till Leverans.",
          pl:"Taksówka i transfer pasażerów należą do Dostawy.",
          id:"Taksi dan transfer penumpang termasuk Pengiriman.",
          zh:"出租车和乘客接送属于配送。",
          ja:"タクシーと乗客送迎は配送に属します。",
          ko:"택시와 승객 이동은 배달에 속합니다.",
          hi:"टैक्सी और यात्री ट्रांसफर डिलीवरी से संबंधित हैं।",
          ru:"Такси и трансфер пассажиров относятся к Доставке.",
          ckb:"تاکسی و گواستنەوەی سەرنشین سەر بە گەیاندنن.",
          kmr:"Taksî û veguhastina rêwiyan aîdî Gihandinê ne.",
          tr:"Taksi ve yolcu transferi Teslimat’a aittir.",
          ar:"التاكسي ونقل الركاب يتبعان التوصيل.",
          fa:"تاکسی و انتقال مسافر متعلق به ارسال است.",
          ur:"ٹیکسی اور مسافر ٹرانسفر ڈیلیوری سے تعلق رکھتے ہیں۔"
        },
        "Price max": {
          it:"Prezzo massimo", de:"Höchstpreis", fr:"Prix maximum", es:"Precio máximo", pt:"Preço máximo",
          nl:"Maximumprijs", sv:"Högsta pris", pl:"Cena maksymalna", id:"Harga maksimum", zh:"最高价格",
          ja:"上限価格", ko:"최대 가격", hi:"अधिकतम कीमत", ru:"Максимальная цена", ckb:"زۆرترین نرخ",
          kmr:"Bihayê herî zêde", tr:"En yüksek fiyat", ar:"الحد الأقصى للسعر", fa:"حداکثر قیمت", ur:"زیادہ سے زیادہ قیمت"
        },
        "Departure time": {
          it:"Orario di partenza", de:"Abfahrtszeit", fr:"Heure de départ", es:"Hora de salida",
          pt:"Hora de partida", nl:"Vertrektijd", sv:"Avgångstid", pl:"Godzina wyjazdu",
          id:"Waktu berangkat", zh:"出发时间", ja:"出発時刻", ko:"출발 시간", hi:"प्रस्थान समय",
          ru:"Время отправления", ckb:"کاتی ڕۆیشتن", kmr:"Dema çûnê", tr:"Kalkış saati",
          ar:"وقت المغادرة", fa:"زمان حرکت", ur:"روانگی کا وقت"
        },
        "Duration max (min)": {
          it:"Durata massima (min)", de:"Maximale Dauer (Min.)", fr:"Durée maximale (min)",
          es:"Duración máxima (min)", pt:"Duração máxima (min)", nl:"Maximale duur (min)",
          sv:"Maximal längd (min)", pl:"Maksymalny czas (min)", id:"Durasi maksimum (mnt)",
          zh:"最长时长（分钟）", ja:"最大所要時間（分）", ko:"최대 소요 시간(분)", hi:"अधिकतम अवधि (मिनट)",
          ru:"Максимальная длительность (мин)", ckb:"زۆرترین ماوە (خولەک)", kmr:"Demjimêra herî dirêj (deq)",
          tr:"En uzun süre (dk)", ar:"أقصى مدة (دقيقة)", fa:"حداکثر مدت (دقیقه)", ur:"زیادہ سے زیادہ دورانیہ (منٹ)"
        },
        "Morning": {
          it:"Mattina", de:"Morgen", fr:"Matin", es:"Mañana", pt:"Manhã", nl:"Ochtend",
          sv:"Morgon", pl:"Rano", id:"Pagi", zh:"早上", ja:"朝", ko:"아침", hi:"सुबह",
          ru:"Утро", ckb:"بەیانی", kmr:"Sibê", tr:"Sabah", ar:"صباح", fa:"صبح", ur:"صبح"
        },
        "Afternoon": {
          it:"Pomeriggio", de:"Nachmittag", fr:"Après-midi", es:"Tarde", pt:"Tarde", nl:"Middag",
          sv:"Eftermiddag", pl:"Popołudnie", id:"Siang", zh:"下午", ja:"午後", ko:"오후", hi:"दोपहर",
          ru:"День", ckb:"دوای نیوەڕۆ", kmr:"Piştî nîvro", tr:"Öğleden sonra", ar:"بعد الظهر", fa:"بعدازظهر", ur:"دوپہر"
        },
        "Evening": {
          it:"Sera", de:"Abend", fr:"Soir", es:"Noche temprana", pt:"Fim de tarde", nl:"Avond",
          sv:"Kväll", pl:"Wieczór", id:"Sore", zh:"傍晚", ja:"夕方", ko:"저녁", hi:"शाम",
          ru:"Вечер", ckb:"ئێوارە", kmr:"Êvar", tr:"Akşam", ar:"مساء", fa:"عصر", ur:"شام"
        },
        "Night": {
          it:"Notte", de:"Nacht", fr:"Nuit", es:"Noche", pt:"Noite", nl:"Nacht",
          sv:"Natt", pl:"Noc", id:"Malam", zh:"夜间", ja:"夜", ko:"밤", hi:"रात",
          ru:"Ночь", ckb:"شەو", kmr:"Şev", tr:"Gece", ar:"ليل", fa:"شب", ur:"رات"
        },
        "Stops": {
          it:"Scali", de:"Stopps", fr:"Escales", es:"Escalas", pt:"Escalas", nl:"Stops",
          sv:"Stopp", pl:"Przesiadki", id:"Transit", zh:"经停", ja:"乗り継ぎ", ko:"경유",
          hi:"ठहराव", ru:"Пересадки", ckb:"وەستان", kmr:"Rawestin", tr:"Aktarma",
          ar:"التوقفات", fa:"توقف‌ها", ur:"اسٹاپس"
        },
        "Direct only": {
          it:"Solo diretto", de:"Nur direkt", fr:"Direct uniquement", es:"Solo directo",
          pt:"Só direto", nl:"Alleen direct", sv:"Endast direkt", pl:"Tylko bezpośrednie",
          id:"Langsung saja", zh:"仅直达", ja:"直行のみ", ko:"직행만", hi:"केवल सीधा",
          ru:"Только прямой", ckb:"تەنها ڕاستەوخۆ", kmr:"Tenê rasterast", tr:"Yalnızca direkt",
          ar:"مباشر فقط", fa:"فقط مستقیم", ur:"صرف براہ راست"
        },
        "Flights: Duffel search after sign-in (test mode until Owner activates live booking). Google Flights remains available. City names resolve to supplier IATA codes; HAVKAR does not invent codes or fares.": {
          it:"Voli: ricerca Duffel dopo l’accesso (modalità test finché il titolare non attiva la prenotazione live). Google Flights resta disponibile. I nomi delle città diventano codici IATA del fornitore; HAVKAR non inventa codici né tariffe.",
          de:"Flüge: Duffel-Suche nach Anmeldung (Testmodus, bis der Inhaber Live-Buchung aktiviert). Google Flights bleibt verfügbar. Stadtnamen werden zu IATA-Codes des Anbieters; HAVKAR erfindet keine Codes oder Preise.",
          fr:"Vols : recherche Duffel après connexion (mode test jusqu’à l’activation de la réservation réelle par le propriétaire). Google Flights reste disponible. Les noms de ville deviennent des codes IATA du fournisseur ; HAVKAR n’invente ni codes ni tarifs.",
          es:"Vuelos: búsqueda Duffel tras iniciar sesión (modo de prueba hasta que el propietario active la reserva real). Google Flights sigue disponible. Los nombres de ciudad se resuelven a códigos IATA del proveedor; HAVKAR no inventa códigos ni tarifas.",
          pt:"Voos: pesquisa Duffel após iniciar sessão (modo de teste até o proprietário ativar a reserva real). O Google Flights continua disponível. Os nomes das cidades passam a códigos IATA do fornecedor; a HAVKAR não inventa códigos nem tarifas.",
          nl:"Vluchten: Duffel-zoeken na aanmelden (testmodus tot de eigenaar live boeken activeert). Google Flights blijft beschikbaar. Stadsnamen worden IATA-codes van de leverancier; HAVKAR verzint geen codes of tarieven.",
          sv:"Flyg: Duffel-sökning efter inloggning (testläge tills ägaren aktiverar livebokning). Google Flights finns kvar. Stadsnamn blir leverantörens IATA-koder; HAVKAR hittar inte på koder eller priser.",
          pl:"Loty: wyszukiwanie Duffel po zalogowaniu (tryb testowy, dopóki właściciel nie włączy rezerwacji na żywo). Google Flights pozostaje dostępne. Nazwy miast są zamieniane na kody IATA dostawcy; HAVKAR nie wymyśla kodów ani cen.",
          id:"Penerbangan: pencarian Duffel setelah masuk (mode uji sampai pemilik mengaktifkan pemesanan langsung). Google Flights tetap tersedia. Nama kota diubah menjadi kode IATA pemasok; HAVKAR tidak mengarang kode atau tarif.",
          zh:"航班：登录后进行 Duffel 搜索（在所有者启用实时预订前为测试模式）。Google Flights 仍可用。城市名会解析为供应商 IATA 代码；HAVKAR 不会编造代码或票价。",
          ja:"航空券：サインイン後に Duffel 検索（所有者が本番予約を有効にするまでテストモード）。Google Flights は利用できます。都市名は供給元の IATA コードに解決されます。HAVKAR はコードや運賃を作りません。",
          ko:"항공: 로그인 후 Duffel 검색(소유자가 실시간 예약을 켜기 전까지 테스트 모드). Google Flights는 계속 사용할 수 있습니다. 도시 이름은 공급자 IATA 코드로 확인되며 HAVKAR는 코드나 운임을 지어내지 않습니다.",
          hi:"उड़ानें: साइन-इन के बाद Duffel खोज (जब तक स्वामी लाइव बुकिंग चालू न करे, परीक्षण मोड)। Google Flights उपलब्ध रहता है। शहर के नाम आपूर्तिकर्ता IATA कोड में बदलते हैं; HAVKAR कोड या किराया नहीं गढ़ता।",
          ru:"Рейсы: поиск Duffel после входа (тестовый режим, пока владелец не включит живое бронирование). Google Flights остаётся доступен. Названия городов превращаются в коды IATA поставщика; HAVKAR не выдумывает коды и тарифы.",
          ckb:"فڕین: گەڕانی Duffel دوای چوونەژوورەوە (دۆخی تاقیکردنەوە تا خاوەن حجزکردنی ڕاستەوخۆ چالاک دەکات). Google Flights بەردەستە. ناوی شار دەبێتە کۆدی IATAی دابینکەر؛ HAVKAR کۆد یان نرخ دروست ناکات.",
          kmr:"Firîn: lêgerîna Duffel piştî têketinê (moda ceribandinê heta xwedî rezervasyona zindî çalak bike). Google Flights berdest e. Navên bajaran dibin kodên IATA yên dabînker; HAVKAR kod an biha çênake.",
          tr:"Uçuşlar: oturum açınca Duffel araması (sahip canlı rezervasyonu açana kadar test modu). Google Flights kullanılabilir kalır. Şehir adları tedarikçi IATA koduna çözülür; HAVKAR kod veya ücret uydurmaz.",
          ar:"الرحلات: بحث Duffel بعد تسجيل الدخول (وضع تجريبي حتى يفعّل المالك الحجز المباشر). يبقى Google Flights متاحًا. تُحوَّل أسماء المدن إلى رموز IATA لدى المورّد؛ ولا تختلق HAVKAR رموزًا أو أسعارًا.",
          fa:"پروازها: جستجوی Duffel پس از ورود (حالت آزمایشی تا وقتی مالک رزرو زنده را فعال کند). Google Flights در دسترس می‌ماند. نام شهر به کد IATA تأمین‌کننده تبدیل می‌شود؛ هاوکار کد یا نرخ جعل نمی‌کند.",
          ur:"پروازیں: سائن ان کے بعد Duffel تلاش (جب تک مالک لائیو بکنگ نہ چلائے، ٹیسٹ موڈ)۔ Google Flights دستیاب رہتا ہے۔ شہر کے نام سپلائر IATA کوڈ بنتے ہیں؛ HAVKAR کوڈ یا کرایہ نہیں گھڑتا۔"
        },
        "Trains, buses and ships: Omio in-app inventory is not live (no Omio API key / contract). Search opens official Omio results. Empty partner coverage is shown honestly — no invented schedules or prices.": {
          it:"Treni, autobus e navi: l’inventario Omio nell’app non è attivo (manca chiave API o contratto Omio). La ricerca apre i risultati ufficiali Omio. La copertura vuota è mostrata con onestà — nessun orario o prezzo inventato.",
          de:"Züge, Busse und Schiffe: Omio-Bestand in der App ist nicht live (kein Omio-API-Schlüssel/Vertrag). Die Suche öffnet offizielle Omio-Ergebnisse. Fehlende Partnerabdeckung wird ehrlich gezeigt — keine erfundenen Fahrpläne oder Preise.",
          fr:"Trains, bus et navires : l’inventaire Omio dans l’app n’est pas actif (pas de clé API ni de contrat Omio). La recherche ouvre les résultats officiels Omio. Une couverture vide est affichée honnêtement — aucun horaire ni prix inventé.",
          es:"Trenes, autobuses y barcos: el inventario Omio en la app no está activo (sin clave API ni contrato Omio). La búsqueda abre resultados oficiales de Omio. La cobertura vacía se muestra con honestidad: sin horarios ni precios inventados.",
          pt:"Comboios, autocarros e navios: o inventário Omio na app não está ativo (sem chave API ou contrato Omio). A pesquisa abre resultados oficiais Omio. A cobertura vazia é mostrada com honestidade — sem horários ou preços inventados.",
          nl:"Treinen, bussen en schepen: Omio-voorraad in de app is niet live (geen Omio-API-sleutel/contract). Zoeken opent officiële Omio-resultaten. Lege partnerdekking wordt eerlijk getoond — geen verzonnen dienstregelingen of prijzen.",
          sv:"Tåg, bussar och fartyg: Omio-lager i appen är inte live (ingen Omio-API-nyckel/avtal). Sökningen öppnar officiella Omio-resultat. Tom partnertäckning visas ärligt — inga påhittade tidtabeller eller priser.",
          pl:"Pociągi, autobusy i statki: zasoby Omio w aplikacji nie są aktywne (brak klucza API lub umowy Omio). Wyszukiwanie otwiera oficjalne wyniki Omio. Puste pokrycie partnera jest pokazane uczciwie — bez wymyślonych rozkładów i cen.",
          id:"Kereta, bus, dan kapal: inventaris Omio di aplikasi belum langsung (tidak ada kunci API/kontrak Omio). Pencarian membuka hasil resmi Omio. Cakupan mitra yang kosong ditampilkan jujur — tanpa jadwal atau harga karangan.",
          zh:"火车、巴士和轮船：应用内 Omio 库存未上线（没有 Omio API 密钥/合同）。搜索会打开官方 Omio 结果。没有合作覆盖时会如实显示，不会编造时刻或价格。",
          ja:"列車・バス・船：アプリ内の Omio 在庫は未稼働です（Omio の API キー／契約なし）。検索は公式の Omio 結果を開きます。提携先の対象外は正直に表示し、時刻や運賃は作りません。",
          ko:"기차, 버스, 배: 앱 안 Omio 재고는 실시간으로 제공되지 않습니다(Omio API 키/계약 없음). 검색은 공식 Omio 결과를 엽니다. 제휴 범위가 없으면 그대로 보여 주며 시간표나 가격을 지어내지 않습니다.",
          hi:"ट्रेन, बस और जहाज़: ऐप में Omio सूची लाइव नहीं है (Omio API कुंजी/अनुबंध नहीं)। खोज आधिकारिक Omio परिणाम खोलती है। खाली साझेदार कवरेज ईमानदारी से दिखती है — कोई मनगढ़ंत समय या कीमत नहीं।",
          ru:"Поезда, автобусы и суда: каталог Omio в приложении не активен (нет ключа API или договора Omio). Поиск открывает официальные результаты Omio. Пустое покрытие партнёра показывается честно — без выдуманных расписаний и цен.",
          ckb:"شەمەندەفەر، پاس و کەشتی: کۆگای Omio لە ئەپدا ڕاستەوخۆ نییە (کلیلی API یان گرێبەستی Omio نییە). گەڕان ئەنجامی فەرمی Omio دەکاتەوە. داپۆشینی بەتاڵی هاوبەش بە ڕاستی پیشان دەدرێت — هیچ خشتە یان نرخێکی دروستکراو نییە.",
          kmr:"Trên, otobus û keştî: envantera Omio di sepanê de zindî nîne (kilîda API an peymana Omio tune). Lêgerîn encamên fermî yên Omio vedike. Vegirtina vala ya hevkar bi rastî tê nîşandan — tu bername an bihayê çêkirî tune.",
          tr:"Tren, otobüs ve gemi: uygulamadaki Omio stoğu canlı değil (Omio API anahtarı/sözleşmesi yok). Arama resmi Omio sonuçlarını açar. Boş iş ortağı kapsamı dürüstçe gösterilir — uydurma tarife veya fiyat yoktur.",
          ar:"القطارات والحافلات والسفن: مخزون Omio داخل التطبيق غير مباشر (لا مفتاح API ولا عقد Omio). يفتح البحث نتائج Omio الرسمية. يُعرض غياب تغطية الشريك بصدق — بلا جداول أو أسعار مختلقة.",
          fa:"قطار، اتوبوس و کشتی: موجودی درون‌برنامه‌ای Omio زنده نیست (کلید API یا قرارداد Omio نیست). جستجو نتایج رسمی Omio را باز می‌کند. پوشش خالی شریک صادقانه نشان داده می‌شود — هیچ برنامه یا نرخ جعلی نیست.",
          ur:"ٹرین، بس اور جہاز: ایپ میں Omio انوینٹری لائیو نہیں (Omio API کلید/معاہدہ نہیں)۔ تلاش سرکاری Omio نتائج کھولتی ہے۔ خالی پارٹنر کوریج ایمانداری سے دکھائی جاتی ہے — کوئی گھڑا ہوا شیڈول یا قیمت نہیں۔"
        },
        "Welcome Pickups is not an active Tickets supplier.": {
          it:"Welcome Pickups non è un fornitore attivo di Biglietti.",
          de:"Welcome Pickups ist kein aktiver Tickets-Anbieter.",
          fr:"Welcome Pickups n’est pas un fournisseur actif de Billets.",
          es:"Welcome Pickups no es un proveedor activo de Billetes.",
          pt:"Welcome Pickups não é um fornecedor ativo de Bilhetes.",
          nl:"Welcome Pickups is geen actieve Tickets-leverancier.",
          sv:"Welcome Pickups är inte en aktiv biljettleverantör.",
          pl:"Welcome Pickups nie jest aktywnym dostawcą Biletów.",
          id:"Welcome Pickups bukan pemasok Tiket yang aktif.",
          zh:"Welcome Pickups 不是有效的票务供应商。",
          ja:"Welcome Pickups は有効なチケット供給元ではありません。",
          ko:"Welcome Pickups는 활성 티켓 공급자가 아닙니다.",
          hi:"Welcome Pickups सक्रिय टिकट आपूर्तिकर्ता नहीं है।",
          ru:"Welcome Pickups не является активным поставщиком билетов.",
          ckb:"Welcome Pickups دابینکەری چالاکی بلیت نییە.",
          kmr:"Welcome Pickups dabînkerê çalak ê Bilêtan nîne.",
          tr:"Welcome Pickups etkin bir Bilet tedarikçisi değildir.",
          ar:"Welcome Pickups ليس مورّد تذاكر نشطًا.",
          fa:"Welcome Pickups تأمین‌کننده فعال بلیت نیست.",
          ur:"Welcome Pickups فعال ٹکٹ سپلائر نہیں ہے۔"
        },
        "Loading supplier status.": {
          it:"Caricamento stato fornitore.", de:"Anbieterstatus wird geladen.", fr:"Chargement de l’état du fournisseur.",
          es:"Cargando estado del proveedor.", pt:"A carregar o estado do fornecedor.", nl:"Leveranciersstatus laden.",
          sv:"Laddar leverantörsstatus.", pl:"Wczytywanie stanu dostawcy.", id:"Memuat status pemasok.",
          zh:"正在加载供应商状态。", ja:"供給元の状態を読み込み中。", ko:"공급자 상태를 불러오는 중.", hi:"आपूर्तिकर्ता स्थिति लोड हो रही है।",
          ru:"Загрузка статуса поставщика.", ckb:"دۆخی دابینکەر باردەکرێت.", kmr:"Rewşa dabînker tê barkirin.",
          tr:"Tedarikçi durumu yükleniyor.", ar:"جارٍ تحميل حالة المورّد.", fa:"وضعیت تأمین‌کننده در حال بارگذاری است.", ur:"سپلائر کی حیثیت لوڈ ہو رہی ہے۔"
        },
        "Duffel flights: live orders await Owner activation.": {
          it:"Voli Duffel: gli ordini live attendono l’attivazione del titolare.",
          de:"Duffel-Flüge: Live-Bestellungen warten auf die Aktivierung durch den Inhaber.",
          fr:"Vols Duffel : les commandes réelles attendent l’activation par le propriétaire.",
          es:"Vuelos Duffel: los pedidos reales esperan la activación del propietario.",
          pt:"Voos Duffel: as encomendas reais aguardam a ativação do proprietário.",
          nl:"Duffel-vluchten: live bestellingen wachten op activering door de eigenaar.",
          sv:"Duffel-flyg: livebeställningar väntar på ägarens aktivering.",
          pl:"Loty Duffel: zamówienia na żywo czekają na aktywację przez właściciela.",
          id:"Penerbangan Duffel: pesanan langsung menunggu aktivasi pemilik.",
          zh:"Duffel 航班：实时订单等待所有者启用。",
          ja:"Duffel 航空券：本番注文は所有者の有効化待ちです。",
          ko:"Duffel 항공: 실시간 주문은 소유자 활성화를 기다립니다.",
          hi:"Duffel उड़ानें: लाइव ऑर्डर स्वामी की सक्रियता की प्रतीक्षा में हैं।",
          ru:"Рейсы Duffel: живые заказы ждут активации владельцем.",
          ckb:"فڕینەکانی Duffel: داواکاری ڕاستەوخۆ چاوەڕێی چالاککردنی خاوەنن.",
          kmr:"Firînên Duffel: fermanên zindî li benda çalakkirina xwedî ne.",
          tr:"Duffel uçuşları: canlı siparişler sahibin etkinleştirmesini bekliyor.",
          ar:"رحلات Duffel: الطلبات المباشرة تنتظر تفعيل المالك.",
          fa:"پروازهای Duffel: سفارش زنده منتظر فعال‌سازی مالک است.",
          ur:"Duffel پروازیں: لائیو آرڈر مالک کی فعالیت کے منتظر ہیں۔"
        },
        "Duffel flights: live orders are possible.": {
          it:"Voli Duffel: gli ordini live sono possibili.", de:"Duffel-Flüge: Live-Bestellungen sind möglich.",
          fr:"Vols Duffel : les commandes réelles sont possibles.", es:"Vuelos Duffel: los pedidos reales son posibles.",
          pt:"Voos Duffel: as encomendas reais são possíveis.", nl:"Duffel-vluchten: live bestellingen zijn mogelijk.",
          sv:"Duffel-flyg: livebeställningar är möjliga.", pl:"Loty Duffel: zamówienia na żywo są możliwe.",
          id:"Penerbangan Duffel: pesanan langsung dimungkinkan.", zh:"Duffel 航班：可以提交实时订单。",
          ja:"Duffel 航空券：本番注文が可能です。", ko:"Duffel 항공: 실시간 주문이 가능합니다.", hi:"Duffel उड़ानें: लाइव ऑर्डर संभव हैं।",
          ru:"Рейсы Duffel: живые заказы возможны.", ckb:"فڕینەکانی Duffel: داواکاری ڕاستەوخۆ دەکرێت.",
          kmr:"Firînên Duffel: fermanên zindî mimkun in.", tr:"Duffel uçuşları: canlı sipariş mümkün.",
          ar:"رحلات Duffel: الطلبات المباشرة ممكنة.", fa:"پروازهای Duffel: سفارش زنده ممکن است.", ur:"Duffel پروازیں: لائیو آرڈر ممکن ہیں۔"
        },
        "Omio: API key or contract is missing. Live search is off. Affiliate redirect stays available. In-app booking is off.": {
          it:"Omio: manca la chiave API o il contratto. La ricerca live è spenta. Il reindirizzamento affiliato resta disponibile. La prenotazione nell’app è spenta.",
          de:"Omio: API-Schlüssel oder Vertrag fehlt. Live-Suche ist aus. Affiliate-Weiterleitung bleibt verfügbar. Buchung in der App ist aus.",
          fr:"Omio : clé API ou contrat manquant. La recherche en direct est désactivée. La redirection affiliée reste disponible. La réservation dans l’app est désactivée.",
          es:"Omio: falta la clave API o el contrato. La búsqueda en vivo está apagada. El enlace de afiliado sigue disponible. La reserva en la app está apagada.",
          pt:"Omio: falta a chave API ou o contrato. A pesquisa em direto está desligada. O redirecionamento de afiliado continua disponível. A reserva na app está desligada.",
          nl:"Omio: API-sleutel of contract ontbreekt. Live zoeken staat uit. Affiliate-doorverwijzing blijft beschikbaar. Boeken in de app staat uit.",
          sv:"Omio: API-nyckel eller avtal saknas. Livesökning är av. Affiliate-omdirigering finns kvar. Bokning i appen är av.",
          pl:"Omio: brak klucza API lub umowy. Wyszukiwanie na żywo jest wyłączone. Przekierowanie partnerskie pozostaje dostępne. Rezerwacja w aplikacji jest wyłączona.",
          id:"Omio: kunci API atau kontrak tidak ada. Pencarian langsung mati. Pengalihan afiliasi tetap tersedia. Pemesanan di aplikasi mati.",
          zh:"Omio：缺少 API 密钥或合同。实时搜索已关闭。联盟跳转仍可用。应用内预订已关闭。",
          ja:"Omio：API キーまたは契約がありません。ライブ検索はオフです。アフィリエイト転送は利用できます。アプリ内予約はオフです。",
          ko:"Omio: API 키 또는 계약이 없습니다. 실시간 검색은 꺼져 있습니다. 제휴 이동은 계속 가능합니다. 앱 안 예약은 꺼져 있습니다.",
          hi:"Omio: API कुंजी या अनुबंध नहीं है। लाइव खोज बंद है। एफिलिएट रीडायरेक्ट उपलब्ध रहता है। ऐप में बुकिंग बंद है।",
          ru:"Omio: нет ключа API или договора. Живой поиск выключен. Партнёрский переход остаётся доступен. Бронирование в приложении выключено.",
          ckb:"Omio: کلیلی API یان گرێبەست نییە. گەڕانی ڕاستەوخۆ کوژاوەتەوە. ڕەوانەکردنی هاوبەش بەردەستە. حجزکردن لە ئەپدا کوژاوەتەوە.",
          kmr:"Omio: kilîda API an peyman tune. Lêgerîna zindî girtî ye. Veguhastina hevkar berdest dimîne. Rezervasyona di sepanê de girtî ye.",
          tr:"Omio: API anahtarı veya sözleşme yok. Canlı arama kapalı. Satış ortaklığı yönlendirmesi kullanılabilir. Uygulama içi rezervasyon kapalı.",
          ar:"Omio: مفتاح API أو العقد غير موجود. البحث المباشر متوقف. إعادة توجيه الشراكة ما زالت متاحة. الحجز داخل التطبيق متوقف.",
          fa:"Omio: کلید API یا قرارداد موجود نیست. جستجوی زنده خاموش است. هدایت همکاری در فروش همچنان در دسترس است. رزرو درون برنامه خاموش است.",
          ur:"Omio: API کلید یا معاہدہ موجود نہیں۔ لائیو تلاش بند ہے۔ الحاق ری ڈائریکٹ دستیاب رہتا ہے۔ ایپ میں بکنگ بند ہے۔"
        },
        "Omio: in-app search is live.": {
          it:"Omio: la ricerca nell’app è attiva.", de:"Omio: Suche in der App ist live.", fr:"Omio : la recherche dans l’app est active.",
          es:"Omio: la búsqueda en la app está activa.", pt:"Omio: a pesquisa na app está ativa.", nl:"Omio: zoeken in de app is live.",
          sv:"Omio: sökning i appen är live.", pl:"Omio: wyszukiwanie w aplikacji jest aktywne.", id:"Omio: pencarian di aplikasi aktif.",
          zh:"Omio：应用内搜索已上线。", ja:"Omio：アプリ内検索は稼働中です。", ko:"Omio: 앱 안 검색이 실시간입니다.", hi:"Omio: ऐप में खोज लाइव है।",
          ru:"Omio: поиск в приложении активен.", ckb:"Omio: گەڕان لە ئەپدا ڕاستەوخۆیە.", kmr:"Omio: lêgerîna di sepanê de zindî ye.",
          tr:"Omio: uygulama içi arama canlı.", ar:"Omio: البحث داخل التطبيق مباشر.", fa:"Omio: جستجوی درون برنامه زنده است.", ur:"Omio: ایپ میں تلاش لائیو ہے۔"
        },
        "Supplier status could not be loaded. Search still refuses invented fares.": {
          it:"Lo stato del fornitore non è stato caricato. La ricerca continua a rifiutare tariffe inventate.",
          de:"Anbieterstatus konnte nicht geladen werden. Die Suche lehnt erfundene Preise weiterhin ab.",
          fr:"L’état du fournisseur n’a pas pu être chargé. La recherche refuse toujours les tarifs inventés.",
          es:"No se pudo cargar el estado del proveedor. La búsqueda sigue rechazando tarifas inventadas.",
          pt:"Não foi possível carregar o estado do fornecedor. A pesquisa continua a recusar tarifas inventadas.",
          nl:"Leveranciersstatus kon niet worden geladen. Zoeken weigert nog steeds verzonnen tarieven.",
          sv:"Leverantörsstatus kunde inte laddas. Sökningen vägrar fortfarande påhittade priser.",
          pl:"Nie udało się wczytać stanu dostawcy. Wyszukiwanie nadal odrzuca wymyślone ceny.",
          id:"Status pemasok tidak dapat dimuat. Pencarian tetap menolak tarif karangan.",
          zh:"无法加载供应商状态。搜索仍然拒绝编造的票价。",
          ja:"供給元の状態を読み込めませんでした。検索は架空の運賃を引き続き拒否します。",
          ko:"공급자 상태를 불러오지 못했습니다. 검색은 여전히 지어낸 운임을 거부합니다.",
          hi:"आपूर्तिकर्ता स्थिति लोड नहीं हो सकी। खोज अब भी मनगढ़ंत किराया अस्वीकार करती है।",
          ru:"Не удалось загрузить статус поставщика. Поиск по-прежнему отклоняет выдуманные тарифы.",
          ckb:"دۆخی دابینکەر بار نەکرا. گەڕان هێشتا نرخی دروستکراو ڕەت دەکاتەوە.",
          kmr:"Rewşa dabînker nehat barkirin. Lêgerîn hîn jî bihayên çêkirî red dike.",
          tr:"Tedarikçi durumu yüklenemedi. Arama uydurma ücretleri hâlâ reddeder.",
          ar:"تعذر تحميل حالة المورّد. ما زال البحث يرفض الأسعار المختلقة.",
          fa:"وضعیت تأمین‌کننده بارگذاری نشد. جستجو همچنان نرخ جعلی را رد می‌کند.",
          ur:"سپلائر کی حیثیت لوڈ نہیں ہو سکی۔ تلاش اب بھی گھڑی ہوئی قیمتیں مسترد کرتی ہے۔"
        }
      };
      var api = root.HAVKAR_UI_I18N21;
      if(!api || !api.pack) return;
      var orig = api.pack.bind(api);
      api.pack = function(lang){
        var base = orig(lang) || {};
        var code = String(lang||'en');
        Object.keys(extra).forEach(function(en){
          if(!base[en] && extra[en][code]) base[en] = extra[en][code];
        });
        return base;
      };
    } catch(_e){}
  })();

  // Messenger chrome (chat.html list + nav) — all 21 langs; force-merge so IT/FA are not left in English.
  (function augmentMessengerPhrases(){
    try {
      var extra = {
        "Messenger": {
          it:"Messaggi", de:"Nachrichten", fr:"Messages", es:"Mensajes", pt:"Mensagens", nl:"Berichten",
          sv:"Meddelanden", pl:"Wiadomości", id:"Pesan", zh:"消息", ja:"メッセージ", ko:"메시지",
          hi:"संदेश", ru:"Сообщения", ckb:"پەیامەکان", kmr:"Peyam", tr:"Mesajlar",
          ar:"الرسائل", fa:"پیام‌ها", ur:"پیغامات"
        },
        "Messages": {
          it:"Messaggi", de:"Nachrichten", fr:"Messages", es:"Mensajes", pt:"Mensagens", nl:"Berichten",
          sv:"Meddelanden", pl:"Wiadomości", id:"Pesan", zh:"消息", ja:"メッセージ", ko:"메시지",
          hi:"संदेश", ru:"Сообщения", ckb:"پەیامەکان", kmr:"Peyam", tr:"Mesajlar",
          ar:"الرسائل", fa:"پیام‌ها", ur:"پیغامات"
        },
        "Search messages...": {
          it:"Cerca nei messaggi...", de:"Nachrichten suchen...", fr:"Rechercher des messages...",
          es:"Buscar mensajes...", pt:"Pesquisar mensagens...", nl:"Berichten zoeken...",
          sv:"Sök meddelanden...", pl:"Szukaj wiadomości...", id:"Cari pesan...",
          zh:"搜索消息...", ja:"メッセージを検索...", ko:"메시지 검색...", hi:"संदेश खोजें...",
          ru:"Поиск сообщений...", ckb:"گەڕان لە پەیامەکان...", kmr:"Di peyaman de bigere...",
          tr:"Mesajlarda ara...", ar:"البحث في الرسائل...", fa:"جستجوی پیام‌ها...", ur:"پیغامات تلاش کریں..."
        },
        "Conversations": {
          it:"Conversazioni", de:"Unterhaltungen", fr:"Conversations", es:"Conversaciones",
          pt:"Conversas", nl:"Gesprekken", sv:"Konversationer", pl:"Rozmowy", id:"Percakapan",
          zh:"会话", ja:"会話", ko:"대화", hi:"बातचीत", ru:"Чаты", ckb:"گفتوگۆکان",
          kmr:"Axaftin", tr:"Sohbetler", ar:"المحادثات", fa:"گفتگوها", ur:"بات چیت"
        },
        "Loading conversations...": {
          it:"Caricamento conversazioni...", de:"Unterhaltungen werden geladen...",
          fr:"Chargement des conversations...", es:"Cargando conversaciones...",
          pt:"A carregar conversas...", nl:"Gesprekken laden...", sv:"Laddar konversationer...",
          pl:"Ładowanie rozmów...", id:"Memuat percakapan...", zh:"正在加载会话...",
          ja:"会話を読み込み中...", ko:"대화 불러오는 중...", hi:"बातचीत लोड हो रही है...",
          ru:"Загрузка чатов...", ckb:"بارکردنی گفتوگۆکان...", kmr:"Axaftin têne barkirin...",
          tr:"Sohbetler yükleniyor...", ar:"جارٍ تحميل المحادثات...", fa:"در حال بارگذاری گفتگوها...",
          ur:"بات چیت لوڈ ہو رہی ہے..."
        },
        "Checking sign-in...": {
          it:"Verifica accesso...", de:"Anmeldung wird geprüft...", fr:"Vérification de la connexion...",
          es:"Comprobando inicio de sesión...", pt:"A verificar sessão...", nl:"Aanmelding controleren...",
          sv:"Kontrollerar inloggning...", pl:"Sprawdzanie logowania...", id:"Memeriksa masuk...",
          zh:"正在检查登录...", ja:"ログインを確認中...", ko:"로그인 확인 중...", hi:"साइन-इन जाँच...",
          ru:"Проверка входа...", ckb:"پشکنینی چوونەژوورەوە...", kmr:"Têketin tê kontrolkirin...",
          tr:"Oturum kontrol ediliyor...", ar:"جارٍ التحقق من تسجيل الدخول...", fa:"در حال بررسی ورود...",
          ur:"سائن اِن چیک ہو رہا ہے..."
        },
        "New conversation": {
          it:"Nuova conversazione", de:"Neue Unterhaltung", fr:"Nouvelle conversation",
          es:"Nueva conversación", pt:"Nova conversa", nl:"Nieuw gesprek", sv:"Ny konversation",
          pl:"Nowa rozmowa", id:"Percakapan baru", zh:"新会话", ja:"新しい会話", ko:"새 대화",
          hi:"नई बातचीत", ru:"Новый чат", ckb:"گفتوگۆی نوێ", kmr:"Axaftina nû",
          tr:"Yeni sohbet", ar:"محادثة جديدة", fa:"گفتگوی جدید", ur:"نئی بات چیت"
        },
        "No conversations found": {
          it:"Nessuna conversazione trovata", de:"Keine Unterhaltungen gefunden",
          fr:"Aucune conversation trouvée", es:"No se encontraron conversaciones",
          pt:"Nenhuma conversa encontrada", nl:"Geen gesprekken gevonden", sv:"Inga konversationer hittades",
          pl:"Nie znaleziono rozmów", id:"Percakapan tidak ditemukan", zh:"未找到会话",
          ja:"会話が見つかりません", ko:"대화를 찾을 수 없음", hi:"कोई बातचीत नहीं मिली",
          ru:"Чаты не найдены", ckb:"هیچ گفتوگۆیەک نەدۆزرایەوە", kmr:"Axaftin nehatin dîtin",
          tr:"Sohbet bulunamadı", ar:"لم يتم العثور على محادثات", fa:"گفتگویی یافت نشد",
          ur:"کوئی بات چیت نہیں ملی"
        },
        "No conversations yet": {
          it:"Ancora nessuna conversazione", de:"Noch keine Unterhaltungen",
          fr:"Pas encore de conversations", es:"Aún no hay conversaciones",
          pt:"Ainda sem conversas", nl:"Nog geen gesprekken", sv:"Inga konversationer än",
          pl:"Brak rozmów", id:"Belum ada percakapan", zh:"还没有会话",
          ja:"まだ会話がありません", ko:"아직 대화가 없습니다", hi:"अभी कोई बातचीت नहीं",
          ru:"Пока нет чатов", ckb:"هێشتا گفتوگۆ نییە", kmr:"Hê axaftin tune",
          tr:"Henüz sohbet yok", ar:"لا محادثات بعد", fa:"هنوز گفتگویی نیست",
          ur:"ابھی کوئی بات چیت نہیں"
        },
        "Your HAVKAR conversations will appear here.": {
          it:"Le tue conversazioni HAVKAR appariranno qui.",
          de:"Deine HAVKAR-Unterhaltungen erscheinen hier.",
          fr:"Vos conversations HAVKAR apparaîtront ici.",
          es:"Tus conversaciones de HAVKAR aparecerán aquí.",
          pt:"As suas conversas HAVKAR aparecerão aqui.",
          nl:"Je HAVKAR-gesprekken verschijnen hier.",
          sv:"Dina HAVKAR-konversationer visas här.",
          pl:"Twoje rozmowy HAVKAR pojawią się tutaj.",
          id:"Percakapan HAVKAR Anda akan muncul di sini.",
          zh:"您的 HAVKAR 会话将显示在这里。",
          ja:"HAVKAR の会話がここに表示されます。",
          ko:"HAVKAR 대화가 여기에 표시됩니다.",
          hi:"आपकी HAVKAR बातचीत यहाँ दिखेगी।",
          ru:"Ваши чаты HAVKAR появятся здесь.",
          ckb:"گفتوگۆکانی HAVKAR لێرە دەردەکەون.",
          kmr:"Axaftinên HAVKAR ê li vir xuya dibin.",
          tr:"HAVKAR sohbetleriniz burada görünür.",
          ar:"ستظهر محادثات HAVKAR هنا.",
          fa:"گفتگوهای HAVKAR شما اینجا نمایش داده می‌شوند.",
          ur:"آپ کی HAVKAR بات چیت یہاں ظاہر ہوگی۔"
        },
        "Try another name or keyword.": {
          it:"Prova un altro nome o parola chiave.", de:"Versuche einen anderen Namen oder Begriff.",
          fr:"Essayez un autre nom ou mot-clé.", es:"Prueba otro nombre o palabra clave.",
          pt:"Tente outro nome ou palavra-chave.", nl:"Probeer een andere naam of trefwoord.",
          sv:"Prova ett annat namn eller nyckelord.", pl:"Spróbuj innej nazwy lub słowa kluczowego.",
          id:"Coba nama atau kata kunci lain.", zh:"请尝试其他名称或关键词。",
          ja:"別の名前やキーワードを試してください。", ko:"다른 이름이나 키워드를 시도하세요.",
          hi:"दूसरा नाम या कीवर्ड आज़माएँ।", ru:"Попробуйте другое имя или ключевое слово.",
          ckb:"ناو یان وشەیەکی دیکە تاقی بکەوە.", kmr:"Nav an peyveke din biceribîne.",
          tr:"Başka bir ad veya anahtar sözcük deneyin.", ar:"جرّب اسمًا أو كلمة مفتاحية أخرى.",
          fa:"نام یا کلیدواژهٔ دیگری را امتحان کنید.", ur:"کوئی اور نام یا کلیدی لفظ آزمائیں۔"
        },
        "0 chats": {
          it:"0 chat", de:"0 Chats", fr:"0 discussions", es:"0 chats", pt:"0 conversas",
          nl:"0 chats", sv:"0 chattar", pl:"0 czatów", id:"0 obrolan", zh:"0 个会话",
          ja:"0 件のチャット", ko:"채팅 0개", hi:"0 चैट", ru:"0 чатов", ckb:"٠ گفتوگۆ",
          kmr:"0 axaftin", tr:"0 sohbet", ar:"٠ محادثات", fa:"۰ گفتگو", ur:"۰ بات چیت"
        },
        "Sign in to use Messenger": {
          it:"Accedi per usare Messaggi", de:"Melde dich an, um Nachrichten zu nutzen",
          fr:"Connectez-vous pour utiliser Messages", es:"Inicia sesión para usar Mensajes",
          pt:"Inicie sessão para usar Mensagens", nl:"Log in om Berichten te gebruiken",
          sv:"Logga in för att använda Meddelanden", pl:"Zaloguj się, aby użyć Wiadomości",
          id:"Masuk untuk memakai Messenger", zh:"登录以使用即时通讯", ja:"メッセンジャーを使うにはログイン",
          ko:"메신저를 사용하려면 로그인하세요", hi:"मैसेंजर इस्तेमाल करने के लिए साइन इन करें",
          ru:"Войдите, чтобы пользоваться мессенджером", ckb:"بۆ بەکارهێنانی مەسنجەر بچۆ ژوورەوە",
          kmr:"Ji bo Messengerê têkeve", tr:"Messenger için oturum açın",
          ar:"سجّل الدخول لاستخدام المراسلة", fa:"برای استفاده از پیام‌رسان وارد شوید",
          ur:"میسنجر استعمال کرنے کے لیے سائن اِن کریں"
        },
        "Your conversations stay private to your HAVKAR account.": {
          it:"Le conversazioni restano private sul tuo account HAVKAR.",
          de:"Deine Unterhaltungen bleiben privat in deinem HAVKAR-Konto.",
          fr:"Vos conversations restent privées sur votre compte HAVKAR.",
          es:"Tus conversaciones permanecen privadas en tu cuenta HAVKAR.",
          pt:"As suas conversas ficam privadas na sua conta HAVKAR.",
          nl:"Je gesprekken blijven privé bij je HAVKAR-account.",
          sv:"Dina konversationer förblir privata i ditt HAVKAR-konto.",
          pl:"Twoje rozmowy pozostają prywatne na koncie HAVKAR.",
          id:"Percakapan Anda tetap pribadi di akun HAVKAR.",
          zh:"您的会话仅对您的 HAVKAR 账户可见。",
          ja:"会話は HAVKAR アカウント内で非公開のままです。",
          ko:"대화는 HAVKAR 계정에만 비공개로 유지됩니다.",
          hi:"आपकी बातचीत आपके HAVKAR खाते में निजी रहती है।",
          ru:"Ваши чаты остаются приватными в аккаунте HAVKAR.",
          ckb:"گفتوگۆکانت لە هەژماری HAVKAR تایبەت دەمێننەوە.",
          kmr:"Axaftinên te di hesabê HAVKAR de taybet dimînin.",
          tr:"Sohbetleriniz HAVKAR hesabınızda gizli kalır.",
          ar:"تبقى محادثاتك خاصة في حساب HAVKAR.",
          fa:"گفتگوهای شما فقط در حساب HAVKAR شما خصوصی می‌مانند.",
          ur:"آپ کی بات چیت آپ کے HAVKAR اکاؤنٹ میں نجی رہتی ہے۔"
        },
        "Browse listings": {
          it:"Sfoglia gli annunci", de:"Anzeigen durchsuchen", fr:"Parcourir les annonces",
          es:"Explorar anuncios", pt:"Ver anúncios", nl:"Advertenties bekijken",
          sv:"Bläddra bland annonser", pl:"Przeglądaj ogłoszenia", id:"Jelajahi listing",
          zh:"浏览商品", ja:"出品を見る", ko:"목록 찾아보기", hi:"लिस्टिंग देखें",
          ru:"Смотреть объявления", ckb:"گەڕان لە ڕیکلامەکان", kmr:"Reklaman bigere",
          tr:"İlanlara göz at", ar:"تصفح الإعلانات", fa:"مشاهده آگهی‌ها", ur:"فہرستیں دیکھیں"
        },
        "Try Again": {
          it:"Riprova", de:"Erneut versuchen", fr:"Réessayer", es:"Reintentar", pt:"Tentar novamente",
          nl:"Opnieuw proberen", sv:"Försök igen", pl:"Spróbuj ponownie", id:"Coba lagi",
          zh:"重试", ja:"再試行", ko:"다시 시도", hi:"फिर से कोशिश करें", ru:"Повторить",
          ckb:"دووبارە هەوڵبدە", kmr:"Dîsa biceribîne", tr:"Tekrar dene",
          ar:"أعد المحاولة", fa:"تلاش دوباره", ur:"دوبارہ کوشش کریں"
        },
        "Sign in": {
          it:"Accedi", de:"Anmelden", fr:"Connexion", es:"Iniciar sesión", pt:"Iniciar sessão",
          nl:"Inloggen", sv:"Logga in", pl:"Zaloguj się", id:"Masuk", zh:"登录",
          ja:"ログイン", ko:"로그인", hi:"साइन इन", ru:"Войти", ckb:"چوونەژوورەوە",
          kmr:"Têkeve", tr:"Giriş yap", ar:"تسجيل الدخول", fa:"ورود", ur:"سائن اِن"
        },
        "Home": {
          it:"Inizio", de:"Start", fr:"Accueil", es:"Inicio", pt:"Início", nl:"Home",
          sv:"Hem", pl:"Start", id:"Beranda", zh:"首页", ja:"ホーム", ko:"홈",
          hi:"होम", ru:"Главная", ckb:"سەرەکی", kmr:"Mal", tr:"Ana sayfa",
          ar:"الرئيسية", fa:"خانه", ur:"ہوم"
        },
        "Find HAVKAR members through their public listings, then start a secure chat. Private emails are never shown.": {
          it:"Trova membri HAVKAR tramite i loro annunci pubblici, poi avvia una chat sicura. Le email private non vengono mai mostrate.",
          de:"Finde HAVKAR-Mitglieder über öffentliche Anzeigen und starte einen sicheren Chat. Private E-Mails werden nie angezeigt.",
          fr:"Trouvez des membres HAVKAR via leurs annonces publiques, puis démarrez une discussion sécurisée. Les e-mails privés ne sont jamais affichés.",
          es:"Encuentra miembros de HAVKAR por sus anuncios públicos y empieza un chat seguro. Nunca se muestran correos privados.",
          pt:"Encontre membros HAVKAR pelos anúncios públicos e inicie um chat seguro. E-mails privados nunca são mostrados.",
          nl:"Vind HAVKAR-leden via openbare advertenties en start een veilige chat. Privé-e-mails worden nooit getoond.",
          sv:"Hitta HAVKAR-medlemmar via offentliga annonser och starta en säker chatt. Privata e-postadresser visas aldrig.",
          pl:"Znajdź członków HAVKAR przez publiczne ogłoszenia i rozpocznij bezpieczny czat. Prywatne e-maile nigdy nie są pokazywane.",
          id:"Temukan anggota HAVKAR lewat listing publik, lalu mulai chat aman. Email pribadi tidak pernah ditampilkan.",
          zh:"通过公开商品找到 HAVKAR 用户并开启安全聊天。绝不显示私人邮箱。",
          ja:"公開出品から HAVKAR メンバーを見つけて安全なチャットを開始。メールアドレスは表示されません。",
          ko:"공개 목록으로 HAVKAR 회원을 찾아 안전한 채팅을 시작하세요. 개인 이메일은 절대 표시되지 않습니다.",
          hi:"सार्वजनिक लिस्टिंग से HAVKAR सदस्य ढूँढें और सुरक्षित चैट शुरू करें। निजी ईमेल कभी नहीं दिखते।",
          ru:"Найдите участников HAVKAR по публичным объявлениям и начните безопасный чат. Личные email никогда не показываются.",
          ckb:"ئەندامانی HAVKAR لە ڕێگەی ڕیکلامی گشتی بدۆزەرەوە و چاتی پارێزراو دەست پێ بکە. ئیمەیڵی تایبەت هەرگیز پیشان نادرێت.",
          kmr:"Endamên HAVKAR bi reklamên giştî bibîne û chatê ewle dest pê bike. E-nameyên taybet qet nayên nîşandan.",
          tr:"Herkese açık ilanlardan HAVKAR üyelerini bulun ve güvenli sohbet başlatın. Özel e-postalar asla gösterilmez.",
          ar:"اعثر على أعضاء HAVKAR عبر إعلاناتهم العامة ثم ابدأ محادثة آمنة. لا تُعرض رسائل البريد الخاصة أبدًا.",
          fa:"اعضای HAVKAR را از طریق آگهی‌های عمومی پیدا کنید و گفتگوی امن را شروع کنید. ایمیل خصوصی هرگز نمایش داده نمی‌شود.",
          ur:"عوامی فہرستوں سے HAVKAR ممبران تلاش کریں اور محفوظ چیٹ شروع کریں۔ نجی ای میل کبھی نہیں دکھائی جاتی۔"
        },
        "Search public listings or sellers...": {
          it:"Cerca annunci pubblici o venditori...", de:"Öffentliche Anzeigen oder Verkäufer suchen...",
          fr:"Rechercher des annonces publiques ou des vendeurs...", es:"Buscar anuncios públicos o vendedores...",
          pt:"Pesquisar anúncios públicos ou vendedores...", nl:"Zoek openbare advertenties of verkopers...",
          sv:"Sök offentliga annonser eller säljare...", pl:"Szukaj publicznych ogłoszeń lub sprzedawców...",
          id:"Cari listing publik atau penjual...", zh:"搜索公开商品或卖家...",
          ja:"公開出品や出品者を検索...", ko:"공개 목록 또는 판매자 검색...",
          hi:"सार्वजनिक लिस्टिंग या विक्रेता खोजें...", ru:"Поиск публичных объявлений или продавцов...",
          ckb:"گەڕان لە ڕیکلامی گشتی یان فرۆشیار...", kmr:"Reklamên giştî an firoşkaran bigere...",
          tr:"Herkese açık ilan veya satıcı ara...", ar:"ابحث عن إعلانات عامة أو بائعين...",
          fa:"جستجوی آگهی‌های عمومی یا فروشندگان...", ur:"عوامی فہرستیں یا فروخت کنندگان تلاش کریں..."
        },
        "Close": {
          it:"Chiudi", de:"Schließen", fr:"Fermer", es:"Cerrar", pt:"Fechar", nl:"Sluiten",
          sv:"Stäng", pl:"Zamknij", id:"Tutup", zh:"关闭", ja:"閉じる", ko:"닫기",
          hi:"बंद करें", ru:"Закрыть", ckb:"داخستن", kmr:"Bigire", tr:"Kapat",
          ar:"إغلاق", fa:"بستن", ur:"بند کریں"
        },
        "Location": {
          it:"Posizione", de:"Standort", fr:"Position", es:"Ubicación", pt:"Localização",
          nl:"Locatie", sv:"Plats", pl:"Lokalizacja", id:"Lokasi", zh:"位置",
          ja:"位置情報", ko:"위치", hi:"स्थान", ru:"Геолокация", ckb:"شوێن",
          kmr:"Cih", tr:"Konum", ar:"الموقع", fa:"موقعیت مکانی", ur:"مقام"
        },
        "Live location": {
          it:"Posizione in tempo reale", de:"Live-Standort", fr:"Position en direct",
          es:"Ubicación en vivo", pt:"Localização ao vivo", nl:"Live locatie",
          sv:"Liveplats", pl:"Lokalizacja na żywo", id:"Lokasi langsung", zh:"实时位置",
          ja:"ライブ位置情報", ko:"실시간 위치", hi:"लाइव स्थान", ru:"Геолокация в реальном времени",
          ckb:"شوێنی ڕاستەوخۆ", kmr:"Cihê zindî", tr:"Canlı konum", ar:"موقع مباشر",
          fa:"موقعیت زنده", ur:"لائیو مقام"
        },
        "Voice call": {
          it:"Chiamata vocale", de:"Sprachanruf", fr:"Appel vocal", es:"Llamada de voz",
          pt:"Chamada de voz", nl:"Spraakoproep", sv:"Röstsamtal", pl:"Połączenie głosowe",
          id:"Panggilan suara", zh:"语音通话", ja:"音声通話", ko:"음성 통화",
          hi:"वॉइस कॉल", ru:"Голосовой звонок", ckb:"پەیوەندی دەنگی", kmr:"Bangê deng",
          tr:"Sesli arama", ar:"مكالمة صوتية", fa:"تماس صوتی", ur:"صوتی کال"
        },
        "Video call": {
          it:"Videochiamata", de:"Videoanruf", fr:"Appel vidéo", es:"Videollamada",
          pt:"Chamada de vídeo", nl:"Video-oproep", sv:"Videosamtal", pl:"Połączenie wideo",
          id:"Panggilan video", zh:"视频通话", ja:"ビデオ通話", ko:"영상 통화",
          hi:"वीडियो कॉल", ru:"Видеозвонок", ckb:"پەیوەندی ڤیدیۆیی", kmr:"Bangê vîdyoyê",
          tr:"Görüntülü arama", ar:"مكالمة فيديو", fa:"تماس تصویری", ur:"ویڈیو کال"
        },
        "This message was deleted.": {
          it:"Questo messaggio è stato eliminato.", de:"Diese Nachricht wurde gelöscht.",
          fr:"Ce message a été supprimé.", es:"Este mensaje fue eliminado.",
          pt:"Esta mensagem foi eliminada.", nl:"Dit bericht is verwijderd.",
          sv:"Detta meddelande har raderats.", pl:"Ta wiadomość została usunięta.",
          id:"Pesan ini telah dihapus.", zh:"此消息已删除。", ja:"このメッセージは削除されました。",
          ko:"이 메시지는 삭제되었습니다.", hi:"यह संदेश हटा दिया गया।",
          ru:"Это сообщение удалено.", ckb:"ئەم پەیامە سڕایەوە.", kmr:"Ev peyam hate jêbirin.",
          tr:"Bu mesaj silindi.", ar:"تم حذف هذه الرسالة.", fa:"این پیام حذف شد.",
          ur:"یہ پیغام حذف کر دیا گیا۔"
        }
      };
      var api = root.HAVKAR_UI_I18N21;
      if(!api || !api.pack) return;
      var orig = api.pack.bind(api);
      api.pack = function(lang){
        var base = orig(lang) || {};
        var code = String(lang||'en');
        Object.keys(extra).forEach(function(en){
          if(extra[en][code]) base[en] = extra[en][code];
        });
        return base;
      };
    } catch(_e){}
  })();

  /* Wallet page strings (English source → approved HAVKAR languages) */
  (function(){
    try{
      var walletExtra = {
        "HAVKAR Wallet":{it:"Portafoglio HAVKAR",fa:"کیف پول هاوکار",sv:"HAVKAR-plånbok",ckb:"جزدانی HAVKAR",kmr:"Cûzdana HAVKAR",ar:"محفظة HAVKAR",de:"HAVKAR-Geldbörse",fr:"Portefeuille HAVKAR",es:"Cartera HAVKAR"},
        "Overview":{it:"Panoramica",fa:"نمای کلی",sv:"Översikt",ckb:"تێڕوانین",kmr:"Giştî",ar:"نظرة عامة",de:"Übersicht",fr:"Aperçu",es:"Resumen"},
        "Actions":{it:"Azioni",fa:"عملیات",sv:"Åtgärder",ckb:"کردارەکان",kmr:"Çalakî",ar:"إجراءات",de:"Aktionen",fr:"Actions",es:"Acciones"},
        "Finance hub":{it:"Centro finanziario",fa:"مرکز مالی",sv:"Finanshub",ckb:"ناوەندی دارایی",kmr:"Navenda darayî",ar:"مركز مالي",de:"Finanzzentrum",fr:"Centre financier",es:"Centro financiero"},
        "Finance & Invoices":{it:"Finanze e fatture",fa:"مرکز مالی و فاکتورها",sv:"Finans och fakturor",ckb:"دارایی و پسوولەکان",kmr:"Darayî û fatûre",ar:"المالية والفواتير",de:"Finanzen & Rechnungen",fr:"Finance et factures",es:"Finanzas y facturas",pt:"Finanças e faturas",nl:"Financiën en facturen",pl:"Finanse i faktury",id:"Keuangan & faktur",tr:"Finans ve faturalar",ur:"مالیات اور رسیدیں",hi:"वित्त और चालान",ru:"Финансы и счета",zh:"财务与发票",ja:"財務と請求書",ko:"재무 및 송장"},
        "Owner finance center hint":{it:"Centro finanziario Owner — solo Owner principale",fa:"مرکز مالی و فاکتورها — فقط مالک اصلی",sv:"Ägarens finanscenter — endast huvudägare",ckb:"ناوەندی دارایی خاوەن — تەنها خاوەنی سەرەکی",kmr:"Navenda darayî ya xwedî — tenê xwediyê sereke",ar:"مركز مالية المالك — المالك الرئيسي فقط",de:"Owner-Finanzzentrum — nur Haupt-Owner",fr:"Centre financier Owner — Owner principal uniquement",es:"Centro financiero Owner — solo Owner principal",pt:"Centro financeiro do proprietário",nl:"Financieel centrum van de eigenaar",pl:"Centrum finansowe właściciela",id:"Pusat keuangan pemilik",tr:"Sahip finans merkezi",ur:"مالک کا مالیاتی مرکز",hi:"स्वामी वित्त केंद्र",ru:"Финансовый центр владельца",zh:"业主财务中心",ja:"オーナー財務センター",ko:"소유자 재무 센터"},
        "Markets":{it:"Mercati",fa:"بازارها",sv:"Marknader",ckb:"بازاڕەکان",kmr:"Bazar",ar:"الأسواق",de:"Märkte",fr:"Marchés",es:"Mercados"},
        "Security":{it:"Sicurezza",fa:"امنیت",sv:"Säkerhet",ckb:"ئاسایش",kmr:"Ewlehî",ar:"الأمان",de:"Sicherheit",fr:"Sécurité",es:"Seguridad"},
        "Stellar · non-custodial":{it:"Stellar · non custodiale",fa:"استلار · غیرامانی",sv:"Stellar · icke-förvaring",ckb:"ستێلار · غەیرەئەمانی",kmr:"Stellar · ne-emanetî",ar:"Stellar · غير وصائي",de:"Stellar · nicht verwahrend",fr:"Stellar · non-custodial",es:"Stellar · no custodial"},
        "Connect Stellar Wallet":{it:"Collega wallet Stellar",fa:"اتصال کیف پول Stellar",sv:"Anslut Stellar-plånbok",ckb:"پەیوەندیکردنی جزدانی Stellar",kmr:"Cûzdana Stellar girêde",ar:"ربط محفظة Stellar",de:"Stellar-Wallet verbinden",fr:"Connecter le portefeuille Stellar",es:"Conectar billetera Stellar"},
        "Disconnect Wallet":{it:"Disconnetti wallet",fa:"قطع اتصال کیف پول",sv:"Koppla från plånbok",ckb:"جیابوونەوەی جزدان",kmr:"Cûzdanê qut bike",ar:"قطع اتصال المحفظة",de:"Wallet trennen",fr:"Déconnecter le portefeuille",es:"Desconectar billetera"},
        "Review payment (no send yet)":{it:"Rivedi pagamento (nessun invio)",fa:"بررسی پرداخت (هنوز ارسال نشود)",sv:"Granska betalning (skickas inte ännu)",ckb:"پێداچوونەوەی پارەدان (هێشتا مەنێرە)",kmr:"Dravdanê binirxîne (hîn nêşîne)",ar:"مراجعة الدفع (بدون إرسال بعد)",de:"Zahlung prüfen (noch kein Senden)",fr:"Vérifier le paiement (pas d’envoi)",es:"Revisar pago (sin enviar aún)"},
        "Confirm · sign in your wallet":{it:"Conferma · firma nel tuo wallet",fa:"تأیید · امضا در کیف پول شما",sv:"Bekräfta · signera i din plånbok",ckb:"دڵنیابوونەوە · واژۆ لە جزدانەکەت",kmr:"Pesend bike · di cûzdana xwe de îmze bike",ar:"تأكيد · التوقيع في محفظتك",de:"Bestätigen · in Ihrer Wallet signieren",fr:"Confirmer · signer dans votre portefeuille",es:"Confirmar · firmar en tu billetera"},
        "HAVKAR finance hub":{it:"Centro finanziario HAVKAR",fa:"مرکز مالی هاوکار",sv:"HAVKAR finanshub",ckb:"ناوەندی دارایی HAVKAR",kmr:"Navenda darayî ya HAVKAR",ar:"المركز المالي لـ HAVKAR",de:"HAVKAR-Finanzzentrum",fr:"Centre financier HAVKAR",es:"Centro financiero HAVKAR"},
        "Payment center":{it:"Centro pagamenti",fa:"مرکز پرداخت",sv:"Betalningscenter",ckb:"ناوەندی پارەدان",kmr:"Navenda dayînê",ar:"مركز الدفع",de:"Zahlungszentrum",fr:"Centre de paiement",es:"Centro de pagos"},
        "Internal accounting ledger (not spendable cash)":{it:"Registro contabile interno (non spendibile)",fa:"دفتر حسابداری داخلی (وجه قابل‌برداشت نیست)",sv:"Intern redovisningsbok (ej spenderbar)",ckb:"تۆماری ژمێریاری ناوخۆیی (پارەی خەرجکراو نییە)",kmr:"Deftera hesabê ya navxweyî (nayê xerckirin)",ar:"دفتر محاسبة داخلي (غير قابل للإنفاق)",de:"Internes Buchhaltungsbuch (nicht ausgebbar)",fr:"Grand livre interne (non dépensable)",es:"Libro contable interno (no gastable)"},
        "Display currency & market prices":{it:"Valuta di visualizzazione e prezzi di mercato",fa:"ارز نمایشی و قیمت بازار",sv:"Visningsvaluta och marknadspriser",ckb:"دراوی پیشاندان و نرخی بازاڕ",kmr:"Diravê nîşandanê û bihayên bazarê",ar:"عملة العرض وأسعار السوق",de:"Anzeigewährung und Marktpreise",fr:"Devise d’affichage et prix du marché",es:"Moneda de visualización y precios"},
        "Security & legal boundaries":{it:"Sicurezza e limiti legali",fa:"مرزهای امنیتی و حقوقی",sv:"Säkerhet och rättsliga gränser",ckb:"سنوورەکانی ئاسایش و یاسایی",kmr:"Sînorên ewlehiyê û qanûnî",ar:"حدود الأمان والقانون",de:"Sicherheit und rechtliche Grenzen",fr:"Sécurité et limites juridiques",es:"Límites de seguridad y legales"},
        "Mainnet (real XLM)":{it:"Mainnet (XLM reale)",fa:"مین‌نت (XLM واقعی)",sv:"Mainnet (riktig XLM)",ckb:"Mainnet (XLMی ڕاستەقینە)",kmr:"Mainnet (XLM a rastîn)",ar:"Mainnet (XLM حقيقي)",de:"Mainnet (echtes XLM)",fr:"Mainnet (XLM réel)",es:"Mainnet (XLM real)"},
        "Testnet (test XLM only)":{it:"Testnet (solo XLM di test)",fa:"تست‌نت (فقط XLM آزمایشی)",sv:"Testnet (endast test-XLM)",ckb:"Testnet (تەنها XLMی تاقیکردنەوە)",kmr:"Testnet (tenê XLM a ceribandinê)",ar:"Testnet (XLM تجريبي فقط)",de:"Testnet (nur Test-XLM)",fr:"Testnet (XLM de test uniquement)",es:"Testnet (solo XLM de prueba)"},
        "Connect":{it:"Collega",fa:"اتصال",sv:"Anslut",ckb:"پەیوەندی",kmr:"Girêdan",ar:"اتصال",de:"Verbinden",fr:"Connecter",es:"Conectar"},
        "Receive XLM":{it:"Ricevi XLM",fa:"دریافت XLM",sv:"Ta emot XLM",ckb:"وەرگرتنی XLM",kmr:"XLM bistîne",ar:"استلام XLM",de:"XLM empfangen",fr:"Recevoir XLM",es:"Recibir XLM"},
        "Prepare send":{it:"Prepara invio",fa:"آماده‌سازی ارسال",sv:"Förbered sändning",ckb:"ئامادەکردنی ناردن",kmr:"Şandinê amade bike",ar:"تجهيز الإرسال",de:"Senden vorbereiten",fr:"Préparer l’envoi",es:"Preparar envío"},
        "XLM history":{it:"Cronologia XLM",fa:"تاریخچه XLM",sv:"XLM-historik",ckb:"مێژووی XLM",kmr:"Dîroka XLM",ar:"سجل XLM",de:"XLM-Verlauf",fr:"Historique XLM",es:"Historial XLM"},
        "Receipts":{it:"Ricevute",fa:"رسیدها",sv:"Kvitton",ckb:"پسوولەکان",kmr:"Wergirtî",ar:"الإيصالات",de:"Belege",fr:"Reçus",es:"Recibos"},
        "Payments":{it:"Pagamenti",fa:"پرداخت‌ها",sv:"Betalningar",ckb:"پارەدانەکان",kmr:"Dayîn",ar:"المدفوعات",de:"Zahlungen",fr:"Paiements",es:"Pagos"},
        "Payment receipt":{it:"Ricevuta di pagamento",fa:"رسید پرداخت",sv:"Betalkvitto",ckb:"پسوولەی پارەدان",kmr:"Wergirtina dayînê",ar:"إيصال الدفع",de:"Zahlungsbeleg",fr:"Reçu de paiement",es:"Recibo de pago"},
        "Transaction ID":{it:"ID transazione",fa:"شناسه تراکنش",sv:"Transaktions-ID",ckb:"ناسنامەی مامەڵە",kmr:"Nasnameya danûstandinê",ar:"معرّف المعاملة",de:"Transaktions-ID",fr:"ID de transaction",es:"ID de transacción"},
        "Network":{it:"Rete",fa:"شبکه",sv:"Nätverk",ckb:"تۆڕ",kmr:"Tor",ar:"الشبكة",de:"Netzwerk",fr:"Réseau",es:"Red"},
        "Network fee":{it:"Commissione di rete",fa:"کارمزد شبکه",sv:"Nätverksavgift",ckb:"کرێی تۆڕ",kmr:"Xerca torê",ar:"رسوم الشبكة",de:"Netzgebühr",fr:"Frais de réseau",es:"Comisión de red"},
        "Destination":{it:"Destinazione",fa:"مقصد",sv:"Destination",ckb:"مەبەست",kmr:"Destînasyon",ar:"الوجهة",de:"Ziel",fr:"Destination",es:"Destino"},
        "Amount":{it:"Importo",fa:"مبلغ",sv:"Belopp",ckb:"بڕ",kmr:"Hejmar",ar:"المبلغ",de:"Betrag",fr:"Montant",es:"Importe"},
        "From":{it:"Da",fa:"از",sv:"Från",ckb:"لە",kmr:"Ji",ar:"من",de:"Von",fr:"De",es:"Desde"},
        "Memo":{it:"Memo",fa:"یادداشت",sv:"Memo",ckb:"تێبینی",kmr:"Nîşe",ar:"مذكرة",de:"Memo",fr:"Mémo",es:"Memo"},
        "Type":{it:"Tipo",fa:"نوع",sv:"Typ",ckb:"جۆر",kmr:"Cure",ar:"النوع",de:"Typ",fr:"Type",es:"Tipo"},
        "Next":{it:"Avanti",fa:"بعدی",sv:"Nästa",ckb:"دواتر",kmr:"Pêş",ar:"التالي",de:"Weiter",fr:"Suivant",es:"Siguiente"},
        "Explorer":{it:"Explorer",fa:"کاوشگر",sv:"Utforskare",ckb:"گەڕان",kmr:"Lêkolîner",ar:"المستكشف",de:"Explorer",fr:"Explorateur",es:"Explorador"},
        "Review before signing":{it:"Rivedi prima di firmare",fa:"بررسی قبل از امضا",sv:"Granska före signering",ckb:"پێداچوونەوە پێش واژۆ",kmr:"Berî îmzekirinê binirxîne",ar:"راجع قبل التوقيع",de:"Vor dem Signieren prüfen",fr:"Vérifier avant de signer",es:"Revisar antes de firmar"},
        "Confirm to open your wallet for signature":{it:"Conferma per aprire il wallet e firmare",fa:"برای باز کردن کیف پول و امضا تأیید کنید",sv:"Bekräfta för att öppna plånboken för signering",ckb:"بۆ کردنەوەی جزدان بۆ واژۆ دڵنیابەوە",kmr:"Ji bo vekirina cûzdanê bo îmze pesend bike",ar:"أكد لفتح محفظتك للتوقيع",de:"Bestätigen, um die Wallet zum Signieren zu öffnen",fr:"Confirmer pour ouvrir le portefeuille et signer",es:"Confirmar para abrir la billetera y firmar"},
        "not HAVKAR revenue":{it:"non è ricavo HAVKAR",fa:"درآمد هاوکار نیست",sv:"inte HAVKAR-intäkt",ckb:"داهاتی HAVKAR نییە",kmr:"nehatiya HAVKAR nîne",ar:"ليست إيرادات HAVKAR",de:"keine HAVKAR-Einnahme",fr:"pas un revenu HAVKAR",es:"no es ingreso de HAVKAR"},
        "Cancel review":{it:"Annulla revisione",fa:"لغو بررسی",sv:"Avbryt granskning",ckb:"هەڵوەشاندنەوەی پێداچوونەوە",kmr:"Nirxandinê betal bike",ar:"إلغاء المراجعة",de:"Prüfung abbrechen",fr:"Annuler la vérification",es:"Cancelar revisión"},
        "Review cancelled. Nothing was signed or submitted.":{it:"Revisione annullata. Nulla firmato o inviato.",fa:"بررسی لغو شد. هیچ چیز امضا یا ارسال نشد.",sv:"Granskning avbruten. Inget signerades eller skickades.",ckb:"پێداچوونەوە هەڵوەشایەوە. هیچ شتێک واژۆ یان نەنێردرا.",kmr:"Nirxandin betal bû. Tu tişt nehat îmzekirin an şandin.",ar:"أُلغيت المراجعة. لم يُوقَّع أو يُرسل شيء.",de:"Prüfung abgebrochen. Nichts signiert oder gesendet.",fr:"Vérification annulée. Rien n’a été signé ni envoyé.",es:"Revisión cancelada. No se firmó ni envió nada."},
        "Confirmed on":{it:"Confermato su",fa:"تأیید شد روی",sv:"Bekräftad på",ckb:"دڵنیاکرایەوە لەسەر",kmr:"Li ser hate pejirandin",ar:"تم التأكيد على",de:"Bestätigt auf",fr:"Confirmé sur",es:"Confirmado en"},
        "Transaction":{it:"Transazione",fa:"تراکنش",sv:"Transaktion",ckb:"مامەڵە",kmr:"Danûstandin",ar:"المعاملة",de:"Transaktion",fr:"Transaction",es:"Transacción"},
        "Confirm · sign on":{it:"Conferma · firma su",fa:"تأیید · امضا روی",sv:"Bekräfta · signera på",ckb:"دڵنیابوونەوە · واژۆ لەسەر",kmr:"Pesend bike · li ser îmze bike",ar:"تأكيد · التوقيع على",de:"Bestätigen · signieren auf",fr:"Confirmer · signer sur",es:"Confirmar · firmar en"},
        "Mainnet payments are protected":{it:"Pagamenti Mainnet protetti",fa:"پرداخت‌های مین‌نت محافظت شده‌اند",sv:"Mainnet-betalningar skyddade",ckb:"پارەدانەکانی Mainnet پارێزراون",kmr:"Dayînên Mainnet parastî ne",ar:"مدفوعات Mainnet محمية",de:"Mainnet-Zahlungen sind geschützt",fr:"Paiements Mainnet protégés",es:"Pagos Mainnet protegidos"},
        "Mainnet sends real XLM. Only continue if the Owner explicitly authorized this transfer. Your wallet must still approve the signature.":{it:"Mainnet invia XLM reale. Continua solo se il Proprietario ha autorizzato. Il wallet deve comunque approvare la firma.",fa:"مین‌نت XLM واقعی می‌فرستد. فقط اگر مالک صریحاً اجازه داده ادامه دهید. کیف پول شما باید امضا را تأیید کند.",sv:"Mainnet skickar riktig XLM. Fortsätt bara om ägaren uttryckligen godkänt. Din plånbok måste fortfarande godkänna signaturen.",ckb:"Mainnet XLMی ڕاستەقینە دەنێرێت. تەنها ئەگەر خاوەن بەڕوونی ڕێگەی پێدابێت بەردەوام بە. جزدانەکەت هێشتا دەبێت واژۆ پەسەند بکات.",kmr:"Mainnet XLM a rastîn dişîne. Tenê heke Xwedî bi eşkere destûr daye berdewam bike. Cûzdana te hîn jî divê îmzeyê pejirîne.",ar:"Mainnet يرسل XLM حقيقيًا. تابع فقط إذا أذن المالك صراحة. يجب أن توافق محفظتك على التوقيع.",de:"Mainnet sendet echtes XLM. Nur fortfahren, wenn der Eigentümer ausdrücklich genehmigt hat. Ihre Wallet muss die Signatur trotzdem freigeben.",fr:"Mainnet envoie du XLM réel. Continuez seulement si le propriétaire a autorisé. Votre portefeuille doit encore approuver la signature.",es:"Mainnet envía XLM real. Continúe solo si el propietario autorizó. Su billetera aún debe aprobar la firma."},
        "Mainnet send cancelled before signing. No transaction was submitted.":{it:"Invio Mainnet annullato prima della firma. Nessuna transazione inviata.",fa:"ارسال مین‌نت قبل از امضا لغو شد. هیچ تراکنشی ارسال نشد.",sv:"Mainnet-sändning avbruten före signering. Ingen transaktion skickades.",ckb:"ناردنی Mainnet پێش واژۆ هەڵوەشایەوە. هیچ مامەڵەیەک نەنێردرا.",kmr:"Şandina Mainnet berî îmzeyê betal bû. Tu danûstandin nehat şandin.",ar:"أُلغي إرسال Mainnet قبل التوقيع. لم تُرسل أي معاملة.",de:"Mainnet-Senden vor dem Signieren abgebrochen. Keine Transaktion gesendet.",fr:"Envoi Mainnet annulé avant signature. Aucune transaction envoyée.",es:"Envío Mainnet cancelado antes de firmar. No se envió ninguna transacción."},
        "Preferred wallets: Albedo (browser window), Freighter (extension, honors network), LOBSTR (extension; set Testnet/Mainnet inside LOBSTR). HAVKAR never asks for a private key.":{it:"Wallet consigliati: Albedo (finestra browser), Freighter (estensione, rispetta la rete), LOBSTR (estensione; imposta Testnet/Mainnet in LOBSTR). HAVKAR non chiede mai una chiave privata.",fa:"کیف‌پول‌های ترجیحی: Albedo (پنجره مرورگر)، Freighter (افزونه، شبکه را رعایت می‌کند)، LOBSTR (افزونه؛ Testnet/Mainnet را داخل LOBSTR تنظیم کنید). هاوکار هرگز کلید خصوصی نمی‌خواهد.",sv:"Föredragna plånböcker: Albedo (webbläsarfönster), Freighter (tillägg, respekterar nätverk), LOBSTR (tillägg; ställ Testnet/Mainnet i LOBSTR). HAVKAR ber aldrig om en privat nyckel.",ckb:"جزدانە پەسەندکراوەکان: Albedo (پەنجەرەی وێبگەڕ)، Freighter (پێوەکراو، تۆڕ ڕێز دەگرێت)، LOBSTR (پێوەکراو؛ Testnet/Mainnet لە ناو LOBSTR دابنێ). HAVKAR هەرگیز کلیلی تایبەت داوا ناکات.",kmr:"Cûzdanên pêşîn: Albedo (paceya gerokê), Freighter (pêvek, torê rêz dike), LOBSTR (pêvek; Testnet/Mainnet di LOBSTR de saz bike). HAVKAR qet mifteya taybet naxwaze.",ar:"المحافظ المفضلة: Albedo (نافذة متصفح)، Freighter (إضافة وتحترم الشبكة)، LOBSTR (إضافة؛ عيّن Testnet/Mainnet داخل LOBSTR). HAVKAR لا يطلب أبدًا مفتاحًا خاصًا.",de:"Bevorzugte Wallets: Albedo (Browserfenster), Freighter (Erweiterung, respektiert Netzwerk), LOBSTR (Erweiterung; Testnet/Mainnet in LOBSTR setzen). HAVKAR fragt nie nach einem privaten Schlüssel.",fr:"Portefeuilles préférés : Albedo (fenêtre navigateur), Freighter (extension, respecte le réseau), LOBSTR (extension ; réglez Testnet/Mainnet dans LOBSTR). HAVKAR ne demande jamais de clé privée.",es:"Billeteras preferidas: Albedo (ventana del navegador), Freighter (extensión, respeta la red), LOBSTR (extensión; configure Testnet/Mainnet en LOBSTR). HAVKAR nunca pide una clave privada."},
        "LOBSTR ignores dApp network selection. Set Testnet or Mainnet inside LOBSTR before signing.":{it:"LOBSTR ignora la rete scelta dalla dApp. Imposta Testnet o Mainnet in LOBSTR prima di firmare.",fa:"LOBSTR انتخاب شبکهٔ dApp را نادیده می‌گیرد. قبل از امضا Testnet یا Mainnet را داخل LOBSTR تنظیم کنید.",sv:"LOBSTR ignorerar dApp-nätverksvalet. Ställ Testnet eller Mainnet i LOBSTR före signering.",ckb:"LOBSTR هەڵبژاردنی تۆڕی dApp پشتگوێ دەخات. پێش واژۆ Testnet یان Mainnet لە ناو LOBSTR دابنێ.",kmr:"LOBSTR bijartina tora dApp paşguh dike. Berî îmzeyê Testnet an Mainnet di LOBSTR de saz bike.",ar:"LOBSTR يتجاهل اختيار شبكة التطبيق. عيّن Testnet أو Mainnet داخل LOBSTR قبل التوقيع.",de:"LOBSTR ignoriert die dApp-Netzwerkwahl. Setzen Sie Testnet oder Mainnet in LOBSTR vor dem Signieren.",fr:"LOBSTR ignore le réseau choisi par la dApp. Réglez Testnet ou Mainnet dans LOBSTR avant de signer.",es:"LOBSTR ignora la red elegida por la dApp. Configure Testnet o Mainnet en LOBSTR antes de firmar."},
        "Freighter must be installed and unlocked. HAVKAR passes the selected network passphrase into Freighter.":{it:"Freighter deve essere installato e sbloccato. HAVKAR passa la passphrase di rete a Freighter.",fa:"Freighter باید نصب و قفل‌گشایی شده باشد. هاوکار passphrase شبکهٔ انتخابی را به Freighter می‌دهد.",sv:"Freighter måste vara installerad och upplåst. HAVKAR skickar valt nätverks-lösenfras till Freighter.",ckb:"Freighter دەبێت دامەزراو و کردنەوەی قفڵ بێت. HAVKAR passphraseی تۆڕی هەڵبژێردراو دەدات بە Freighter.",kmr:"Freighter divê were sazkirin û vekirin. HAVKAR passphrase ya tora hilbijartî dide Freighter.",ar:"يجب تثبيت Freighter وفتح قفله. تمرر HAVKAR عبارة مرور الشبكة المحددة إلى Freighter.",de:"Freighter muss installiert und entsperrt sein. HAVKAR übergibt die gewählte Netzwerk-Passphrase an Freighter.",fr:"Freighter doit être installé et déverrouillé. HAVKAR transmet la passphrase réseau sélectionnée à Freighter.",es:"Freighter debe estar instalado y desbloqueado. HAVKAR pasa la frase de red seleccionada a Freighter."},
        "Albedo opens in a browser window. Allow popups if the signing window is blocked.":{it:"Albedo si apre in una finestra del browser. Consenti i popup se la firma è bloccata.",fa:"Albedo در پنجره مرورگر باز می‌شود. اگر پنجره امضا مسدود شد، پاپ‌آپ را مجاز کنید.",sv:"Albedo öppnas i ett webbläsarfönster. Tillåt popup om signeringsfönstret blockeras.",ckb:"Albedo لە پەنجەرەی وێبگەڕدا دەکرێتەوە. ئەگەر پەنجەرەی واژۆ قەدەغە کرا، پۆپ‌ئەپ ڕێگەپێبدە.",kmr:"Albedo di paceya gerokê de vedibe. Heke paceya îmzeyê were astengkirin, popupê bihêle.",ar:"يفتح Albedo في نافذة متصفح. اسمح بالنوافذ المنبثقة إذا حُظر التوقيع.",de:"Albedo öffnet sich in einem Browserfenster. Pop-ups erlauben, wenn das Signierfenster blockiert ist.",fr:"Albedo s’ouvre dans une fenêtre du navigateur. Autorisez les pop-ups si la signature est bloquée.",es:"Albedo se abre en una ventana del navegador. Permita ventanas emergentes si se bloquea la firma."},
        "Select your Stellar wallet...":{it:"Seleziona il tuo wallet Stellar...",fa:"کیف پول Stellar خود را انتخاب کنید...",sv:"Välj din Stellar-plånbok...",ckb:"جزدانی Stellar هەڵبژێرە...",kmr:"Cûzdana Stellar hilbijêre...",ar:"اختر محفظة Stellar...",de:"Wählen Sie Ihre Stellar-Wallet...",fr:"Sélectionnez votre portefeuille Stellar...",es:"Seleccione su billetera Stellar..."},
        "Waiting for your wallet to approve the signature...":{it:"In attesa che il wallet approvi la firma...",fa:"در انتظار تأیید امضا توسط کیف پول شما...",sv:"Väntar på att din plånbok godkänner signaturen...",ckb:"چاوەڕێی پەسەندکردنی واژۆ لەلایەن جزدانەکەتەوە...",kmr:"Li benda pejirandina îmzeyê ji cûzdana te...",ar:"بانتظار موافقة محفظتك على التوقيع...",de:"Warte auf Freigabe der Signatur durch Ihre Wallet...",fr:"En attente de l’approbation de la signature par votre portefeuille...",es:"Esperando que su billetera apruebe la firma..."},
        "Building a reviewable payment… no signature requested yet.":{it:"Creazione pagamento da rivedere… nessuna firma richiesta.",fa:"در حال ساخت پرداخت قابل‌بررسی… هنوز امضا درخواست نشده.",sv:"Bygger granskningsbar betalning… ingen signatur begärd ännu.",ckb:"دروستکردنی پارەدانی پێداچوونەوە… هێشتا واژۆ داوانەکراوە.",kmr:"Dravdana nirxandinê tê çêkirin… hîn îmze nehatiye xwestin.",ar:"جارٍ إنشاء دفعة قابلة للمراجعة… لم يُطلب توقيع بعد.",de:"Erstelle prüfbare Zahlung… noch keine Signatur angefordert.",fr:"Préparation d’un paiement vérifiable… aucune signature demandée.",es:"Creando pago revisable… aún no se pidió firma."},
        "Review ready. Confirm only if every detail is correct. HAVKAR still cannot sign for you.":{it:"Revisione pronta. Conferma solo se ogni dettaglio è corretto. HAVKAR non può firmare al posto tuo.",fa:"بررسی آماده است. فقط اگر همه جزئیات درست است تأیید کنید. هاوکار هنوز نمی‌تواند به‌جای شما امضا کند.",sv:"Granskning klar. Bekräfta bara om varje detalj stämmer. HAVKAR kan fortfarande inte signera åt dig.",ckb:"پێداچوونەوە ئامادەیە. تەنها ئەگەر هەموو وردەکارییەکان دروستن دڵنیابەوە. HAVKAR هێشتا ناتوانێت لە جیاتی تۆ واژۆ بکات.",kmr:"Nirxandin amade ye. Tenê heke her hûrgilî rast be pesend bike. HAVKAR hîn nikare li şûna te îmze bike.",ar:"المراجعة جاهزة. أكد فقط إذا كانت كل التفاصيل صحيحة. HAVKAR لا يزال لا يستطيع التوقيع عنك.",de:"Prüfung bereit. Nur bestätigen, wenn jede Angabe stimmt. HAVKAR kann weiterhin nicht für Sie signieren.",fr:"Vérification prête. Confirmez seulement si chaque détail est exact. HAVKAR ne peut toujours pas signer à votre place.",es:"Revisión lista. Confirme solo si cada detalle es correcto. HAVKAR aún no puede firmar por usted."},
        "Protocol 30 W… addresses cannot be used as classic Payment destinations. Use a G… account address.":{it:"Gli indirizzi Protocol 30 W… non sono destinazioni Payment classiche. Usa un indirizzo G….",fa:"آدرس‌های Protocol 30 از نوع W… مقصد Payment کلاسیک نیستند. از آدرس حساب G… استفاده کنید.",sv:"Protocol 30 W…-adresser kan inte användas som klassiska Payment-destinationer. Använd en G…-adress.",ckb:"ناونیشانی Protocol 30ی جۆری W… ناکرێت وەک Destinationی Payment کلاسیک بەکاربهێنرێت. ناونیشانی G… بەکاربهێنە.",kmr:"Navnîşanên Protocol 30 ên W… nayên bikaranîn wekî destînasyona Payment a klasîk. Navnîşana G… bi kar bîne.",ar:"عناوين Protocol 30 من نوع W… لا تصلح كوجهات Payment كلاسيكية. استخدم عنوان حساب G….",de:"Protocol-30-W…-Adressen sind keine klassischen Payment-Ziele. Verwenden Sie eine G…-Adresse.",fr:"Les adresses Protocol 30 W… ne sont pas des destinations Payment classiques. Utilisez une adresse G….",es:"Las direcciones Protocol 30 W… no sirven como destinos Payment clásicos. Use una dirección G…."},
        "Verify signature (no XLM)":{it:"Verifica firma (niente XLM)",fa:"تأیید امضا (بدون XLM)",sv:"Verifiera signatur (ingen XLM)",ckb:"دڵنیابوونەوە لە واژۆ (بێ XLM)",kmr:"Îmzeyê piştrast bike (bê XLM)",ar:"تحقق من التوقيع (بدون XLM)",de:"Signatur prüfen (kein XLM)",fr:"Vérifier la signature (pas de XLM)",es:"Verificar firma (sin XLM)"},
        "Asks LOBSTR or Freighter to sign a text challenge only. No payment is built and nothing is submitted to Horizon.":{it:"Chiede a LOBSTR o Freighter di firmare solo una sfida testuale. Nessun pagamento e nessun invio a Horizon.",fa:"فقط از LOBSTR یا Freighter می‌خواهد یک چالش متنی را امضا کند. هیچ پرداختی ساخته نمی‌شود و چیزی به Horizon ارسال نمی‌شود.",sv:"Ber LOBSTR eller Freighter signera endast en textutmaning. Ingen betalning byggs och inget skickas till Horizon.",ckb:"تەنها داوای واژۆکردنی بەربەستێکی دەقی لە LOBSTR یان Freighter دەکات. هیچ پارەدانێک دروست ناکرێت و هیچ شتێک بۆ Horizon نانێردرێت.",kmr:"Tenê ji LOBSTR an Freighter dixwaze ku tenê dijwariyek nivîsê îmze bike. Tu dayîn nayê çêkirin û tu tişt naçe Horizon.",ar:"يطلب من LOBSTR أو Freighter توقيع تحدٍ نصي فقط. لا يُبنى أي دفع ولا يُرسل شيء إلى Horizon.",de:"Bittet LOBSTR oder Freighter, nur eine Textherausforderung zu signieren. Keine Zahlung, kein Horizon-Submit.",fr:"Demande à LOBSTR ou Freighter de signer uniquement un défi texte. Aucun paiement ni envoi à Horizon.",es:"Pide a LOBSTR o Freighter firmar solo un desafío de texto. No se crea pago ni se envía a Horizon."},
        "Challenge signature verified":{it:"Firma di sfida verificata",fa:"امضای چالش تأیید شد",sv:"Utmaningssignatur verifierad",ckb:"واژۆی بەربەست دڵنیاکرایەوە",kmr:"Îmzeya dijwariyê hate pejirandin",ar:"تم التحقق من توقيع التحدي",de:"Herausforderungs-Signatur geprüft",fr:"Signature de défi vérifiée",es:"Firma de desafío verificada"},
        "Transferred":{it:"Trasferito",fa:"منتقل‌شده",sv:"Överfört",ckb:"گواستراوەتەوە",kmr:"Hat veguhestin",ar:"تم التحويل",de:"Übertragen",fr:"Transféré",es:"Transferido"},
        "Submitted to Horizon":{it:"Inviato a Horizon",fa:"ارسال به Horizon",sv:"Skickat till Horizon",ckb:"نێردرا بۆ Horizon",kmr:"Şandiye Horizon",ar:"أُرسل إلى Horizon",de:"An Horizon gesendet",fr:"Envoyé à Horizon",es:"Enviado a Horizon"},
        "No":{it:"No",fa:"خیر",sv:"Nej",ckb:"نەخێر",kmr:"Na",ar:"لا",de:"Nein",fr:"Non",es:"No"},
        "Wallet module":{it:"Modulo wallet",fa:"ماژول کیف پول",sv:"Plånboksmodul",ckb:"مۆدیولی جزدان",kmr:"Modula cûzdanê",ar:"وحدة المحفظة",de:"Wallet-Modul",fr:"Module portefeuille",es:"Módulo de billetera"},
        "Signer":{it:"Firmatario",fa:"امضاکننده",sv:"Signerare",ckb:"واژۆکەر",kmr:"Îmzekar",ar:"الموقّع",de:"Unterzeichner",fr:"Signataire",es:"Firmante"},
        "Signature":{it:"Firma",fa:"امضا",sv:"Signatur",ckb:"واژۆ",kmr:"Îmze",ar:"التوقيع",de:"Signatur",fr:"Signature",es:"Firma"},
        "Challenge signature received. No XLM was moved.":{it:"Firma di sfida ricevuta. Nessun XLM spostato.",fa:"امضای چالش دریافت شد. هیچ XLM جابه‌جا نشد.",sv:"Utmaningssignatur mottagen. Ingen XLM flyttades.",ckb:"واژۆی بەربەست وەرگیرا. هیچ XLM ئاڵوگۆڕ نەکرا.",kmr:"Îmzeya dijwariyê hate wergirtin. Tu XLM nehat guhestin.",ar:"تم استلام توقيع التحدي. لم يُنقل أي XLM.",de:"Herausforderungs-Signatur empfangen. Kein XLM bewegt.",fr:"Signature de défi reçue. Aucun XLM déplacé.",es:"Firma de desafío recibida. No se movió XLM."},
        "Freighter desktop needs the extension. On Android use WalletConnect with Freighter Mobile — then Verify signature (no XLM).":{it:"Freighter desktop richiede l’estensione. Su Android usa WalletConnect con Freighter Mobile — poi Verifica firma (niente XLM).",fa:"Freighter دسکتاپ به افزونه نیاز دارد. در اندروید WalletConnect با Freighter Mobile را استفاده کنید — سپس تأیید امضا (بدون XLM).",sv:"Freighter skrivbord behöver tillägget. På Android använd WalletConnect med Freighter Mobile — sedan Verifiera signatur (ingen XLM).",ckb:"Freighterی دێسکتۆپ پێویستی بە پێوەکراو هەیە. لە ئەندرۆید WalletConnect لەگەڵ Freighter Mobile بەکاربهێنە — پاشان دڵنیابوونەوە لە واژۆ (بێ XLM).",kmr:"Freighter desktop pêveka hewce dike. Li Android WalletConnect digel Freighter Mobile bi kar bîne — paşê Îmzeyê piştrast bike (bê XLM).",ar:"Freighter لسطح المكتب يحتاج الإضافة. على Android استخدم WalletConnect مع Freighter Mobile — ثم تحقق من التوقيع (بدون XLM).",de:"Freighter Desktop braucht die Erweiterung. Unter Android WalletConnect mit Freighter Mobile — dann Signatur prüfen (kein XLM).",fr:"Freighter bureau nécessite l’extension. Sur Android utilisez WalletConnect avec Freighter Mobile — puis Vérifier la signature (pas de XLM).",es:"Freighter de escritorio necesita la extensión. En Android use WalletConnect con Freighter Mobile — luego Verificar firma (sin XLM)."},
        "Waiting for a no-transfer challenge signature in your wallet...":{it:"In attesa di una firma di sfida senza trasferimento...",fa:"در انتظار امضای چالش بدون انتقال در کیف پول شما...",sv:"Väntar på utmaningssignatur utan överföring i din plånbok...",ckb:"چاوەڕێی واژۆی بەربەست بەبێ گواستنەوە لە جزدانەکەت...",kmr:"Li benda îmzeya dijwariyê bê veguhestin di cûzdana te de...",ar:"بانتظار توقيع تحدٍ بلا تحويل في محفظتك...",de:"Warte auf Herausforderungs-Signatur ohne Transfer in Ihrer Wallet...",fr:"En attente d’une signature de défi sans transfert dans votre portefeuille...",es:"Esperando firma de desafío sin transferencia en su billetera..."},
        "An identical payment already confirmed recently.":{it:"Un pagamento identico è già stato confermato di recente.",fa:"پرداختی یکسان اخیراً تأیید شده است.",sv:"En identisk betalning har redan bekräftats nyligen.",ckb:"پارەدانێکی هاوشێوە بەم دواییە دڵنیاکراوەتەوە.",kmr:"Dayînek wekhev vê dawiyê hate pejirandin.",ar:"تم تأكيد دفعة مطابقة مؤخرًا.",de:"Eine identische Zahlung wurde kürzlich bereits bestätigt.",fr:"Un paiement identique a déjà été confirmé récemment.",es:"Ya se confirmó un pago idéntico recientemente."},
        "Hash":{it:"Hash",fa:"هش",sv:"Hash",ckb:"هاش",kmr:"Hash",ar:"التجزئة",de:"Hash",fr:"Hash",es:"Hash"},
        "Detected by":{it:"Rilevato da",fa:"شناسایی‌شده توسط",sv:"Upptäckt av",ckb:"دۆزرایەوە لەلایەن",kmr:"Hat dîtin ji aliyê",ar:"اكتُشف بواسطة",de:"Erkannt durch",fr:"Détecté par",es:"Detectado por"},
        "Continue only if you intentionally want to send the same amount again.":{it:"Continua solo se vuoi intenzionalmente inviare di nuovo lo stesso importo.",fa:"فقط اگر عمداً می‌خواهید همان مبلغ را دوباره بفرستید ادامه دهید.",sv:"Fortsätt bara om du medvetet vill skicka samma belopp igen.",ckb:"تەنها ئەگەر بە مەبەست دەتەوێت هەمان بڕ دووبارە بنێریتەوە بەردەوام بە.",kmr:"Tenê heke bi mebest dixwazî heman hejmarê dîsa bişînî berdewam bike.",ar:"تابع فقط إذا كنت تريد عمدًا إرسال نفس المبلغ مرة أخرى.",de:"Nur fortfahren, wenn Sie absichtlich denselben Betrag erneut senden wollen.",fr:"Continuez seulement si vous voulez volontairement renvoyer le même montant.",es:"Continúe solo si desea enviar intencionalmente el mismo importe otra vez."},
        "Client-side checks cannot guarantee global exactly-once payments.":{it:"I controlli lato client non garantiscono pagamenti globali esattamente una volta.",fa:"بررسی‌های سمت کلاینت نمی‌توانند پرداخت دقیقاً یک‌بار در سطح جهانی را تضمین کنند.",sv:"Klientkontroller kan inte garantera globala exakt-en-gång-betalningar.",ckb:"پشکنینەکانی لایەنی کڕیار ناتوانن پارەدانی جیهانی بە تەواوی جارێک دڵنیا بکەنەوە.",kmr:"Kontrolên aliyê xerîdar nikarin dayînên gerdûnî yên bi rastî carekê garantî bikin.",ar:"فحوصات جانب العميل لا تضمن مدفوعات عالمية لمرة واحدة بالضبط.",de:"Clientseitige Prüfungen können keine globalen Exactly-once-Zahlungen garantieren.",fr:"Les contrôles côté client ne garantissent pas des paiements globaux exactement une fois.",es:"Las comprobaciones del cliente no garantizan pagos globales exactamente una vez."},
        "Duplicate send cancelled. Previous hash was kept.":{it:"Invio duplicato annullato. L’hash precedente è stato mantenuto.",fa:"ارسال تکراری لغو شد. هش قبلی نگه داشته شد.",sv:"Dubbelsändning avbruten. Föregående hash behölls.",ckb:"ناردنی دووبارە هەڵوەشایەوە. هاشی پێشوو هێڵدرایەوە.",kmr:"Şandina dubare betal bû. Hasha berê hate parastin.",ar:"أُلغي الإرسال المكرر. تم الاحتفاظ بالتجزئة السابقة.",de:"Doppeltes Senden abgebrochen. Vorheriger Hash beibehalten.",fr:"Envoi en double annulé. Le hash précédent a été conservé.",es:"Envío duplicado cancelado. Se conservó el hash anterior."},
        "MAINNET · real XLM":{it:"MAINNET · XLM reale",fa:"مین‌نت · XLM واقعی",sv:"MAINNET · riktig XLM",ckb:"MAINNET · XLMی ڕاستەقینە",kmr:"MAINNET · XLM a rastîn",ar:"MAINNET · XLM حقيقي",de:"MAINNET · echtes XLM",fr:"MAINNET · XLM réel",es:"MAINNET · XLM real"},
        "(none)":{it:"(nessuno)",fa:"(هیچ)",sv:"(ingen)",ckb:"(هیچ)",kmr:"(tune)",ar:"(لا شيء)",de:"(keine)",fr:"(aucun)",es:"(ninguno)"},
        "Fee":{it:"Commissione",fa:"کارمزد",sv:"Avgift",ckb:"کرێ",kmr:"Xerc",ar:"الرسوم",de:"Gebühr",fr:"Frais",es:"Comisión"},
        "Only continue if the Owner explicitly authorized this transfer.":{it:"Continua solo se il Proprietario ha autorizzato esplicitamente questo trasferimento.",fa:"فقط اگر مالک صریحاً این انتقال را مجاز کرده ادامه دهید.",sv:"Fortsätt bara om ägaren uttryckligen har godkänt denna överföring.",ckb:"تەنها ئەگەر خاوەن بەڕوونی ئەم گواستنەوەیەی ڕێگەپێدابێت بەردەوام بە.",kmr:"Tenê heke Xwedî bi eşkere ev veguhestin destûr daye berdewam bike.",ar:"تابع فقط إذا أذن المالك صراحة بهذا التحويل.",de:"Nur fortfahren, wenn der Eigentümer diese Übertragung ausdrücklich genehmigt hat.",fr:"Continuez seulement si le propriétaire a explicitement autorisé ce transfert.",es:"Continúe solo si el propietario autorizó explícitamente esta transferencia."},
        "Your wallet must still approve the signature. HAVKAR never holds your secret key.":{it:"Il wallet deve ancora approvare la firma. HAVKAR non detiene mai la tua chiave privata.",fa:"کیف پول شما باید همچنان امضا را تأیید کند. هاوکار هرگز کلید خصوصی شما را نگه نمی‌دارد.",sv:"Din plånbok måste fortfarande godkänna signaturen. HAVKAR håller aldrig din privata nyckel.",ckb:"جزدانەکەت هێشتا دەبێت واژۆ پەسەند بکات. HAVKAR هەرگیز کلیلی تایبەتی تۆ ناگرێت.",kmr:"Cûzdana te hîn jî divê îmzeyê pejirîne. HAVKAR qet mifteya te ya taybet nagire.",ar:"يجب أن توافق محفظتك على التوقيع. HAVKAR لا تحتفظ أبدًا بمفتاحك الخاص.",de:"Ihre Wallet muss die Signatur trotzdem freigeben. HAVKAR speichert niemals Ihren privaten Schlüssel.",fr:"Votre portefeuille doit encore approuver la signature. HAVKAR ne détient jamais votre clé privée.",es:"Su billetera aún debe aprobar la firma. HAVKAR nunca guarda su clave privada."},
        "Duplicate payment warning":{it:"Avviso pagamento duplicato",fa:"هشدار پرداخت تکراری",sv:"Varning för dubbel betalning",ckb:"ئاگاداری پارەدانی دووبارە",kmr:"Hişyariya dayîna dubare",ar:"تحذير دفعة مكررة",de:"Warnung vor doppelter Zahlung",fr:"Avertissement de paiement en double",es:"Advertencia de pago duplicado"},
        "Matching payment found earlier":{it:"Pagamento corrispondente trovato in precedenza",fa:"پرداخت هم‌سان قبلی پیدا شد",sv:"Matchande betalning hittades tidigare",ckb:"پارەدانی هاوشێوەی پێشوو دۆزرایەوە",kmr:"Dayîna wekhev a berê hate dîtin",ar:"عُثر على دفعة مطابقة سابقًا",de:"Frühere passende Zahlung gefunden",fr:"Paiement correspondant trouvé plus tôt",es:"Pago coincidente encontrado antes"},
        "An identical peer payment was found outside the 15-minute automatic guard.":{it:"Un pagamento peer identico è stato trovato fuori dalla protezione automatica di 15 minuti.",fa:"یک پرداخت همتای یکسان خارج از محافظ خودکار ۱۵ دقیقه‌ای پیدا شد.",sv:"En identisk peer-betalning hittades utanför det automatiska 15-minutersskyddet.",ckb:"پارەدانێکی هاوشێوەی هاوتا لە دەرەوەی پارێزەری ئۆتۆماتیکی ١٥ خولەکی دۆزرایەوە.",kmr:"Dayînek wekhev a peer li derveyî parastina otomatîk a 15-deqîqeyî hate dîtin.",ar:"عُثر على دفعة نظير مطابقة خارج الحماية التلقائية لمدة 15 دقيقة.",de:"Eine identische Peer-Zahlung wurde außerhalb des automatischen 15-Minuten-Schutzes gefunden.",fr:"Un paiement pair identique a été trouvé hors de la protection automatique de 15 minutes.",es:"Se encontró un pago peer idéntico fuera de la protección automática de 15 minutos."},
        "Confirm will ask again before opening your wallet.":{it:"Conferma chiederà di nuovo prima di aprire il wallet.",fa:"تأیید قبل از باز کردن کیف پول دوباره می‌پرسد.",sv:"Bekräfta frågar igen innan plånboken öppnas.",ckb:"دڵنیابوونەوە پێش کردنەوەی جزدان دووبارە دەپرسێت.",kmr:"Pesendkirin berî vekirina cûzdanê dîsa dipirse.",ar:"سيسأل التأكيد مرة أخرى قبل فتح محفظتك.",de:"Bestätigen fragt erneut, bevor die Wallet geöffnet wird.",fr:"Confirmer redemandera avant d’ouvrir votre portefeuille.",es:"Confirmar preguntará de nuevo antes de abrir su billetera."},
        "Nothing is signed or submitted until you confirm in your wallet.":{it:"Nulla viene firmato o inviato finché non confermi nel wallet.",fa:"تا وقتی در کیف پول تأیید نکنید چیزی امضا یا ارسال نمی‌شود.",sv:"Inget signeras eller skickas förrän du bekräftar i plånboken.",ckb:"تا ئەو کاتەی لە جزدان دڵنیانەبیتەوە هیچ شتێک واژۆ یان نانێردرێت.",kmr:"Heta ku di cûzdanê de pesend nekî tu tişt nayê îmzekirin an şandin.",ar:"لا يُوقَّع أو يُرسل شيء حتى تؤكد في محفظتك.",de:"Nichts wird signiert oder gesendet, bis Sie in Ihrer Wallet bestätigen.",fr:"Rien n’est signé ni envoyé tant que vous ne confirmez pas dans votre portefeuille.",es:"No se firma ni envía nada hasta que confirme en su billetera."},
        "min ago":{it:"min fa",fa:"دقیقه پیش",sv:"min sedan",ckb:"خولەک پێش ئێستا",kmr:"deqîqe berê",ar:"دقيقة مضت",de:"Min. zuvor",fr:"min plus tôt",es:"min atrás"},
        "Confirm to open your wallet for signature. Nothing is submitted until you approve.":{it:"Conferma per aprire il wallet e firmare. Nulla viene inviato finché non approvi.",fa:"برای باز کردن کیف پول و امضا تأیید کنید. تا وقتی تأیید نکنید چیزی ارسال نمی‌شود.",sv:"Bekräfta för att öppna plånboken för signering. Inget skickas förrän du godkänner.",ckb:"بۆ کردنەوەی جزدان بۆ واژۆ دڵنیابەوە. تا ئەو کاتەی پەسەند نەکەیت هیچ شتێک نانێردرێت.",kmr:"Ji bo vekirina cûzdanê bo îmze pesend bike. Heta pejirandinê tu tişt nayê şandin.",ar:"أكد لفتح محفظتك للتوقيع. لا يُرسل شيء حتى توافق.",de:"Bestätigen, um die Wallet zum Signieren zu öffnen. Nichts wird gesendet, bis Sie freigeben.",fr:"Confirmer pour ouvrir le portefeuille et signer. Rien n’est envoyé tant que vous n’approuvez pas.",es:"Confirmar para abrir la billetera y firmar. No se envía nada hasta que apruebe."},
        "Only in your wallet · HAVKAR never receives a secret key":{it:"Solo nel tuo wallet · HAVKAR non riceve mai una chiave privata",fa:"فقط در کیف پول شما · هاوکار هرگز کلید خصوصی دریافت نمی‌کند",sv:"Bara i din plånbok · HAVKAR tar aldrig emot en privat nyckel",ckb:"تەنها لە جزدانەکەت · HAVKAR هەرگیز کلیلی تایبەت وەرناگرێت",kmr:"Tenê di cûzdana te de · HAVKAR qet mifteya taybet wernegire",ar:"فقط في محفظتك · HAVKAR لا يستلم أبدًا مفتاحًا خاصًا",de:"Nur in Ihrer Wallet · HAVKAR erhält niemals einen privaten Schlüssel",fr:"Uniquement dans votre portefeuille · HAVKAR ne reçoit jamais de clé privée",es:"Solo en su billetera · HAVKAR nunca recibe una clave privada"}
      };
      var api2 = root.HAVKAR_UI_I18N21;
      if(!api2 || !api2.pack) return;
      var orig2 = api2.pack.bind(api2);
      api2.pack = function(lang){
        var base = orig2(lang) || {};
        var code = String(lang||'en');
        Object.keys(walletExtra).forEach(function(en){
          if(walletExtra[en][code]) base[en] = walletExtra[en][code];
        });
        return base;
      };
    } catch(_e){}
  })();


  /* Home 12-tile + Settings hub phrases (Owner mandate 2026-11-26). Offline glossaries only. */
  (function(){
    try {
      var homeSettingsExtra = {
        "Signed in": {
          en:"Signed in", it:"Accesso effettuato", de:"Angemeldet", fr:"Connecté", es:"Sesión iniciada",
          pt:"Sessão iniciada", nl:"Ingelogd", sv:"Inloggad", pl:"Zalogowano", id:"Sudah masuk",
          zh:"已登录", ja:"ログイン中", ko:"로그인됨", hi:"साइन इन है", ru:"Вы вошли",
          ckb:"چوونەژوورەوە کراوە", kmr:"Hati têketin", tr:"Oturum açıldı", ar:"تم تسجيل الدخول",
          fa:"وارد شده‌اید", ur:"سائن ان ہے"
        },
        "Profile & Settings": {
          en:"Profile & Settings", it:"Profilo e impostazioni", de:"Profil & Einstellungen", fr:"Profil et paramètres",
          es:"Perfil y ajustes", pt:"Perfil e definições", nl:"Profiel en instellingen", sv:"Profil och inställningar",
          pl:"Profil i ustawienia", id:"Profil & Pengaturan", zh:"个人资料与设置", ja:"プロフィールと設定",
          ko:"프로필 및 설정", hi:"प्रोफ़ाइल और सेटिंग्स", ru:"Профиль и настройки",
          ckb:"پرۆفایل و ڕێکخستنەکان", kmr:"Profîl û mîheng", tr:"Profil ve ayarlar",
          ar:"الملف والإعدادات", fa:"پروفایل و تنظیمات", ur:"پروفائل اور سیٹنگز"
        },
        "Language, support, about, account, and privacy": {
          en:"Language, support, about, account, and privacy",
          it:"Lingua, supporto, informazioni, account e privacy",
          de:"Sprache, Support, Über uns, Konto und Datenschutz",
          fr:"Langue, assistance, à propos, compte et confidentialité",
          es:"Idioma, soporte, acerca de, cuenta y privacidad",
          pt:"Idioma, suporte, sobre, conta e privacidade",
          nl:"Taal, ondersteuning, over, account en privacy",
          sv:"Språk, support, om, konto och integritet",
          pl:"Język, wsparcie, o nas, konto i prywatność",
          id:"Bahasa, dukungan, tentang, akun, dan privasi",
          zh:"语言、支持、关于、账户与隐私",
          ja:"言語・サポート・概要・アカウント・プライバシー",
          ko:"언어, 지원, 소개, 계정 및 개인정보",
          hi:"भाषा, सहायता, परिचय, खाता और गोपनीयता",
          ru:"Язык, поддержка, о сервисе, аккаунт и конфиденциальность",
          ckb:"زمان، پشتگیری، دەربارە، هەژمار و تایبەتمەندی",
          kmr:"Ziman, piştgirî, der barê, hesab û nepenîtî",
          tr:"Dil, destek, hakkında, hesap ve gizlilik",
          ar:"اللغة والدعم وحول والحساب والخصوصية",
          fa:"زبان، پشتیبانی، درباره، حساب و حریم خصوصی",
          ur:"زبان، سپورٹ، تعارف، اکاؤنٹ اور رازداری"
        },
        "Messenger": {
          en:"Messages", it:"Messaggi", de:"Nachrichten", fr:"Messages", es:"Mensajes",
          pt:"Mensagens", nl:"Berichten", sv:"Meddelanden", pl:"Wiadomości", id:"Pesan",
          zh:"消息", ja:"メッセージ", ko:"메시지", hi:"संदेश", ru:"Сообщения",
          ckb:"پەیامەکان", kmr:"Peyam", tr:"Mesajlar", ar:"الرسائل", fa:"پیام‌ها", ur:"پیغامات"
        },
        "Messages": {
          en:"Messages", it:"Messaggi", de:"Nachrichten", fr:"Messages", es:"Mensajes",
          pt:"Mensagens", nl:"Berichten", sv:"Meddelanden", pl:"Wiadomości", id:"Pesan",
          zh:"消息", ja:"メッセージ", ko:"메시지", hi:"संदेश", ru:"Сообщения",
          ckb:"پەیامەکان", kmr:"Peyam", tr:"Mesajlar", ar:"الرسائل", fa:"پیام‌ها", ur:"پیغامات"
        },
        "Language & smart translation": {
          en:"Language & smart translation", it:"Lingua e traduzione smart", de:"Sprache & smarte Übersetzung",
          fr:"Langue et traduction intelligente", es:"Idioma y traducción inteligente",
          pt:"Idioma e tradução inteligente", nl:"Taal en slimme vertaling", sv:"Språk och smart översättning",
          pl:"Język i inteligentne tłumaczenie", id:"Bahasa & terjemahan cerdas", zh:"语言与智能翻译",
          ja:"言語とスマート翻訳", ko:"언어 및 스마트 번역", hi:"भाषा और स्मार्ट अनुवाद",
          ru:"Язык и умный перевод", ckb:"زمان و وەرگێڕانی زیرک", kmr:"Ziman û wergera jîr",
          tr:"Dil ve akıllı çeviri", ar:"اللغة والترجمة الذكية", fa:"زبان و ترجمه هوشمند", ur:"زبان اور اسمارٹ ترجمہ"
        },
        "Support center": {
          en:"Support center", it:"Centro assistenza", de:"Support-Center", fr:"Centre d'assistance",
          es:"Centro de soporte", pt:"Centro de suporte", nl:"Ondersteuningscentrum", sv:"Supportcenter",
          pl:"Centrum pomocy", id:"Pusat dukungan", zh:"支持中心", ja:"サポートセンター",
          ko:"지원 센터", hi:"सहायता केंद्र", ru:"Центр поддержки", ckb:"ناوەندی پشتگیری",
          kmr:"Navenda piştgiriyê", tr:"Destek merkezi", ar:"مركز الدعم", fa:"مرکز پشتیبانی", ur:"سپورٹ سینٹر"
        },
        "About HAVKAR": {
          en:"About HAVKAR", it:"Informazioni su HAVKAR", de:"Über HAVKAR", fr:"À propos de HAVKAR",
          es:"Acerca de HAVKAR", pt:"Sobre a HAVKAR", nl:"Over HAVKAR", sv:"Om HAVKAR",
          pl:"O HAVKAR", id:"Tentang HAVKAR", zh:"关于 HAVKAR", ja:"HAVKARについて",
          ko:"HAVKAR 소개", hi:"HAVKAR के बारे में", ru:"О HAVKAR", ckb:"دەربارەی HAVKAR",
          kmr:"Der barê HAVKAR", tr:"HAVKAR hakkında", ar:"حول HAVKAR", fa:"درباره هاوکار", ur:"HAVKAR کے بارے میں"
        },
        "Log Out": {
          en:"Log Out", it:"Esci", de:"Abmelden", fr:"Déconnexion", es:"Cerrar sesión",
          pt:"Terminar sessão", nl:"Uitloggen", sv:"Logga ut", pl:"Wyloguj", id:"Keluar",
          zh:"退出登录", ja:"ログアウト", ko:"로그아웃", hi:"लॉग आउट", ru:"Выйти",
          ckb:"دەرچوون", kmr:"Derkeve", tr:"Çıkış yap", ar:"تسجيل الخروج", fa:"خروج از حساب", ur:"لاگ آؤٹ"
        },

        "Personal information": {
          en:"Personal information", it:"Informazioni personali", de:"Persönliche Daten", fr:"Informations personnelles",
          es:"Información personal", pt:"Informações pessoais", nl:"Persoonlijke gegevens", sv:"Personuppgifter",
          pl:"Dane osobowe", id:"Informasi pribadi", zh:"个人信息", ja:"個人情報", ko:"개인 정보",
          hi:"व्यक्तिगत जानकारी", ru:"Личные данные", ckb:"زانیاری کەسی", kmr:"Agahiyên kesane",
          tr:"Kişisel bilgiler", ar:"المعلومات الشخصية", fa:"اطلاعات شخصی", ur:"ذاتی معلومات"
        },
        "Preferences": {
          en:"Preferences", it:"Preferenze", de:"Einstellungen", fr:"Préférences", es:"Preferencias",
          pt:"Preferências", nl:"Voorkeuren", sv:"Inställningar", pl:"Preferencje", id:"Preferensi",
          zh:"偏好设置", ja:"設定", ko:"환경설정", hi:"वरीयताएँ", ru:"Настройки",
          ckb:"هەڵبژاردەکان", kmr:"Vebijêrk", tr:"Tercihler", ar:"التفضيلات", fa:"ترجیحات", ur:"ترجیحات"
        },
        "My wallet": {
          en:"My wallet", it:"Il mio portafoglio", de:"Mein Wallet", fr:"Mon portefeuille", es:"Mi billetera",
          pt:"A minha carteira", nl:"Mijn wallet", sv:"Min plånbok", pl:"Mój portfel", id:"Dompet saya",
          zh:"我的钱包", ja:"マイウォレット", ko:"내 지갑", hi:"मेरा वॉलेट", ru:"Мой кошелёк",
          ckb:"جزدانەکەم", kmr:"Cüzdanê min", tr:"Cüzdanım", ar:"محفظتي", fa:"کیف پول من", ur:"میرا والیٹ"
        },
        "Transaction history": {
          en:"Transaction history", it:"Cronologia transazioni", de:"Transaktionsverlauf", fr:"Historique des transactions",
          es:"Historial de transacciones", pt:"Histórico de transações", nl:"Transactiegeschiedenis", sv:"Transaktionshistorik",
          pl:"Historia transakcji", id:"Riwayat transaksi", zh:"交易记录", ja:"取引履歴", ko:"거래 내역",
          hi:"लेन-देन इतिहास", ru:"История операций", ckb:"مێژووی مامەڵەکان", kmr:"Dîroka danûstandinan",
          tr:"İşlem geçmişi", ar:"سجل المعاملات", fa:"تاریخچه تراکنش‌ها", ur:"لین دین کی تاریخ"
        },
        "Security & privacy": {
          en:"Security & privacy", it:"Sicurezza e privacy", de:"Sicherheit & Datenschutz", fr:"Sécurité et confidentialité",
          es:"Seguridad y privacidad", pt:"Segurança e privacidade", nl:"Beveiliging en privacy", sv:"Säkerhet och integritet",
          pl:"Bezpieczeństwo i prywatność", id:"Keamanan & privasi", zh:"安全与隐私", ja:"セキュリティとプライバシー",
          ko:"보안 및 개인정보", hi:"सुरक्षा और गोपनीयता", ru:"Безопасность и конфиденциальность",
          ckb:"ئاسایش و تایبەتمەندی", kmr:"Ewlehî û nepenîtî", tr:"Güvenlik ve gizlilik",
          ar:"الأمان والخصوصية", fa:"امنیت و حریم خصوصی", ur:"سیکیورٹی اور رازداری"
        },
        "Search messages": {
          en:"Search messages",
          it:"Cerca messaggi",
          de:"Nachrichten suchen",
          fr:"Rechercher des messages",
          es:"Buscar mensajes",
          pt:"Pesquisar mensagens",
          nl:"Berichten zoeken",
          sv:"Sök meddelanden",
          pl:"Szukaj wiadomości",
          id:"Cari pesan",
          zh:"搜索消息",
          ja:"メッセージを検索",
          ko:"메시지 검색",
          hi:"संदेश खोजें",
          ru:"Поиск сообщений",
          ckb:"گەڕان بۆ نامەکان",
          kmr:"Peyaman bigere",
          tr:"Mesajlarda ara",
          ar:"البحث في الرسائل",
          fa:"جستجوی پیام‌ها",
          ur:"پیغامات تلاش کریں"
        },
        "No settings match your search": {
          en:"No settings match your search",
          it:"Nessuna impostazione corrisponde alla ricerca",
          de:"Keine Einstellungen passen zu Ihrer Suche",
          fr:"Aucun paramètre ne correspond à votre recherche",
          es:"Ningún ajuste coincide con tu búsqueda",
          pt:"Nenhuma definição corresponde à pesquisa",
          nl:"Geen instellingen komen overeen met je zoekopdracht",
          sv:"Inga inställningar matchar din sökning",
          pl:"Brak ustawień pasujących do wyszukiwania",
          id:"Tidak ada pengaturan yang cocok dengan pencarian",
          zh:"没有匹配的设置",
          ja:"検索に一致する設定がありません",
          ko:"검색과 일치하는 설정이 없습니다",
          hi:"आपकी खोज से कोई सेटिंग मेल नहीं खाती",
          ru:"Нет настроек по вашему запросу",
          ckb:"هیچ ڕێکخستنێک لەگەڵ گەڕانەکەت ناگونجێت",
          kmr:"Tu mîhengên li gor lêgerîna te nînin",
          tr:"Aramanızla eşleşen ayar yok",
          ar:"لا توجد إعدادات مطابقة لبحثك",
          fa:"هیچ تنظیماتی با جستجوی شما مطابقت ندارد",
          ur:"آپ کی تلاش سے کوئی سیٹنگ مماثل نہیں"
        },
        "Appearance, location, notifications, and privacy": {
          en:"Appearance, location, notifications, and privacy",
          it:"Tema scuro, posizione, notifiche e privacy",
          de:"Dunkelmodus, Standort, Benachrichtigungen und Datenschutz",
          fr:"Mode sombre, localisation, notifications et confidentialité",
          es:"Modo oscuro, ubicación, notificaciones y privacidad",
          pt:"Modo escuro, localização, notificações e privacidade",
          nl:"Donkere modus, locatie, meldingen en privacy",
          sv:"Mörkt läge, plats, aviseringar och integritet",
          pl:"Tryb ciemny, lokalizacja, powiadomienia i prywatność",
          id:"Mode gelap, lokasi, notifikasi, dan privasi",
          zh:"深色模式、位置、通知与隐私",
          ja:"ダークモード、位置情報、通知、プライバシー",
          ko:"다크 모드, 위치, 알림 및 개인정보",
          hi:"डार्क मोड, स्थान, सूचनाएँ और गोपनीयता",
          ru:"Тёмная тема, геолокация, уведомления и конфиденциальность",
          ckb:"دۆخی تاریک، شوێن، ئاگاداری و تایبەتمەندی",
          kmr:"Moda tarî, cîh, agahdarî û nepenîtî",
          tr:"Karanlık mod, konum, bildirimler ve gizlilik",
          ar:"الوضع الداكن والموقع والإشعارات والخصوصية",
          fa:"حالت تاریک، موقعیت، اعلان‌ها و حریم خصوصی",
          ur:"ڈارک موڈ، مقام، اطلاعات اور رازداری"
        },
        "Choose a language before signing up": {
          en:"Choose a language before signing up",
          it:"Scegli una lingua prima di registrarti",
          de:"Wählen Sie vor der Registrierung eine Sprache",
          fr:"Choisissez une langue avant de vous inscrire",
          es:"Elige un idioma antes de registrarte",
          pt:"Escolha um idioma antes de se registar",
          nl:"Kies een taal voordat u zich aanmeldt",
          sv:"Välj ett språk innan du registrerar dig",
          pl:"Wybierz język przed rejestracją",
          id:"Pilih bahasa sebelum mendaftar",
          zh:"注册前请先选择语言",
          ja:"登録前に言語を選んでください",
          ko:"가입 전에 언어를 선택하세요",
          hi:"साइन अप से पहले भाषा चुनें",
          ru:"Выберите язык перед регистрацией",
          ckb:"پێش تۆمارکردن زمان هەڵبژێرە",
          kmr:"Berî tomarkirinê zimanekî hilbijêre",
          tr:"Kayıt olmadan önce bir dil seçin",
          ar:"اختر لغة قبل التسجيل",
          fa:"قبل از ثبت‌نام یک زبان انتخاب کنید",
          ur:"سائن اپ سے پہلے زبان منتخب کریں"
        }
      };
      var api = root.HAVKAR_UI_I18N21;
      if(!api || !api.pack) return;
      var orig = api.pack.bind(api);
      api.pack = function(lang){
        var base = orig(lang) || {};
        var code = String(lang||'en');
        Object.keys(homeSettingsExtra).forEach(function(en){
          if(homeSettingsExtra[en][code]) base[en] = homeSettingsExtra[en][code];
        });
        return base;
      };
    } catch(_e){}
  })();


  /* Wallet thin-language equalization (pt/nl/pl/id/zh/ja/ko/hi/ru/tr/ur) — Owner 21-lang mandate */
  (function(){
    try {
      var walletThinFill = {"HAVKAR Wallet":{"pt":"Carteira HAVKAR","nl":"HAVKAR-portemonnee","pl":"Portfel HAVKAR","id":"Dompet HAVKAR","zh":"HAVKAR 钱包","ja":"HAVKARウォレット","ko":"HAVKAR 지갑","hi":"HAVKAR वॉलेट","ru":"Кошелёк HAVKAR","tr":"HAVKAR Cüzdanı","ur":"HAVKAR والیٹ"},"Overview":{"pt":"Visão geral","nl":"Overzicht","pl":"Przegląd","id":"Ringkasan","zh":"概览","ja":"概要","ko":"개요","hi":"अवलोकन","ru":"Обзор","tr":"Genel bakış","ur":"جائزہ"},"Actions":{"pt":"Ações","nl":"Acties","pl":"Akcje","id":"Tindakan","zh":"操作","ja":"操作","ko":"작업","hi":"कार्रवाइयाँ","ru":"Действия","tr":"İşlemler","ur":"اقدامات"},"Finance hub":{"pt":"Centro financeiro","nl":"Financieel hub","pl":"Centrum finansowe","id":"Pusat keuangan","zh":"财务中心","ja":"ファイナンスハブ","ko":"금융 허브","hi":"वित्त हब","ru":"Финансовый центр","tr":"Finans merkezi","ur":"فنانس ہب"},"Markets":{"pt":"Mercados","nl":"Markten","pl":"Rynki","id":"Pasar","zh":"市场","ja":"市場","ko":"시장","hi":"बाज़ार","ru":"Рынки","tr":"Piyasalar","ur":"مارکیٹس"},"Security":{"pt":"Segurança","nl":"Beveiliging","pl":"Bezpieczeństwo","id":"Keamanan","zh":"安全","ja":"セキュリティ","ko":"보안","hi":"सुरक्षा","ru":"Безопасность","tr":"Güvenlik","ur":"سیکیورٹی"},"Stellar · non-custodial":{"pt":"Stellar · não custodial","nl":"Stellar · non-custodial","pl":"Stellar · niepowierniczy","id":"Stellar · non-custodial","zh":"Stellar · 非托管","ja":"Stellar · ノンカストディアル","ko":"Stellar · 비수탁","hi":"Stellar · नॉन-कस्टोडियल","ru":"Stellar · без хранения ключей","tr":"Stellar · saklamasız","ur":"Stellar · نان کسٹوڈیل"},"Review payment (no send yet)":{"pt":"Rever pagamento (ainda sem envio)","nl":"Betaling controleren (nog niet verzenden)","pl":"Sprawdź płatność (jeszcze bez wysyłki)","id":"Tinjau pembayaran (belum kirim)","zh":"核对付款（尚未发送）","ja":"支払いを確認（まだ送信しません）","ko":"결제 검토(아직 전송 안 함)","hi":"भुगतान समीक्षा (अभी भेजें नहीं)","ru":"Проверить платёж (пока без отправки)","tr":"Ödemeyi incele (henüz gönderme)","ur":"ادائیگی کا جائزہ (ابھی نہ بھیجیں)"},"Confirm · sign in your wallet":{"pt":"Confirmar · assinar na carteira","nl":"Bevestigen · onderteken in je wallet","pl":"Potwierdź · podpisz w portfelu","id":"Konfirmasi · tanda tangani di dompet","zh":"确认 · 在钱包中签名","ja":"確認 · ウォレットで署名","ko":"확인 · 지갑에서 서명","hi":"पुष्टि · अपने वॉलेट में साइन करें","ru":"Подтвердить · подписать в кошельке","tr":"Onayla · cüzdanında imzala","ur":"تصدیق · اپنے والیٹ میں دستخط کریں"},"HAVKAR finance hub":{"pt":"Centro financeiro HAVKAR","nl":"HAVKAR financieel hub","pl":"Centrum finansowe HAVKAR","id":"Pusat keuangan HAVKAR","zh":"HAVKAR 财务中心","ja":"HAVKARファイナンスハブ","ko":"HAVKAR 금융 허브","hi":"HAVKAR वित्त हब","ru":"Финансовый центр HAVKAR","tr":"HAVKAR finans merkezi","ur":"HAVKAR فنانس ہب"},"Payment center":{"pt":"Centro de pagamentos","nl":"Betaalcentrum","pl":"Centrum płatności","id":"Pusat pembayaran","zh":"支付中心","ja":"支払いセンター","ko":"결제 센터","hi":"भुगतान केंद्र","ru":"Платёжный центр","tr":"Ödeme merkezi","ur":"ادائیگی مرکز"},"Internal accounting ledger (not spendable cash)":{"pt":"Razão contabilística interna (não gastável)","nl":"Intern boekhoudgrootboek (niet besteedbaar)","pl":"Wewnętrzna księga rachunkowa (nie do wydania)","id":"Buku besar akuntansi internal (tidak dapat dibelanjakan)","zh":"内部会计账本（不可支出）","ja":"内部会計台帳（支出不可）","ko":"내부 회계 원장(지출 불가)","hi":"आंतरिक लेखांकन लेजर (खर्च योग्य नहीं)","ru":"Внутренний учётный журнал (нерасходуемые средства)","tr":"Dahili muhasebe defteri (harcanamaz)","ur":"اندرونی اکاؤنٹنگ لیجر (خرچ کے قابل نہیں)"},"Display currency & market prices":{"pt":"Moeda de exibição e preços de mercado","nl":"Weergavevaluta en marktprijzen","pl":"Waluta wyświetlania i ceny rynkowe","id":"Mata uang tampilan & harga pasar","zh":"显示货币与市场价格","ja":"表示通貨と市場価格","ko":"표시 통화 및 시장 가격","hi":"प्रदर्शन मुद्रा और बाज़ार कीमतें","ru":"Валюта отображения и рыночные цены","tr":"Görüntüleme para birimi ve piyasa fiyatları","ur":"ڈسپلے کرنسی اور مارکیٹ قیمتیں"},"Security & legal boundaries":{"pt":"Limites de segurança e legais","nl":"Beveiligings- en juridische grenzen","pl":"Granice bezpieczeństwa i prawa","id":"Batas keamanan & hukum","zh":"安全与法律边界","ja":"セキュリティと法的境界","ko":"보안 및 법적 경계","hi":"सुरक्षा और कानूनी सीमाएँ","ru":"Границы безопасности и права","tr":"Güvenlik ve yasal sınırlar","ur":"سیکیورٹی اور قانونی حدود"},"Mainnet (real XLM)":{"pt":"Mainnet (XLM real)","nl":"Mainnet (echte XLM)","pl":"Mainnet (prawdziwy XLM)","id":"Mainnet (XLM nyata)","zh":"主网（真实 XLM）","ja":"メインネット（実XLM）","ko":"메인넷(실제 XLM)","hi":"मेननेट (वास्तविक XLM)","ru":"Mainnet (реальный XLM)","tr":"Mainnet (gerçek XLM)","ur":"مین نیٹ (اصلی XLM)"},"Testnet (test XLM only)":{"pt":"Testnet (apenas XLM de teste)","nl":"Testnet (alleen test-XLM)","pl":"Testnet (tylko testowy XLM)","id":"Testnet (hanya XLM uji)","zh":"测试网（仅测试 XLM）","ja":"テストネット（テストXLMのみ）","ko":"테스트넷(테스트 XLM만)","hi":"टेस्टनेट (केवल परीक्षण XLM)","ru":"Testnet (только тестовый XLM)","tr":"Testnet (yalnızca test XLM)","ur":"ٹیسٹ نیٹ (صرف ٹیسٹ XLM)"},"Connect":{"pt":"Ligar","nl":"Verbinden","pl":"Połącz","id":"Hubungkan","zh":"连接","ja":"接続","ko":"연결","hi":"कनेक्ट","ru":"Подключить","tr":"Bağlan","ur":"جڑیں"},"Receive XLM":{"pt":"Receber XLM","nl":"XLM ontvangen","pl":"Odbierz XLM","id":"Terima XLM","zh":"接收 XLM","ja":"XLMを受け取る","ko":"XLM 받기","hi":"XLM प्राप्त करें","ru":"Получить XLM","tr":"XLM al","ur":"XLM وصول کریں"},"Prepare send":{"pt":"Preparar envio","nl":"Verzenden voorbereiden","pl":"Przygotuj wysyłkę","id":"Siapkan pengiriman","zh":"准备发送","ja":"送信を準備","ko":"전송 준비","hi":"भेजना तैयार करें","ru":"Подготовить отправку","tr":"Gönderimi hazırla","ur":"بھیجنا تیار کریں"},"XLM history":{"pt":"Histórico XLM","nl":"XLM-geschiedenis","pl":"Historia XLM","id":"Riwayat XLM","zh":"XLM 历史","ja":"XLM履歴","ko":"XLM 기록","hi":"XLM इतिहास","ru":"История XLM","tr":"XLM geçmişi","ur":"XLM تاریخچہ"},"Receipts":{"pt":"Recibos","nl":"Bonnen","pl":"Potwierdzenia","id":"Tanda terima","zh":"收据","ja":"領収書","ko":"영수증","hi":"रसीदें","ru":"Чеки","tr":"Makbuzlar","ur":"رسیدیں"},"Payments":{"pt":"Pagamentos","nl":"Betalingen","pl":"Płatności","id":"Pembayaran","zh":"付款","ja":"支払い","ko":"결제","hi":"भुगतान","ru":"Платежи","tr":"Ödemeler","ur":"ادائیگیاں"},"Payment receipt":{"pt":"Recibo de pagamento","nl":"Betaalbewijs","pl":"Potwierdzenie płatności","id":"Tanda terima pembayaran","zh":"付款收据","ja":"支払い領収書","ko":"결제 영수증","hi":"भुगतान रसीद","ru":"Платёжная квитанция","tr":"Ödeme makbuzu","ur":"ادائیگی کی رسید"},"Transaction ID":{"pt":"ID da transação","nl":"Transactie-ID","pl":"ID transakcji","id":"ID transaksi","zh":"交易 ID","ja":"トランザクションID","ko":"거래 ID","hi":"लेन-देन ID","ru":"ID транзакции","tr":"İşlem kimliği","ur":"لین دین کی شناخت"},"Network":{"pt":"Rede","nl":"Netwerk","pl":"Sieć","id":"Jaringan","zh":"网络","ja":"ネットワーク","ko":"네트워크","hi":"नेटवर्क","ru":"Сеть","tr":"Ağ","ur":"نیٹ ورک"},"Network fee":{"pt":"Taxa de rede","nl":"Netwerkkosten","pl":"Opłata sieciowa","id":"Biaya jaringan","zh":"网络手续费","ja":"ネットワーク手数料","ko":"네트워크 수수료","hi":"नेटवर्क शुल्क","ru":"Сетевая комиссия","tr":"Ağ ücreti","ur":"نیٹ ورک فیس"},"Destination":{"pt":"Destino","nl":"Bestemming","pl":"Cel","id":"Tujuan","zh":"目标地址","ja":"宛先","ko":"수신처","hi":"गंतव्य","ru":"Получатель","tr":"Hedef","ur":"منزل"},"Amount":{"pt":"Montante","nl":"Bedrag","pl":"Kwota","id":"Jumlah","zh":"金额","ja":"金額","ko":"금액","hi":"राशि","ru":"Сумма","tr":"Tutar","ur":"رقم"},"Memo":{"pt":"Memo","nl":"Memo","pl":"Memo","id":"Memo","zh":"备注","ja":"メモ","ko":"메모","hi":"मेमो","ru":"Мемо","tr":"Memo","ur":"میمو"},"Type":{"pt":"Tipo","nl":"Type","pl":"Typ","id":"Jenis","zh":"类型","ja":"種類","ko":"유형","hi":"प्रकार","ru":"Тип","tr":"Tür","ur":"قسم"},"Next":{"pt":"Seguinte","nl":"Volgende","pl":"Dalej","id":"Berikutnya","zh":"下一步","ja":"次へ","ko":"다음","hi":"आगे","ru":"Далее","tr":"İleri","ur":"اگلا"},"Explorer":{"pt":"Explorador","nl":"Verkenner","pl":"Eksplorator","id":"Penjelajah","zh":"浏览器","ja":"エクスプローラー","ko":"탐색기","hi":"एक्सप्लोरर","ru":"Обозреватель","tr":"Gezgin","ur":"ایکسپلورر"},"Review before signing":{"pt":"Rever antes de assinar","nl":"Controleren vóór ondertekenen","pl":"Sprawdź przed podpisaniem","id":"Tinjau sebelum menandatangani","zh":"签名前核对","ja":"署名前に確認","ko":"서명 전 검토","hi":"साइन करने से पहले समीक्षा करें","ru":"Проверить перед подписью","tr":"İmzalamadan önce incele","ur":"دستخط سے پہلے جائزہ لیں"},"Confirm to open your wallet for signature":{"pt":"Confirme para abrir a carteira e assinar","nl":"Bevestig om je wallet te openen voor ondertekening","pl":"Potwierdź, aby otworzyć portfel do podpisu","id":"Konfirmasi untuk membuka dompet agar menandatangani","zh":"确认以打开钱包进行签名","ja":"確認してウォレットを開き署名","ko":"서명하려면 지갑 열기를 확인","hi":"हस्ताक्षर के लिए वॉलेट खोलने की पुष्टि करें","ru":"Подтвердите, чтобы открыть кошелёк для подписи","tr":"İmza için cüzdanı açmayı onayla","ur":"دستخط کے لیے والیٹ کھولنے کی تصدیق کریں"},"not HAVKAR revenue":{"pt":"não é receita HAVKAR","nl":"geen HAVKAR-inkomsten","pl":"to nie przychód HAVKAR","id":"bukan pendapatan HAVKAR","zh":"不是 HAVKAR 收入","ja":"HAVKARの収益ではありません","ko":"HAVKAR 수익이 아님","hi":"HAVKAR राजस्व नहीं","ru":"не доход HAVKAR","tr":"HAVKAR geliri değil","ur":"HAVKAR آمدنی نہیں"},"Cancel review":{"pt":"Cancelar revisão","nl":"Controle annuleren","pl":"Anuluj przegląd","id":"Batalkan tinjauan","zh":"取消核对","ja":"確認をキャンセル","ko":"검토 취소","hi":"समीक्षा रद्द करें","ru":"Отменить проверку","tr":"İncelemeyi iptal et","ur":"جائزہ منسوخ کریں"},"Review cancelled. Nothing was signed or submitted.":{"pt":"Revisão cancelada. Nada foi assinado ou enviado.","nl":"Controle geannuleerd. Niets ondertekend of verzonden.","pl":"Przegląd anulowany. Nic nie podpisano ani nie wysłano.","id":"Tinjauan dibatalkan. Tidak ada yang ditandatangani atau dikirim.","zh":"已取消核对。未签名也未提交。","ja":"確認をキャンセルしました。署名も送信もされていません。","ko":"검토가 취소되었습니다. 서명되거나 제출된 내용이 없습니다.","hi":"समीक्षा रद्द। कुछ भी साइन या सबमिट नहीं हुआ।","ru":"Проверка отменена. Ничего не подписано и не отправлено.","tr":"İnceleme iptal edildi. Hiçbir şey imzalanmadı veya gönderilmedi.","ur":"جائزہ منسوخ۔ کچھ دستخط یا جمع نہیں ہوا۔"},"Confirmed on":{"pt":"Confirmado em","nl":"Bevestigd op","pl":"Potwierdzono w","id":"Dikonfirmasi pada","zh":"已确认于","ja":"確認済み：","ko":"확인됨:","hi":"पर पुष्टि","ru":"Подтверждено в","tr":"Onaylandı:","ur":"پر تصدیق شدہ"},"Transaction":{"pt":"Transação","nl":"Transactie","pl":"Transakcja","id":"Transaksi","zh":"交易","ja":"トランザクション","ko":"거래","hi":"लेन-देन","ru":"Транзакция","tr":"İşlem","ur":"لین دین"},"Confirm · sign on":{"pt":"Confirmar · assinar em","nl":"Bevestigen · onderteken op","pl":"Potwierdź · podpisz w","id":"Konfirmasi · tanda tangani di","zh":"确认 · 签名于","ja":"確認 · 署名先","ko":"확인 · 서명:","hi":"पुष्टि · साइन ऑन","ru":"Подтвердить · подписать в","tr":"Onayla · şurada imzala","ur":"تصدیق · پر دستخط"},"Mainnet payments are protected":{"pt":"Pagamentos Mainnet estão protegidos","nl":"Mainnet-betalingen zijn beschermd","pl":"Płatności Mainnet są chronione","id":"Pembayaran Mainnet dilindungi","zh":"主网付款受保护","ja":"メインネット支払いは保護されています","ko":"메인넷 결제는 보호됩니다","hi":"मेननेट भुगतान सुरक्षित हैं","ru":"Платежи Mainnet защищены","tr":"Mainnet ödemeleri korunur","ur":"مین نیٹ ادائیگیاں محفوظ ہیں"},"Mainnet sends real XLM. Only continue if the Owner explicitly authorized this transfer. Your wallet must still approve the signature.":{"pt":"A Mainnet envia XLM real. Continue apenas se o Proprietário autorizou explicitamente. A carteira ainda deve aprovar a assinatura.","nl":"Mainnet stuurt echte XLM. Ga alleen door als de Eigenaar dit expliciet heeft goedgekeurd. Je wallet moet de handtekening nog goedkeuren.","pl":"Mainnet wysyła prawdziwy XLM. Kontynuuj tylko, jeśli Właściciel wyraźnie zatwierdził. Portfel musi nadal zatwierdzić podpis.","id":"Mainnet mengirim XLM nyata. Lanjutkan hanya jika Pemilik secara eksplisit mengizinkan. Dompet Anda masih harus menyetujui tanda tangan.","zh":"主网发送真实 XLM。仅在所有者明确授权时继续。您的钱包仍须批准签名。","ja":"メインネットは実XLMを送信します。所有者の明示的な許可がある場合のみ続行してください。ウォレットでの署名承認が必要です。","ko":"메인넷은 실제 XLM을 보냅니다. 소유자가 명시적으로 승인한 경우에만 계속하세요. 지갑에서 서명을 승인해야 합니다.","hi":"मेननेट वास्तविक XLM भेजता है। केवल तभी जारी रखें जब स्वामी ने स्पष्ट अनुमति दी हो। आपके वॉलेट को अभी भी हस्ताक्षर स्वीकृत करना होगा।","ru":"Mainnet отправляет реальный XLM. Продолжайте только при явной авторизации Владельца. Кошелёк всё равно должен одобрить подпись.","tr":"Mainnet gerçek XLM gönderir. Yalnızca Sahip açıkça yetki verdiyse devam edin. Cüzdanınızın imzayı onaylaması gerekir.","ur":"مین نیٹ اصلی XLM بھیجتا ہے۔ صرف اس صورت میں جاری رکھیں جب مالک نے واضح اجازت دی ہو۔ آپ کے والیٹ کو اب بھی دستخط کی منظوری دینی ہوگی۔"},"Mainnet send cancelled before signing. No transaction was submitted.":{"pt":"Envio Mainnet cancelado antes de assinar. Nenhuma transação foi enviada.","nl":"Mainnet-verzending geannuleerd vóór ondertekening. Geen transactie verzonden.","pl":"Wysyłka Mainnet anulowana przed podpisaniem. Nie wysłano transakcji.","id":"Pengiriman Mainnet dibatalkan sebelum menandatangani. Tidak ada transaksi yang dikirim.","zh":"主网发送在签名前已取消。未提交任何交易。","ja":"署名前にメインネット送信をキャンセルしました。トランザクションは送信されていません。","ko":"서명 전에 메인넷 전송이 취소되었습니다. 제출된 거래가 없습니다.","hi":"साइन से पहले मेननेट भेजना रद्द। कोई लेन-देन सबमिट नहीं हुआ।","ru":"Отправка Mainnet отменена до подписи. Транзакция не отправлена.","tr":"İmzalamadan önce Mainnet gönderimi iptal edildi. Hiçbir işlem gönderilmedi.","ur":"دستخط سے پہلے مین نیٹ بھیجنا منسوخ۔ کوئی لین دین جمع نہیں ہوا۔"},"Preferred wallets: Albedo (browser window), Freighter (extension, honors network), LOBSTR (extension; set Testnet/Mainnet inside LOBSTR). HAVKAR never asks for a private key.":{"pt":"Carteiras preferidas: Albedo (janela do navegador), Freighter (extensão, respeita a rede), LOBSTR (extensão; defina Testnet/Mainnet no LOBSTR). A HAVKAR nunca pede uma chave privada.","nl":"Voorkeurswallets: Albedo (browservenster), Freighter (extensie, respecteert netwerk), LOBSTR (extensie; stel Testnet/Mainnet in LOBSTR in). HAVKAR vraagt nooit om een privésleutel.","pl":"Preferowane portfele: Albedo (okno przeglądarki), Freighter (rozszerzenie, respektuje sieć), LOBSTR (rozszerzenie; ustaw Testnet/Mainnet w LOBSTR). HAVKAR nigdy nie prosi o klucz prywatny.","id":"Dompet pilihan: Albedo (jendela browser), Freighter (ekstensi, menghormati jaringan), LOBSTR (ekstensi; atur Testnet/Mainnet di LOBSTR). HAVKAR tidak pernah meminta kunci pribadi.","zh":"首选钱包：Albedo（浏览器窗口）、Freighter（扩展，遵循网络）、LOBSTR（扩展；在 LOBSTR 内设置 Testnet/Mainnet）。HAVKAR 从不索取私钥。","ja":"推奨ウォレット：Albedo（ブラウザ窓）、Freighter（拡張、ネットワーク準拠）、LOBSTR（拡張；LOBSTR内でTestnet/Mainnetを設定）。HAVKARは秘密鍵を求めません。","ko":"권장 지갑: Albedo(브라우저 창), Freighter(확장, 네트워크 준수), LOBSTR(확장; LOBSTR에서 Testnet/Mainnet 설정). HAVKAR는 개인키를 절대 요구하지 않습니다.","hi":"पसंदीदा वॉलेट: Albedo (ब्राउज़र विंडो), Freighter (एक्सटेंशन, नेटवर्क का सम्मान), LOBSTR (एक्सटेंशन; LOBSTR में Testnet/Mainnet सेट करें)। HAVKAR कभी निजी कुंजी नहीं माँगता।","ru":"Предпочтительные кошельки: Albedo (окно браузера), Freighter (расширение, учитывает сеть), LOBSTR (расширение; задайте Testnet/Mainnet в LOBSTR). HAVKAR никогда не запрашивает закрытый ключ.","tr":"Tercih edilen cüzdanlar: Albedo (tarayıcı penceresi), Freighter (uzantı, ağı dikkate alır), LOBSTR (uzantı; Testnet/Mainnet’i LOBSTR içinde ayarlayın). HAVKAR asla özel anahtar istemez.","ur":"ترجیحی والیٹس: Albedo (براؤزر ونڈو)، Freighter (ایکسٹینشن، نیٹ ورک کا احترام)، LOBSTR (ایکسٹینشن؛ LOBSTR میں Testnet/Mainnet سیٹ کریں)۔ HAVKAR کبھی نجی کلید نہیں مانگتا۔"},"LOBSTR ignores dApp network selection. Set Testnet or Mainnet inside LOBSTR before signing.":{"pt":"O LOBSTR ignora a rede escolhida pela dApp. Defina Testnet ou Mainnet no LOBSTR antes de assinar.","nl":"LOBSTR negeert de netwerkkeuze van de dApp. Stel Testnet of Mainnet in LOBSTR in vóór ondertekenen.","pl":"LOBSTR ignoruje wybór sieci dApp. Ustaw Testnet lub Mainnet w LOBSTR przed podpisaniem.","id":"LOBSTR mengabaikan pilihan jaringan dApp. Atur Testnet atau Mainnet di LOBSTR sebelum menandatangani.","zh":"LOBSTR 会忽略 dApp 的网络选择。签名前请在 LOBSTR 内设置 Testnet 或 Mainnet。","ja":"LOBSTRはdAppのネットワーク選択を無視します。署名前にLOBSTR内でTestnetまたはMainnetを設定してください。","ko":"LOBSTR는 dApp 네트워크 선택을 무시합니다. 서명 전에 LOBSTR에서 Testnet 또는 Mainnet을 설정하세요.","hi":"LOBSTR dApp नेटवर्क चयन को अनदेखा करता है। साइन से पहले LOBSTR में Testnet या Mainnet सेट करें।","ru":"LOBSTR игнорирует выбор сети dApp. Перед подписью задайте Testnet или Mainnet в LOBSTR.","tr":"LOBSTR, dApp ağ seçimini yok sayar. İmzalamadan önce LOBSTR içinde Testnet veya Mainnet ayarlayın.","ur":"LOBSTR dApp نیٹ ورک انتخاب نظر انداز کرتا ہے۔ دستخط سے پہلے LOBSTR میں Testnet یا Mainnet سیٹ کریں۔"},"Freighter must be installed and unlocked. HAVKAR passes the selected network passphrase into Freighter.":{"pt":"O Freighter deve estar instalado e desbloqueado. A HAVKAR passa a passphrase da rede selecionada ao Freighter.","nl":"Freighter moet geïnstalleerd en ontgrendeld zijn. HAVKAR geeft de geselecteerde netwerk-passphrase door aan Freighter.","pl":"Freighter musi być zainstalowany i odblokowany. HAVKAR przekazuje wybraną frazę sieci do Freighter.","id":"Freighter harus terpasang dan terbuka. HAVKAR meneruskan passphrase jaringan yang dipilih ke Freighter.","zh":"必须安装并解锁 Freighter。HAVKAR 会将所选网络口令传递给 Freighter。","ja":"Freighterをインストールしてロック解除してください。HAVKARは選択したネットワークのパスフレーズをFreighterに渡します。","ko":"Freighter가 설치되어 잠금 해제되어 있어야 합니다. HAVKAR는 선택한 네트워크 암호문을 Freighter에 전달합니다.","hi":"Freighter इंस्टॉल और अनलॉक होना चाहिए। HAVKAR चयनित नेटवर्क पासफ़्रेज़ Freighter को भेजता है।","ru":"Freighter должен быть установлен и разблокирован. HAVKAR передаёт выбранную сетевую фразу в Freighter.","tr":"Freighter yüklü ve kilidi açık olmalıdır. HAVKAR seçilen ağ parolasını Freighter’a iletir.","ur":"Freighter نصب اور ان لاک ہونا چاہیے۔ HAVKAR منتخب نیٹ ورک پاس فریز Freighter کو بھیجتا ہے۔"},"Albedo opens in a browser window. Allow popups if the signing window is blocked.":{"pt":"O Albedo abre numa janela do navegador. Permita pop-ups se a janela de assinatura for bloqueada.","nl":"Albedo opent in een browservenster. Sta pop-ups toe als het ondertekenvenster wordt geblokkeerd.","pl":"Albedo otwiera się w oknie przeglądarki. Zezwól na wyskakujące okna, jeśli okno podpisu jest zablokowane.","id":"Albedo membuka di jendela browser. Izinkan popup jika jendela penandatanganan diblokir.","zh":"Albedo 会在浏览器窗口中打开。若签名窗口被拦截，请允许弹出窗口。","ja":"Albedoはブラウザ窓で開きます。署名ウィンドウがブロックされたらポップアップを許可してください。","ko":"Albedo는 브라우저 창에서 열립니다. 서명 창이 차단되면 팝업을 허용하세요.","hi":"Albedo ब्राउज़र विंडो में खुलता है। यदि साइन विंडो ब्लॉक हो तो पॉपअप अनुमति दें।","ru":"Albedo открывается в окне браузера. Разрешите всплывающие окна, если окно подписи заблокировано.","tr":"Albedo bir tarayıcı penceresinde açılır. İmza penceresi engellenirse açılır pencerelere izin verin.","ur":"Albedo براؤزر ونڈو میں کھلتا ہے۔ اگر دستخط ونڈو بلاک ہو تو پاپ اپ اجازت دیں۔"},"Select your Stellar wallet...":{"pt":"Selecione a sua carteira Stellar...","nl":"Selecteer je Stellar-wallet...","pl":"Wybierz portfel Stellar...","id":"Pilih dompet Stellar Anda...","zh":"选择您的 Stellar 钱包…","ja":"Stellarウォレットを選択...","ko":"Stellar 지갑을 선택하세요...","hi":"अपना Stellar वॉलेट चुनें...","ru":"Выберите кошелёк Stellar...","tr":"Stellar cüzdanınızı seçin...","ur":"اپنا Stellar والیٹ منتخب کریں..."},"Waiting for your wallet to approve the signature...":{"pt":"À espera que a carteira aprove a assinatura...","nl":"Wachten tot je wallet de handtekening goedkeurt...","pl":"Oczekiwanie na zatwierdzenie podpisu przez portfel...","id":"Menunggu dompet Anda menyetujui tanda tangan...","zh":"正在等待您的钱包批准签名…","ja":"ウォレットの署名承認を待機中...","ko":"지갑의 서명 승인을 기다리는 중...","hi":"आपके वॉलेट द्वारा हस्ताक्षर स्वीकृति की प्रतीक्षा...","ru":"Ожидание одобрения подписи кошельком...","tr":"Cüzdanınızın imzayı onaylaması bekleniyor...","ur":"آپ کے والیٹ سے دستخط کی منظوری کا انتظار..."},"Building a reviewable payment… no signature requested yet.":{"pt":"A criar um pagamento para rever… ainda sem pedido de assinatura.","nl":"Controleerbare betaling opbouwen… nog geen handtekening gevraagd.","pl":"Tworzenie płatności do sprawdzenia… jeszcze bez prośby o podpis.","id":"Membangun pembayaran yang dapat ditinjau… belum meminta tanda tangan.","zh":"正在构建可核对付款…尚未请求签名。","ja":"確認可能な支払いを作成中…まだ署名は要求していません。","ko":"검토 가능한 결제 생성 중… 아직 서명을 요청하지 않았습니다.","hi":"समीक्षा योग्य भुगतान बना रहे हैं… अभी हस्ताक्षर नहीं माँगा।","ru":"Создание проверяемого платежа… подпись пока не запрошена.","tr":"İncelenebilir ödeme oluşturuluyor… henüz imza istenmedi.","ur":"جائزہ لینے کے قابل ادائیگی بن رہی ہے… ابھی دستخط نہیں مانگا۔"},"Review ready. Confirm only if every detail is correct. HAVKAR still cannot sign for you.":{"pt":"Revisão pronta. Confirme só se cada detalhe estiver correto. A HAVKAR ainda não pode assinar por si.","nl":"Controle klaar. Bevestig alleen als elk detail klopt. HAVKAR kan nog steeds niet voor jou ondertekenen.","pl":"Przegląd gotowy. Potwierdź tylko, jeśli każdy szczegół jest poprawny. HAVKAR nadal nie może podpisać za Ciebie.","id":"Tinjauan siap. Konfirmasi hanya jika setiap detail benar. HAVKAR masih tidak dapat menandatangani untuk Anda.","zh":"核对就绪。仅在每项细节正确时确认。HAVKAR 仍无法代您签名。","ja":"確認の準備ができました。すべての詳細が正しい場合のみ確認してください。HAVKARは代わりに署名できません。","ko":"검토 준비 완료. 모든 세부사항이 올바른 경우에만 확인하세요. HAVKAR는 대신 서명할 수 없습니다.","hi":"समीक्षा तैयार। तभी पुष्टि करें जब हर विवरण सही हो। HAVKAR अभी भी आपके बदले साइन नहीं कर सकता।","ru":"Проверка готова. Подтверждайте только при верных деталях. HAVKAR по-прежнему не может подписать за вас.","tr":"İnceleme hazır. Yalnızca her ayrıntı doğruysa onaylayın. HAVKAR hâlâ sizin yerinize imzalayamaz.","ur":"جائزہ تیار۔ صرف تب تصدیق کریں جب ہر تفصیل درست ہو۔ HAVKAR اب بھی آپ کی جگہ دستخط نہیں کر سکتا۔"},"Protocol 30 W… addresses cannot be used as classic Payment destinations. Use a G… account address.":{"pt":"Endereços Protocol 30 W… não servem como destinos Payment clássicos. Use um endereço de conta G….","nl":"Protocol 30 W…-adressen kunnen niet als klassieke Payment-bestemmingen. Gebruik een G…-accountadres.","pl":"Adresów Protocol 30 W… nie można używać jako klasycznych celów Payment. Użyj adresu konta G….","id":"Alamat Protocol 30 W… tidak dapat dipakai sebagai tujuan Payment klasik. Gunakan alamat akun G….","zh":"Protocol 30 的 W… 地址不能作为经典 Payment 目标。请使用 G… 账户地址。","ja":"Protocol 30のW…アドレスはクラシックPaymentの宛先に使えません。G…口座アドレスを使ってください。","ko":"Protocol 30 W… 주소는 클래식 Payment 수신처로 쓸 수 없습니다. G… 계정 주소를 사용하세요.","hi":"Protocol 30 W… पते क्लासिक Payment गंतव्य नहीं हो सकते। G… खाता पता उपयोग करें।","ru":"Адреса Protocol 30 W… нельзя использовать как классические назначения Payment. Используйте адрес счёта G….","tr":"Protocol 30 W… adresleri klasik Payment hedefleri olamaz. Bir G… hesap adresi kullanın.","ur":"Protocol 30 W… پتے کلاسک Payment منزل نہیں بن سکتے۔ G… اکاؤنٹ ایڈریس استعمال کریں۔"},"Verify signature (no XLM)":{"pt":"Verificar assinatura (sem XLM)","nl":"Handtekening verifiëren (geen XLM)","pl":"Zweryfikuj podpis (bez XLM)","id":"Verifikasi tanda tangan (tanpa XLM)","zh":"验证签名（无 XLM）","ja":"署名を検証（XLMなし）","ko":"서명 검증(XLM 없음)","hi":"हस्ताक्षर सत्यापित करें (बिना XLM)","ru":"Проверить подпись (без XLM)","tr":"İmzayı doğrula (XLM yok)","ur":"دستخط تصدیق کریں (بغیر XLM)"},"Asks LOBSTR or Freighter to sign a text challenge only. No payment is built and nothing is submitted to Horizon.":{"pt":"Pede ao LOBSTR ou Freighter que assinem apenas um desafio de texto. Nenhum pagamento é criado e nada é enviado ao Horizon.","nl":"Vraagt LOBSTR of Freighter alleen een tekstuitdaging te ondertekenen. Er wordt geen betaling gebouwd en niets naar Horizon gestuurd.","pl":"Prosi LOBSTR lub Freighter o podpisanie tylko wyzwania tekstowego. Nie tworzy płatności i nic nie wysyła do Horizon.","id":"Meminta LOBSTR atau Freighter menandatangani hanya tantangan teks. Tidak ada pembayaran dibuat dan tidak ada yang dikirim ke Horizon.","zh":"仅请求 LOBSTR 或 Freighter 签署文本挑战。不构建付款，也不向 Horizon 提交任何内容。","ja":"LOBSTRまたはFreighterにテキストチャレンジのみの署名を依頼します。支払いは作られずHorizonへも送信しません。","ko":"LOBSTR 또는 Freighter에 텍스트 챌린지 서명만 요청합니다. 결제를 만들지 않으며 Horizon에 제출하지 않습니다.","hi":"केवल टेक्स्ट चुनौती पर साइन करने के लिए LOBSTR या Freighter से अनुरोध। कोई भुगतान नहीं बनता और Horizon पर कुछ नहीं जाता।","ru":"Просит LOBSTR или Freighter подписать только текстовый вызов. Платёж не создаётся и ничего не отправляется в Horizon.","tr":"LOBSTR veya Freighter’dan yalnızca bir metin meydan okumasını imzalamasını ister. Ödeme oluşturulmaz ve Horizon’a hiçbir şey gönderilmez.","ur":"صرف متنی چیلنج پر دستخط کے لیے LOBSTR یا Freighter سے کہتا ہے۔ کوئی ادائیگی نہیں بنتی اور Horizon پر کچھ نہیں جاتا۔"},"Challenge signature verified":{"pt":"Assinatura do desafio verificada","nl":"Uitdagingshandtekening geverifieerd","pl":"Podpis wyzwania zweryfikowany","id":"Tanda tangan tantangan diverifikasi","zh":"挑战签名已验证","ja":"チャレンジ署名を検証しました","ko":"챌린지 서명 검증됨","hi":"चुनौती हस्ताक्षर सत्यापित","ru":"Подпись вызова проверена","tr":"Meydan okuma imzası doğrulandı","ur":"چیلنج دستخط تصدیق شد"},"Transferred":{"pt":"Transferido","nl":"Overgedragen","pl":"Przesłano","id":"Ditransfer","zh":"已转账","ja":"送金済み","ko":"전송됨","hi":"स्थानांतरित","ru":"Переведено","tr":"Aktarıldı","ur":"منتقل"},"Submitted to Horizon":{"pt":"Enviado ao Horizon","nl":"Verzonden naar Horizon","pl":"Wysłano do Horizon","id":"Dikirim ke Horizon","zh":"已提交到 Horizon","ja":"Horizonへ送信済み","ko":"Horizon에 제출됨","hi":"Horizon पर सबमिट","ru":"Отправлено в Horizon","tr":"Horizon’a gönderildi","ur":"Horizon پر جمع"},"No":{"pt":"Não","nl":"Nee","pl":"Nie","id":"Tidak","zh":"否","ja":"いいえ","ko":"아니요","hi":"नहीं","ru":"Нет","tr":"Hayır","ur":"نہیں"},"Wallet module":{"pt":"Módulo da carteira","nl":"Walletmodule","pl":"Moduł portfela","id":"Modul dompet","zh":"钱包模块","ja":"ウォレットモジュール","ko":"지갑 모듈","hi":"वॉलेट मॉड्यूल","ru":"Модуль кошелька","tr":"Cüzdan modülü","ur":"والیٹ ماڈیول"},"Signer":{"pt":"Signatário","nl":"Ondertekenaar","pl":"Podpisujący","id":"Penanda tangan","zh":"签名者","ja":"署名者","ko":"서명자","hi":"हस्ताक्षरकर्ता","ru":"Подписант","tr":"İmzalayan","ur":"دستخط کنندہ"},"Signature":{"pt":"Assinatura","nl":"Handtekening","pl":"Podpis","id":"Tanda tangan","zh":"签名","ja":"署名","ko":"서명","hi":"हस्ताक्षर","ru":"Подпись","tr":"İmza","ur":"دستخط"},"Challenge signature received. No XLM was moved.":{"pt":"Assinatura do desafio recebida. Nenhum XLM foi movido.","nl":"Uitdagingshandtekening ontvangen. Geen XLM verplaatst.","pl":"Otrzymano podpis wyzwania. Nie przeniesiono XLM.","id":"Tanda tangan tantangan diterima. Tidak ada XLM yang dipindahkan.","zh":"已收到挑战签名。未移动任何 XLM。","ja":"チャレンジ署名を受信。XLMは移動していません。","ko":"챌린지 서명을 받았습니다. XLM이 이동하지 않았습니다.","hi":"चुनौती हस्ताक्षर प्राप्त। कोई XLM नहीं हिला।","ru":"Подпись вызова получена. XLM не перемещён.","tr":"Meydan okuma imzası alındı. Hiçbir XLM taşınmadı.","ur":"چیلنج دستخط موصول۔ کوئی XLM نہیں ہلا۔"},"Freighter desktop needs the extension. On Android use WalletConnect with Freighter Mobile — then Verify signature (no XLM).":{"pt":"O Freighter no desktop precisa da extensão. No Android use WalletConnect com Freighter Mobile — depois Verifique a assinatura (sem XLM).","nl":"Freighter desktop heeft de extensie nodig. Op Android gebruik WalletConnect met Freighter Mobile — daarna Handtekening verifiëren (geen XLM).","pl":"Freighter na komputerze wymaga rozszerzenia. Na Androidzie użyj WalletConnect z Freighter Mobile — potem Zweryfikuj podpis (bez XLM).","id":"Freighter desktop membutuhkan ekstensi. Di Android gunakan WalletConnect dengan Freighter Mobile — lalu Verifikasi tanda tangan (tanpa XLM).","zh":"桌面版 Freighter 需要扩展。在 Android 上使用 Freighter Mobile 的 WalletConnect — 然后验证签名（无 XLM）。","ja":"Freighterデスクトップには拡張が必要です。AndroidではFreighter MobileのWalletConnectを使い、その後「署名を検証（XLMなし）」を実行してください。","ko":"Freighter 데스크톱에는 확장이 필요합니다. Android에서는 Freighter Mobile과 WalletConnect를 사용한 뒤 서명 검증(XLM 없음)을 하세요.","hi":"Freighter डेस्कटॉप को एक्सटेंशन चाहिए। Android पर Freighter Mobile के साथ WalletConnect उपयोग करें — फिर हस्ताक्षर सत्यापित करें (बिना XLM)।","ru":"Freighter на ПК требует расширение. На Android используйте WalletConnect с Freighter Mobile — затем «Проверить подпись (без XLM)».","tr":"Freighter masaüstü için uzantı gerekir. Android’de Freighter Mobile ile WalletConnect kullanın — ardından İmzayı doğrula (XLM yok).","ur":"Freighter ڈیسک ٹاپ کو ایکسٹینشن چاہیے۔ Android پر Freighter Mobile کے ساتھ WalletConnect استعمال کریں — پھر دستخط تصدیق کریں (بغیر XLM)۔"},"Waiting for a no-transfer challenge signature in your wallet...":{"pt":"À espera de uma assinatura de desafio sem transferência na carteira...","nl":"Wachten op een uitdagingshandtekening zonder overdracht in je wallet...","pl":"Oczekiwanie na podpis wyzwania bez transferu w portfelu...","id":"Menunggu tanda tangan tantangan tanpa transfer di dompet Anda...","zh":"正在等待钱包中的无转账挑战签名…","ja":"ウォレット内の転送なしチャレンジ署名を待機中...","ko":"지갑에서 전송 없는 챌린지 서명 대기 중...","hi":"वॉलेट में बिना स्थानांतरण चुनौती हस्ताक्षर की प्रतीक्षा...","ru":"Ожидание подписи вызова без перевода в кошельке...","tr":"Cüzdanınızda transfer olmayan meydan okuma imzası bekleniyor...","ur":"آپ کے والیٹ میں بغیر ٹرانسفر چیلنج دستخط کا انتظار..."},"An identical payment already confirmed recently.":{"pt":"Um pagamento idêntico já foi confirmado recentemente.","nl":"Een identieke betaling is recent al bevestigd.","pl":"Identyczna płatność została niedawno potwierdzona.","id":"Pembayaran identik sudah dikonfirmasi baru-baru ini.","zh":"最近已确认过一笔相同付款。","ja":"同一の支払いが最近すでに確認されています。","ko":"동일한 결제가 최근에 이미 확인되었습니다.","hi":"एक समान भुगतान हाल ही में पुष्टि हो चुका है।","ru":"Идентичный платёж уже недавно подтверждён.","tr":"Aynı ödeme yakın zamanda zaten onaylandı.","ur":"ایک یکساں ادائیگی حال ہی میں تصدیق ہو چکی ہے۔"},"Hash":{"pt":"Hash","nl":"Hash","pl":"Hash","id":"Hash","zh":"哈希","ja":"ハッシュ","ko":"해시","hi":"हैश","ru":"Хеш","tr":"Hash","ur":"ہیش"},"Detected by":{"pt":"Detetado por","nl":"Gedetecteerd door","pl":"Wykryte przez","id":"Terdeteksi oleh","zh":"检测来源","ja":"検出元","ko":"감지 주체","hi":"द्वारा पता चला","ru":"Обнаружено","tr":"Tespit eden","ur":"کے ذریعے دریافت"},"Continue only if you intentionally want to send the same amount again.":{"pt":"Continue apenas se quiser intencionalmente enviar o mesmo montante outra vez.","nl":"Ga alleen door als je bewust opnieuw hetzelfde bedrag wilt sturen.","pl":"Kontynuuj tylko, jeśli celowo chcesz ponownie wysłać tę samą kwotę.","id":"Lanjutkan hanya jika Anda sengaja ingin mengirim jumlah yang sama lagi.","zh":"仅在您有意再次发送相同金额时继续。","ja":"意図的に同じ金額を再度送る場合のみ続行してください。","ko":"의도적으로 같은 금액을 다시 보내려는 경우에만 계속하세요.","hi":"केवल तभी जारी रखें जब आप जानबूझकर वही राशि फिर भेजना चाहते हों।","ru":"Продолжайте только если намеренно хотите снова отправить ту же сумму.","tr":"Yalnızca aynı tutarı bilerek yeniden göndermek istiyorsanız devam edin.","ur":"صرف اس صورت میں جاری رکھیں جب آپ جان بوجھ کر وہی رقم دوبارہ بھیجنا چاہتے ہوں۔"},"Client-side checks cannot guarantee global exactly-once payments.":{"pt":"As verificações no cliente não garantem pagamentos globais exatamente uma vez.","nl":"Controles aan de clientzijde garanderen geen wereldwijde exactly-once-betalingen.","pl":"Kontrole po stronie klienta nie gwarantują globalnych płatności dokładnie raz.","id":"Pemeriksaan sisi klien tidak menjamin pembayaran global tepat sekali.","zh":"客户端检查无法保证全局恰好一次付款。","ja":"クライアント側の確認ではグローバルなexactly-once支払いを保証できません。","ko":"클라이언트 측 검사는 전역 exactly-once 결제를 보장할 수 없습니다.","hi":"क्लाइंट-साइड जाँच वैश्विक exactly-once भुगतान की गारंटी नहीं दे सकती।","ru":"Клиентские проверки не гарантируют глобальные платежи ровно один раз.","tr":"İstemci tarafı kontroller küresel exactly-once ödemeleri garanti edemez.","ur":"کلائنٹ سائیڈ چیک عالمی exactly-once ادائیگیوں کی ضمانت نہیں دے سکتے۔"},"Duplicate send cancelled. Previous hash was kept.":{"pt":"Envio duplicado cancelado. O hash anterior foi mantido.","nl":"Dubbele verzending geannuleerd. Vorige hash behouden.","pl":"Anulowano zduplikowaną wysyłkę. Zachowano poprzedni hash.","id":"Pengiriman duplikat dibatalkan. Hash sebelumnya dipertahankan.","zh":"已取消重复发送。保留了先前的哈希。","ja":"重複送信をキャンセル。以前のハッシュを保持しました。","ko":"중복 전송이 취소되었습니다. 이전 해시를 유지했습니다.","hi":"डुप्लिकेट भेजना रद्द। पिछला हैश रखा गया।","ru":"Повторная отправка отменена. Предыдущий хеш сохранён.","tr":"Yinelenen gönderim iptal edildi. Önceki hash korundu.","ur":"ڈپلیکیٹ بھیجنا منسوخ۔ پچھلا ہیش رکھا گیا۔"},"MAINNET · real XLM":{"pt":"MAINNET · XLM real","nl":"MAINNET · echte XLM","pl":"MAINNET · prawdziwy XLM","id":"MAINNET · XLM nyata","zh":"MAINNET · 真实 XLM","ja":"MAINNET · 実XLM","ko":"MAINNET · 실제 XLM","hi":"MAINNET · वास्तविक XLM","ru":"MAINNET · реальный XLM","tr":"MAINNET · gerçek XLM","ur":"MAINNET · اصلی XLM"},"(none)":{"pt":"(nenhum)","nl":"(geen)","pl":"(brak)","id":"(tidak ada)","zh":"（无）","ja":"（なし）","ko":"(없음)","hi":"(कोई नहीं)","ru":"(нет)","tr":"(yok)","ur":"(کوئی نہیں)"},"Fee":{"pt":"Taxa","nl":"Kosten","pl":"Opłata","id":"Biaya","zh":"手续费","ja":"手数料","ko":"수수료","hi":"शुल्क","ru":"Комиссия","tr":"Ücret","ur":"فیس"},"Only continue if the Owner explicitly authorized this transfer.":{"pt":"Continue apenas se o Proprietário autorizou explicitamente esta transferência.","nl":"Ga alleen door als de Eigenaar deze overdracht expliciet heeft goedgekeurd.","pl":"Kontynuuj tylko, jeśli Właściciel wyraźnie zatwierdził ten przelew.","id":"Lanjutkan hanya jika Pemilik secara eksplisit mengizinkan transfer ini.","zh":"仅在所有者明确授权此转账时继续。","ja":"所有者がこの送金を明示的に許可した場合のみ続行してください。","ko":"소유자가 이 전송을 명시적으로 승인한 경우에만 계속하세요.","hi":"केवल तभी जारी रखें जब स्वामी ने इस स्थानांतरण की स्पष्ट अनुमति दी हो।","ru":"Продолжайте только при явной авторизации этого перевода Владельцем.","tr":"Yalnızca Sahip bu transferi açıkça yetkilendirdiyse devam edin.","ur":"صرف اس صورت میں جاری رکھیں جب مالک نے اس منتقلی کی واضح اجازت دی ہو۔"},"Your wallet must still approve the signature. HAVKAR never holds your secret key.":{"pt":"A carteira ainda deve aprovar a assinatura. A HAVKAR nunca guarda a sua chave secreta.","nl":"Je wallet moet de handtekening nog goedkeuren. HAVKAR bewaart nooit je geheime sleutel.","pl":"Portfel musi nadal zatwierdzić podpis. HAVKAR nigdy nie przechowuje Twojego tajnego klucza.","id":"Dompet Anda masih harus menyetujui tanda tangan. HAVKAR tidak pernah menyimpan kunci rahasia Anda.","zh":"您的钱包仍须批准签名。HAVKAR 从不持有您的密钥。","ja":"ウォレットでの署名承認が必要です。HAVKARは秘密鍵を保持しません。","ko":"지갑에서 서명을 승인해야 합니다. HAVKAR는 비밀키를 절대 보관하지 않습니다.","hi":"आपके वॉलेट को अभी भी हस्ताक्षर स्वीकृत करना होगा। HAVKAR कभी आपकी गुप्त कुंजी नहीं रखता।","ru":"Кошелёк всё равно должен одобрить подпись. HAVKAR никогда не хранит ваш секретный ключ.","tr":"Cüzdanınızın imzayı onaylaması gerekir. HAVKAR asla gizli anahtarınızı tutmaz.","ur":"آپ کے والیٹ کو اب بھی دستخط کی منظوری دینی ہوگی۔ HAVKAR کبھی آپ کی خفیہ کلید نہیں رکھتا۔"},"Duplicate payment warning":{"pt":"Aviso de pagamento duplicado","nl":"Waarschuwing dubbele betaling","pl":"Ostrzeżenie o zduplikowanej płatności","id":"Peringatan pembayaran duplikat","zh":"重复付款警告","ja":"重複支払いの警告","ko":"중복 결제 경고","hi":"डुप्लिकेट भुगतान चेतावनी","ru":"Предупреждение о дублирующем платеже","tr":"Yinelenen ödeme uyarısı","ur":"ڈپلیکیٹ ادائیگی کی تنبیہ"},"Matching payment found earlier":{"pt":"Pagamento correspondente encontrado anteriormente","nl":"Overeenkomende betaling eerder gevonden","pl":"Wcześniej znaleziono pasującą płatność","id":"Pembayaran yang cocok ditemukan sebelumnya","zh":"先前发现匹配付款","ja":"以前に一致する支払いが見つかりました","ko":"이전에 일치하는 결제가 발견됨","hi":"पहले मेल खाता भुगतान मिला","ru":"Ранее найден совпадающий платёж","tr":"Daha önce eşleşen ödeme bulundu","ur":"پہلے مماثل ادائیگی ملی"},"An identical peer payment was found outside the 15-minute automatic guard.":{"pt":"Foi encontrado um pagamento peer idêntico fora da proteção automática de 15 minutos.","nl":"Er is een identieke peer-betaling gevonden buiten de automatische 15-minutenbewaking.","pl":"Znaleziono identyczną płatność peer poza automatyczną ochroną 15 minut.","id":"Pembayaran peer identik ditemukan di luar proteksi otomatis 15 menit.","zh":"在 15 分钟自动保护之外发现了一笔相同的对等付款。","ja":"15分の自動ガード外で同一のピア支払いが見つかりました。","ko":"15분 자동 보호 밖에서 동일한 피어 결제가 발견되었습니다.","hi":"15-मिनट स्वचालित सुरक्षा के बाहर समान पीयर भुगतान मिला।","ru":"Идентичный пиринговый платёж найден вне 15-минутной автоматической защиты.","tr":"15 dakikalık otomatik koruma dışında aynı eş ödemesi bulundu.","ur":"۱۵ منٹ کی خودکار حفاظت سے باہر یکساں پیئر ادائیگی ملی۔"},"Confirm will ask again before opening your wallet.":{"pt":"Confirmar perguntará de novo antes de abrir a carteira.","nl":"Bevestigen vraagt opnieuw voordat je wallet wordt geopend.","pl":"Potwierdzenie zapyta ponownie przed otwarciem portfela.","id":"Konfirmasi akan bertanya lagi sebelum membuka dompet Anda.","zh":"确认会在打开钱包前再次询问。","ja":"確認はウォレットを開く前に再度尋ねます。","ko":"확인 시 지갑을 열기 전에 다시 묻습니다.","hi":"पुष्टि वॉलेट खोलने से पहले फिर पूछेगी।","ru":"Подтверждение спросит снова перед открытием кошелька.","tr":"Onay, cüzdanınızı açmadan önce yeniden sorar.","ur":"تصدیق والیٹ کھولنے سے پہلے دوبارہ پوچھے گی۔"},"Nothing is signed or submitted until you confirm in your wallet.":{"pt":"Nada é assinado ou enviado até confirmar na carteira.","nl":"Niets wordt ondertekend of verzonden tot je in je wallet bevestigt.","pl":"Nic nie jest podpisywane ani wysyłane, dopóki nie potwierdzisz w portfelu.","id":"Tidak ada yang ditandatangani atau dikirim sampai Anda mengonfirmasi di dompet.","zh":"在您于钱包中确认之前，不会签名或提交任何内容。","ja":"ウォレットで確認するまで署名も送信もされません。","ko":"지갑에서 확인할 때까지 서명되거나 제출되지 않습니다.","hi":"वॉलेट में पुष्टि होने तक कुछ भी साइन या सबमिट नहीं होता।","ru":"Ничего не подписывается и не отправляется, пока вы не подтвердите в кошельке.","tr":"Cüzdanınızda onaylayana kadar hiçbir şey imzalanmaz veya gönderilmez.","ur":"والیٹ میں تصدیق تک کچھ دستخط یا جمع نہیں ہوتا۔"},"min ago":{"pt":"min atrás","nl":"min geleden","pl":"min temu","id":"mnt lalu","zh":"分钟前","ja":"分前","ko":"분 전","hi":"मिनट पहले","ru":"мин назад","tr":"dk önce","ur":"منٹ پہلے"},"Confirm to open your wallet for signature. Nothing is submitted until you approve.":{"pt":"Confirme para abrir a carteira e assinar. Nada é enviado até aprovar.","nl":"Bevestig om je wallet te openen voor ondertekening. Niets wordt verzonden tot je goedkeurt.","pl":"Potwierdź, aby otworzyć portfel do podpisu. Nic nie zostanie wysłane, dopóki nie zatwierdzisz.","id":"Konfirmasi untuk membuka dompet agar menandatangani. Tidak ada yang dikirim sampai Anda menyetujui.","zh":"确认以打开钱包进行签名。在您批准之前不会提交任何内容。","ja":"確認してウォレットを開き署名。承認するまで送信されません。","ko":"서명하려면 지갑 열기를 확인하세요. 승인할 때까지 제출되지 않습니다.","hi":"हस्ताक्षर के लिए वॉलेट खोलने की पुष्टि करें। स्वीकृति तक कुछ सबमिट नहीं होता।","ru":"Подтвердите, чтобы открыть кошелёк для подписи. Ничего не отправляется, пока вы не одобрите.","tr":"İmza için cüzdanı açmayı onayla. Onaylayana kadar hiçbir şey gönderilmez.","ur":"دستخط کے لیے والیٹ کھولنے کی تصدیق کریں۔ منظوری تک کچھ جمع نہیں ہوتا۔"},"Only in your wallet · HAVKAR never receives a secret key":{"pt":"Só na sua carteira · A HAVKAR nunca recebe uma chave secreta","nl":"Alleen in je wallet · HAVKAR ontvangt nooit een geheime sleutel","pl":"Tylko w Twoim portfelu · HAVKAR nigdy nie otrzymuje tajnego klucza","id":"Hanya di dompet Anda · HAVKAR tidak pernah menerima kunci rahasia","zh":"仅在您的钱包中 · HAVKAR 从不接收密钥","ja":"ウォレット内のみ · HAVKARは秘密鍵を受け取りません","ko":"오직 지갑에서 · HAVKAR는 비밀키를 받지 않습니다","hi":"केवल आपके वॉलेट में · HAVKAR कभी गुप्त कुंजी नहीं लेता","ru":"Только в вашем кошельке · HAVKAR никогда не получает секретный ключ","tr":"Yalnızca cüzdanınızda · HAVKAR asla gizli anahtar almaz","ur":"صرف آپ کے والیٹ میں · HAVKAR کبھی خفیہ کلید وصول نہیں کرتا"}};
      var api = root.HAVKAR_UI_I18N21;
      if(!api || !api.pack) return;
      var orig = api.pack.bind(api);
      api.pack = function(lang){
        var base = orig(lang) || {};
        var code = String(lang||'en');
        Object.keys(walletThinFill).forEach(function(en){
          if(walletThinFill[en][code]) base[en] = walletThinFill[en][code];
        });
        return base;
      };
    } catch(_e){}
  })();



  /* Account types + currency/XLM chrome (Owner SV semantic fix 2026-11-26). Offline only. */
  (function(){
    try {
      var semanticExtra = {
  "Personal Account": {
    "en": "Personal Account",
    "it": "Account personale",
    "de": "Persönliches Konto",
    "fr": "Compte personnel",
    "es": "Cuenta personal",
    "pt": "Conta pessoal",
    "nl": "Persoonlijk account",
    "sv": "Personligt konto",
    "pl": "Konto osobiste",
    "id": "Akun pribadi",
    "zh": "个人账户",
    "ja": "個人アカウント",
    "ko": "개인 계정",
    "hi": "व्यक्तिगत खाता",
    "ru": "Личный аккаунт",
    "ckb": "هەژماری کەسی",
    "kmr": "Hesabê kesane",
    "tr": "Kişisel hesap",
    "ar": "حساب شخصي",
    "fa": "حساب شخصی",
    "ur": "ذاتی اکاؤنٹ"
  },
  "Business Account": {
    "en": "Business Account",
    "it": "Account aziendale",
    "de": "Geschäftskonto",
    "fr": "Compte professionnel",
    "es": "Cuenta de empresa",
    "pt": "Conta empresarial",
    "nl": "Zakelijk account",
    "sv": "Företagskonto",
    "pl": "Konto firmowe",
    "id": "Akun bisnis",
    "zh": "企业账户",
    "ja": "ビジネスアカウント",
    "ko": "비즈니스 계정",
    "hi": "व्यवसाय खाता",
    "ru": "Бизнес-аккаунт",
    "ckb": "هەژماری بازرگانی",
    "kmr": "Hesabê karsaziyê",
    "tr": "İş hesabı",
    "ar": "حساب أعمال",
    "fa": "حساب کسب‌وکار",
    "ur": "کاروباری اکاؤنٹ"
  },
  "Company / Factory": {
    "en": "Company / Factory",
    "it": "Azienda / Fabbrica",
    "de": "Unternehmen / Fabrik",
    "fr": "Entreprise / Usine",
    "es": "Empresa / Fábrica",
    "pt": "Empresa / Fábrica",
    "nl": "Bedrijf / Fabriek",
    "sv": "Företag / Fabrik",
    "pl": "Firma / Fabryka",
    "id": "Perusahaan / Pabrik",
    "zh": "公司 / 工厂",
    "ja": "会社 / 工場",
    "ko": "회사 / 공장",
    "hi": "कंपनी / फैक्टरी",
    "ru": "Компания / Завод",
    "ckb": "کۆمپانیا / کارگە",
    "kmr": "Şirket / Kargeh",
    "tr": "Şirket / Fabrika",
    "ar": "شركة / مصنع",
    "fa": "شرکت / کارخانه",
    "ur": "کمپنی / فیکٹری"
  },
  "Independent crypto rail · not a banking / Stripe fiat currency": {
    "en": "Independent crypto rail · not a banking / Stripe fiat currency",
    "it": "Binario crypto indipendente · non è una valuta fiat bancaria/Stripe",
    "de": "Unabhängige Krypto-Schiene · keine Bank-/Stripe-Fiatwährung",
    "fr": "Rail crypto indépendant · pas une devise fiat bancaire/Stripe",
    "es": "Carril cripto independiente · no es una moneda fiat bancaria/Stripe",
    "pt": "Trilho cripto independente · não é moeda fiduciária bancária/Stripe",
    "nl": "Onafhankelijk crypto-spoor · geen bank-/Stripe-fiatvaluta",
    "sv": "Oberoende kryptospår · inte en bank- eller Stripe-fiatvaluta",
    "pl": "Niezależna szyna krypto · to nie waluta fiat bankowa/Stripe",
    "id": "Jalur kripto independen · bukan mata uang fiat bank/Stripe",
    "zh": "独立加密轨道 · 非银行/Stripe法币",
    "ja": "独立した暗号レール · 銀行/Stripeの法定通貨ではありません",
    "ko": "독립 암호화 레일 · 은행/Stripe 법정화폐 아님",
    "hi": "स्वतंत्र क्रिप्टो रेल · बैंकिंग/Stripe फिएट मुद्रा नहीं",
    "ru": "Независимый крипто-рельс · не банковская/Stripe фиатная валюта",
    "ckb": "ڕێڕەوی سەربەخۆی کریپتۆ · دراوی بانکی/Stripe نییە",
    "kmr": "Rêça kripto ya serbixwe · ne pereyê fiat ê bankê/Stripe e",
    "tr": "Bağımsız kripto hattı · banka/Stripe itibari para birimi değil",
    "ar": "مسار تشفير مستقل · ليست عملة ورقية مصرفية/Stripe",
    "fa": "مسیر مستقل رمزارز · ارز بانکی یا فیات Stripe نیست",
    "ur": "آزاد کرپٹو ریل · بینکنگ/Stripe فیاٹ کرنسی نہیں"
  },
  "XLM — Stellar Lumens": {
    "en": "XLM — Stellar Lumens",
    "it": "XLM — Stellar Lumens",
    "de": "XLM — Stellar Lumens",
    "fr": "XLM — Stellar Lumens",
    "es": "XLM — Stellar Lumens",
    "pt": "XLM — Stellar Lumens",
    "nl": "XLM — Stellar Lumens",
    "sv": "XLM — Stellar Lumens",
    "pl": "XLM — Stellar Lumens",
    "id": "XLM — Stellar Lumens",
    "zh": "XLM — Stellar Lumens",
    "ja": "XLM — Stellar Lumens",
    "ko": "XLM — Stellar Lumens",
    "hi": "XLM — Stellar Lumens",
    "ru": "XLM — Stellar Lumens",
    "ckb": "XLM — Stellar Lumens",
    "kmr": "XLM — Stellar Lumens",
    "tr": "XLM — Stellar Lumens",
    "ar": "XLM — Stellar Lumens",
    "fa": "XLM — لومن‌های استلار",
    "ur": "XLM — Stellar Lumens"
  },
  "View all 133 currencies": {
    "en": "View all 133 currencies",
    "it": "Vedi tutte le 133 valute",
    "de": "Alle 133 Währungen anzeigen",
    "fr": "Voir les 133 devises",
    "es": "Ver las 133 monedas",
    "pt": "Ver as 133 moedas",
    "nl": "Bekijk alle 133 valuta's",
    "sv": "Visa alla 133 valutor",
    "pl": "Zobacz wszystkie 133 waluty",
    "id": "Lihat semua 133 mata uang",
    "zh": "查看全部 133 种货币",
    "ja": "133通貨をすべて表示",
    "ko": "133개 통화 모두 보기",
    "hi": "सभी 133 मुद्राएँ देखें",
    "ru": "Показать все 133 валюты",
    "ckb": "هەموو ١٣٣ دراوەکان ببینە",
    "kmr": "Hemû 133 diravan nîşan bide",
    "tr": "133 para biriminin tümünü gör",
    "ar": "عرض كل العملات الـ133",
    "fa": "مشاهدهٔ هر ۱۳۳ ارز",
    "ur": "تمام ۱۳۳ کرنسیاں دیکھیں"
  },
  "Display": {
    "en": "Display",
    "it": "Visualizzazione",
    "de": "Anzeige",
    "fr": "Affichage",
    "es": "Visualización",
    "pt": "Exibição",
    "nl": "Weergave",
    "sv": "Visning",
    "pl": "Wyświetlanie",
    "id": "Tampilan",
    "zh": "显示",
    "ja": "表示",
    "ko": "표시",
    "hi": "प्रदर्शन",
    "ru": "Отображение",
    "ckb": "پیشاندان",
    "kmr": "Nîşandan",
    "tr": "Görüntüleme",
    "ar": "العرض",
    "fa": "نمایش",
    "ur": "ڈسپلے"
  },
  "Settlement": {
    "en": "Settlement",
    "it": "Regolamento",
    "de": "Abrechnung",
    "fr": "Règlement",
    "es": "Liquidación",
    "pt": "Liquidação",
    "nl": "Afwikkeling",
    "sv": "Avräkning",
    "pl": "Rozliczenie",
    "id": "Penyelesaian",
    "zh": "结算",
    "ja": "決済",
    "ko": "정산",
    "hi": "निपटान",
    "ru": "Расчёт",
    "ckb": "یەکلاکردنەوە",
    "kmr": "Hesabkirin",
    "tr": "Uzlaşma",
    "ar": "التسوية",
    "fa": "تسویه",
    "ur": "تصفیہ"
  },
  "Search by name, ISO code, symbol, or region": {
    "en": "Search by name, ISO code, symbol, or region",
    "it": "Cerca per nome, codice ISO, simbolo o regione",
    "de": "Suche nach Name, ISO-Code, Symbol oder Region",
    "fr": "Rechercher par nom, code ISO, symbole ou région",
    "es": "Buscar por nombre, código ISO, símbolo o región",
    "pt": "Pesquisar por nome, código ISO, símbolo ou região",
    "nl": "Zoek op naam, ISO-code, symbool of regio",
    "sv": "Sök efter namn, ISO-kod, symbol eller region",
    "pl": "Szukaj po nazwie, kodzie ISO, symbolu lub regionie",
    "id": "Cari berdasarkan nama, kode ISO, simbol, atau wilayah",
    "zh": "按名称、ISO代码、符号或地区搜索",
    "ja": "名称、ISOコード、記号、地域で検索",
    "ko": "이름, ISO 코드, 기호 또는 지역으로 검색",
    "hi": "नाम, ISO कोड, प्रतीक या क्षेत्र से खोजें",
    "ru": "Поиск по названию, ISO-коду, символу или региону",
    "ckb": "بەدوای ناو، کۆدی ISO، هێما یان ناوچە بگەڕێ",
    "kmr": "Li gorî nav, koda ISO, nîşan an herêmê bigere",
    "tr": "Ada, ISO kodu, sembol veya bölgeye göre ara",
    "ar": "ابحث بالاسم أو رمز ISO أو الرمز أو المنطقة",
    "fa": "جستجو با نام، کد ISO، نماد یا منطقه",
    "ur": "نام، ISO کوڈ، علامت یا علاقہ سے تلاش کریں"
  },
  "Connect your own Stellar wallet. HAVKAR prepares a reviewable payment; only your wallet holds the secret and must approve every signature. HAVKAR never asks for a recovery phrase and cannot move your XLM alone.": {
    "en": "Connect your own Stellar wallet. HAVKAR prepares a reviewable payment; only your wallet holds the secret and must approve every signature. HAVKAR never asks for a recovery phrase and cannot move your XLM alone.",
    "it": "Collega il tuo portafoglio Stellar. HAVKAR prepara un pagamento revisionabile; solo il tuo portafoglio detiene il segreto e deve approvare ogni firma. HAVKAR non chiede mai una frase di recupero e non può spostare i tuoi XLM da solo.",
    "de": "Verbinden Sie Ihre eigene Stellar-Wallet. HAVKAR bereitet eine prüfbare Zahlung vor; nur Ihre Wallet hält den Geheimschlüssel und muss jede Signatur freigeben. HAVKAR fragt nie nach einer Wiederherstellungsphrase und kann Ihre XLM nicht allein bewegen.",
    "fr": "Connectez votre propre portefeuille Stellar. HAVKAR prépare un paiement vérifiable ; seul votre portefeuille détient le secret et doit approuver chaque signature. HAVKAR ne demande jamais de phrase de récupération et ne peut pas déplacer vos XLM seul.",
    "es": "Conecta tu propia billetera Stellar. HAVKAR prepara un pago revisable; solo tu billetera guarda el secreto y debe aprobar cada firma. HAVKAR nunca pide una frase de recuperación y no puede mover tus XLM por sí solo.",
    "pt": "Ligue a sua própria carteira Stellar. A HAVKAR prepara um pagamento revísavel; só a sua carteira guarda o segredo e deve aprovar cada assinatura. A HAVKAR nunca pede uma frase de recuperação e não pode mover os seus XLM sozinha.",
    "nl": "Koppel je eigen Stellar-wallet. HAVKAR bereidt een controleerbare betaling voor; alleen jouw wallet bewaart het geheim en moet elke handtekening goedkeuren. HAVKAR vraagt nooit om een herstelzin en kan je XLM niet alleen verplaatsen.",
    "sv": "Anslut din egen Stellar-plånbok. HAVKAR förbereder en granskningsbar betalning; endast din plånbok håller hemligheten och måste godkänna varje signatur. HAVKAR ber aldrig om en återställningsfras och kan inte flytta dina XLM ensamt.",
    "pl": "Połącz własny portfel Stellar. HAVKAR przygotowuje płatność do weryfikacji; tylko Twój portfel przechowuje sekret i musi zatwierdzić każdy podpis. HAVKAR nigdy nie prosi o frazę odzyskiwania i nie może samodzielnie przenieść Twoich XLM.",
    "id": "Hubungkan dompet Stellar Anda sendiri. HAVKAR menyiapkan pembayaran yang dapat ditinjau; hanya dompet Anda yang menyimpan rahasia dan harus menyetujui setiap tanda tangan. HAVKAR tidak pernah meminta frasa pemulihan dan tidak dapat memindahkan XLM Anda sendiri.",
    "zh": "连接您自己的 Stellar 钱包。HAVKAR 准备可审核的付款；只有您的钱包持有密钥，且必须批准每次签名。HAVKAR 从不索取助记词，也无法单独转移您的 XLM。",
    "ja": "ご自身の Stellar ウォレットを接続してください。HAVKAR は確認可能な支払いを準備します。秘密鍵はウォレットのみが保持し、署名ごとに承認が必要です。HAVKAR がリカバリーフレーズを尋ねることはなく、単独で XLM を移動することもできません。",
    "ko": "본인 Stellar 지갑을 연결하세요. HAVKAR는 검토 가능한 결제를 준비합니다. 비밀은 지갑만 보관하며 모든 서명을 승인해야 합니다. HAVKAR는 복구 문구를 요청하지 않으며 단독으로 XLM을 이동할 수 없습니다.",
    "hi": "अपना Stellar वॉलेट कनेक्ट करें। HAVKAR एक समीक्षा योग्य भुगतान तैयार करता है; केवल आपका वॉलेट गुप्त कुंजी रखता है और प्रत्येक हस्ताक्षर को स्वीकृत करना होगा। HAVKAR कभी रिकवरी वाक्यांश नहीं माँगता और अकेले आपके XLM नहीं हटा सकता।",
    "ru": "Подключите свой кошелёк Stellar. HAVKAR готовит проверяемый платёж; только ваш кошелёк хранит секрет и должен одобрить каждую подпись. HAVKAR никогда не просит фразу восстановления и не может сам переместить ваши XLM.",
    "ckb": "جزدانی Stellarی خۆت ببەستە. HAVKAR پارەدانێکی پێداچوونەوەکراو ئامادە دەکات؛ تەنها جزدانی تۆ نهێنییەکە هەڵدەگرێت و دەبێت هەر واژۆیەک پەسەند بکات. HAVKAR هەرگیز داوای ڕستەی گەڕاندنەوە ناکات و ناتوانێت بەتەنها XLMەکانت بجوڵێنێت.",
    "kmr": "Cüzdanê xwe yê Stellar girêbide. HAVKAR dravdaneke kontrolkirî amade dike; tenê cüzdanê te veşartî digire û divê her îmzekirinê pejirîne. HAVKAR qet hevokek vegerandinê naxwaze û nikare bi serê xwe XLM-ên te biguherîne.",
    "tr": "Kendi Stellar cüzdanınızı bağlayın. HAVKAR incelenebilir bir ödeme hazırlar; sırrı yalnızca cüzdanınız tutar ve her imzayı onaylaması gerekir. HAVKAR asla kurtarma ifadesi istemez ve XLM’inizi tek başına taşıyamaz.",
    "ar": "اربط محفظة Stellar الخاصة بك. تُعدّ HAVKAR دفعة قابلة للمراجعة؛ محفظتك وحدها تحتفظ بالسر ويجب أن توافق على كل توقيع. لا تطلب HAVKAR أبدًا عبارة استرداد ولا يمكنها نقل XLM بمفردها.",
    "fa": "کیف‌پول Stellar خودتان را متصل کنید. هاوکار یک پرداخت قابل‌بازبینی آماده می‌کند؛ فقط کیف‌پول شما کلید محرمانه را نگه می‌دارد و باید هر امضا را تأیید کند. هاوکار هرگز عبارت بازیابی نمی‌خواهد و به‌تنهایی نمی‌تواند XLM شما را جابه‌جا کند.",
    "ur": "اپنا Stellar والیٹ جوڑیں۔ HAVKAR ایک قابلِ جائزہ ادائیگی تیار کرتا ہے؛ صرف آپ کا والیٹ راز رکھتا ہے اور ہر دستخط منظور کرنا ہوگا۔ HAVKAR کبھی ریکوری فقرہ نہیں مانگتا اور اکیلے آپ کے XLM منتقل نہیں کر سکتا۔"
  },
  "Stellar · non-custodial": {
    "en": "Stellar · non-custodial",
    "it": "Stellar · non custodiale",
    "de": "Stellar · nicht verwahrend",
    "fr": "Stellar · non dépositaire",
    "es": "Stellar · no custodial",
    "pt": "Stellar · não custodial",
    "nl": "Stellar · non-custodiaal",
    "sv": "Stellar · icke-förvaring",
    "pl": "Stellar · bez opieki",
    "id": "Stellar · non-kustodial",
    "zh": "Stellar · 非托管",
    "ja": "Stellar · ノンカストディアル",
    "ko": "Stellar · 비수탁",
    "hi": "Stellar · गैर-कस्टोडियल",
    "ru": "Stellar · некастодиальный",
    "ckb": "Stellar · ناپارێزراو",
    "kmr": "Stellar · ne-parastî",
    "tr": "Stellar · saklamasız",
    "ar": "Stellar · غير وصائي",
    "fa": "استلار · غیرامانی",
    "ur": "Stellar · نان کسٹوڈیل"
  }
};
      var api = root.HAVKAR_UI_I18N21;
      if(!api || !api.pack) return;
      var orig = api.pack.bind(api);
      api.pack = function(lang){
        var base = orig(lang) || {};
        var code = String(lang||'en');
        Object.keys(semanticExtra).forEach(function(en){
          if(semanticExtra[en][code]) base[en] = semanticExtra[en][code];
        });
        return base;
      };
    } catch(_e){}
  })();


  /* Settings hub keys + smart translator + support chrome (21 langs) */
  (function(){
    try {
      var settingsSmartExtra = {"settings":{"en":"Settings","it":"Impostazioni","de":"Einstellungen","fr":"Paramètres","es":"Ajustes","pt":"Definições","nl":"Instellingen","sv":"Inställningar","pl":"Ustawienia","id":"Pengaturan","zh":"设置","ja":"設定","ko":"설정","hi":"सेटिंग्स","ru":"Настройки","ckb":"ڕێکخستنەکان","kmr":"Mîheng","tr":"Ayarlar","ar":"الإعدادات","fa":"تنظیمات","ur":"ترتیبات"},"settingsHubSubtitle":{"en":"Language, support, about, account, and privacy","it":"Lingua, supporto, informazioni, account e privacy","de":"Sprache, Support, Über, Konto und Datenschutz","fr":"Langue, assistance, à propos, compte et confidentialité","es":"Idioma, soporte, acerca de, cuenta y privacidad","pt":"Idioma, suporte, sobre, conta e privacidade","nl":"Taal, ondersteuning, over, account en privacy","sv":"Språk, support, om, konto och integritet","pl":"Język, wsparcie, o nas, konto i prywatność","id":"Bahasa, dukungan, tentang, akun, dan privasi","zh":"语言、支持、关于、账户与隐私","ja":"言語、サポート、概要、アカウント、プライバシー","ko":"언어, 지원, 소개, 계정 및 개인정보","hi":"भाषा, सहायता, परिचय, खाता और गोपनीयता","ru":"Язык, поддержка, о сервисе, аккаунт и конфиденциальность","ckb":"زمان، پشتگیری، دەربارە، هەژمار و تایبەتمەندی","kmr":"Ziman, piştgirî, der barê, hesab û nepenîtî","tr":"Dil, destek, hakkında, hesap ve gizlilik","ar":"اللغة والدعم وحول والحساب والخصوصية","fa":"زبان، پشتیبانی، درباره، حساب و حریم خصوصی","ur":"زبان، سپورٹ، تعارف، اکاؤنٹ اور رازداری"},"searchSettings":{"en":"Search settings","it":"Cerca impostazioni","de":"Einstellungen suchen","fr":"Rechercher des paramètres","es":"Buscar ajustes","pt":"Pesquisar definições","nl":"Instellingen zoeken","sv":"Sök inställningar","pl":"Szukaj ustawień","id":"Cari pengaturan","zh":"搜索设置","ja":"設定を検索","ko":"설정 검색","hi":"सेटिंग खोजें","ru":"Поиск настроек","ckb":"گەڕان لە ڕێکخستنەکان","kmr":"Mîhengan bigere","tr":"Ayarlarda ara","ar":"البحث في الإعدادات","fa":"جست‌وجوی تنظیمات","ur":"ترتیبات تلاش کریں"},"languageAndSmartTranslateHint":{"en":"21 languages and translation preferences","it":"21 lingue e preferenze di traduzione","de":"21 Sprachen und Übersetzungs­einstellungen","fr":"21 langues et préférences de traduction","es":"21 idiomas y preferencias de traducción","pt":"21 idiomas e preferências de tradução","nl":"21 talen en vertaalvoorkeuren","sv":"21 språk och översättningsinställningar","pl":"21 języków i preferencje tłumaczenia","id":"21 bahasa dan preferensi terjemahan","zh":"21 种语言与翻译偏好","ja":"21言語と翻訳設定","ko":"21개 언어 및 번역 환경설정","hi":"21 भाषाएँ और अनुवाद प्राथमिकताएँ","ru":"21 язык и настройки перевода","ckb":"٢١ زمان و هەڵبژاردەی وەرگێڕان","kmr":"21 ziman û vebijarkên wergerê","tr":"21 dil ve çeviri tercihleri","ar":"21 لغة وتفضيلات الترجمة","fa":"۲۱ زبان و ترجیحات ترجمه","ur":"۲۱ زبانیں اور ترجمہ کی ترجیحات"},"supportCenterHint":{"en":"Help, tickets, and contact support","it":"Aiuto, ticket e contatta il supporto","de":"Hilfe, Tickets und Support kontaktieren","fr":"Aide, tickets et contacter l’assistance","es":"Ayuda, tickets y contactar soporte","pt":"Ajuda, tickets e contactar o suporte","nl":"Help, tickets en contact met support","sv":"Hjälp, ärenden och kontakta support","pl":"Pomoc, zgłoszenia i kontakt z pomocą","id":"Bantuan, tiket, dan hubungi dukungan","zh":"帮助、工单与联系支持","ja":"ヘルプ、チケット、サポート連絡","ko":"도움말, 티켓 및 지원 문의","hi":"सहायता, टिकट और सपोर्ट से संपर्क","ru":"Справка, обращения и связь с поддержкой","ckb":"یارمەتی، تیکێت و پەیوەندی پشتگیری","kmr":"Alîkarî, ticket û têkilî bi piştgiriyê","tr":"Yardım, talepler ve destek iletişimi","ar":"المساعدة والتذاكر والتواصل مع الدعم","fa":"راهنما، تیکت و تماس با پشتیبانی","ur":"مدد، ٹکٹس اور سپورٹ سے رابطہ"},"aboutHavkarHint":{"en":"Platform, legal pages, and app version","it":"Piattaforma, pagine legali e versione app","de":"Plattform, rechtliche Seiten und App-Version","fr":"Plateforme, pages légales et version de l’app","es":"Plataforma, páginas legales y versión de la app","pt":"Plataforma, páginas legais e versão da app","nl":"Platform, juridische pagina’s en appversie","sv":"Plattform, juridiska sidor och appversion","pl":"Platforma, strony prawne i wersja aplikacji","id":"Platform, halaman hukum, dan versi aplikasi","zh":"平台、法律页面与应用版本","ja":"プラットフォーム、法務ページ、アプリ版","ko":"플랫폼, 법률 페이지 및 앱 버전","hi":"प्लेटफ़ॉर्म, कानूनी पृष्ठ और ऐप संस्करण","ru":"Платформа, юридические страницы и версия приложения","ckb":"پلاتفۆرم، لاپەڕە یاساییەکان و وەشانی ئەپ","kmr":"Platform, rûpelên qanûnî û guhertoya sepê","tr":"Platform, yasal sayfalar ve uygulama sürümü","ar":"المنصة والصفحات القانونية وإصدار التطبيق","fa":"پلتفرم، صفحات حقوقی و نسخهٔ برنامه","ur":"پلیٹ فارم، قانونی صفحات اور ایپ ورژن"},"hubAccountIdentity":{"en":"Account & identity","it":"Account e identità","de":"Konto & Identität","fr":"Compte et identité","es":"Cuenta e identidad","pt":"Conta e identidade","nl":"Account en identiteit","sv":"Konto och identitet","pl":"Konto i tożsamość","id":"Akun & identitas","zh":"账户与身份","ja":"アカウントと身分","ko":"계정 및 신원","hi":"खाता और पहचान","ru":"Аккаунт и личность","ckb":"هەژمار و ناسنامە","kmr":"Hesab û nasname","tr":"Hesap ve kimlik","ar":"الحساب والهوية","fa":"حساب و هویت","ur":"اکاؤنٹ اور شناخت"},"hubPersonalize":{"en":"Settings & personalization","it":"Impostazioni e personalizzazione","de":"Einstellungen & Personalisierung","fr":"Paramètres et personnalisation","es":"Ajustes y personalización","pt":"Definições e personalização","nl":"Instellingen en personalisatie","sv":"Inställningar och personalisering","pl":"Ustawienia i personalizacja","id":"Pengaturan & personalisasi","zh":"设置与个性化","ja":"設定とパーソナライズ","ko":"설정 및 개인화","hi":"सेटिंग्स और वैयक्तिकरण","ru":"Настройки и персонализация","ckb":"ڕێکخستن و کەسیکردن","kmr":"Mîheng û kesanekirin","tr":"Ayarlar ve kişiselleştirme","ar":"الإعدادات والتخصيص","fa":"تنظیمات و شخصی‌سازی","ur":"ترتیبات اور ذاتی سازی"},"hubMyActivity":{"en":"My activity","it":"La mia attività","de":"Meine Aktivität","fr":"Mon activité","es":"Mi actividad","pt":"A minha atividade","nl":"Mijn activiteit","sv":"Min aktivitet","pl":"Moja aktywność","id":"Aktivitas saya","zh":"我的动态","ja":"自分のアクティビティ","ko":"내 활동","hi":"मेरी गतिविधि","ru":"Моя активность","ckb":"چالاکیی من","kmr":"Çalakiya min","tr":"Etkinliğim","ar":"نشاطي","fa":"فعالیت من","ur":"میری سرگرمی"},"hubFinance":{"en":"Finance","it":"Finanze","de":"Finanzen","fr":"Finance","es":"Finanzas","pt":"Finanças","nl":"Financiën","sv":"Ekonomi","pl":"Finanse","id":"Keuangan","zh":"财务","ja":"財務","ko":"금융","hi":"वित्त","ru":"Финансы","ckb":"دارایی","kmr":"Darayî","tr":"Finans","ar":"المالية","fa":"مالی","ur":"مالیات"},"hubSecurity":{"en":"Security & privacy","it":"Sicurezza e privacy","de":"Sicherheit & Datenschutz","fr":"Sécurité et confidentialité","es":"Seguridad y privacidad","pt":"Segurança e privacidade","nl":"Beveiliging en privacy","sv":"Säkerhet och integritet","pl":"Bezpieczeństwo i prywatność","id":"Keamanan & privasi","zh":"安全与隐私","ja":"セキュリティとプライバシー","ko":"보안 및 개인정보","hi":"सुरक्षा और गोपनीयता","ru":"Безопасность и конфиденциальность","ckb":"ئاسایش و تایبەتمەندی","kmr":"Ewlehî û nepenîtî","tr":"Güvenlik ve gizlilik","ar":"الأمان والخصوصية","fa":"امنیت و حریم خصوصی","ur":"سیکیورٹی اور رازداری"},"hubSupportAbout":{"en":"Support & about","it":"Supporto e informazioni","de":"Support & Über","fr":"Assistance et à propos","es":"Soporte y acerca de","pt":"Suporte e sobre","nl":"Ondersteuning en over","sv":"Support och om","pl":"Wsparcie i o nas","id":"Dukungan & tentang","zh":"支持与关于","ja":"サポートと概要","ko":"지원 및 소개","hi":"सहायता और परिचय","ru":"Поддержка и о сервисе","ckb":"پشتگیری و دەربارە","kmr":"Piştgirî û der barê","tr":"Destek ve hakkında","ar":"الدعم وحول","fa":"پشتیبانی و درباره","ur":"سپورٹ اور تعارف"},"hubAdmin":{"en":"Exclusive management","it":"Gestione esclusiva","de":"Exklusive Verwaltung","fr":"Gestion exclusive","es":"Gestión exclusiva","pt":"Gestão exclusiva","nl":"Exclusief beheer","sv":"Exklusiv hantering","pl":"Zarządzanie ekskluzywne","id":"Manajemen eksklusif","zh":"专属管理","ja":"専用管理","ko":"전용 관리","hi":"विशेष प्रबंधन","ru":"Эксклюзивное управление","ckb":"بەڕێوەبردنی تایبەت","kmr":"Rêveberiya taybet","tr":"Özel yönetim","ar":"إدارة حصرية","fa":"مدیریت اختصاصی","ur":"خصوصی انتظام"},"Translate":{"en":"Translate","it":"Traduci","de":"Übersetzen","fr":"Traduire","es":"Traducir","pt":"Traduzir","nl":"Vertalen","sv":"Översätt","pl":"Przetłumacz","id":"Terjemahkan","zh":"翻译","ja":"翻訳","ko":"번역","hi":"अनुवाद करें","ru":"Перевести","ckb":"وەرگێڕان","kmr":"Wergerîne","tr":"Çevir","ar":"ترجمة","fa":"ترجمه","ur":"ترجمہ"},"View original":{"en":"View original","it":"Vedi originale","de":"Original anzeigen","fr":"Voir l’original","es":"Ver original","pt":"Ver original","nl":"Origineel tonen","sv":"Visa original","pl":"Pokaż oryginał","id":"Lihat asli","zh":"查看原文","ja":"原文を表示","ko":"원문 보기","hi":"मूल देखें","ru":"Показать оригинал","ckb":"بینینی بنەڕەت","kmr":"Resenî nîşan bide","tr":"Orijinali göster","ar":"عرض الأصل","fa":"مشاهدهٔ اصل","ur":"اصل دیکھیں"},"Show translation":{"en":"Show translation","it":"Mostra traduzione","de":"Übersetzung anzeigen","fr":"Afficher la traduction","es":"Mostrar traducción","pt":"Mostrar tradução","nl":"Vertaling tonen","sv":"Visa översättning","pl":"Pokaż tłumaczenie","id":"Tampilkan terjemahan","zh":"显示译文","ja":"翻訳を表示","ko":"번역 보기","hi":"अनुवाद दिखाएँ","ru":"Показать перевод","ckb":"پیشاندانی وەرگێڕان","kmr":"Wergêrê nîşan bide","tr":"Çeviriyi göster","ar":"عرض الترجمة","fa":"نمایش ترجمه","ur":"ترجمہ دکھائیں"},"Smart translation":{"en":"Smart translation","it":"Traduzione smart","de":"Smarte Übersetzung","fr":"Traduction intelligente","es":"Traducción inteligente","pt":"Tradução inteligente","nl":"Slimme vertaling","sv":"Smart översättning","pl":"Inteligentne tłumaczenie","id":"Terjemahan cerdas","zh":"智能翻译","ja":"スマート翻訳","ko":"스마트 번역","hi":"स्मार्ट अनुवाद","ru":"Умный перевод","ckb":"وەرگێڕانی زیرەک","kmr":"Wergera jîr","tr":"Akıllı çeviri","ar":"الترجمة الذكية","fa":"ترجمهٔ هوشمند","ur":"سمارٹ ترجمہ"},"Translate with HAVKAR":{"en":"Translate with HAVKAR","it":"Traduci con HAVKAR","de":"Mit HAVKAR übersetzen","fr":"Traduire avec HAVKAR","es":"Traducir con HAVKAR","pt":"Traduzir com HAVKAR","nl":"Vertalen met HAVKAR","sv":"Översätt med HAVKAR","pl":"Tłumacz z HAVKAR","id":"Terjemahkan dengan HAVKAR","zh":"使用 HAVKAR 翻译","ja":"HAVKARで翻訳","ko":"HAVKAR로 번역","hi":"HAVKAR से अनुवाद करें","ru":"Перевести через HAVKAR","ckb":"وەرگێڕان لەگەڵ HAVKAR","kmr":"Bi HAVKAR wergerîne","tr":"HAVKAR ile çevir","ar":"الترجمة عبر HAVKAR","fa":"ترجمه با هاوکار","ur":"HAVKAR سے ترجمہ"},"Offline UI only (no auto API spend)":{"en":"Offline UI only (no auto API spend)","it":"Solo UI offline (nessun consumo API automatico)","de":"Nur Offline-UI (kein automatischer API-Verbrauch)","fr":"UI hors ligne uniquement (pas de dépense API auto)","es":"Solo UI sin conexión (sin gasto API automático)","pt":"Apenas UI offline (sem gasto automático de API)","nl":"Alleen offline-UI (geen automatische API-kosten)","sv":"Endast offline-UI (ingen automatisk API-förbrukning)","pl":"Tylko UI offline (bez automatycznego zużycia API)","id":"Hanya UI offline (tanpa pemakaian API otomatis)","zh":"仅离线界面（不自动消耗 API）","ja":"オフラインUIのみ（API自動消費なし）","ko":"오프라인 UI만(자동 API 사용 없음)","hi":"केवल ऑफ़लाइन UI (कोई स्वतः API खर्च नहीं)","ru":"Только офлайн-интерфейс (без авторасхода API)","ckb":"تەنها UIی ئۆفلاین (بێ خەرجی ئۆتۆماتیکی API)","kmr":"Tenê UI ya offline (bê xerca API ya otomatîk)","tr":"Yalnızca çevrimdışı arayüz (otomatik API harcaması yok)","ar":"واجهة دون اتصال فقط (بدون استهلاك API تلقائي)","fa":"فقط رابط آفلاین (بدون مصرف خودکار API)","ur":"صرف آف لائن UI (بغیر خودکار API خرچ)"},"Live UI translation (uses Google Translation quota)":{"en":"Live UI translation (uses Google Translation quota)","it":"Traduzione UI live (usa la quota Google Translation)","de":"Live-UI-Übersetzung (nutzt Google-Translation-Kontingent)","fr":"Traduction UI en direct (utilise le quota Google Translation)","es":"Traducción UI en vivo (usa la cuota de Google Translation)","pt":"Tradução UI em direto (usa a quota Google Translation)","nl":"Live UI-vertaling (gebruikt Google Translation-quota)","sv":"Live UI-översättning (använder Google Translation-kvot)","pl":"Tłumaczenie UI na żywo (zużywa limit Google Translation)","id":"Terjemahan UI langsung (memakai kuota Google Translation)","zh":"实时界面翻译（使用 Google Translation 配额）","ja":"ライブUI翻訳（Google Translationの枠を使用）","ko":"실시간 UI 번역(Google Translation 할당량 사용)","hi":"लाइव UI अनुवाद (Google Translation कोटा उपयोग)","ru":"Живой перевод интерфейса (квота Google Translation)","ckb":"وەرگێڕانی UIی ڕاستەوخۆ (کۆتای Google Translation بەکاردەهێنێت)","kmr":"Wergera UI ya zindî (kotaya Google Translation bi kar tîne)","tr":"Canlı arayüz çevirisi (Google Translation kotasını kullanır)","ar":"ترجمة واجهة مباشرة (تستخدم حصة Google Translation)","fa":"ترجمهٔ زندهٔ رابط (مصرف سهمیه Google Translation)","ur":"لائیو UI ترجمہ (Google Translation کوٹہ استعمال)"},"Ask before translating listings":{"en":"Ask before translating listings","it":"Chiedi prima di tradurre gli annunci","de":"Vor dem Übersetzen von Angeboten nachfragen","fr":"Demander avant de traduire les annonces","es":"Preguntar antes de traducir anuncios","pt":"Perguntar antes de traduzir anúncios","nl":"Vragen vóór vertalen van advertenties","sv":"Fråga innan annonser översätts","pl":"Pytaj przed tłumaczeniem ogłoszeń","id":"Tanya sebelum menerjemahkan listing","zh":"翻译列表前先询问","ja":"出品の翻訳前に確認する","ko":"목록 번역 전 묻기","hi":"लिस्टिंग अनुवाद से पहले पूछें","ru":"Спрашивать перед переводом объявлений","ckb":"پێش وەرگێڕانی ئاهەنگەکان بپرسە","kmr":"Berî wergerandina lîsteyan bipirse","tr":"İlanları çevirmeden önce sor","ar":"السؤال قبل ترجمة الإعلانات","fa":"پرسش قبل از ترجمهٔ آگهی‌ها","ur":"لسٹنگ ترجمہ سے پہلے پوچھیں"},"How can we help you?":{"en":"How can we help you?","it":"Come possiamo aiutarti?","de":"Wie können wir helfen?","fr":"Comment pouvons-nous vous aider ?","es":"¿Cómo podemos ayudarte?","pt":"Como podemos ajudar?","nl":"Hoe kunnen we helpen?","sv":"Hur kan vi hjälpa dig?","pl":"Jak możemy pomóc?","id":"Bagaimana kami dapat membantu?","zh":"我们能如何帮助您？","ja":"どのようにお手伝いできますか？","ko":"무엇을 도와드릴까요?","hi":"हम आपकी कैसे मदद कर सकते हैं?","ru":"Чем мы можем помочь?","ckb":"چۆن دەتوانین یارمەتیت بدەین؟","kmr":"Em çawa dikarin alîkariya te bikin?","tr":"Size nasıl yardımcı olabiliriz?","ar":"كيف يمكننا مساعدتك؟","fa":"چطور می‌توانیم کمک کنیم؟","ur":"ہم آپ کی کیسے مدد کر سکتے ہیں؟"},"Official Support":{"en":"Official Support","it":"Supporto ufficiale","de":"Offizieller Support","fr":"Assistance officielle","es":"Soporte oficial","pt":"Suporte oficial","nl":"Officiële ondersteuning","sv":"Officiell support","pl":"Oficjalne wsparcie","id":"Dukungan resmi","zh":"官方支持","ja":"公式サポート","ko":"공식 지원","hi":"आधिकारिक सहायता","ru":"Официальная поддержка","ckb":"پشتگیری فەرمی","kmr":"Piştgiriya fermî","tr":"Resmi destek","ar":"الدعم الرسمي","fa":"پشتیبانی رسمی","ur":"سرکاری سپورٹ"},"Send support request":{"en":"Send support request","it":"Invia richiesta di supporto","de":"Supportanfrage senden","fr":"Envoyer une demande d’assistance","es":"Enviar solicitud de soporte","pt":"Enviar pedido de suporte","nl":"Ondersteuningsverzoek sturen","sv":"Skicka supportförfrågan","pl":"Wyślij zgłoszenie do pomocy","id":"Kirim permintaan dukungan","zh":"发送支持请求","ja":"サポートリクエストを送信","ko":"지원 요청 보내기","hi":"सहायता अनुरोध भेजें","ru":"Отправить обращение в поддержку","ckb":"ناردنی داواکاری پشتگیری","kmr":"Daxwaza piştgiriyê bişîne","tr":"Destek talebi gönder","ar":"إرسال طلب دعم","fa":"ارسال درخواست پشتیبانی","ur":"سپورٹ درخواست بھیجیں"},"Translate this content into your language?":{"en":"Translate this content into your language?","it":"Tradurre questo contenuto nella tua lingua?","de":"Diesen Inhalt in Ihre Sprache übersetzen?","fr":"Traduire ce contenu dans votre langue ?","es":"¿Traducir este contenido a tu idioma?","pt":"Traduzir este conteúdo para o seu idioma?","nl":"Deze inhoud naar jouw taal vertalen?","sv":"Översätt detta innehåll till ditt språk?","pl":"Przetłumaczyć tę treść na Twój język?","id":"Terjemahkan konten ini ke bahasa Anda?","zh":"将此内容翻译成您的语言？","ja":"この内容をご利用言語に翻訳しますか？","ko":"이 내용을 사용 언어로 번역할까요?","hi":"क्या इस सामग्री का आपकी भाषा में अनुवाद करें?","ru":"Перевести этот текст на ваш язык?","ckb":"ئەم ناوەڕۆکە بۆ زمانەکەت وەربگێڕدرێت؟","kmr":"Vê naverokê bo zimanê te wergerînin?","tr":"Bu içeriği dilinize çevrilsin mi?","ar":"هل نترجم هذا المحتوى إلى لغتك؟","fa":"این محتوا به زبان شما ترجمه شود؟","ur":"کیا اس مواد کا آپ کی زبان میں ترجمہ کریں؟"},"Translating…":{"en":"Translating…","it":"Traduzione…","de":"Übersetze…","fr":"Traduction…","es":"Traduciendo…","pt":"A traduzir…","nl":"Vertalen…","sv":"Översätter…","pl":"Tłumaczenie…","id":"Menerjemahkan…","zh":"正在翻译…","ja":"翻訳中…","ko":"번역 중…","hi":"अनुवाद हो रहा है…","ru":"Перевод…","ckb":"وەرگێڕان…","kmr":"Tê wergerandin…","tr":"Çevriliyor…","ar":"جارٍ الترجمة…","fa":"در حال ترجمه…","ur":"ترجمہ ہو رہا ہے…"},"Translation failed.":{"en":"Translation failed.","it":"Traduzione non riuscita.","de":"Übersetzung fehlgeschlagen.","fr":"Échec de la traduction.","es":"Error de traducción.","pt":"A tradução falhou.","nl":"Vertaling mislukt.","sv":"Översättning misslyckades.","pl":"Tłumaczenie nie powiodło się.","id":"Terjemahan gagal.","zh":"翻译失败。","ja":"翻訳に失敗しました。","ko":"번역에 실패했습니다.","hi":"अनुवाद विफल।","ru":"Перевод не удался.","ckb":"وەرگێڕان سەرکەوتوو نەبوو.","kmr":"Werger bi ser neket.","tr":"Çeviri başarısız.","ar":"فشلت الترجمة.","fa":"ترجمه ناموفق بود.","ur":"ترجمہ ناکام۔"},"Translation limit reached. Try again later.":{"en":"Translation limit reached. Try again later.","it":"Limite di traduzione raggiunto. Riprova più tardi.","de":"Übersetzungslimit erreicht. Später erneut versuchen.","fr":"Limite de traduction atteinte. Réessayez plus tard.","es":"Límite de traducción alcanzado. Inténtalo más tarde.","pt":"Limite de tradução atingido. Tente mais tarde.","nl":"Vertaallimiet bereikt. Probeer later opnieuw.","sv":"Översättningsgräns nådd. Försök igen senare.","pl":"Osiągnięto limit tłumaczeń. Spróbuj później.","id":"Batas terjemahan tercapai. Coba lagi nanti.","zh":"已达翻译限额。请稍后再试。","ja":"翻訳上限に達しました。後でもう一度お試しください。","ko":"번역 한도에 도달했습니다. 나중에 다시 시도하세요.","hi":"अनुवाद सीमा पूरी। बाद में पुनः प्रयास करें।","ru":"Достигнут лимит перевода. Попробуйте позже.","ckb":"سنووری وەرگێڕان گەیشت. دواتر هەوڵبدەوە.","kmr":"Sînorê wergerê hate gihîştin. Paşê dîsa biceribîne.","tr":"Çeviri sınırına ulaşıldı. Daha sonra yeniden deneyin.","ar":"تم بلوغ حد الترجمة. حاول لاحقًا.","fa":"سقف ترجمه پر شد. بعداً دوباره تلاش کنید.","ur":"ترجمہ کی حد پوری۔ بعد میں دوبارہ کوشش کریں۔"},"Already in your language":{"en":"Already in your language","it":"Già nella tua lingua","de":"Bereits in Ihrer Sprache","fr":"Déjà dans votre langue","es":"Ya está en tu idioma","pt":"Já no seu idioma","nl":"Al in jouw taal","sv":"Redan på ditt språk","pl":"Już w Twoim języku","id":"Sudah dalam bahasa Anda","zh":"已是您的语言","ja":"すでにご利用言語です","ko":"이미 사용 언어입니다","hi":"पहले से आपकी भाषा में","ru":"Уже на вашем языке","ckb":"پێشتر بە زمانەکەتە","kmr":"Jixwe di zimanê te de ye","tr":"Zaten dilinizde","ar":"بالفعل بلغتك","fa":"از قبل به زبان شماست","ur":"پہلے سے آپ کی زبان میں"},"Cached translation":{"en":"Cached translation","it":"Traduzione in cache","de":"Zwischengespeicherte Übersetzung","fr":"Traduction en cache","es":"Traducción en caché","pt":"Tradução em cache","nl":"Vertaling uit cache","sv":"Cachelagrad översättning","pl":"Tłumaczenie z pamięci podręcznej","id":"Terjemahan dari cache","zh":"缓存译文","ja":"キャッシュ済み翻訳","ko":"캐시된 번역","hi":"कैश अनुवाद","ru":"Перевод из кэша","ckb":"وەرگێڕانی کاش","kmr":"Wergera cache","tr":"Önbellekteki çeviri","ar":"ترجمة مخزّنة مؤقتًا","fa":"ترجمهٔ کش‌شده","ur":"کیش شدہ ترجمہ"},"Translated":{"en":"Translated","it":"Tradotto","de":"Übersetzt","fr":"Traduit","es":"Traducido","pt":"Traduzido","nl":"Vertaald","sv":"Översatt","pl":"Przetłumaczono","id":"Diterjemahkan","zh":"已翻译","ja":"翻訳済み","ko":"번역됨","hi":"अनुवादित","ru":"Переведено","ckb":"وەرگێڕدرا","kmr":"Hat wergerandin","tr":"Çevrildi","ar":"تمت الترجمة","fa":"ترجمه‌شده","ur":"ترجمہ شدہ"},"Choose your preferred HAVKAR language.":{"en":"Choose your preferred HAVKAR language.","it":"Scegli la lingua HAVKAR preferita.","de":"Wählen Sie Ihre bevorzugte HAVKAR-Sprache.","fr":"Choisissez votre langue HAVKAR préférée.","es":"Elige tu idioma HAVKAR preferido.","pt":"Escolha o seu idioma HAVKAR preferido.","nl":"Kies je voorkeurstaal voor HAVKAR.","sv":"Välj ditt föredragna HAVKAR-språk.","pl":"Wybierz preferowany język HAVKAR.","id":"Pilih bahasa HAVKAR pilihan Anda.","zh":"选择您偏好的 HAVKAR 语言。","ja":"希望のHAVKAR言語を選択してください。","ko":"선호하는 HAVKAR 언어를 선택하세요.","hi":"अपनी पसंदीदा HAVKAR भाषा चुनें।","ru":"Выберите предпочитаемый язык HAVKAR.","ckb":"زمانی دڵخوازی HAVKAR هەڵبژێرە.","kmr":"Zimanê HAVKAR ê bijare hilbijêre.","tr":"Tercih ettiğiniz HAVKAR dilini seçin.","ar":"اختر لغة HAVKAR المفضلة لديك.","fa":"زبان ترجیحی هاوکار را انتخاب کنید.","ur":"اپنی پسندیدہ HAVKAR زبان منتخب کریں۔"},"Language Settings":{"en":"Language Settings","it":"Impostazioni lingua","de":"Spracheinstellungen","fr":"Paramètres de langue","es":"Ajustes de idioma","pt":"Definições de idioma","nl":"Taalinstellingen","sv":"Språkinställningar","pl":"Ustawienia języka","id":"Pengaturan bahasa","zh":"语言设置","ja":"言語設定","ko":"언어 설정","hi":"भाषा सेटिंग्स","ru":"Языковые настройки","ckb":"ڕێکخستنی زمان","kmr":"Mîhengên ziman","tr":"Dil ayarları","ar":"إعدادات اللغة","fa":"تنظیمات زبان","ur":"زبان کی ترتیبات"}};
      var aliases = {"Language, support, about, account, and privacy":"settingsHubSubtitle","Search settings":"searchSettings","21 languages and translation preferences":"languageAndSmartTranslateHint","Help, tickets, and contact support":"supportCenterHint","Platform, legal pages, and app version":"aboutHavkarHint","Account & identity":"hubAccountIdentity","Settings & personalization":"hubPersonalize","My activity":"hubMyActivity","Finance":"hubFinance","Exclusive management":"hubAdmin","Support & about":"hubSupportAbout"};
      var api = root.HAVKAR_UI_I18N21;
      if(!api || !api.pack) return;
      var orig = api.pack.bind(api);
      api.pack = function(lang){
        var base = orig(lang) || {};
        var code = String(lang||'en');
        
      var appearanceExtra = {
        "appearance":{"en":"Appearance","it":"Aspetto","de":"Darstellung","fr":"Apparence","es":"Apariencia","pt":"Aparência","nl":"Weergave","sv":"Utseende","pl":"Wygląd","id":"Tampilan","zh":"外观","ja":"外観","ko":"모양","hi":"दिखावट","ru":"Оформление","ckb":"دەرکەوتن","kmr":"Xuyanî","tr":"Görünüm","ar":"المظهر","fa":"ظاهر برنامه","ur":"ظاہری شکل"},
        "appearanceHint":{"en":"Light, dark, or follow this device. Saved on this browser.","it":"Chiaro, scuro o come il dispositivo. Salvato in questo browser.","de":"Hell, dunkel oder Geräteeinstellung. In diesem Browser gespeichert.","fr":"Clair, sombre ou suivre l’appareil. Enregistré sur ce navigateur.","es":"Claro, oscuro o seguir el dispositivo. Guardado en este navegador.","pt":"Claro, escuro ou seguir o dispositivo. Guardado neste browser.","nl":"Licht, donker of apparaat volgen. Opgeslagen in deze browser.","sv":"Ljust, mörkt eller följ enheten. Sparat i den här webbläsaren.","pl":"Jasny, ciemny lub jak na urządzeniu. Zapisane w tej przeglądarce.","id":"Terang, gelap, atau ikuti perangkat. Disimpan di browser ini.","zh":"浅色、深色或跟随设备。保存在此浏览器。","ja":"ライト、ダーク、または端末に合わせる。このブラウザに保存。","ko":"밝게, 어둡게 또는 기기 따름. 이 브라우저에 저장.","hi":"हल्का, गहरा, या डिवाइस के अनुसार। इस ब्राउज़र में सहेजा गया।","ru":"Светлая, тёмная или как на устройстве. Сохраняется в этом браузере.","ckb":"ڕوون، تاریک، یان بەپێی ئامێر. لەم وێبگەڕەدا پاشەکەوت دەکرێت.","kmr":"Ronî, tarî, an li gorî amûrê. Di vê gerokê de tê tomarkirin.","tr":"Açık, koyu veya cihazı izle. Bu tarayıcıda kaydedilir.","ar":"فاتح أو داكن أو حسب الجهاز. يُحفظ في هذا المتصفح.","fa":"روشن، تاریک، یا مطابق دستگاه. در این مرورگر ذخیره می‌شود.","ur":"روشن، تاریک، یا ڈیوائس کے مطابق۔ اس براؤزر میں محفوظ۔"},
        "appearanceLight":{"en":"Light","it":"Chiaro","de":"Hell","fr":"Clair","es":"Claro","pt":"Claro","nl":"Licht","sv":"Ljust","pl":"Jasny","id":"Terang","zh":"浅色","ja":"ライト","ko":"밝게","hi":"हल्का","ru":"Светлая","ckb":"ڕوون","kmr":"Ronî","tr":"Açık","ar":"فاتح","fa":"روشن","ur":"روشن"},
        "appearanceDark":{"en":"Dark","it":"Scuro","de":"Dunkel","fr":"Sombre","es":"Oscuro","pt":"Escuro","nl":"Donker","sv":"Mörkt","pl":"Ciemny","id":"Gelap","zh":"深色","ja":"ダーク","ko":"어둡게","hi":"गहरा","ru":"Тёмная","ckb":"تاریک","kmr":"Tarî","tr":"Koyu","ar":"داكن","fa":"تاریک","ur":"تاریک"},
        "appearanceSystem":{"en":"Follow device","it":"Come il dispositivo","de":"Gerät folgen","fr":"Suivre l’appareil","es":"Seguir dispositivo","pt":"Seguir dispositivo","nl":"Apparaat volgen","sv":"Följ enhet","pl":"Jak urządzenie","id":"Ikuti perangkat","zh":"跟随设备","ja":"端末に合わせる","ko":"기기 따름","hi":"डिवाइस के अनुसार","ru":"Как на устройстве","ckb":"بەپێی ئامێر","kmr":"Li gorî amûrê","tr":"Cihazı izle","ar":"حسب الجهاز","fa":"مطابق دستگاه","ur":"ڈیوائس کے مطابق"},
        "appearanceSyncNote":{"en":"Preference is saved on this device and to your HAVKAR account when signed in (survives logout/login).","it":"La preferenza è salvata su questo dispositivo. La sincronizzazione account tra dispositivi non è ancora disponibile.","de":"Die Einstellung wird auf diesem Gerät gespeichert. Kontosync für Darstellung gibt es noch nicht.","fr":"La préférence est enregistrée sur cet appareil. La sync compte multi-appareils n’est pas encore disponible.","es":"La preferencia se guarda en este dispositivo. La sincronización de cuenta entre dispositivos aún no está disponible.","pt":"A preferência fica neste dispositivo. A sincronização de conta entre dispositivos ainda não está disponível.","nl":"Voorkeur wordt op dit apparaat bewaard. Account-sync tussen apparaten is nog niet beschikbaar.","sv":"Inställningen sparas på den här enheten. Kontosynk mellan enheter finns inte ännu.","pl":"Preferencja jest zapisana na tym urządzeniu. Synchronizacja konta między urządzeniami nie jest jeszcze dostępna.","id":"Preferensi disimpan di perangkat ini. Sinkronisasi akun lintas perangkat belum tersedia.","zh":"偏好保存在此设备。跨设备账户同步外观尚未提供。","ja":"設定はこの端末に保存されます。外観のアカウント同期は未対応です。","ko":"환경설정은 이 기기에 저장됩니다. 모양의 계정 동기화는 아직 없습니다.","hi":"वरीयता इस डिवाइस पर संग्रहीत है। दिखावट के लिए क्रॉस-डिवाइस खाता सिंक अभी उपलब्ध नहीं।","ru":"Настройка хранится на этом устройстве. Синхронизация оформления через аккаунт пока недоступна.","ckb":"هەڵبژاردە لەم ئامێرەدا پاشەکەوت دەکرێت. هاوکاتکردنی هەژمار بۆ دەرکەوتن هێشتا بەردەست نییە.","kmr":"Vebijark li ser vê amûrê tê tomarkirin. Senkronîzasyona hesabê bo xuyanîyê hîn tune.","tr":"Tercih bu cihazda saklanır. Görünüm için hesaplar arası senkron henüz yok.","ar":"يُحفظ التفضيل على هذا الجهاز. مزامنة الحساب للمظهر عبر الأجهزة غير متاحة بعد.","fa":"ترجیح روی این دستگاه و در حساب HAVKAR (پس از ورود) ذخیره می‌شود و پس از خروج/ورود باقی می‌ماند.","ur":"ترجیح اس ڈیوائس پر محفوظ ہے۔ ظاہری شکل کی اکاؤنٹ سنک ابھی دستیاب نہیں۔"},
        "Appearance, location, notifications, and privacy":{"en":"Appearance, location, notifications, and privacy","it":"Aspetto, posizione, notifiche e privacy","de":"Darstellung, Standort, Benachrichtigungen und Datenschutz","fr":"Apparence, localisation, notifications et confidentialité","es":"Apariencia, ubicación, notificaciones y privacidad","pt":"Aparência, localização, notificações e privacidade","nl":"Weergave, locatie, meldingen en privacy","sv":"Utseende, plats, aviseringar och integritet","pl":"Wygląd, lokalizacja, powiadomienia i prywatność","id":"Tampilan, lokasi, notifikasi, dan privasi","zh":"外观、位置、通知与隐私","ja":"外観、位置情報、通知、プライバシー","ko":"모양, 위치, 알림 및 개인정보","hi":"दिखावट, स्थान, सूचनाएँ और गोपनीयता","ru":"Оформление, геолокация, уведомления и конфиденциальность","ckb":"دەرکەوتن، شوێن، ئاگاداری و تایبەتمەندی","kmr":"Xuyanî, cîh, agahdarî û nepenîtî","tr":"Görünüm, konum, bildirimler ve gizlilik","ar":"المظهر والموقع والإشعارات والخصوصية","fa":"ظاهر، موقعیت، اعلان‌ها و حریم خصوصی","ur":"ظاہری شکل، مقام، اطلاعات اور رازداری"}
      };
      Object.keys(appearanceExtra).forEach(function(en){
        settingsSmartExtra[en] = appearanceExtra[en];
      });

      Object.keys(settingsSmartExtra).forEach(function(en){
          var row = settingsSmartExtra[en];
          if(row[code]) base[en] = row[code];
          if(row.en && row[code]) base[row.en] = row[code];
        });
        Object.keys(aliases).forEach(function(enPhrase){
          var key = aliases[enPhrase];
          var row = settingsSmartExtra[key];
          if(row && row[code]) base[enPhrase] = row[code];
        });
        return base;
      };
    } catch(_e){}
  })();

  // Dotted health.* keys were machine-translated as opaque tokens
  // (e.g. health.title → "عنوان سلامت"). Health UI owns those strings.
  (function dropMachineTranslatedHealthKeys() {
    try {
      var api = root.HAVKAR_UI_I18N21;
      if (!api || typeof api.pack !== "function") return;
      var orig = api.pack.bind(api);
      api.pack = function (lang) {
        var base = orig(lang) || {};
        Object.keys(base).forEach(function (k) {
          if (String(k).indexOf("health.") === 0) delete base[k];
        });
        return base;
      };
    } catch (_e) {}
  })();


})(typeof globalThis !== "undefined" ? globalThis : this);
