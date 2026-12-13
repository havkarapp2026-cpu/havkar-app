/**
 * Physical Owner↔Agata accept failure (2026-12-13) — tip hm-wa-20261213k
 * Evidence: call 1f8db19d… had accepted durable rows but ZERO answer SDP;
 * caller stayed have-local-offer; Agata tip was stale 13a.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("tip marker is hm-wa-20261213k", () => {
  const chat = read("chat.html");
  const screens = read("havkar-messenger-screens.js");
  const bridge = read("havkar-messenger-auth-bridge.js");
  assert.match(chat, /hm-wa-20261213k/);
  assert.match(screens, /BUILD_ID = "hm-wa-20261213k"/);
  assert.match(bridge, /hm-wa-20261213k/);
  assert.doesNotMatch(screens, /BUILD_ID = "hm-wa-20261213c"/);
});

test("durable offer stash before PC + active signal polling", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(screens, /startActiveCallSignalPolling/);
  assert.match(screens, /pollActiveCallSignalsOnce/);
  assert.match(screens, /loadDurableOfferForCall/);
  assert.match(screens, /stashDurableOfferFromRow/);
  assert.match(screens, /stashOffersOnly/);
  assert.match(screens, /offer_stashed_pre_pc/);
  assert.match(screens, /startActiveCallSignalPolling\(session\.id\)/);
  assert.match(screens, /waitOfferUntil = Date\.now\(\) \+ 12000/);
  assert.match(screens, /need_offer: true/);
});

test("offer handler does not apply without PeerConnection", () => {
  const screens = read("havkar-messenger-screens.js");
  assert.match(
    screens,
    /if \(!stOffer\.hasPc\) \{\s*stashDurableOfferFromRow/
  );
});

test("owner diagnostics collapsible + hangup sticky controls", () => {
  const chat = read("chat.html");
  const css = read("havkar-messenger-theme.css");
  assert.match(chat, /hmOwnerCallDiagWrap/);
  assert.match(css, /\.hm-owner-call-diag-wrap/);
  assert.match(css, /\.hm-call-controls\{\s*position:sticky/);
  assert.match(css, /#hmCallShellEnd/);
  assert.match(css, /safe-area-inset-bottom/);
});

test("call history compact: one datetime, status badge, no duplicate bubble time", () => {
  const rich = read("havkar-messenger-rich.js");
  const chat = read("chat.html");
  assert.match(rich, /normalizeCallPreviewStatus\(call\.status\)/);
  assert.match(rich, /Title = modality \+ direction only/);
  assert.match(chat, /message-row\[data-call-history="1"\] \.message-time/);
  assert.match(chat, /row\.dataset\.callHistory = "1"/);
  assert.match(chat, /strip bulky green bubble chrome/);
  assert.match(chat, /message-row\[data-call-history="1"\] \.message\{/);
});
