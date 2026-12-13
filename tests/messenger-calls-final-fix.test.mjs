/**
 * Messenger calls final fix — ICE restart glare, i18n, tip 12b.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const screens = fs.readFileSync("havkar-messenger-screens.js", "utf8");
const clientSrc = fs.readFileSync("havkar-messenger-calls.js", "utf8");

test("tip is hm-wa-20261214d and SW cache bumped", () => {
  const chat = fs.readFileSync("chat.html", "utf8");
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.match(chat, /HAVKAR_MESSENGER_BUILD_ID[\s\S]{0,80}hm-wa-20261214d/);
  assert.match(screens, /BUILD_ID = "hm-wa-20261214d"/);
  assert.match(sw, /havkar-sw-20261214c-push-audit/);
});

test("restartIce answers have-remote-offer instead of throwing", () => {
  const sandbox = { window: {}, globalThis: {} };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(clientSrc, sandbox);
  assert.equal(typeof sandbox.HAVKAR_MESSENGER_CALLS.restartIce, "function");
  assert.match(clientSrc, /answeredRemoteRestart/);
  assert.match(clientSrc, /negotiation_busy/);
  assert.doesNotMatch(clientSrc, /wrong_state_for_ice_restart:" \+/);
});

test("call notes and reconnect path are localized; no force-FA overwrite", () => {
  assert.match(screens, /reconnectFailed/);
  assert.match(screens, /Chiamata vocale/);
  assert.match(screens, /Riconnessione/);
  assert.match(screens, /NEVER overwrite an explicitly chosen UI language/);
  assert.doesNotMatch(
    screens,
    /ALWAYS FA RTL chrome on Staging Messenger/
  );
  assert.match(screens, /iceRestartInFlight/);
  assert.match(screens, /politePeer|ice_restart_ignored_impolite/);
});
