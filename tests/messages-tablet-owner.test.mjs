import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const screens = read("havkar-messenger-screens.js");
const chat = read("chat.html");
const login = read("login.html");
const auth = read("havkar-messenger-auth-bridge.js");
const index = read("index.html");
const theme = read("havkar-messenger-theme.css");
const boot = read("havkar-theme-boot.js");
const lang = read("language.html");
const messaging = read("havkar-messenger-messaging.js");
const welcome = read("messenger-welcome.html");
const calls = read("calls.html");
const sw = read("sw.js");
const simple = read("havkar-messages-simple.js");

assert.match(screens, /https:\/\/havkar\.online\/login\.html\?next=/);
assert.doesNotMatch(
  screens,
  /var next = "\/chat.html\?havkar_db=staging";\s*var login =\s*"login.html\?havkar_db=staging/
);
assert.match(auth, /publicProductionLoginUrl/);
assert.match(auth, /bouncePublicPreviewPagesIfNeeded/);
assert.match(login, /havkar\.online/);
assert.match(welcome, /havkar\.online\/login\.html/);
assert.doesNotMatch(welcome, /calls\.html/);
assert.match(calls, /chat\.html"/);
assert.doesNotMatch(calls, /panel=calls/);

assert.match(boot, /scrollRestoration/);
assert.match(boot, /resetFreshScroll/);
assert.match(chat, /layer === "market"/);
assert.match(chat, /state\.activeInbox === "market"/);

assert.match(lang, /kurdish/);
assert.match(messaging, /Kurdish/);
assert.match(messaging, /Hindi/);
assert.match(screens, /searchMessages: "बातचीत खोजें…"/);

assert.match(index, /\.tile-unread\{[\s\S]*background:#8A4B08/);
assert.match(index, /\.tile-unread\{[\s\S]*color:#FFFFFF/);
assert.doesNotMatch(index, /\.tile-unread\{[\s\S]*#f0c14a/);
assert.doesNotMatch(index, /\.tile-unread\{[\s\S]*background:#c62828/);
assert.match(theme, /#8A4B08/);
assert.doesNotMatch(theme, /\.hm-cat-unread\{[\s\S]*background:#c62828/);
assert.doesNotMatch(theme, /#f0c14a/);

assert.match(screens, /service booking/i);
assert.match(screens, /सेवा बुकिंग/);
assert.match(screens, /sessionsTest/);
assert.match(screens, /hm-session-test-wrap/);
assert.match(chat, /data-hm-i18n="privacyTitle"/);
assert.match(chat, /hm-chat-text-sizes-dec17s/);
assert.match(chat, /contactsConsentAllow/);
assert.match(screens, /contactsLoading/);
assert.match(chat, /ensureMarketBanner/);
assert.match(sw, /havkar-sw-20261217-text-s/);
assert.match(screens, /contactsRecent/);
assert.match(read("havkar-i18n.js"), /data-hm-i18n-placeholder/);
assert.match(lang, /language-item\[hidden\]/);
assert.match(theme, /hm-lang-dd-option\[hidden\]/);
assert.match(theme, /\.inbox-tab \.count\{[\s\S]*#8A4B08/);
assert.match(chat, /notesToSelf/);
assert.match(screens, /sessionsMore/);
assert.match(simple, /hmCallsScreen/);
assert.match(chat, /tickSvg|hm-tick/);
assert.match(chat, /باز کردن PDF|openPdf/);

console.log("messages-tablet-owner.test.mjs ok");
