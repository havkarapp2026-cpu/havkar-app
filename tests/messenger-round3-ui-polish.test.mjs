import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const root = new URL("..", import.meta.url).pathname;

test("forward menu item routes to openForwardPicker", () => {
  const chat = fs.readFileSync(root + "chat.html", "utf8");
  assert.match(chat, /data-hm-forward/);
  assert.match(chat, /openForwardPicker/);
  assert.match(chat, /HAVKAR_MESSENGER_MESSAGING/);
});

test("privacy blocked list exposes unblock control", () => {
  const screens = fs.readFileSync(root + "havkar-messenger-screens.js", "utf8");
  assert.match(screens, /data-hm-unblock/);
  assert.match(screens, /hm-unblock-btn/);
  assert.match(screens, /user_blocks[\s\S]*\.delete\(/);
});

test("theme polish covers msg menu + unblock + responsive group admin", () => {
  const css = fs.readFileSync(root + "havkar-messenger-theme.css", "utf8");
  assert.match(css, /#hmMsgMenu/);
  assert.match(css, /\.hm-unblock-btn/);
  assert.match(css, /@media \(min-width:768px\)/);
  assert.match(css, /\.hm-group-admin-sheet/);
});

test("progressive load + group admin remain present", () => {
  const chat = fs.readFileSync(root + "chat.html", "utf8");
  assert.match(chat, /function loadOlderMessages/);
  assert.match(chat, /havkar-messenger-group-admin\.js/);
});
