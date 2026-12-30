/**
 * Tablet viewport: simulated chat thread with delayed image heights while open latch active.
 * Uses the real scroll helpers from staging chat.html (no owner login).
 */
import assert from "node:assert/strict";
import { chromium, devices } from "playwright";

const BASE =
  process.env.CHAT_SCROLL_BASE ||
  "https://staging.havkar.online/chat.html?havkar_db=staging";

const tablet = devices["iPad Mini"];

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  ...tablet,
  locale: "it-IT"
});
const page = await context.newPage();

await page.addInitScript(() => {
  window.redirectToLogin = function () {};
});

await page.goto(BASE, {
  waitUntil: "load",
  timeout: 120000
});

await page.waitForFunction(
  () => typeof globalThis.hmBeginChatOpenScrollLatch === "function",
  null,
  { timeout: 120000 }
);

const result = await page.evaluate(async () => {
  const box = document.getElementById("chatMessages");
  if (!box || typeof hmBeginChatOpenScrollLatch !== "function") {
    return { ok: false, error: "chat_scroll_helpers_missing" };
  }

  const chatScreen = document.getElementById("chatScreen");
  if (chatScreen) {
    chatScreen.hidden = false;
    chatScreen.style.display = "flex";
    chatScreen.style.flexDirection = "column";
    chatScreen.style.height = "640px";
    chatScreen.style.maxHeight = "90vh";
    chatScreen.style.overflow = "hidden";
  }

  window.state = window.state || {};
  state.currentUser = state.currentUser || { id: "viewer" };
  state.chatOpenScrollLatch = "";

  box.style.flex = "1 1 auto";
  box.style.minHeight = "0";
  box.style.width = "100%";
  box.style.overflowY = "auto";
  box.style.overflowAnchor = "none";
  box.innerHTML = "";

  hmBeginChatOpenScrollLatch("scroll-test");

  const times = ["03:00", "03:15", "03:30", "03:45", "03:57"];
  for (let i = 0; i < 12; i++) {
    const row = document.createElement("div");
    row.className = "message-row received";
    row.style.minHeight = "72px";
    row.style.padding = "8px 0";
    row.textContent = "m" + i + " @" + (times[i] || "03:57");
    if (i === 2) {
      const img = document.createElement("img");
      img.alt = "tall";
      img.style.width = "100%";
      img.style.maxWidth = "280px";
      img.style.height = "360px";
      img.style.display = "block";
      img.style.background = "#ccc";
      row.appendChild(img);
      setTimeout(() => {
        img.src =
          "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="280" height="360"><rect width="100%" height="100%" fill="#8A4B08"/></svg>'
          );
      }, 200);
    }
    box.appendChild(row);
  }

  if (typeof hmEnsureChatBottomAnchor === "function") {
    hmEnsureChatBottomAnchor(box);
  }
  scrollMessagesToBottom({ force: true });

  await new Promise((r) => setTimeout(r, 50));
  const afterFirst = {
    top: box.scrollTop,
    h: box.scrollHeight,
    near: hmChatNearBottom(box)
  };

  await new Promise((r) => setTimeout(r, 250));
  scrollMessagesToBottom({ force: true });
  await new Promise((r) => setTimeout(r, 350));
  const afterImage = {
    top: box.scrollTop,
    h: box.scrollHeight,
    near: hmChatNearBottom(box)
  };

  hmEndChatOpenScrollLatch();
  await new Promise((r) => setTimeout(r, 50));
  const mid = Math.floor(box.scrollHeight / 2);
  box.scrollTop = mid;
  const userReadingMid = box.scrollTop;
  const tall = document.createElement("img");
  tall.style.height = "200px";
  tall.style.width = "100%";
  const midRow =
    box.querySelectorAll(".message-row")[6] ||
    box.querySelector(".message-row");
  midRow.appendChild(tall);
  tall.src =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="100%" height="100%" fill="#333"/></svg>'
    );
  await new Promise((r) => setTimeout(r, 100));
  const afterUserImage = box.scrollTop;

  const maxTop = Math.max(0, box.scrollHeight - box.clientHeight);

  return {
    ok: true,
    afterFirst,
    afterImage,
    maxTop,
    userReadingMid,
    afterUserImage,
    latchHeld: afterImage.near === true,
    userNotJumped: Math.abs(afterUserImage - userReadingMid) < 8
  };
});

await browser.close();

assert.equal(result.ok, true, result.error || "harness failed");
assert.ok(result.afterImage.h > 420, "thread taller than viewport");
assert.ok(result.latchHeld, "open latch keeps tail after image load");
assert.equal(result.userNotJumped, true, "force scroll while reading history");

console.log(JSON.stringify({ base: BASE, result }, null, 2));