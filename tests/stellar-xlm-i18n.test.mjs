/**
 * Every XLM payment notice must reach the customer in the selected language,
 * through the site's own language files and in the order the pages load them.
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const LANGUAGES = [
  "it", "sv", "de", "fr", "es", "pt", "nl", "pl", "id", "ckb",
  "kmr", "tr", "ar", "fa", "ur", "hi", "ru", "zh", "ja", "ko"
];
const PAGES = ["ad-details.html", "services.html", "jobs.html", "events.html", "delivery.html"];
const HASH = "ab".repeat(32);

/** Runs a page's language scripts, then the XLM client, in document order. */
function openPage(page, language) {
  const stored = new Map([["havkar_language", language]]);
  const storage = {
    getItem: (key) => (stored.has(key) ? stored.get(key) : null),
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: (key) => stored.delete(key)
  };
  const node = { setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {} };
  const window = {
    localStorage: storage,
    sessionStorage: storage,
    location: { pathname: "/" + page, search: "", hash: "" },
    console,
    URL,
    URLSearchParams,
    setTimeout: () => 0,
    clearTimeout() {},
    addEventListener() {},
    dispatchEvent() {},
    CustomEvent: class {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    XMLHttpRequest: class {
      open(_method, url) {
        this.url = url;
      }
      send() {
        this.status = 200;
        this.responseText = read(this.url.slice(1));
      }
    },
    document: {
      readyState: "loading",
      documentElement: node,
      addEventListener() {},
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null
    }
  };
  window.window = window;
  window.globalThis = window;
  const context = vm.createContext(window);
  const scripts = [...read(page).matchAll(/<script src="\/?([\w-]+\.js)"><\/script>/g)]
    .map((match) => match[1])
    .filter((name) => /i18n|^havkar-xlm/.test(name));
  for (const name of scripts) {
    vm.runInContext(read(name), context, { filename: name });
  }
  return window;
}

const placeholders = (text) => (text.match(/\{\w+\}/g) || []).sort().join();

for (const page of PAGES) {
  test(page + ": every XLM notice is translated in all 20 languages", () => {
    for (const language of LANGUAGES) {
      const window = openPage(page, language);
      const { keys } = window.HAVKAR_XLM_CHECKOUT_I18N;
      assert.ok(keys.length > 0);
      for (const english of keys) {
        const shown = window.HAVKAR_XLM.text(english);
        const label = language + ": " + english;
        assert.notEqual(shown, english, label);
        assert.equal(shown, window.HAVKAR_XLM_CHECKOUT_I18N.pack(language)[english], label);
        assert.equal(placeholders(shown), placeholders(english), label);
      }
    }
  });
}

test("English stays English and values are filled in", () => {
  const window = openPage("events.html", "en");
  for (const english of window.HAVKAR_XLM_CHECKOUT_I18N.keys) {
    assert.equal(window.HAVKAR_XLM.text(english), english);
  }
  assert.equal(window.HAVKAR_XLM.text("Ticket {id} is ready.", { id: 7 }), "Ticket 7 is ready.");
});

test("every outcome that says not to pay again is translated with its hash", () => {
  const outcomes = [
    { order_paid: true, earlier_payment_found: true },
    { late_payment: true, tx_hash: HASH },
    ...[
      "EARLIER_PAYMENT_CHECK_UNAVAILABLE",
      "PAYMENT_SENT_UNCONFIRMED",
      "PAYMENT_STARTED",
      "EARLIER_QUOTE_CLOSING",
      "EARLIER_QUOTE_CHANGED",
      "EARLIER_PAYMENT_LATE",
      "EARLIER_PAYMENT_NOT_ACCEPTED",
      "QUOTE_UNREACHABLE",
      "QUOTE_NOT_STORED",
      "PAYMENT_NOT_STARTED",
      "STELLAR_TESTNET_REFUSED"
    ].map((code) => ({ code, tx_hash: HASH, error: "server text" }))
  ];
  const english = openPage("jobs.html", "en").HAVKAR_XLM;
  for (const language of LANGUAGES) {
    const translated = openPage("jobs.html", language).HAVKAR_XLM;
    for (const outcome of outcomes) {
      const shown = translated.describe(outcome);
      const label = language + " " + JSON.stringify(outcome);
      assert.notEqual(shown, english.describe(outcome), label);
      assert.doesNotMatch(shown, /\{\w+\}|undefined|server text/, label);
      assert.equal(shown.includes(HASH), english.describe(outcome).includes(HASH), label);
    }
  }
});

test("every notice the pages ask for has a translation entry", () => {
  const { keys } = openPage("jobs.html", "it").HAVKAR_XLM_CHECKOUT_I18N;
  const known = new Set([...keys, "Confirm Booking"]);
  for (const page of PAGES) {
    for (const match of read(page).matchAll(/HAVKAR_XLM\.text\(\s*"((?:[^"\\]|\\.)*)"/g)) {
      assert.ok(known.has(match[1]), page + ": " + match[1]);
    }
  }
});
