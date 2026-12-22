(function () {
    function language() {
        try {
            return (
                (window.HAVKAR_I18N &&
                    window.HAVKAR_I18N.getLanguage &&
                    window.HAVKAR_I18N.getLanguage()) ||
                localStorage.getItem("havkar_language") ||
                "en"
            );
        } catch (_e) {
            return "en";
        }
    }

    function packFor(lang) {
        try {
            if (window.HAVKAR_UI_I18N21 && typeof window.HAVKAR_UI_I18N21.pack === "function") {
                return window.HAVKAR_UI_I18N21.pack(lang) || {};
            }
        } catch (_e) {}
        return {};
    }

    var PHRASES = {
        "Accommodation": "Alloggi",
        "Published Italian listings only. No sample stays and no prices.": "Solo annunci italiani pubblicati. Nessun soggiorno di esempio e nessun prezzo.",
        "Search published HAVKAR stays + eligible suppliers. Live booking stays Owner-gated.": "Cerca soggiorni HAVKAR pubblicati e fornitori idonei. La prenotazione live resta bloccata dal Proprietario.",
        "No verified accommodation is published.": "Nessun alloggio verificato è pubblicato.",
        "No verified accommodation is published yet": "Nessun alloggio verificato è ancora pubblicato",
        "The interactive map above still works for destination search and GPS. HAVKAR never invents hotel inventory, prices, or availability. Property owners can apply via “List a property”.": "La mappa interattiva sopra funziona comunque per destinazione e GPS. HAVKAR non inventa inventario, prezzi o disponibilità. I proprietari possono candidarsi da “Registra un immobile”.",
        "City / destination": "Città / destinazione",
        "City / destination / address": "Città / destinazione / indirizzo",
        "Category": "Categoria",
        "All types": "Tutti i tipi",
        "Hotel": "Hotel",
        "Apartment": "Appartamento",
        "Guesthouse": "Affittacamere",
        "Other": "Altro",
        "Use my location": "Usa la mia posizione",
        "Map": "Mappa",
        "List": "Elenco",
        "Map + list": "Mappa + elenco",
        "Destination map": "Mappa della destinazione",
        "Choose a destination to place the map marker.": "Scegli una destinazione per posizionare il marker sulla mappa.",
        "Map stays available even when no verified stay is published. Choose a destination or use GPS.": "La mappa resta disponibile anche senza soggiorni verificati. Scegli una destinazione o usa il GPS.",
        "Check-in": "Check-in",
        "Check-out": "Check-out",
        "Adults": "Adulti",
        "Children": "Bambini",
        "Rooms": "Camere",
        "Display / charge currency": "Valuta di visualizzazione / addebito",
        "Currency": "Valuta",
        "Search stays": "Cerca soggiorni",
        "Fee quote (no charge)": "Preventivo commissioni (senza addebito)",
        "Payment probe (no charge)": "Prova pagamento (senza addebito)",
        "Payment methods": "Metodi di pagamento",
        "Two separate rails. XLM is not a Stripe currency. Live hotel charges stay OFF.": "Due canali separati. XLM non è una valuta Stripe. Gli addebiti hotel live restano OFF.",
        "Pay by card / supported currencies": "Paga con carta / valute supportate",
        "Pay with XLM wallet": "Paga con wallet XLM",
        "Sample list price (EUR)": "Prezzo elenco di esempio (EUR)",
        "Stripe fee quote (no charge)": "Preventivo commissioni Stripe (senza addebito)",
        "XLM quote (no charge)": "Preventivo XLM (senza addebito)",
        "Not yet available": "Non ancora disponibile",
        "My booking history": "Le mie prenotazioni",
        "Owner tools": "Strumenti proprietario",
        "Currency matrix": "Matrice valute",
        "List a property": "Registra un immobile",
        "Case status": "Stato della pratica",
        "Hotel search": "Ricerca hotel",
        "Private owner tools. Listings stay unpublished until verified. Payouts require KYB + Connect eligibility.": "Strumenti privati del proprietario. Gli annunci restano non pubblicati fino alla verifica. I pagamenti richiedono KYB e idoneità Connect.",
        "Room name": "Nome camera",
        "Room category": "Categoria camera",
        "Save room": "Salva camera",
        "Checking owner payout eligibility…": "Verifica idoneità ai pagamenti del proprietario…",
        "Sign in to view payout eligibility.": "Accedi per vedere l'idoneità ai pagamenti.",
        "The operator record does not verify identity or the property.": "La scheda del titolare non verifica l'identità né l'immobile.",
        "A confirmed email is required. Identity Verified stays off until a contracted identity service is connected. Monthly plans are not priced and are not charged.": "È richiesta un'email confermata. L'identità verificata resta disattivata finché non è collegato un servizio di identità con contratto. I piani mensili non hanno un prezzo e non vengono addebitati.",
        "Legal name": "Nome legale",
        "Role": "Ruolo",
        "Owner": "Proprietario",
        "Legal representative": "Rappresentante legale",
        "Save operator": "Salva titolare",
        "Sign in before continuing.": "Accedi prima di continuare.",
        "Confirm the account email before creating an accommodation file.": "Conferma l'email dell'account prima di creare una pratica di alloggio.",
        "Enter the legal name of the owner or representative.": "Inserisci il nome legale del proprietario o del rappresentante.",
        "The application was saved. Identity verification stays off.": "La pratica è stata salvata. La verifica dell'identità resta disattivata.",
        "Property draft": "Bozza immobile",
        "Italy only. Saving a draft does not publish it.": "Solo Italia. Salvare una bozza non pubblica l'annuncio.",
        "Property name": "Nome dell'immobile",
        "Marketing type": "Tipo di struttura",
        "Apartment": "Appartamento",
        "Holiday home": "Casa vacanze",
        "Guesthouse": "Affittacamere",
        "Italian legal category": "Categoria giuridica italiana",
        "Hotel structure": "Struttura alberghiera",
        "Non-hotel structure": "Struttura non alberghiera",
        "Short let": "Locazione breve",
        "Tourist lease": "Locazione turistica",
        "City": "Città",
        "Region": "Regione",
        "Street": "Via",
        "Building number": "Numero civico",
        "Postal code": "CAP",
        "Cadastral sheet": "Foglio catastale",
        "Cadastral parcel": "Particella catastale",
        "Cadastral subaltern": "Subalterno catastale",
        "Save draft": "Salva bozza",
        "Submit for review": "Invia per la revisione",
        "Create the operator record first.": "Crea prima la scheda del titolare.",
        "Choose a property type.": "Scegli il tipo di struttura.",
        "Choose an Italian legal category.": "Scegli la categoria giuridica italiana.",
        "Property name is required.": "Il nome dell'immobile è obbligatorio.",
        "City is required.": "La città è obbligatoria.",
        "Street is required.": "La via è obbligatoria.",
        "Building number is required.": "Il numero civico è obbligatorio.",
        "Building number is too long.": "Il numero civico è troppo lungo.",
        "Italian CIN must be 15 letters or digits.": "Il CIN italiano deve avere 15 lettere o cifre.",
        "Submission is open for Italy only.": "L'invio è aperto solo per l'Italia.",
        "Draft property saved. It is not published.": "Bozza salvata. L'annuncio non è pubblicato.",
        "Submitted for review. The listing stays unpublished.": "Inviata per la revisione. L'annuncio resta non pubblicato.",
        "This application was already submitted.": "Questa pratica è già stata inviata.",
        "Property not found.": "Immobile non trovato.",
        "Property documents": "Documenti dell'immobile",
        "Private storage. Identity documents cannot be uploaded.": "Archivio privato. I documenti di identità non possono essere caricati.",
        "A passport, an identity card, or a selfie cannot be uploaded until the privacy assessment and an identity-provider contract are complete. Uploading a property record does not verify the person or the property.": "Un passaporto, una carta d'identità o un selfie non possono essere caricati finché la valutazione privacy e il contratto con un fornitore di identità non sono conclusi. Caricare un documento dell'immobile non verifica la persona né l'immobile.",
        "Property record": "Documento dell'immobile",
        "Ownership record": "Titolo di proprietà",
        "Management mandate": "Mandato di gestione",
        "CIN record": "Attestazione CIN",
        "Regional code": "Codice regionale",
        "Local permit": "Autorizzazione comunale",
        "Exterior photo": "Foto esterna",
        "Safety declaration": "Dichiarazione di sicurezza",
        "Store privately": "Archivia in privato",
        "Identity document upload is not open.": "Il caricamento dei documenti di identità non è aperto.",
        "Choose a property document and open this page from the property draft.": "Scegli un documento dell'immobile e apri questa pagina dalla bozza.",
        "Evidence path is not allowed.": "Il percorso del documento non è consentito.",
        "Document stored in private storage. It does not verify the property.": "Documento archiviato in privato. Non verifica l'immobile.",
        "Identity status": "Stato identità",
        "Identity check": "Controllo identità",
        "Not started. Identity Verified stays off.": "Non avviata. L'identità verificata resta disattivata.",
        "Waiting for an identity provider. None is connected.": "In attesa di un fornitore di identità. Nessuno è collegato.",
        "The identity file needs more information.": "Il fascicolo identità richiede altre informazioni.",
        "The identity file was rejected.": "Il fascicolo identità è stato respinto.",
        "The identity file is suspended.": "Il fascicolo identità è sospeso.",
        "Identity Verified stays off.": "L'identità verificata resta disattivata.",
        "No identity provider is connected.": "Nessun fornitore di identità è collegato.",
        "Identity and property are separate. Neither can be switched on here.": "Identità e immobile restano separati. Da qui non si possono attivare.",
        "Identity Verified is off for every account until a contracted provider records a pass. Account metadata cannot turn it on.": "L'identità verificata è disattivata per ogni account finché un fornitore con contratto non registra un esito positivo. I metadati dell'account non possono attivarla.",
        "Properties": "Immobili",
        "No property file yet.": "Nessuna pratica immobile.",
        "Draft saved. Submit it when the property file is complete.": "Bozza salvata. Inviala quando la pratica è completa.",
        "A reviewer has the property file. The listing stays unpublished.": "Un revisore ha la pratica dell'immobile. L'annuncio resta non pubblicato.",
        "More property information is required before another review.": "Servono altre informazioni sull'immobile prima di un nuovo esame.",
        "The property file was approved. Identity stays unverified and the listing stays unpublished.": "La pratica dell'immobile è stata approvata. L'identità resta non verificata e l'annuncio resta non pubblicato.",
        "The property file was rejected.": "La pratica dell'immobile è stata respinta.",
        "The property file is suspended.": "La pratica dell'immobile è sospesa.",
        "The property file was revoked.": "La pratica dell'immobile è stata revocata.",
        "The property file is recorded.": "La pratica dell'immobile è registrata.",
        "Review queue": "Coda di revisione",
        "Server-assigned reviewers only. This page cannot verify identity.": "Solo revisori assegnati dal server. Questa pagina non verifica l'identità.",
        "No property is waiting for review.": "Nessun immobile è in attesa di revisione.",
        "Review access is assigned on the server.": "L'accesso alla revisione viene assegnato sul server.",
        "Review case": "Pratica in revisione",
        "A property decision does not verify identity and does not publish the listing.": "Una decisione sull'immobile non verifica l'identità e non pubblica l'annuncio.",
        "Loading the case.": "Caricamento della pratica.",
        "Property decision": "Decisione sull'immobile",
        "Needs more information": "Servono altre informazioni",
        "Reject": "Respingi",
        "Approve property": "Approva l'immobile",
        "Suspend": "Sospendi",
        "Revoke": "Revoca",
        "Notes": "Note",
        "Record decision": "Registra la decisione",
        "This decision is not available.": "Questa decisione non è disponibile.",
        "Unknown decision.": "Decisione sconosciuta.",
        "Property decision recorded. Identity Verified remains off and the listing stays unpublished.": "Decisione registrata. L'identità verificata resta disattivata e l'annuncio resta non pubblicato.",
        "The decision was not recorded.": "La decisione non è stata registrata.",
        "Supabase configuration is missing.": "Manca la configurazione di Supabase.",
        "Log In": "Accedi",
        "Create New Account": "Crea un nuovo account",
        "Home": "Home",
        "Listings": "Annunci",
        "Status": "Stato",
        "Operator": "Titolare",
        "Property": "Immobile",
        "Documents": "Documenti",
        "Queue": "Coda",
        "Back": "Indietro"
    };


    var FA_PHRASES = {
        "Accommodation": "اقامت",
        "Search published HAVKAR stays + eligible suppliers. Live booking stays Owner-gated.": "جستجوی اقامتگاه‌های منتشرشده هاوکار و تأمین‌کنندگان واجد شرایط. رزرو زنده همچنان تحت کنترل مالک است.",
        "No verified accommodation is published yet": "هنوز اقامتگاه تأییدشده‌ای منتشر نشده است",
        "The interactive map above still works for destination search and GPS. HAVKAR never invents hotel inventory, prices, or availability. Property owners can apply via “List a property”.": "نقشه تعاملی بالا همچنان برای جستجوی مقصد و GPS کار می‌کند. هاوکار اقامتگاه، قیمت یا موجودی ساختگی نمی‌سازد. مالکان می‌توانند از «ثبت ملک» اقدام کنند.",
        "City / destination": "شهر / مقصد",
        "City / destination / address": "شهر / مقصد / آدرس",
        "Category": "دسته",
        "All types": "همه انواع",
        "Hotel": "هتل",
        "Apartment": "آپارتمان",
        "Guesthouse": "مهمان‌خانه",
        "Other": "سایر",
        "Use my location": "از موقعیت من استفاده کن",
        "Search this area": "جستجو در این محدوده",
        "Map": "نقشه",
        "List": "فهرست",
        "Map + list": "نقشه + فهرست",
        "Destination map": "نقشه مقصد",
        "Favorites": "علاقه‌مندی‌ها",
        "Compare": "مقایسه",
        "Share location": "اشتراک‌گذاری موقعیت",
        "Copy location link": "کپی لینک موقعیت",
        "Check-in": "ورود",
        "Check-out": "خروج",
        "Adults": "بزرگسال",
        "Children": "کودک",
        "Rooms": "اتاق",
        "Display / charge currency": "ارز نمایش / پرداخت",
        "Currency": "ارز",
        "Search stays": "جستجوی اقامت",
        "Payment methods": "روش‌های پرداخت",
        "Two separate rails. XLM is not a Stripe currency. Live hotel charges stay OFF.": "دو مسیر جدا. XLM ارز Stripe نیست. شارژ زنده هتل خاموش است.",
        "Pay by card / supported currencies": "پرداخت با کارت / ارزهای پشتیبانی‌شده",
        "Pay with XLM wallet": "پرداخت با کیف‌پول XLM",
        "Sample list price (EUR)": "قیمت نمونه فهرست (یورو)",
        "Stripe fee quote (no charge)": "پیش‌فاکتور کارمزد Stripe (بدون شارژ)",
        "XLM quote (no charge)": "پیش‌فاکتور XLM (بدون شارژ)",
        "My booking history": "تاریخچه رزروهای من",
        "Owner tools": "ابزارهای مالک",
        "Currency matrix": "ماتریس ارز",
        "List a property": "ثبت ملک",
        "Case status": "وضعیت پرونده",
        "Hotel search": "جستجوی هتل",
        "Calls": "تماس‌ها",
        "Log In": "ورود",
        "Create New Account": "ایجاد حساب جدید",
        "Home": "خانه",
        "Listings": "آگهی‌ها",
        "Back": "بازگشت",
        "Help for this section": "راهنمای این بخش",
        "Professional HAVKAR map for Accommodation: street / satellite / hybrid, live traffic, place search, GPS, routing. Satellite is static imagery, not a live camera. Cameras/rain only from licensed public sources. All active map tools are free.": "نقشه حرفه‌ای هاوکار برای اقامت: خیابان / ماهواره / ترکیبی، ترافیک زنده، جستجوی مکان، GPS و مسیریابی. ماهواره تصویر ثابت است نه دوربین زنده. دوربین/باران فقط از منابع عمومی مجاز. همه ابزارهای فعال نقشه رایگان‌اند."
    };

    /* Explore / stay UI — fill gaps so languages never mix with leftover English. */
    var HOTELS_UI = {
        sv: {
            "HAVKAR Accommodation": "HAVKAR Boende",
            "Real published stays only. Live booking & charges require Owner authorization.": "Endast riktiga publicerade boenden. Livebokning och debitering kräver ägarens godkännande.",
            "Production honesty": "Produktionsärlighet",
            "Live guest charges:": "Live-gästdebitering:",
            "Payable hotel currencies now:": "Betalbara hotellvalutor nu:",
            "Stripe presentment catalog: 133 (+ XLM separate rail, quote-only)": "Stripe-presentationskatalog: 133 (+ XLM separat, endast offert)",
            "Publish eligible country today: Italy (CIN) · other countries geo-blocked until legal/pay ready": "Publiceringsland idag: Italien (CIN) · andra länder geo-blockerade tills juridik/betalning är klar",
            "Live cams: licensed public streams only · never private/room cameras": "Livekameror: endast licensierade publika strömmar · aldrig privata/rumskameror",
            "report illegal/fraud via": "rapportera olagligt/bedrägeri via",
            "Support": "Support",
            "Supplier search is unavailable. HAVKAR shows only real published stays.": "Leverantörssökning är otillgänglig. HAVKAR visar endast riktiga publicerade boenden.",
            "Failed to load listing.": "Kunde inte ladda annonsen.",
            "Upload at least one ownership, CIN, permit, or license document before submission.": "Ladda upp minst ett ägar-, CIN-, tillstånds- eller licensdokument före inlämning.",
            "Host registration steps": "Steg för värdregistrering",
            "1. Operator": "1. Operatör",
            "2. Property + CIN": "2. Fastighet + CIN",
            "3. Documents": "3. Dokument",
            "4. Status": "4. Status",
            "How review works": "Så fungerar granskning",
            "After you submit, a HAVKAR reviewer opens the case, checks CIN and property documents, then records approved / needs more info / rejected. Identity Verified and public publish stay OFF until Owner unlocks existing HAVKAR badge/Connect reuse — no new paid Identity product.": "Efter inlämning öppnar en HAVKAR-granskare ärendet, kontrollerar CIN och fastdokument och registrerar godkänt / mer info / avvisat. Identity Verified och offentlig publicering förblir AV tills ägaren låser upp återanvändning av befintliga HAVKAR-badges/Connect — ingen ny betald Identity-produkt.",
            "Search": "Sök",
            "Filter": "Filter",
            "Map": "Karta",
            "Save": "Spara",
            "Message": "Meddelande",
            "Book": "Boka",
            "Book (OFF)": "Boka (AV)",
            "Explore": "Utforska",
            "Status": "Status",
            "Home": "Hem",
            "3 columns": "3 kolumner",
            "2 columns": "2 kolumner",
            "Grid columns": "Rutnätskolumner",
            "Hotels pro tools": "Hotellverktyg",
            "No verified accommodation is published yet": "Inget verifierat boende har publicerats ännu",
            "Explore stays empty on purpose — HAVKAR never invents hotel inventory, prices, photos, or reviews. Use Search/Filter when listings exist. Property owners can apply via “List a property”.": "Utforska är tomt med flit — HAVKAR hittar inte på hotellager, priser, foton eller recensioner. Använd Sök/Filter när annonser finns. Fastighetsägare kan ansöka via ”Lista en fastighet”.",
            "Stay": "Boende",
            "Real published listing only · Live booking OFF": "Endast publicerad annons · Livebokning AV",
            "Guest booking & charges": "Gästbokning och debitering",
            "Live book:": "Livebokning:",
            "Payable currencies now:": "Betalbara valutor nu:",
            "Display currencies: 133 Stripe presentment + XLM (quote/display)": "Visningsvalutor: 133 Stripe + XLM (offert/visning)",
            "Host KYC + legal gates required before publish/charge": "Värd-KYC och juridiska grindar krävs före publicering/debitering",
            "Live book:": "Livebokning:",
            "Amenities": "Bekvämligheter",
            "Video": "Video",
            "Guest reviews": "Gästrecensioner",
            "Host": "Värd",
            "Price on request": "Pris på förfrågan",
            "Display currency (133 + XLM)": "Visningsvaluta (133 + XLM)",
            "Display currency": "Visningsvaluta",
            "Gallery shows real published media only. No stock/fake photos.": "Galleriet visar endast publicerad media. Inga stock-/låtsasfoton.",
            "No licensed host video published yet.": "Ingen licensierad värdvideo publicerad ännu.",
            "No guest reviews yet. Reviews appear only after real completed stays.": "Inga gästrecensioner ännu. Recensioner visas först efter riktiga avslutade vistelser.",
            "Host details load for published listings only.": "Värdinfo laddas endast för publicerade annonser.",
            "Book stays disabled until legal/security clearance and Owner authorization. Quotes for 133 currencies + XLM remain display-only.": "Bokning är avstängd tills juridik/säkerhet och ägarens godkännande. Offerter för 133 valutor + XLM är endast visning.",
            "Missing listing id.": "Saknar annons-id.",
            "Listing not found or not published.": "Annonsen hittades inte eller är inte publicerad.",
            "Booking is OFF until Owner legal/security authorization.": "Bokning är AV tills ägarens juridiska/säkerhetsgodkännande.",
            "Privacy": "Integritet",
            "Terms": "Villkor",
            "Help for this section": "Hjälp för det här avsnittet",
            "OFF": "AV"
        },
        fa: Object.assign({}, FA_PHRASES, {
            "HAVKAR Accommodation": "اقامتگاه هاوکار",
            "Real published stays only. Live booking & charges require Owner authorization.": "فقط اقامتگاه‌های منتشرشدهٔ واقعی. رزرو و شارژ زنده نیاز به تأیید مالک دارد.",
            "Production honesty": "صداقت تولید",
            "Live guest charges:": "شارژ زنده مهمان:",
            "Payable hotel currencies now:": "ارزهای قابل‌پرداخت هتل اکنون:",
            "Stripe presentment catalog: 133 (+ XLM separate rail, quote-only)": "کاتالوگ نمایش Stripe: ۱۳۳ (+ ریل جدا XLM، فقط پیش‌فاکتور)",
            "Publish eligible country today: Italy (CIN) · other countries geo-blocked until legal/pay ready": "کشور مجاز انتشار امروز: ایتالیا (CIN) · سایر کشورها تا آمادگی حقوقی/پرداخت مسدودند",
            "Live cams: licensed public streams only · never private/room cameras": "دوربین زنده: فقط جریان‌های عمومی مجاز · هرگز دوربین خصوصی/اتاق",
            "report illegal/fraud via": "گزارش غیرقانونی/تقلب از طریق",
            "Supplier search is unavailable. HAVKAR shows only real published stays.": "جستجوی تأمین‌کننده در دسترس نیست. هاوکار فقط اقامتگاه‌های منتشرشدهٔ واقعی را نشان می‌دهد.",
            "Failed to load listing.": "بارگذاری آگهی ناموفق بود.",
            "Upload at least one ownership, CIN, permit, or license document before submission.": "قبل از ارسال حداقل یک سند مالکیت، CIN، مجوز یا پروانه بارگذاری کنید.",
            "Host registration steps": "مراحل ثبت میزبان",
            "1. Operator": "۱. متصدی",
            "2. Property + CIN": "۲. ملک + CIN",
            "3. Documents": "۳. مدارک",
            "4. Status": "۴. وضعیت",
            "How review works": "نحوهٔ بررسی",
            "After you submit, a HAVKAR reviewer opens the case, checks CIN and property documents, then records approved / needs more info / rejected. Identity Verified and public publish stay OFF until Owner unlocks existing HAVKAR badge/Connect reuse — no new paid Identity product.": "پس از ارسال، بازبین هاوکار پرونده را باز می‌کند، CIN و مدارک ملک را بررسی و approved / needs more info / rejected ثبت می‌کند. Identity Verified و انتشار عمومی خاموش می‌ماند تا مالک بازاستفاده از badge/Connect موجود را باز کند — بدون خرید Identity پولی.",
            "Missing listing id.": "شناسهٔ آگهی موجود نیست.",
            "Listing not found or not published.": "آگهی یافت نشد یا منتشر نشده است.",
            "Live book:": "رزرو زنده:",
            "Payable currencies now:": "ارزهای قابل‌پرداخت اکنون:",
            "Display currencies: 133 Stripe presentment + XLM (quote/display)": "ارزهای نمایش: ۱۳۳ Stripe + XLM (پیش‌فاکتور/نمایش)",
            "Host KYC + legal gates required before publish/charge": "KYC میزبان و گیت‌های حقوقی قبل از انتشار/شارژ لازم است",
            "Guest booking & charges": "رزرو و شارژ مهمان",
            "Search": "جستجو",
            "Filter": "فیلتر",
            "Save": "ذخیره",
            "Message": "پیام",
            "Book": "رزرو",
            "Book (OFF)": "رزرو (خاموش)",
            "Explore": "کاوش",
            "Status": "وضعیت",
            "3 columns": "۳ ستون",
            "2 columns": "۲ ستون",
            "Grid columns": "ستون‌های شبکه",
            "Hotels pro tools": "ابزارهای حرفه‌ای هتل",
            "Explore stays empty on purpose — HAVKAR never invents hotel inventory, prices, photos, or reviews. Use Search/Filter when listings exist. Property owners can apply via “List a property”.": "کاوش عمداً خالی است — هاوکار موجودی، قیمت، عکس یا نظر جعلی نمی‌سازد. وقتی آگهی باشد از جستجو/فیلتر استفاده کنید. مالکان از «ثبت ملک» اقدام کنند.",
            "Stay": "اقامت",
            "Real published listing only · Live booking OFF": "فقط آگهی منتشرشدهٔ واقعی · رزرو زنده خاموش",
            "Guest booking & charges": "رزرو و شارژ مهمان",
            "Amenities": "امکانات",
            "Video": "ویدیو",
            "Guest reviews": "نظرات مهمان",
            "Host": "میزبان",
            "Price on request": "قیمت با درخواست",
            "Display currency (133 + XLM)": "ارز نمایش (۱۳۳ + XLM)",
            "Book (OFF)": "رزرو (خاموش)",
            "OFF": "خاموش",
            "Privacy": "حریم خصوصی",
            "Terms": "شرایط"
        }),
        it: Object.assign({}, PHRASES, {
            "HAVKAR Accommodation": "HAVKAR Alloggi",
            "Real published stays only. Live booking & charges require Owner authorization.": "Solo soggiorni pubblicati reali. Prenotazione e addebiti live richiedono autorizzazione del Proprietario.",
            "Production honesty": "Onestà di produzione",
            "Live guest charges:": "Addebiti live ospiti:",
            "Payable hotel currencies now:": "Valute hotel pagabili ora:",
            "Search": "Cerca",
            "Filter": "Filtra",
            "Save": "Salva",
            "Message": "Messaggio",
            "Book": "Prenota",
            "Book (OFF)": "Prenota (OFF)",
            "Explore": "Esplora",
            "3 columns": "3 colonne",
            "2 columns": "2 colonne",
            "Explore stays empty on purpose — HAVKAR never invents hotel inventory, prices, photos, or reviews. Use Search/Filter when listings exist. Property owners can apply via “List a property”.": "Esplora è vuoto di proposito — HAVKAR non inventa inventario, prezzi, foto o recensioni. Usa Cerca/Filtra quando ci sono annunci. I proprietari possono candidarsi da “Registra un immobile”.",
            "Stay": "Soggiorno",
            "Amenities": "Servizi",
            "Guest reviews": "Recensioni ospiti",
            "Host": "Host",
            "Price on request": "Prezzo su richiesta",
            "OFF": "OFF"
        }),
        de: {
            "HAVKAR Accommodation": "HAVKAR Unterkunft",
            "Real published stays only. Live booking & charges require Owner authorization.": "Nur echte veröffentlichte Unterkünfte. Live-Buchung und Gebühren brauchen die Freigabe des Eigentümers.",
            "Production honesty": "Produktions-Ehrlichkeit",
            "Live guest charges:": "Live-Gastgebühren:",
            "Payable hotel currencies now:": "Zahlbare Hotelwährungen jetzt:",
            "Search": "Suche",
            "Filter": "Filter",
            "Map": "Karte",
            "Save": "Speichern",
            "Message": "Nachricht",
            "Book": "Buchen",
            "Book (OFF)": "Buchen (AUS)",
            "Explore": "Entdecken",
            "Status": "Status",
            "Home": "Start",
            "3 columns": "3 Spalten",
            "2 columns": "2 Spalten",
            "No verified accommodation is published yet": "Noch keine verifizierte Unterkunft veröffentlicht",
            "Explore stays empty on purpose — HAVKAR never invents hotel inventory, prices, photos, or reviews. Use Search/Filter when listings exist. Property owners can apply via “List a property”.": "Entdecken ist absichtlich leer — HAVKAR erfindet kein Inventar, Preise, Fotos oder Bewertungen. Suche/Filter nutzen, wenn Anzeigen existieren. Eigentümer bewerben sich über „Unterkunft eintragen“.",
            "Stay": "Aufenthalt",
            "Amenities": "Ausstattung",
            "Guest reviews": "Gästebewertungen",
            "Host": "Gastgeber",
            "Price on request": "Preis auf Anfrage",
            "OFF": "AUS",
            "Privacy": "Datenschutz",
            "Terms": "Bedingungen",
            "Help for this section": "Hilfe zu diesem Bereich"
        },
        fr: {
            "HAVKAR Accommodation": "HAVKAR Hébergement",
            "Real published stays only. Live booking & charges require Owner authorization.": "Uniquement des séjours publiés réels. Réservation et frais en direct nécessitent l’autorisation du propriétaire.",
            "Production honesty": "Honnêteté production",
            "Live guest charges:": "Frais invités en direct :",
            "Payable hotel currencies now:": "Devises hôtel payables maintenant :",
            "Search": "Rechercher",
            "Filter": "Filtrer",
            "Map": "Carte",
            "Save": "Enregistrer",
            "Message": "Message",
            "Book": "Réserver",
            "Book (OFF)": "Réserver (OFF)",
            "Explore": "Explorer",
            "Home": "Accueil",
            "3 columns": "3 colonnes",
            "2 columns": "2 colonnes",
            "No verified accommodation is published yet": "Aucun hébergement vérifié n’est encore publié",
            "Explore stays empty on purpose — HAVKAR never invents hotel inventory, prices, photos, or reviews. Use Search/Filter when listings exist. Property owners can apply via “List a property”.": "Explorer est vide volontairement — HAVKAR n’invente ni inventaire, ni prix, ni photos, ni avis. Utilisez Recherche/Filtre quand des annonces existent. Les propriétaires peuvent postuler via « Proposer un bien ».",
            "Stay": "Séjour",
            "Amenities": "Équipements",
            "Guest reviews": "Avis des voyageurs",
            "Host": "Hôte",
            "Price on request": "Prix sur demande",
            "OFF": "OFF",
            "Privacy": "Confidentialité",
            "Terms": "Conditions",
            "Help for this section": "Aide pour cette section"
        },
        es: {
            "HAVKAR Accommodation": "HAVKAR Alojamiento",
            "Real published stays only. Live booking & charges require Owner authorization.": "Solo estancias publicadas reales. La reserva y los cargos en vivo requieren autorización del propietario.",
            "Production honesty": "Honestidad de producción",
            "Live guest charges:": "Cargos de huésped en vivo:",
            "Payable hotel currencies now:": "Monedas de hotel pagaderas ahora:",
            "Search": "Buscar",
            "Filter": "Filtrar",
            "Map": "Mapa",
            "Save": "Guardar",
            "Message": "Mensaje",
            "Book": "Reservar",
            "Book (OFF)": "Reservar (OFF)",
            "Explore": "Explorar",
            "Home": "Inicio",
            "3 columns": "3 columnas",
            "2 columns": "2 columnas",
            "No verified accommodation is published yet": "Aún no hay alojamiento verificado publicado",
            "Explore stays empty on purpose — HAVKAR never invents hotel inventory, prices, photos, or reviews. Use Search/Filter when listings exist. Property owners can apply via “List a property”.": "Explorar está vacío a propósito — HAVKAR no inventa inventario, precios, fotos ni reseñas. Use Buscar/Filtrar cuando haya anuncios. Los propietarios pueden solicitar vía «Listar una propiedad».",
            "Stay": "Estancia",
            "Amenities": "Comodidades",
            "Guest reviews": "Reseñas de huéspedes",
            "Host": "Anfitrión",
            "Price on request": "Precio a consultar",
            "OFF": "OFF",
            "Privacy": "Privacidad",
            "Terms": "Términos",
            "Help for this section": "Ayuda para esta sección"
        }
    };

    var applying = false;

    function phraseMap() {
        var lang = language();
        var pack = packFor(lang) || {};
        var hotels = HOTELS_UI[lang] || {};
        if (lang === "it") {
            return Object.assign({}, pack, PHRASES, hotels);
        }
        if (lang === "fa" || lang === "ar" || lang === "ckb") {
            return Object.assign({}, pack, FA_PHRASES, HOTELS_UI.fa || {}, hotels);
        }
        return Object.assign({}, pack, hotels);
    }

    function resolvePhrase(phrases, trimmed) {
        if (!trimmed) return null;
        if (phrases[trimmed]) return phrases[trimmed];
        var stripped = String(trimmed)
            .replace(/^[·•]\s*/, "")
            .replace(/\s*[·•]\s*$/, "")
            .trim();
        if (stripped && phrases[stripped]) return phrases[stripped];
        return null;
    }

    function apply(root) {
        if (applying) {
            return;
        }

        var lang = language();
        if (lang === "en") {
            document.documentElement.lang = "en";
            return;
        }

        applying = true;

        try {
            document.documentElement.lang = lang;
            try {
                document.documentElement.dir =
                    (lang === "fa" || lang === "ar" || lang === "ur" || lang === "ckb")
                        ? "rtl"
                        : "ltr";
            } catch (_d) {}
            var phrases = phraseMap();
            var scope = root && root.nodeType === 1 ? root : document.body;
            var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
            var node;

            while ((node = walker.nextNode())) {
                var parent = node.parentElement;

                if (
                    !parent ||
                    parent.closest(
                        "script, style, [data-user-text], #stayTitle, #staySummary, #stayMeta, #reviewsBox, #hostBox, #amenityList, #amenityNote, #galleryNote, #mapNote, #videoSlot, #stayPrice, #stayCurrencyNote, #message, #searchStatus, #payQuoteDl, #payQuoteNote, #historyOut, #listings, #searchResults"
                    )
                ) {
                    continue;
                }

                var raw = node.nodeValue;
                var trimmed = raw.trim();
                if (!trimmed) continue;
                var translated = resolvePhrase(phrases, trimmed);

                if (translated) {
                    node.nodeValue = raw.replace(trimmed, translated);
                }
            }

            scope.querySelectorAll("[aria-label]").forEach(function (element) {
                var label = resolvePhrase(phrases, element.getAttribute("aria-label"));

                if (label) {
                    element.setAttribute("aria-label", label);
                }
            });

            scope.querySelectorAll("[title]").forEach(function (element) {
                var title = resolvePhrase(phrases, element.getAttribute("title"));
                if (title) {
                    element.setAttribute("title", title);
                }
            });

            if (window.HAVKAR_PREMIUM_I18N && typeof window.HAVKAR_PREMIUM_I18N.apply === "function") {
                window.HAVKAR_PREMIUM_I18N.apply(scope);
            }
        } finally {
            applying = false;
        }
    }

    window.HAVKAR_ACCOMMODATION_I18N = {
        apply: apply,
        phrase: function (text) {
            var phrases = phraseMap();
            return resolvePhrase(phrases, String(text || "").trim()) || text;
        }
    };

    function bootApply() {
        if (!document.body) return;
        apply(document.body);
    }

    if (document.body && (document.body.dataset.accommodationPage || document.body.dataset.hotelsI18n === "1")) {
        bootApply();
        document.addEventListener("havkar:i18n-ready", bootApply);
        setTimeout(bootApply, 0);
        setTimeout(bootApply, 400);
    }
})();
