/**
 * Call list/search/notification preview sanitize — tip hm-wa-20261213r
 * Ensures raw [havkar-call] JSON never appears in human previews.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const read = (rel) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

const previewCjs = require("../lib/havkar-messenger-call-preview.cjs");

function makeDomSandbox(lang) {
  const nodes = [];
  function createElement(tag) {
    const el = {
      tagName: String(tag || "div").toUpperCase(),
      style: {},
      className: "",
      textContent: "",
      innerHTML: "",
      children: [],
      dataset: {},
      attributes: {},
      setAttribute(k, v) {
        this.attributes[k] = String(v);
      },
      getAttribute(k) {
        return this.attributes[k] || null;
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      addEventListener() {}
    };
    nodes.push(el);
    return el;
  }
  const sandbox = {
    console,
    localStorage: {
      getItem: () => lang || "fa",
      setItem() {},
      removeItem() {}
    },
    document: {
      documentElement: {
        lang: lang || "fa",
        getAttribute: () => (lang === "en" || lang === "it" ? "ltr" : "rtl")
      },
      getElementById: () => null,
      createElement,
      head: { appendChild() {} },
      body: createElement("body")
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read("havkar-messenger-rich.js"), sandbox);
  return { api: sandbox.HAVKAR_MESSENGER_RICH, document: sandbox.document, nodes };
}

const CALL_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function enc(api, overrides) {
  return api.encodeCall({
    call_id: CALL_ID,
    modality: "voice",
    direction: "in",
    status: "ended",
    duration_sec: 0,
    media_live: false,
    ...overrides
  });
}

/** Simulate chat list row preview assignment used in chat.html. */
function renderListPreview(api, document, messageText, prefix) {
  const item = document.createElement("div");
  item.className = "chat-item";
  const name = document.createElement("div");
  name.className = "name";
  name.textContent = "Agata Petrolo";
  const time = document.createElement("div");
  time.className = "time";
  time.textContent = "12:30";
  const preview = document.createElement("div");
  preview.className = "message-preview";
  const human = api.formatCallPreview(messageText, "fa") || messageText;
  preview.textContent = (prefix || "") + human;
  item.appendChild(name);
  item.appendChild(time);
  item.appendChild(preview);
  document.body.appendChild(item);
  return { item, name, time, preview };
}

test("tip marker is hm-wa-20261213r", () => {
  const chat = read("chat.html");
  const entry = read("messenger-owner-entry.html");
  const bridge = read("havkar-messenger-auth-bridge.js");
  assert.match(chat, /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214e/);
  assert.match(entry, /hm-wa-20261213x/);
  assert.match(bridge, /BUILD_DELIVERY = "hm-wa-20261213x"/);
  assert.match(chat, /formatCallPreview/);
  assert.doesNotMatch(chat, /hm-wa-20261207m/);
});

test("rich formatCallPreview covers all real call statuses (fa)", () => {
  const { api } = makeDomSandbox("fa");
  assert.equal(typeof api.formatCallPreview, "function");

  const cases = [
    {
      name: "voice inbound answered+duration",
      enc: enc(api, {
        modality: "voice",
        direction: "in",
        status: "ended",
        media_live: true,
        duration_sec: 42
      }),
      expect: "تماس صوتی ورودی · 0:42"
    },
    {
      name: "video outbound answered+duration",
      enc: enc(api, {
        modality: "video",
        direction: "out",
        status: "ended",
        media_live: true,
        duration_sec: 9
      }),
      expect: "تماس تصویری خروجی · 0:09"
    },
    {
      name: "voice inbound",
      enc: enc(api, {
        modality: "voice",
        direction: "in",
        status: "ended",
        media_live: false
      }),
      expect: "تماس صوتی ورودی"
    },
    {
      name: "video outbound",
      enc: enc(api, {
        modality: "video",
        direction: "out",
        status: "ended"
      }),
      expect: "تماس تصویری خروجی"
    },
    {
      name: "missed",
      enc: enc(api, { status: "missed", direction: "in" }),
      expect: "تماس ازدست‌رفته"
    },
    {
      name: "rejected",
      enc: enc(api, { status: "rejected" }),
      expect: "تماس ردشده"
    },
    {
      name: "cancelled",
      enc: enc(api, { status: "cancelled" }),
      expect: "تماس لغو شده"
    },
    {
      name: "failed",
      enc: enc(api, { status: "failed" }),
      expect: "تماس ناموفق"
    }
  ];

  for (const c of cases) {
    const out = api.formatCallPreview(c.enc, "fa");
    assert.equal(out, c.expect, c.name);
    assert.doesNotMatch(out, /havkar-call/);
    assert.doesNotMatch(out, /call_id/);
    assert.doesNotMatch(out, /aaaaaaaa/);
    assert.doesNotMatch(out, /\{/);
  }
});

test("formatCallPreview i18n en/it + answered alias", () => {
  const { api } = makeDomSandbox("en");
  assert.equal(
    api.formatCallPreview(
      {
        call_id: CALL_ID,
        modality: "voice",
        direction: "in",
        status: "answered"
      },
      "en"
    ),
    "Call voice incoming"
  );
  assert.equal(
    api.formatCallPreview(enc(api, { status: "missed" }), "en"),
    "Missed call"
  );
  assert.equal(
    api.formatCallPreview(
      enc(api, { modality: "video", direction: "out", status: "ended" }),
      "it"
    ),
    "Chiamata video in uscita"
  );
  assert.equal(
    api.formatCallPreview(enc(api, { status: "missed" }), "it"),
    "Chiamata persa"
  );
  assert.equal(
    api.formatCallPreview(enc(api, { status: "rejected" }), "en"),
    "Rejected call"
  );
  assert.equal(
    api.formatCallPreview(enc(api, { status: "cancelled" }), "en"),
    "Cancelled call"
  );
  assert.equal(
    api.formatCallPreview(enc(api, { status: "failed" }), "en"),
    "Failed call"
  );
});

test("cjs notify helper matches rich for every status", () => {
  const { api } = makeDomSandbox("fa");
  const statuses = ["ended", "missed", "rejected", "cancelled", "failed"];
  for (const status of statuses) {
    for (const modality of ["voice", "video"]) {
      for (const direction of ["in", "out"]) {
        const payload = enc(api, {
          status,
          modality,
          direction,
          media_live: status === "ended",
          duration_sec: status === "ended" ? 15 : 0
        });
        const richOut = api.formatCallPreview(payload, "fa");
        const cjsOut = previewCjs.formatCallPreview(payload, "fa");
        assert.equal(cjsOut, richOut, `${modality}/${direction}/${status}`);
        assert.ok(richOut);
        assert.doesNotMatch(richOut, /\[havkar-call\]/);
        assert.doesNotMatch(richOut, new RegExp(CALL_ID));
      }
    }
  }
});

test("chat list preview path wires formatCallPreview before raw fallthrough", () => {
  const chat = read("chat.html");
  assert.match(chat, /formatCallPreview/);
  assert.match(
    chat,
    /Call payloads: never show raw \[havkar-call\] JSON in list\/search\/preview/
  );
  assert.match(chat, /formatMessagePreviewText\(\s*\n?\s*last\?\.message_text/);
  assert.match(chat, /unicode-bidi:\s*plaintext/);
  assert.match(chat, /html\[dir="rtl"\] \.chat-item/);
});

test("notify API sanitizes call body via shared preview helper", () => {
  const notify = read("lib/havkar-chat-notify-api.cjs");
  assert.match(notify, /havkar-messenger-call-preview/);
  assert.match(notify, /isCallPayload/);
  assert.match(notify, /formatCallPreview\(rawPreview/);
});

test("real list-row render: all statuses stay human; name/time intact; no raw JSON", () => {
  const { api, document } = makeDomSandbox("fa");
  const matrix = [
    ["ended", "in", "voice", "تماس صوتی ورودی"],
    ["ended", "out", "video", "تماس تصویری خروجی"],
    ["missed", "in", "voice", "تماس ازدست‌رفته"],
    ["rejected", "in", "voice", "تماس ردشده"],
    ["cancelled", "out", "voice", "تماس لغو شده"],
    ["failed", "in", "video", "تماس ناموفق"]
  ];

  for (const [status, direction, modality, expect] of matrix) {
    const payload = enc(api, { status, direction, modality });
    assert.match(payload, /\[havkar-call\]/);
    assert.match(payload, /call_id/);

    const row = renderListPreview(api, document, payload, "");
    assert.equal(row.name.textContent, "Agata Petrolo");
    assert.equal(row.time.textContent, "12:30");
    assert.equal(row.preview.textContent, expect);
    assert.doesNotMatch(row.preview.textContent, /havkar-call|call_id|\{|aaaaaaaa/);

    const card = api.buildCallCard(api.parseCall(payload));
    const body = card.children[1];
    const title = body && body.children[0];
    const statusBadge = body && body.children[2];
    // Card title = modality+direction; status lives in badge (no duplicate).
    const modDir =
      modality === "video"
        ? direction === "in"
          ? "تماس تصویری ورودی"
          : "تماس تصویری خروجی"
        : direction === "in"
          ? "تماس صوتی ورودی"
          : "تماس صوتی خروجی";
    assert.equal(title.textContent, modDir);
    assert.ok(statusBadge);
    assert.match(String(statusBadge.textContent), /./);
    // Details hold technical id — not the list preview. Callback button sits before details.
    const details = body && body.children[4];
    assert.ok(details);
    const idLine = details.children[1];
    assert.match(String(idLine && idLine.children[0] && idLine.children[0].textContent), /aaaaaaaa/);
  }
});

test("malformed call prefix still never leaks JSON blob", () => {
  const { api } = makeDomSandbox("fa");
  const broken = "[havkar-call]{not-json";
  assert.equal(api.formatCallPreview(broken, "fa"), "تماس");
  assert.equal(previewCjs.formatCallPreview(broken, "fa"), "تماس");
});
