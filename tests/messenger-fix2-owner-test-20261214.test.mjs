/**
 * Owner real-test follow-up fixes (14 Dec 2026 21:06–21:17).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("translate: auth retry + inflight timeout + ckb/kmr normalize + no blanket fa guess", () => {
  const smart = read("havkar-smart-translate.js");
  assert.match(smart, /AUTH_RETRY_MS/);
  assert.match(smart, /runAuto/);
  assert.match(smart, /data-hk-auto-started/);
  assert.match(smart, /ckb/);
  assert.match(smart, /kmr/);
  assert.match(smart, /never claim "fa" for all Arabic-script/);
  assert.match(smart, /hmTranslateIncomingMessageNow|priority/);
  const chat = read("chat.html");
  assert.match(chat, /hmTranslateIncomingMessageNow/);
  assert.match(chat, /priority:\s*true/);
});

test("composer: draft cleared from localStorage after successful send", () => {
  const chat = read("chat.html");
  assert.match(chat, /HAVKAR_MESSENGER_MESSAGING\.saveDraft/);
  assert.match(chat, /state\.currentConversationId,\s*""/);
  const msg = read("havkar-messenger-messaging.js");
  assert.match(msg, /havkar_chat_drafts_v1/);
  assert.match(msg, /if \(!t\.trim\(\)\) delete m\[conversationId\]/);
});

test("calls: live modality attach, muted debounce, public buttons hidden, in-app confirm", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /callActive && callActive\.modality/);
  assert.match(screens, /track\.muted often means/);
  assert.match(screens, /hmInAppConfirm/);
  assert.doesNotMatch(
    screens.slice(screens.indexOf("modality_request"), screens.indexOf("modality_accept")),
    /window\.confirm/
  );
  assert.match(screens, /btnReconnect\) btnReconnect\.hidden = true/);
  assert.match(screens, /String\(snapshot\.role \|\| ""\) !== "caller"/);
  const calls = read("havkar-messenger-calls.js");
  assert.match(calls, /getRemoteStream/);
  const chat = read("chat.html");
  assert.match(chat, /id="hmCallReconnect" hidden/);
  assert.match(chat, /id="hmCallLowData" hidden/);
});

test("call history directionForViewer uses caller_id / sender", () => {
  const rich = read("havkar-messenger-rich.js");
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.document = {
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, textContent: "" }),
    head: { appendChild() {} }
  };
  vm.runInNewContext(rich, sandbox);
  const api = sandbox.HAVKAR_MESSENGER_RICH;
  const call = {
    call_id: "11111111-1111-4111-8111-111111111111",
    modality: "video",
    direction: "out",
    caller_id: "caller-1",
    callee_id: "callee-2",
    status: "ended",
    duration_sec: 386,
    media_live: true
  };
  assert.equal(api.directionForViewer(call, "caller-1", "caller-1"), "out");
  assert.equal(api.directionForViewer(call, "callee-2", "caller-1"), "in");
  /* Without caller_id, sender=caller still remaps for callee viewer. */
  const legacy = { direction: "out", call_id: call.call_id, modality: "voice", status: "ended" };
  assert.equal(api.directionForViewer(legacy, "callee-2", "caller-1"), "in");
  assert.equal(api.directionForViewer(legacy, "caller-1", "caller-1"), "out");
});

test("design: emerald header + in-app confirm css + composer phone rules", () => {
  const css = read("havkar-messenger-theme.css");
  assert.match(css, /Official HAVKAR emerald top bar/);
  assert.match(css, /hm-inapp-confirm-backdrop/);
  assert.match(css, /hmCallReconnect/);
  assert.match(css, /font-size:16px !important/);
});

test("empty chat uses i18n not hardcoded English", () => {
  const chat = read("chat.html");
  assert.match(chat, /startConversation/);
  const slice = chat.slice(
    chat.indexOf("function renderMessages"),
    chat.indexOf("seenCallIds")
  );
  assert.match(slice, /hmUiText\(\s*"startConversation"/);
  assert.doesNotMatch(slice, /<p>\s*Start the conversation\.\s*<\/p>/);
});

test("PR463 cost protections still present", () => {
  const api = read("api/translate.js");
  const smart = read("havkar-smart-translate.js");
  assert.match(api, /HAVKAR_TRANSLATE_SOFT_KILL/);
  assert.match(api, /translation_cache_lookup/);
  assert.match(smart, /shouldSkipClientText/);
  assert.match(smart, /\[havkar-call\]/);
  assert.match(smart, /havkar_smart_translate_cache_v2/);
});

test("mocked translate still works after auth-retry changes", async () => {
  const storage = {};
  const sandbox = {
    console,
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); }
    },
    document: {
      getElementById: () => null,
      createElement: () => ({
        style: {}, setAttribute() {}, appendChild() {}, addEventListener() {},
        textContent: "", querySelector: () => null, querySelectorAll: () => []
      }),
      head: { appendChild() {} }
    },
    setTimeout,
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        translatedText: "Ciao, come stai? Novità?",
        mocked: true
      })
    })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read("havkar-smart-translate.js"), sandbox);
  const api = sandbox.HAVKAR_SMART_TRANSLATE;
  const res = await api.translateText("سلام خوبی؟ چه خبر؟", {
    sourceLanguage: "auto",
    targetLanguage: "it",
    priority: true,
    getAccessToken: async () => "tok"
  });
  assert.equal(res.ok, true);
  assert.equal(res.translatedText, "Ciao, come stai? Novità?");
  assert.ok(!String(res.translatedText).includes("سلام"));
  const cached = await api.translateText("سلام خوبی؟ چه خبر؟", {
    sourceLanguage: "auto",
    targetLanguage: "it",
    getAccessToken: async () => "tok"
  });
  assert.equal(cached.cached, true);
});
