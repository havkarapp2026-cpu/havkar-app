/**
 * Messenger comprehensive fix (14 Dec 2026 Owner/Agata test):
 * bubble-swap translation, newest-first speed, emerald header, receipt selector.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { performance } from "node:perf_hooks";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("bubble-swap: paint replaces text; never dual original+translation pane", () => {
  const smart = read("havkar-smart-translate.js");
  assert.match(smart, /Show ONLY translated text in the bubble/);
  assert.match(smart, /data-hk-showing/);
  assert.match(smart, /textEl\.textContent = tr/);
  assert.match(smart, /hk-chat-auto-label\{display:none!important\}/);
  assert.doesNotMatch(
    smart.slice(
      smart.indexOf("function paintCompactChatTranslation"),
      smart.indexOf("function mountControls")
    ),
    /label\.textContent = t\("Translation"\)/
  );
  const chat = read("chat.html");
  assert.match(chat, /Bubble-swap: show ONLY translated text/);
  assert.doesNotMatch(
    chat.slice(
      chat.indexOf("Bubble-swap: show ONLY translated text"),
      chat.indexOf("Recipient-side translation:")
    ),
    /message-translation/
  );
});

test("translation speed: newest-first + priority queue + cache short-circuit", () => {
  const smart = read("havkar-smart-translate.js");
  const chat = read("chat.html");
  assert.match(smart, /Newest-first translate scheduler/);
  assert.match(smart, /enqueueTranslateJob/);
  assert.match(smart, /TRANSLATE_CONCURRENCY/);
  assert.match(smart, /priority: opts\.priority/);
  assert.match(chat, /Newest first so fresh arrivals/);
  assert.match(chat, /\.reverse\(\)/);
  assert.match(chat, /priority: isNewest/);
  assert.match(smart, /sourceLanguage: "auto"/);
  assert.match(smart, /shouldSkipClientText/);
  assert.match(smart, /\[havkar-call\]/);
  assert.match(smart, /\[havkar-media\]/);
});

test("receipts: updateRenderedMessage finds sibling checks + persists messagesById", () => {
  const chat = read("chat.html");
  const start = chat.indexOf("function updateRenderedMessage");
  const end = chat.indexOf("function closeChat");
  const body = chat.slice(start, end);
  assert.match(body, /\.message\[data-message-id=/);
  assert.match(body, /message-checks\[data-message-id=/);
  assert.match(body, /closest\("\.message-wrap"\)/);
  assert.match(body, /state\.messagesById\[messageId\]/);
  assert.match(body, /receiptOnlyUpdate/);
  /* Must not only look inside bubble for checks (the old bug). */
  assert.doesNotMatch(
    body.replace(/\/\*[\s\S]*?\*\//g, ""),
    /const element =\s*bubble\.querySelector\(\s*"\.message-checks"\s*\)/
  );
});

test("light-mode chat header is emerald green with white icons", () => {
  const css = read("havkar-messenger-theme.css");
  assert.match(css, /Official HAVKAR emerald top bar/);
  assert.match(css, /#1b5e20/);
  assert.match(css, /#2e7d32/);
  assert.doesNotMatch(
    css.slice(css.indexOf("Official HAVKAR emerald top bar")),
    /#cfe8d7|#b7d9c3/
  );
  assert.match(css, /chat-header-action[\s\S]*color:#fff !important/);
});

test("PR #463 cost protections preserved", () => {
  const api = read("api/translate.js");
  const smart = read("havkar-smart-translate.js");
  assert.match(api, /soft_kill|softKill|translation_owner_soft_kill|havkar_translation_set_soft_kill/);
  assert.match(api, /cache|quota|Authorization|service_role/);
  assert.match(smart, /havkar_smart_translate_cache_v2/);
  assert.match(smart, /Authorization/);
  assert.match(smart, /shouldSkipClientText/);
});

test("mocked translateText: cold vs cached latency (no Google)", async () => {
  const calls = [];
  const storage = {};
  const sandbox = {
    console,
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => {
        storage[k] = String(v);
      }
    },
    document: {
      getElementById: () => null,
      createElement: () => ({
        style: {},
        setAttribute() {},
        appendChild() {},
        addEventListener() {},
        textContent: "",
        querySelector: () => null,
        querySelectorAll: () => []
      }),
      head: { appendChild() {} }
    },
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      await new Promise((r) => setTimeout(r, 25));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          translatedText: "Ciao, come stai? Che novità?",
          cached: false,
          mocked: true
        })
      };
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read("havkar-smart-translate.js"), sandbox);
  const api = sandbox.HAVKAR_SMART_TRANSLATE;
  assert.ok(api);

  const phrase = "سلام خوبی؟ چه خبر؟";
  const t0 = performance.now();
  const cold = await api.translateText(phrase, {
    sourceLanguage: "auto",
    targetLanguage: "it",
    priority: true,
    getAccessToken: async () => "test-token"
  });
  const coldMs = performance.now() - t0;
  assert.equal(cold.ok, true);
  assert.equal(cold.cached, false);
  assert.equal(cold.translatedText, "Ciao, come stai? Che novità?");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.text, phrase);
  /* Must not join/batch multiple phrases into one payload for a single message. */
  assert.equal(Object.prototype.hasOwnProperty.call(calls[0].body, "texts"), false);

  const t1 = performance.now();
  const cached = await api.translateText(phrase, {
    sourceLanguage: "auto",
    targetLanguage: "it",
    getAccessToken: async () => "test-token"
  });
  const cachedMs = performance.now() - t1;
  assert.equal(cached.ok, true);
  assert.equal(cached.cached, true);
  assert.equal(cached.translatedText, "Ciao, come stai? Che novità?");
  assert.equal(calls.length, 1, "cached hit must not call Google/mock again");
  assert.ok(cachedMs < coldMs, `cached ${cachedMs}ms should be faster than cold ${coldMs}ms`);
  assert.ok(cachedMs < 5, `cached should be near-instant, got ${cachedMs}ms`);

  /* Structured payloads never sent. */
  const skip = await api.translateText("[havkar-call]{}", {
    targetLanguage: "it",
    getAccessToken: async () => "test-token"
  });
  assert.equal(skip.skipped, true);
  assert.equal(calls.length, 1);

  console.log(
    JSON.stringify({
      simulated: true,
      coldMs: Math.round(coldMs * 10) / 10,
      cachedMs: Math.round(cachedMs * 1000) / 1000,
      googleCalls: calls.length
    })
  );
});

test("paintCompactChatTranslation swaps bubble; never shows both texts", () => {
  const children = [];
  const textEl = {
    attrs: {},
    _text: "سلام خوبی؟ چه خبر؟",
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    getAttribute(k) {
      return this.attrs[k];
    },
    querySelector(sel) {
      if (sel === ".hk-chat-auto-translation") {
        return children.find((c) => c.className === "hk-chat-auto-translation") || null;
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
    appendChild(n) {
      children.push(n);
      n.parentNode = this;
    },
    get textContent() {
      return this._text;
    },
    set textContent(v) {
      this._text = v;
      children.length = 0;
    }
  };
  const created = [];
  const sandbox = {
    console,
    localStorage: { getItem: () => null, setItem() {} },
    document: {
      getElementById: () => null,
      createElement: (tag) => {
        const el = {
          tag,
          className: "",
          attrs: {},
          children: [],
          style: {},
          setAttribute(k, v) {
            this.attrs[k] = v;
          },
          appendChild(n) {
            this.children.push(n);
          },
          addEventListener(type, fn) {
            this._click = fn;
          },
          textContent: ""
        };
        created.push(el);
        return el;
      },
      head: { appendChild() {} }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read("havkar-smart-translate.js"), sandbox);
  const painted = sandbox.HAVKAR_SMART_TRANSLATE.paintCompactChatTranslation(
    textEl,
    "سلام خوبی؟ چه خبر؟",
    "Ciao, come stai? Che novità?",
    "it"
  );
  assert.ok(painted);
  assert.equal(textEl.textContent, "Ciao, come stai? Che novità?");
  assert.equal(textEl.attrs["data-hk-showing"], "translated");
  assert.equal(textEl.attrs["data-original-text"], "سلام خوبی؟ چه خبر؟");
  /* After paint, toggle is re-appended; original must not remain as sibling body text. */
  assert.ok(!String(textEl.textContent).includes("سلام"));
  const toggle = created.find((c) => c.className === "hk-chat-auto-toggle");
  assert.ok(toggle);
  assert.match(toggle.textContent, /original|originale|متن|أصل|بنەڕەت|Resenî/i);
  toggle._click({ stopPropagation() {} });
  assert.equal(textEl.textContent, "سلام خوبی؟ چه خبر؟");
  assert.equal(textEl.attrs["data-hk-showing"], "original");
  assert.ok(!String(textEl.textContent).includes("Ciao"));
});

test("build marker bumped for cache bust", () => {
  const chat = read("chat.html");
  assert.match(chat, /hm-wa-20261214-msgfix2b/);
  assert.match(chat, /havkar-smart-translate\.js\?v=hm-wa-20261214-msgfix2b/);
  assert.match(chat, /havkar-messenger-theme\.css\?v=hm-wa-20261214-msgfix2b/);
});
