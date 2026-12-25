"use strict";

/**
 * Receipt PDF labels for the 21 HAVKAR languages.
 * Accountant report copy stays Italian and is not selected here.
 */

const LANGS = [
  "en", "it", "sv", "de", "fr", "es", "pt", "nl", "pl", "id",
  "ckb", "kmr", "tr", "ar", "fa", "ur", "hi", "ru", "zh", "ja", "ko"
];

const STRINGS = {
  en: {
    receipt_title: "HAVKAR payment receipt",
    not_tax_invoice: "Payment receipt, not an Italian tax invoice",
    document_number: "Document number",
    issue_date: "Issue date",
    amount: "Amount",
    description: "Payment description",
    seller: "Seller",
    address: "Registered address",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Payment reference",
    status: "Status",
    issued: "Issued",
    currency: "Currency",
    trace_note: "Keep the document number and payment reference for accounting traceability.",
    missing_description: "No payment description is recorded on this receipt.",
    role_unrecorded: "Accounting role is not recorded on this receipt.",
    accounting_role: "Accounting role"
  },
  it: {
    receipt_title: "Ricevuta di pagamento HAVKAR",
    not_tax_invoice: "Ricevuta di pagamento, non una fattura fiscale italiana",
    document_number: "Numero documento",
    issue_date: "Data di emissione",
    amount: "Importo",
    description: "Descrizione del pagamento",
    seller: "Cedente",
    address: "Sede",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Riferimento pagamento",
    status: "Stato",
    issued: "Emessa",
    currency: "Valuta",
    trace_note: "Conservare numero documento e riferimento pagamento per la tracciabilità contabile.",
    missing_description: "Nessuna descrizione di pagamento è registrata su questa ricevuta.",
    role_unrecorded: "Il ruolo contabile non è registrato su questa ricevuta.",
    accounting_role: "Ruolo contabile"
  },
  sv: {
    receipt_title: "HAVKAR betalningskvitto",
    not_tax_invoice: "Betalningskvitto, inte en italiensk skattefaktura",
    document_number: "Dokumentnummer",
    issue_date: "Utfärdandedatum",
    amount: "Belopp",
    description: "Betalningsbeskrivning",
    seller: "Säljare",
    address: "Registrerad adress",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Betalningsreferens",
    status: "Status",
    issued: "Utfärdad",
    currency: "Valuta",
    trace_note: "Behåll dokumentnummer och betalningsreferens för spårbarhet.",
    missing_description: "Ingen betalningsbeskrivning finns på detta kvitto.",
    role_unrecorded: "Redovisningsroll är inte registrerad på detta kvitto.",
    accounting_role: "Redovisningsroll"
  },
  de: {
    receipt_title: "HAVKAR-Zahlungsbeleg",
    not_tax_invoice: "Zahlungsbeleg, keine italienische Steuerrechnung",
    document_number: "Belegnummer",
    issue_date: "Ausstellungsdatum",
    amount: "Betrag",
    description: "Zahlungsbeschreibung",
    seller: "Verkäufer",
    address: "Sitz",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Zahlungsreferenz",
    status: "Status",
    issued: "Ausgestellt",
    currency: "Währung",
    trace_note: "Belegnummer und Zahlungsreferenz für die Nachverfolgung aufbewahren.",
    missing_description: "Auf diesem Beleg ist keine Zahlungsbeschreibung gespeichert.",
    role_unrecorded: "Die Buchhaltungsrolle ist auf diesem Beleg nicht gespeichert.",
    accounting_role: "Buchhaltungsrolle"
  },
  fr: {
    receipt_title: "Reçu de paiement HAVKAR",
    not_tax_invoice: "Reçu de paiement, pas une facture fiscale italienne",
    document_number: "Numéro de document",
    issue_date: "Date d'émission",
    amount: "Montant",
    description: "Description du paiement",
    seller: "Vendeur",
    address: "Siège",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Référence de paiement",
    status: "Statut",
    issued: "Émis",
    currency: "Devise",
    trace_note: "Conservez le numéro de document et la référence de paiement pour la traçabilité.",
    missing_description: "Aucune description de paiement n'est enregistrée sur ce reçu.",
    role_unrecorded: "Le rôle comptable n'est pas enregistré sur ce reçu.",
    accounting_role: "Rôle comptable"
  },
  es: {
    receipt_title: "Recibo de pago HAVKAR",
    not_tax_invoice: "Recibo de pago, no una factura fiscal italiana",
    document_number: "Número de documento",
    issue_date: "Fecha de emisión",
    amount: "Importe",
    description: "Descripción del pago",
    seller: "Vendedor",
    address: "Domicilio",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Referencia de pago",
    status: "Estado",
    issued: "Emitido",
    currency: "Moneda",
    trace_note: "Conserve el número de documento y la referencia de pago para la trazabilidad.",
    missing_description: "Este recibo no tiene una descripción de pago registrada.",
    role_unrecorded: "El rol contable no está registrado en este recibo.",
    accounting_role: "Rol contable"
  },
  pt: {
    receipt_title: "Recibo de pagamento HAVKAR",
    not_tax_invoice: "Recibo de pagamento, não uma fatura fiscal italiana",
    document_number: "Número do documento",
    issue_date: "Data de emissão",
    amount: "Montante",
    description: "Descrição do pagamento",
    seller: "Vendedor",
    address: "Sede",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Referência de pagamento",
    status: "Estado",
    issued: "Emitido",
    currency: "Moeda",
    trace_note: "Guarde o número do documento e a referência de pagamento para rastreabilidade.",
    missing_description: "Não há descrição de pagamento registada neste recibo.",
    role_unrecorded: "O papel contabilístico não está registado neste recibo.",
    accounting_role: "Função contabilística"
  },
  nl: {
    receipt_title: "HAVKAR-betalingsbewijs",
    not_tax_invoice: "Betalingsbewijs, geen Italiaanse belastingfactuur",
    document_number: "Documentnummer",
    issue_date: "Uitgiftedatum",
    amount: "Bedrag",
    description: "Betalingsomschrijving",
    seller: "Verkoper",
    address: "Vestigingsadres",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Betalingsreferentie",
    status: "Status",
    issued: "Uitgegeven",
    currency: "Valuta",
    trace_note: "Bewaar documentnummer en betalingsreferentie voor traceerbaarheid.",
    missing_description: "Op dit bewijs is geen betalingsomschrijving vastgelegd.",
    role_unrecorded: "De boekhoudkundige rol is niet vastgelegd op dit bewijs.",
    accounting_role: "Boekhoudrol"
  },
  pl: {
    receipt_title: "Potwierdzenie płatności HAVKAR",
    not_tax_invoice: "Potwierdzenie płatności, nie włoska faktura podatkowa",
    document_number: "Numer dokumentu",
    issue_date: "Data wystawienia",
    amount: "Kwota",
    description: "Opis płatności",
    seller: "Sprzedawca",
    address: "Siedziba",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Numer płatności",
    status: "Status",
    issued: "Wystawione",
    currency: "Waluta",
    trace_note: "Zachowaj numer dokumentu i numer płatności dla identyfikowalności.",
    missing_description: "Na tym potwierdzeniu nie zapisano opisu płatności.",
    role_unrecorded: "Rola księgowa nie jest zapisana na tym potwierdzeniu.",
    accounting_role: "Rola księgowa"
  },
  id: {
    receipt_title: "Tanda terima pembayaran HAVKAR",
    not_tax_invoice: "Tanda terima pembayaran, bukan faktur pajak Italia",
    document_number: "Nomor dokumen",
    issue_date: "Tanggal terbit",
    amount: "Jumlah",
    description: "Uraian pembayaran",
    seller: "Penjual",
    address: "Alamat terdaftar",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Referensi pembayaran",
    status: "Status",
    issued: "Diterbitkan",
    currency: "Mata uang",
    trace_note: "Simpan nomor dokumen dan referensi pembayaran untuk ketertelusuran.",
    missing_description: "Tidak ada uraian pembayaran yang tercatat pada tanda terima ini.",
    role_unrecorded: "Peran akuntansi tidak tercatat pada tanda terima ini.",
    accounting_role: "Peran akuntansi"
  },
  ckb: {
    receipt_title: "پسوولەی پارەدانی HAVKAR",
    not_tax_invoice: "پسوولەی پارەدان، پسوولەی باجی ئیتاڵی نییە",
    document_number: "ژمارەی بەڵگە",
    issue_date: "بەرواری دەرچوون",
    amount: "بڕ",
    description: "وەسفی پارەدان",
    seller: "فرۆشیار",
    address: "ناونیشانی تۆمارکراو",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "سەرچاوەی پارەدان",
    status: "دۆخ",
    issued: "دەرچووە",
    currency: "دراو",
    trace_note: "ژمارەی بەڵگە و سەرچاوەی پارەدان بۆ شوێنکەوتن بهێڵەرەوە.",
    missing_description: "هیچ وەسفێکی پارەدان لەسەر ئەم پسوولەیە تۆمار نەکراوە.",
    role_unrecorded: "ڕۆڵی ژمێریاری لەسەر ئەم پسوولەیە تۆمار نەکراوە.",
    accounting_role: "ڕۆڵی ژمێریاری"
  },
  kmr: {
    receipt_title: "Meqbiza dravdane HAVKAR",
    not_tax_invoice: "Meqbiza dravdane, ne fatûreya bacê ya Îtalyayê",
    document_number: "Hejmara belgeye",
    issue_date: "Dîroka derketinê",
    amount: "Mîqdar",
    description: "Danasîna dravdanê",
    seller: "Firotkar",
    address: "Navnîşana tomarkirî",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Cihê dravdanê",
    status: "Rewş",
    issued: "Hatiye derxistin",
    currency: "Dirav",
    trace_note: "Hejmara belgeye û cihê dravdanê ji bo şopandinê biparêzin.",
    missing_description: "Li ser vê meqbize danasîna dravdanê nehatiye tomarkirin.",
    role_unrecorded: "Rola hesabdariyê li ser vê meqbize nehatiye tomarkirin.",
    accounting_role: "Rola hesabdariyê"
  },
  tr: {
    receipt_title: "HAVKAR ödeme makbuzu",
    not_tax_invoice: "Ödeme makbuzu, İtalyan vergi faturası değildir",
    document_number: "Belge numarası",
    issue_date: "Düzenleme tarihi",
    amount: "Tutar",
    description: "Ödeme açıklaması",
    seller: "Satıcı",
    address: "Kayıtlı adres",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Ödeme referansı",
    status: "Durum",
    issued: "Düzenlendi",
    currency: "Para birimi",
    trace_note: "İzleme için belge numarasını ve ödeme referansını saklayın.",
    missing_description: "Bu makbuzda kayıtlı bir ödeme açıklaması yok.",
    role_unrecorded: "Muhasebe rolü bu makbuzda kayıtlı değil.",
    accounting_role: "Muhasebe rolü"
  },
  ar: {
    receipt_title: "إيصال دفع HAVKAR",
    not_tax_invoice: "إيصال دفع وليس فاتورة ضريبية إيطالية",
    document_number: "رقم المستند",
    issue_date: "تاريخ الإصدار",
    amount: "المبلغ",
    description: "وصف الدفع",
    seller: "البائع",
    address: "العنوان المسجل",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "مرجع الدفع",
    status: "الحالة",
    issued: "صادر",
    currency: "العملة",
    trace_note: "احتفظ برقم المستند ومرجع الدفع لإمكان التتبع المحاسبي.",
    missing_description: "لا يوجد وصف دفع مسجل على هذا الإيصال.",
    role_unrecorded: "الدور المحاسبي غير مسجل على هذا الإيصال.",
    accounting_role: "الدور المحاسبي"
  },
  fa: {
    receipt_title: "رسید پرداخت HAVKAR",
    not_tax_invoice: "رسید پرداخت است، فاکتور مالیاتی ایتالیا نیست",
    document_number: "شماره سند",
    issue_date: "تاریخ صدور",
    amount: "مبلغ",
    description: "شرح پرداخت",
    seller: "فروشنده",
    address: "نشانی ثبت‌شده",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "مرجع پرداخت",
    status: "وضعیت",
    issued: "صادر شده",
    currency: "ارز",
    trace_note: "شماره سند و مرجع پرداخت را برای پیگیری حسابداری نگه دارید.",
    missing_description: "شرح پرداخت روی این رسید ثبت نشده است.",
    role_unrecorded: "نقش حسابداری روی این رسید ثبت نشده است.",
    accounting_role: "نقش حسابداری"
  },
  ur: {
    receipt_title: "HAVKAR ادائیگی کی رسید",
    not_tax_invoice: "ادائیگی کی رسید، اطالوی ٹیکس انوائس نہیں",
    document_number: "دستاویز نمبر",
    issue_date: "اجرا کی تاریخ",
    amount: "رقم",
    description: "ادائیگی کی تفصیل",
    seller: "فروخت کنندہ",
    address: "رجسٹرڈ پتہ",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "ادائیگی کا حوالہ",
    status: "حیثیت",
    issued: "جاری شدہ",
    currency: "کرنسی",
    trace_note: "حسابی سراغ کے لیے دستاویز نمبر اور ادائیگی کا حوالہ محفوظ رکھیں۔",
    missing_description: "اس رسید پر ادائیگی کی تفصیل درج نہیں ہے۔",
    role_unrecorded: "اس رسید پر اکاؤنٹنگ کردار درج نہیں ہے۔",
    accounting_role: "اکاؤنٹنگ کردار"
  },
  hi: {
    receipt_title: "HAVKAR भुगतान रसीद",
    not_tax_invoice: "भुगतान रसीद, इतालवी कर चालान नहीं",
    document_number: "दस्तावेज़ संख्या",
    issue_date: "जारी करने की तिथि",
    amount: "राशि",
    description: "भुगतान विवरण",
    seller: "विक्रेता",
    address: "पंजीकृत पता",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "भुगतान संदर्भ",
    status: "स्थिति",
    issued: "जारी",
    currency: "मुद्रा",
    trace_note: "लेखा अनुरेखण के लिए दस्तावेज़ संख्या और भुगतान संदर्भ रखें.",
    missing_description: "इस रसीद पर भुगतान विवरण दर्ज नहीं है.",
    role_unrecorded: "इस रसीद पर लेखा भूमिका दर्ज नहीं है.",
    accounting_role: "लेखांकन भूमिका"
  },
  ru: {
    receipt_title: "Квитанция об оплате HAVKAR",
    not_tax_invoice: "Квитанция об оплате, не итальянский налоговый счёт",
    document_number: "Номер документа",
    issue_date: "Дата выдачи",
    amount: "Сумма",
    description: "Описание платежа",
    seller: "Продавец",
    address: "Юридический адрес",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "Номер платежа",
    status: "Статус",
    issued: "Выдана",
    currency: "Валюта",
    trace_note: "Сохраните номер документа и номер платежа для прослеживаемости.",
    missing_description: "На этой квитанции нет описания платежа.",
    role_unrecorded: "Бухгалтерская роль на этой квитанции не записана.",
    accounting_role: "Бухгалтерская роль"
  },
  zh: {
    receipt_title: "HAVKAR 付款收据",
    not_tax_invoice: "付款收据，不是意大利税务发票",
    document_number: "单据编号",
    issue_date: "开具日期",
    amount: "金额",
    description: "付款说明",
    seller: "卖方",
    address: "注册地址",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "付款参考号",
    status: "状态",
    issued: "已开具",
    currency: "货币",
    trace_note: "请保留单据编号和付款参考号以便会计追溯。",
    missing_description: "此收据未记录付款说明。",
    role_unrecorded: "此收据未记录会计角色。",
    accounting_role: "会计角色"
  },
  ja: {
    receipt_title: "HAVKAR 支払領収書",
    not_tax_invoice: "支払領収書であり、イタリアの税務請求書ではありません",
    document_number: "文書番号",
    issue_date: "発行日",
    amount: "金額",
    description: "支払内容",
    seller: "販売者",
    address: "登記住所",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "支払参照番号",
    status: "状態",
    issued: "発行済み",
    currency: "通貨",
    trace_note: "会計追跡のため文書番号と支払参照番号を保管してください。",
    missing_description: "この領収書には支払内容が記録されていません。",
    role_unrecorded: "この領収書には会計上の役割が記録されていません。",
    accounting_role: "会計上の役割"
  },
  ko: {
    receipt_title: "HAVKAR 결제 영수증",
    not_tax_invoice: "결제 영수증이며 이탈리아 세금계산서가 아닙니다",
    document_number: "문서 번호",
    issue_date: "발행일",
    amount: "금액",
    description: "결제 설명",
    seller: "판매자",
    address: "등록 주소",
    rea: "REA",
    partita_iva: "Partita IVA",
    payment_reference: "결제 참조번호",
    status: "상태",
    issued: "발행됨",
    currency: "통화",
    trace_note: "회계 추적을 위해 문서 번호와 결제 참조번호를 보관하십시오.",
    missing_description: "이 영수증에는 결제 설명이 기록되어 있지 않습니다.",
    role_unrecorded: "이 영수증에는 회계 역할이 기록되어 있지 않습니다.",
    accounting_role: "회계 역할"
  }
};

function normalizeLang(code) {
  const raw = String(code || "")
    .trim()
    .toLowerCase()
    .replace("_", "-");
  if (!raw) return "it";
  if (raw === "ku" || raw.indexOf("ckb") === 0) return "ckb";
  if (raw.indexOf("kmr") === 0) return "kmr";
  const base = raw.split("-")[0];
  if (LANGS.indexOf(raw) !== -1) return raw;
  if (LANGS.indexOf(base) !== -1) return base;
  return "it";
}

function isRtl(code) {
  const lang = normalizeLang(code);
  return lang === "fa" || lang === "ar" || lang === "ur" || lang === "ckb";
}

const DESCRIPTION_STRINGS = {
  "Owner EUR 1.00 live card path verification": {
    en: "Owner EUR 1.00 live card path verification",
    it: "Verifica del percorso carta live del titolare EUR 1,00",
    sv: "Ägarens livekortverifiering EUR 1,00",
    de: "Live-Kartenpfadprüfung des Inhabers EUR 1,00",
    fr: "Vérification du parcours carte en direct du titulaire EUR 1,00",
    es: "Verificación en vivo de la ruta de tarjeta del titular EUR 1,00",
    pt: "Verificação ao vivo do percurso de cartão do titular EUR 1,00",
    nl: "Live kaartpadcontrole van de eigenaar EUR 1,00",
    pl: "Weryfikacja ścieżki karty na żywo właściciela EUR 1,00",
    id: "Verifikasi jalur kartu langsung pemilik EUR 1,00",
    ckb: "پشتڕاستکردنەوەی ڕێڕەوی کارتی ڕاستەوخۆی خاوەن EUR 1.00",
    kmr: "Peshkirtina riya karta zindî ya xwedî EUR 1.00",
    tr: "Sahibin canlı kart yolu doğrulaması EUR 1,00",
    ar: "تحقق مسار البطاقة المباشر للمالك 1.00 يورو",
    fa: "راستی‌آزمایی مسیر کارت زنده مالک ۱٫۰۰ یورو",
    ur: "مالک کے لائیو کارڈ راستے کی تصدیق 1.00 یورو",
    hi: "स्वामी के लाइव कार्ड पथ का सत्यापन EUR 1.00",
    ru: "Проверка живого карточного пути владельца EUR 1,00",
    zh: "业主欧元 1.00 实时卡路径核验",
    ja: "所有者のライブカード経路確認 EUR 1.00",
    ko: "소유자 EUR 1.00 실시간 카드 경로 확인"
  },
  "Stellar mainnet settlement": {
    en: "Stellar mainnet settlement",
    it: "Regolamento Stellar mainnet",
    sv: "Stellar mainnet-avräkning",
    de: "Stellar-Mainnet-Abrechnung",
    fr: "Règlement Stellar mainnet",
    es: "Liquidación Stellar mainnet",
    pt: "Liquidação Stellar mainnet",
    nl: "Stellar-mainnetafwikkeling",
    pl: "Rozliczenie Stellar mainnet",
    id: "Penyelesaian Stellar mainnet",
    ckb: "یەکلاکردنەوەی Stellar mainnet",
    kmr: "Tesviyekirina Stellar mainnet",
    tr: "Stellar mainnet mutabakatı",
    ar: "تسوية Stellar على الشبكة الرئيسية",
    fa: "تسویه استلار شبکه اصلی",
    ur: "اسٹیلر مین نیٹ تصفیہ",
    hi: "स्टेलर मेननेट निपटान",
    ru: "Расчёт Stellar mainnet",
    zh: "Stellar 主网结算",
    ja: "Stellarメインネット決済",
    ko: "스텔라 메인넷 정산"
  },
  "Owner EUR micro-test / platform verification payment": {
    en: "Owner EUR micro-test / platform verification payment",
    it: "Pagamento di microprova / verifica piattaforma del titolare in EUR",
    sv: "Ägarens EUR-mikrotest / plattformsverifiering",
    de: "EUR-Mikrotest / Plattformprüfung des Inhabers",
    fr: "Paiement de microtest / vérification de plateforme du titulaire en EUR",
    es: "Pago de microprueba / verificación de plataforma del titular en EUR",
    pt: "Pagamento de microteste / verificação de plataforma do titular em EUR",
    nl: "EUR-microtest / platformcontrolebetaling van de eigenaar",
    pl: "Płatność mikrotestu / weryfikacji platformy właściciela w EUR",
    id: "Pembayaran uji mikro / verifikasi platform pemilik dalam EUR",
    ckb: "پارەدانی تاقیکردنەوەی بچووکی EUR / پشتڕاستکردنەوەی پلاتفۆرمی خاوەن",
    kmr: "Dayina micro-testa EUR / peshkirtina platforma xwedî",
    tr: "Sahibin EUR mikro testi / platform doğrulama ödemesi",
    ar: "دفعة اختبار دقيق / تحقق المنصة للمالك باليورو",
    fa: "پرداخت ریزآزمایش یورو / راستی‌آزمایی سکوی مالک",
    ur: "مالک کی یورو مائیکرو ٹیسٹ / پلیٹ فارم تصدیقی ادائیگی",
    hi: "स्वामी का यूरो सूक्ष्म परीक्षण / प्लेटफ़ॉर्म सत्यापन भुगतान",
    ru: "Платёж микротеста / проверки платформы владельца в EUR",
    zh: "业主欧元微测试 / 平台核验付款",
    ja: "所有者のEURマイクロテスト / プラットフォーム確認支払い",
    ko: "소유자 EUR 미세 시험 / 플랫폼 확인 결제"
  }
};

function receiptStrings(code) {
  const lang = normalizeLang(code);
  return STRINGS[lang] || STRINGS.it;
}

function translatePaymentDescription(description, code) {
  const source = String(description || "").trim();
  if (!source) return "";
  const lang = normalizeLang(code);
  const pack = DESCRIPTION_STRINGS[source];
  if (pack && pack[lang]) return pack[lang];
  return source;
}

function allReceiptCharacters() {
  const chars = new Set();
  LANGS.forEach(function (lang) {
    const pack = STRINGS[lang];
    Object.keys(pack).forEach(function (key) {
      String(pack[key]).split("").forEach(function (ch) {
        chars.add(ch);
      });
    });
  });
  Object.keys(DESCRIPTION_STRINGS).forEach(function (source) {
    const pack = DESCRIPTION_STRINGS[source] || {};
    Object.keys(pack).forEach(function (lang) {
      String(pack[lang]).split("").forEach(function (ch) {
        chars.add(ch);
      });
    });
  });
  return Array.from(chars).join("");
}

module.exports = {
  LANGS,
  STRINGS,
  normalizeLang,
  isRtl,
  receiptStrings,
  translatePaymentDescription,
  allReceiptCharacters
};
