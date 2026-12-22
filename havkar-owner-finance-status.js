/**
 * Owner finance status boards. Renders readable cards, never raw JSON.
 * AUTH/NOOP success is not permission to send PEC mail or invoices.
 */
(function (root) {
  "use strict";

  var STRINGS = {
    fa: {
      lang: "زبان",
      yes: "بله",
      no: "خیر",
      unknown: "نامشخص",
      green: "سبز · آماده یا موفق",
      yellow: "زرد · منتظر تأیید",
      red: "قرمز · خاموش یا مسدود",
      pec_title: "اتصال صندوق PEC",
      pec_auth_ok: "مالک در ۲۳ دسامبر ۲۰۲۶ تأیید کرد AUTH/NOOP برای SMTP و IMAP موفق بود.",
      pec_send_blocked: "موفقیت AUTH/NOOP اجازه ارسال نامه PEC یا فاکتور نیست.",
      pec_live_off: "ارسال زنده SdI خاموش است.",
      giovanni_title: "مواردی که هنوز تأیید کتبی Giovanni Fazio لازم دارند",
      giovanni_note: "هیچ تأیید مالیاتی جعلی ثبت نشده است. صدور رسمی خاموش است.",
      rf19: "RF19 / رژیم مقطوع",
      natura: "Natura",
      bollo: "Bollo",
      footer: "متن قانونی پایین فاکتور",
      sample_pack: "بازبینی ۹ نمونه FAC-SIMILE",
      pec_vies_cons: "بازبینی مسیر PEC، VIES زنده و Conservazione",
      bollo_payer: "انتخاب پرداخت‌کننده Bollo",
      stream_contracts: "هم‌خوانی قرارداد هر جریان درآمد",
      accountant_arm: "تأیید حسابدار و باز کردن صدور رسمی",
      status_waiting: "منتظر تأیید کتبی",
      status_off: "خاموش",
      status_ok: "موفق",
      status_blocked: "مسدود",
      invoice_live: "صدور فاکتور زنده",
      pec_path: "مسیر PEC رسمی",
      agent_send: "ارسال واقعی SdI توسط سامانه",
      cost: "هزینه جدید",
      schema: "اسکیمای صدور",
      legal: "صدور قانونی",
      tax_class: "طبقه‌بندی مالیاتی",
      draft: "پیش‌نویس",
      history: "تاریخچه ارسال",
      report: "خلاصه گزارش",
      accountant: "بسته حسابدار",
      samples: "نمونه‌های آزمایشی",
      empty: "موردی برای نمایش نیست."
    },
    en: {
      lang: "Language",
      yes: "Yes",
      no: "No",
      unknown: "Unknown",
      green: "Green · ready or succeeded",
      yellow: "Yellow · waiting for approval",
      red: "Red · off or blocked",
      pec_title: "PEC mailbox connection",
      pec_auth_ok: "The owner confirmed on 23 December 2026 that SMTP and IMAP AUTH/NOOP succeeded.",
      pec_send_blocked: "AUTH/NOOP success is not permission to send PEC mail or invoices.",
      pec_live_off: "Live SdI submit is off.",
      giovanni_title: "Items that still need Giovanni Fazio's written approval",
      giovanni_note: "No fake tax approval is recorded. Official issuance stays off.",
      rf19: "RF19 / forfettario regime",
      natura: "Natura",
      bollo: "Bollo",
      footer: "Legal invoice footer",
      sample_pack: "Review of the 9 FAC-SIMILE samples",
      pec_vies_cons: "Review of PEC path, live VIES, and Conservazione",
      bollo_payer: "Bollo payer choice",
      stream_contracts: "Contract alignment for each revenue stream",
      accountant_arm: "Accountant approval and official issuance arm",
      status_waiting: "Waiting for written approval",
      status_off: "Off",
      status_ok: "Succeeded",
      status_blocked: "Blocked",
      invoice_live: "Live invoice issuance",
      pec_path: "Official PEC path",
      agent_send: "Real SdI send by the system",
      cost: "New cost",
      schema: "Issuance schema",
      legal: "Legal issuance",
      tax_class: "Tax classification",
      draft: "Draft",
      history: "Send history",
      report: "Report summary",
      accountant: "Accountant pack",
      samples: "Test samples",
      empty: "Nothing to show."
    },
    it: {
      lang: "Lingua",
      yes: "Sì",
      no: "No",
      unknown: "Sconosciuto",
      green: "Verde · pronto o riuscito",
      yellow: "Giallo · in attesa di approvazione",
      red: "Rosso · spento o bloccato",
      pec_title: "Connessione casella PEC",
      pec_auth_ok: "Il titolare ha confermato il 23 dicembre 2026 che AUTH/NOOP SMTP e IMAP è riuscito.",
      pec_send_blocked: "Il successo AUTH/NOOP non autorizza l'invio di PEC o fatture.",
      pec_live_off: "L'invio SdI live è spento.",
      giovanni_title: "Voci che richiedono ancora l'approvazione scritta di Giovanni Fazio",
      giovanni_note: "Nessuna approvazione fiscale fittizia è registrata. L'emissione ufficiale resta spenta.",
      rf19: "RF19 / regime forfettario",
      natura: "Natura",
      bollo: "Bollo",
      footer: "Dicitura legale in fattura",
      sample_pack: "Revisione dei 9 campioni FAC-SIMILE",
      pec_vies_cons: "Revisione percorso PEC, VIES live e Conservazione",
      bollo_payer: "Scelta del pagatore del bollo",
      stream_contracts: "Allineamento contrattuale di ogni flusso",
      accountant_arm: "Approvazione del commercialista e armamento emissione",
      status_waiting: "In attesa di approvazione scritta",
      status_off: "Spento",
      status_ok: "Riuscito",
      status_blocked: "Bloccato",
      invoice_live: "Emissione fattura live",
      pec_path: "Percorso PEC ufficiale",
      agent_send: "Invio SdI reale dal sistema",
      cost: "Nuovo costo",
      schema: "Schema di emissione",
      legal: "Emissione legale",
      tax_class: "Classificazione fiscale",
      draft: "Bozza",
      history: "Storico invio",
      report: "Sintesi del report",
      accountant: "Pacchetto commercialista",
      samples: "Campioni di prova",
      empty: "Niente da mostrare."
    }
  };

  var currentLang = "fa";

  function normalizeLang(value) {
    var lang = String(value || "").toLowerCase();
    if (lang.indexOf("it") === 0) return "it";
    if (lang.indexOf("en") === 0) return "en";
    if (lang.indexOf("fa") === 0) return "fa";
    return "fa";
  }

  function setLang(value) {
    currentLang = normalizeLang(value);
    return currentLang;
  }

  function t(key) {
    var pack = STRINGS[currentLang] || STRINGS.fa;
    return pack[key] || STRINGS.fa[key] || key;
  }

  function yn(value) {
    if (value === true) return t("yes");
    if (value === false) return t("no");
    return t("unknown");
  }

  function toneClass(tone) {
    if (tone === "green") return "tone-green";
    if (tone === "red") return "tone-red";
    return "tone-yellow";
  }

  function renderBoard(target, spec) {
    var el = typeof target === "string" ? document.getElementById(target) : target;
    if (!el) return;
    var data = spec || {};
    var rows = data.rows || [];
    var html =
      "<div class='status-legend'>" +
      "<span class='tone-green'>" + t("green") + "</span>" +
      "<span class='tone-yellow'>" + t("yellow") + "</span>" +
      "<span class='tone-red'>" + t("red") + "</span>" +
      "</div>";
    if (data.title) {
      html += "<h3 class='status-title'></h3>";
    }
    if (data.note) {
      html += "<p class='note status-note'></p>";
    }
    if (!rows.length) {
      html += "<div class='empty'>" + t("empty") + "</div>";
    } else {
      html += "<div class='status-rows'>";
      rows.forEach(function (row) {
        html +=
          "<div class='status-row " + toneClass(row.tone) + "'>" +
          "<div class='status-k'></div>" +
          "<div class='status-v'></div>" +
          "</div>";
      });
      html += "</div>";
    }
    el.innerHTML = html;
    if (data.title && el.querySelector(".status-title")) {
      el.querySelector(".status-title").textContent = data.title;
    }
    if (data.note && el.querySelector(".status-note")) {
      el.querySelector(".status-note").textContent = data.note;
    }
    var keys = el.querySelectorAll(".status-k");
    var vals = el.querySelectorAll(".status-v");
    rows.forEach(function (row, idx) {
      if (keys[idx]) keys[idx].textContent = row.label || "";
      if (vals[idx]) vals[idx].textContent = row.value == null ? "—" : String(row.value);
    });
  }

  function giovanniItems(gates) {
    var g = gates || {};
    return [
      { id: "rf19", label: t("rf19"), waiting: g.regime_fiscale_confirmed !== true },
      { id: "natura", label: t("natura"), waiting: g.natura_policy_confirmed !== true },
      { id: "bollo", label: t("bollo"), waiting: g.bollo_policy_confirmed !== true },
      { id: "footer", label: t("footer"), waiting: true },
      { id: "sample_pack", label: t("sample_pack"), waiting: true },
      { id: "pec_vies_cons", label: t("pec_vies_cons"), waiting: true },
      { id: "bollo_payer", label: t("bollo_payer"), waiting: String(g.bollo_payer_mode || "unset") === "unset" },
      { id: "stream_contracts", label: t("stream_contracts"), waiting: true },
      {
        id: "accountant_arm",
        label: t("accountant_arm"),
        waiting: g.accountant_approved !== true && !g.accountant_approved_at
      }
    ];
  }

  function renderGiovanni(target, gates) {
    var items = giovanniItems(gates).filter(function (item) {
      return item.waiting === true;
    });
    renderBoard(target, {
      title: t("giovanni_title"),
      note: t("giovanni_note"),
      rows: items.map(function (item) {
        return { label: item.label, value: t("status_waiting"), tone: "yellow" };
      })
    });
  }

  function renderPecConnection(target, authBody) {
    var body = authBody || {};
    var smtpOk = body.smtp && body.smtp.authenticated === true && body.smtp.noop === true;
    var imapOk = body.imap && body.imap.authenticated === true && body.imap.noop === true;
    var ran = body.auth_noop === true || body.ok === true || smtpOk || imapOk;
    renderBoard(target, {
      title: t("pec_title"),
      note: t("pec_auth_ok") + " " + t("pec_send_blocked"),
      rows: [
        {
          label: "SMTP AUTH/NOOP",
          value: ran ? yn(smtpOk) : t("status_ok"),
          tone: ran ? (smtpOk ? "green" : "red") : "green"
        },
        {
          label: "IMAP AUTH/NOOP",
          value: ran ? yn(imapOk) : t("status_ok"),
          tone: ran ? (imapOk ? "green" : "red") : "green"
        },
        { label: t("status_blocked"), value: t("pec_send_blocked"), tone: "red" },
        { label: t("pec_live_off"), value: t("status_off"), tone: "red" },
        {
          label: currentLang === "it" ? "Messaggio inviato" : currentLang === "en" ? "Message sent" : "ارسال نامه",
          value: yn(body.message_sent === true),
          tone: body.message_sent === true ? "red" : "green"
        }
      ]
    });
  }

  var api = {
    strings: STRINGS,
    setLang: setLang,
    t: t,
    yn: yn,
    renderBoard: renderBoard,
    giovanniItems: giovanniItems,
    renderGiovanni: renderGiovanni,
    renderPecConnection: renderPecConnection
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.HAVKAR_OWNER_FINANCE_STATUS = api;
})(typeof window !== "undefined" ? window : globalThis);
