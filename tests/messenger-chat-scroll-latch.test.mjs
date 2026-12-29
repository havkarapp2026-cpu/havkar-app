import assert from "node:assert/strict";
import test from "node:test";

const HM_CHAT_NEAR_BOTTOM_PX = 96;

function hmChatNearBottom(scrollHeight, scrollTop, clientHeight) {
  return scrollHeight - scrollTop - clientHeight <= HM_CHAT_NEAR_BOTTOM_PX;
}

test("hmChatNearBottom detects tail vs reading history", () => {
  assert.equal(hmChatNearBottom(1000, 900, 80), true);
  assert.equal(hmChatNearBottom(1000, 100, 80), false);
});