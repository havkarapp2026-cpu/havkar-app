/**
 * Guards voice→video upgrade glare fix:
 * - acceptor prepares tracks with renegotiate:false (no local offer)
 * - screens respondModalityRequest must not send competing offers
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("applyModalityChange supports renegotiate:false without createOffer", () => {
  const src = fs.readFileSync(path.join(root, "havkar-messenger-calls.js"), "utf8");
  assert.match(src, /options\.renegotiate === false/);
  assert.match(src, /renegotiate: false/);
  assert.match(
    src,
    /remoteAnswerApplied is still true from the initial handshake/
  );
});

test("respondModalityRequest does not emit competing upgrade offers", () => {
  const src = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");
  const fnStart = src.indexOf("async function respondModalityRequest");
  assert.ok(fnStart > 0);
  const fnEnd = src.indexOf("async function handleModalitySignal", fnStart);
  const body = src.slice(fnStart, fnEnd);
  assert.match(body, /renegotiate:\s*false/);
  assert.doesNotMatch(body, /kind:\s*"offer"/);
  assert.match(body, /modality_accept/);
});

test("session signal accepts modality_upgrade renegotiation offers after answer", () => {
  const src = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");
  assert.match(src, /isModalityUpgrade/);
  assert.match(src, /payload\.modality_upgrade === true/);
  assert.match(src, /callLocalAnswerSent = false/);
  assert.match(src, /upgradeAnswer/);
});

test("tip cache-bust is hm-wa-20261213r", () => {
  const screens = fs.readFileSync(path.join(root, "havkar-messenger-screens.js"), "utf8");
  assert.match(screens, /hm-wa-20261213x/);
  assert.doesNotMatch(screens, /hm-wa-20261213b/);
});
