/**
 * Cookie consent control. Non-essential cookies stay off until accepted.
 * Draft control for counsel review. Not a legally approved notice.
 */
(function (root) {
  "use strict";
  var KEY = "havkar_cookie_consent";

  function read() {
    try {
      return String(root.localStorage.getItem(KEY) || "");
    } catch (_e) {
      return "";
    }
  }

  function write(value) {
    var next = value === "accepted" ? "accepted" : "refused";
    try {
      root.localStorage.setItem(KEY, next);
    } catch (_e) {}
    root.HAVKAR_COOKIE_CONSENT.choice = next;
    hideBanner();
    return next;
  }

  function hideBanner() {
    var el = root.document && root.document.getElementById("havkarCookieBanner");
    if (el) el.remove();
  }

  var COPY = {
    en: ["HAVKAR uses essential storage for sign-in and language. Non-essential cookies stay off until you accept.", "Cookie notice (not legally approved)", "Accept", "Refuse"],
    it: ["HAVKAR usa la memoria essenziale per accesso e lingua. I cookie non essenziali restano spenti finché non li accetti.", "Informativa cookie (non approvata legalmente)", "Accetta", "Rifiuta"],
    de: ["HAVKAR nutzt notwendigen Speicher für Anmeldung und Sprache. Nicht notwendige Cookies bleiben aus, bis Sie zustimmen.", "Cookie-Hinweis (rechtlich nicht freigegeben)", "Akzeptieren", "Ablehnen"],
    fr: ["HAVKAR utilise un stockage essentiel pour la connexion et la langue. Les cookies non essentiels restent désactivés tant que vous ne les acceptez pas.", "Avis cookies (non approuvé juridiquement)", "Accepter", "Refuser"],
    es: ["HAVKAR usa almacenamiento esencial para el acceso y el idioma. Las cookies no esenciales siguen apagadas hasta que las acepte.", "Aviso de cookies (no aprobado legalmente)", "Aceptar", "Rechazar"],
    pt: ["A HAVKAR usa armazenamento essencial para início de sessão e idioma. Os cookies não essenciais ficam desligados até os aceitar.", "Aviso de cookies (não aprovado juridicamente)", "Aceitar", "Recusar"],
    nl: ["HAVKAR gebruikt essentiële opslag voor aanmelden en taal. Niet-essentiële cookies blijven uit tot u ze accepteert.", "Cookieverklaring (niet juridisch goedgekeurd)", "Accepteren", "Weigeren"],
    sv: ["HAVKAR använder nödvändig lagring för inloggning och språk. Icke-nödvändiga cookies förblir av tills du godkänner dem.", "Cookieinformation (inte juridiskt godkänd)", "Godkänn", "Avvisa"],
    pl: ["HAVKAR używa niezbędnej pamięci do logowania i języka. Niekonieczne pliki cookie pozostają wyłączone, dopóki ich nie zaakceptujesz.", "Informacja o cookies (niezatwierdzona prawnie)", "Akceptuję", "Odrzuć"],
    id: ["HAVKAR memakai penyimpanan penting untuk masuk dan bahasa. Cookie non-esensial tetap mati sampai Anda menerima.", "Pemberitahuan cookie (belum disetujui secara hukum)", "Terima", "Tolak"],
    zh: ["HAVKAR 使用必要存储来保存登录和语言。非必要 Cookie 在您接受前保持关闭。", "Cookie 说明（尚未经法律批准）", "接受", "拒绝"],
    ja: ["HAVKAR はログインと言語のために必要な保存領域を使います。必須ではない Cookie は同意するまでオフです。", "Cookie のお知らせ（法的未承認）", "同意する", "拒否する"],
    ko: ["HAVKAR는 로그인과 언어를 위해 필수 저장소를 사용합니다. 필수가 아닌 쿠키는 동의하기 전까지 꺼져 있습니다.", "쿠키 안내(법적 미승인)", "동의", "거부"],
    hi: ["HAVKAR साइन-इन और भाषा के लिए ज़रूरी संग्रहण उपयोग करता है। गैर-ज़रूरी कुकी आपकी स्वीकृति तक बंद रहती हैं।", "कुकी सूचना (कानूनी रूप से अस्वीकृत)", "स्वीकार करें", "अस्वीकार करें"],
    ru: ["HAVKAR использует необходимое хранилище для входа и языка. Необязательные cookie остаются выключенными, пока вы их не примете.", "Уведомление о cookie (юридически не утверждено)", "Принять", "Отклонить"],
    tr: ["HAVKAR oturum ve dil için gerekli depolamayı kullanır. Gerekli olmayan çerezler siz kabul edene kadar kapalı kalır.", "Çerez bildirimi (hukuken onaylanmadı)", "Kabul et", "Reddet"],
    ar: ["تستخدم HAVKAR تخزيناً ضرورياً لتسجيل الدخول واللغة. تبقى ملفات تعريف الارتباط غير الضرورية متوقفة حتى توافق.", "إشعار ملفات تعريف الارتباط (غير معتمد قانونياً)", "موافق", "رفض"],
    fa: ["HAVKAR برای ورود و زبان از ذخیرهٔ ضروری استفاده می‌کند. کوکی‌های غیرضروری تا زمان پذیرش شما خاموش می‌مانند.", "اطلاعیه کوکی (هنوز از نظر حقوقی تأیید نشده)", "پذیرفتن", "رد کردن"],
    ur: ["HAVKAR سائن ان اور زبان کے لیے ضروری اسٹوریج استعمال کرتا ہے۔ غیر ضروری کوکیز آپ کی منظوری تک بند رہتی ہیں۔", "کوکی نوٹس (قانونی طور پر منظور نہیں)", "قبول کریں", "انکار کریں"],
    ckb: ["HAVKAR بۆ چوونەژوورەوە و زمان کۆگای پێویست بەکاردەهێنێت. کووکی ناپێویست تا ڕەزامەندی تۆ کوژاوە دەمێنێتەوە.", "ئاگاداری کووکی (لە ڕووی یاساییەوە پەسەند نەکراوە)", "قبوڵکردن", "ڕەتکردنەوە"],
    kmr: ["HAVKAR ji bo têketin û ziman hilanîna pêwîst bi kar tîne. Cookie ne pêwîst heta tu qebûl bikî girtî dimînin.", "Agahdariya cookie (bi awayekî qanûnî nehatiye pejirandin)", "Qebûl bike", "Red bike"]
  };

  function selectedCopy() {
    var lang = "en";
    try {
      lang = String(root.localStorage.getItem("havkar_language") || "en").toLowerCase();
    } catch (_e) {}
    return COPY[lang] || COPY.en;
  }

  function mountBanner() {
    if (!root.document || !root.document.body) return;
    if (read() === "accepted" || read() === "refused") return;
    if (root.document.getElementById("havkarCookieBanner")) return;
    var copy = selectedCopy();
    var bar = root.document.createElement("div");
    bar.id = "havkarCookieBanner";
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", "Cookie choice");
    bar.style.cssText =
      "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#fff;border:1px solid #c8d9cc;border-radius:14px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.12);font:14px/1.45 Georgia,serif;color:#123";
    bar.innerHTML =
      '<p style="margin:0 0 8px">' + copy[0] + ' <a href="/cookies.html">' + copy[1] + "</a>.</p>" +
      '<button type="button" id="havkarCookieAccept" style="margin-right:8px">' + copy[2] + "</button>" +
      '<button type="button" id="havkarCookieRefuse">' + copy[3] + "</button>";
    root.document.body.appendChild(bar);
    root.document.getElementById("havkarCookieAccept").onclick = function () {
      write("accepted");
    };
    root.document.getElementById("havkarCookieRefuse").onclick = function () {
      write("refused");
    };
  }

  root.HAVKAR_COOKIE_CONSENT = {
    key: KEY,
    choice: read(),
    read: read,
    write: write,
    allowsNonEssential: function () {
      return read() === "accepted";
    },
    mountBanner: mountBanner
  };

  if (root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", mountBanner);
    } else {
      mountBanner();
    }
  }
})(typeof window !== "undefined" ? window : this);
