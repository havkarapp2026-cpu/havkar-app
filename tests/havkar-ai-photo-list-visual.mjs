import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { listDirection, textDirection } from "../havkar-ai-render.mjs";

const outDir = process.env.HAVKAR_AI_VISUAL_OUT || "/opt/cursor/artifacts/havkar-ai-photo-list";
fs.mkdirSync(outDir, { recursive: true });

const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 900 }
];

function classifyGreen(r, g, b) {
  return g > r + 25 && g > b + 15 && g > 60;
}

async function injectMockChat(page) {
  await page.evaluate(async () => {
    const transcript = document.getElementById("transcript");
    const empty = document.getElementById("empty");
    const suggestions = document.getElementById("suggestions");
    if (empty) empty.hidden = true;
    if (suggestions) suggestions.hidden = true;
    document.body.classList.add("chat-active");
    transcript.replaceChildren();

    // User text bubble (independent) + photo media-frame on the turn.
    const userTurn = document.createElement("div");
    userTurn.className = "turn user";
    const userBubble = document.createElement("div");
    userBubble.className = "bubble user";
    userBubble.dir = "auto";
    userBubble.textContent = "این یک پیام بلندتر از عرض عکس است تا فضای سبز کناری مشخص شود اگر باگ برگردد";
    userTurn.appendChild(userBubble);
    const frame = document.createElement("div");
    frame.className = "chat-attachment media-frame";
    const img = document.createElement("img");
    img.src = "/tests/fixtures/sample-photo.png";
    img.alt = "photo";
    frame.appendChild(img);
    userTurn.appendChild(frame);
    transcript.appendChild(userTurn);

    // History-style second photo (same structure).
    const histTurn = document.createElement("div");
    histTurn.className = "turn user";
    const histBubble = document.createElement("div");
    histBubble.className = "bubble user";
    histBubble.textContent = "تاریخچه";
    histTurn.appendChild(histBubble);
    const histFrame = document.createElement("div");
    histFrame.className = "chat-attachment media-frame";
    const histImg = document.createElement("img");
    histImg.src = "/tests/fixtures/sample-photo.png";
    histImg.alt = "history photo";
    histFrame.appendChild(histImg);
    histTurn.appendChild(histFrame);
    transcript.appendChild(histTurn);

    const { renderAssistant } = await import("/havkar-ai-render.mjs");
    const assistantTurn = document.createElement("div");
    assistantTurn.className = "turn assistant";
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    assistantTurn.appendChild(avatar);
    const assistantBubble = document.createElement("div");
    assistantBubble.className = "bubble assistant";
    renderAssistant(
      assistantBubble,
      "فهرست فارسی:\n\n- مورد یک با English\n- مورد دو\n- مورد سه\n\nEnglish list:\n\n1. First item با فارسی\n2. Second item\n3. Third item"
    );
    assistantTurn.appendChild(assistantBubble);
    transcript.appendChild(assistantTurn);

    const incompleteTurn = document.createElement("div");
    incompleteTurn.className = "turn assistant";
    incompleteTurn.appendChild(document.createElement("span")).className = "avatar";
    const incomplete = document.createElement("div");
    incomplete.className = "bubble assistant incomplete";
    incomplete.dataset.clientId = "incomplete-demo";
    incomplete.textContent = "This long reply starts clearly and then cuts mid-sent";
    const note = document.createElement("p");
    note.className = "incomplete-note";
    note.textContent = "این پاسخ ناتمام قطع شد و کامل نیست.";
    const actions = document.createElement("div");
    actions.className = "bubble-actions";
    const cont = document.createElement("button");
    cont.type = "button";
    cont.className = "mini continue-reply";
    cont.textContent = "ادامه";
    actions.appendChild(cont);
    incomplete.append(note, actions);
    incompleteTurn.appendChild(incomplete);
    transcript.appendChild(incompleteTurn);

    await new Promise((resolve) => {
      if (img.complete) resolve();
      else img.onload = resolve;
    });
  });
}

assert.equal(textDirection("مورد یک"), "rtl");
assert.equal(listDirection(["First", "Second"]), "ltr");

const browser = await chromium.launch({ headless: true });
const results = [];

for (const vp of viewports) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    locale: "fa-IR"
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:8765/havkar-ai.html", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    document.documentElement.lang = "fa";
    document.documentElement.dir = "rtl";
  });
  await injectMockChat(page);
  await page.waitForTimeout(200);

  const metrics = await page.evaluate(() => {
    const frame = document.querySelector(".chat-attachment.media-frame");
    const img = frame && frame.querySelector("img");
    const bubble = document.querySelector(".turn.user .bubble.user");
    const continueBtn = document.querySelector(".continue-reply");
    const incomplete = document.querySelector(".bubble.incomplete");
    const lists = [...document.querySelectorAll(".bubble.assistant ul, .bubble.assistant ol")].map((list) => ({
      tag: list.tagName.toLowerCase(),
      dir: list.getAttribute("dir") || list.dir || "",
      itemCount: list.querySelectorAll("li").length
    }));
    const frameRect = frame ? frame.getBoundingClientRect() : null;
    const imgRect = img ? img.getBoundingClientRect() : null;
    const bubbleRect = bubble ? bubble.getBoundingClientRect() : null;
    const sideGap = frameRect && imgRect ? Math.max(0, frameRect.width - imgRect.width) : null;
    const sameParent = !!(frame && bubble && frame.parentElement === bubble.parentElement && frame.parentElement !== bubble);
    return {
      sideGap,
      frameWidth: frameRect && frameRect.width,
      imgWidth: imgRect && imgRect.width,
      bubbleWidth: bubbleRect && bubbleRect.width,
      sameParent,
      hasContinue: !!continueBtn,
      incompleteMarked: !!(incomplete && incomplete.classList.contains("incomplete")),
      lists,
      mediaInsideBubble: !!(bubble && bubble.querySelector(".media-frame"))
    };
  });

  assert.equal(metrics.mediaInsideBubble, false, vp.name + ": media must not live inside text bubble");
  assert.equal(metrics.sameParent, true, vp.name + ": text and photo share the turn, not the bubble");
  assert.ok(metrics.sideGap != null && metrics.sideGap <= 8, vp.name + ": leftover green beside photo too wide: " + metrics.sideGap);
  assert.ok(metrics.hasContinue && metrics.incompleteMarked, vp.name + ": incomplete Continue missing");
  assert.ok(metrics.lists.some((list) => list.tag === "ul" && list.dir === "rtl"));
  assert.ok(metrics.lists.some((list) => list.tag === "ol" && list.dir === "ltr"));

  const shot = path.join(outDir, `havkar-ai-${vp.name}-photo-list-continue.png`);
  await page.locator("#transcript").screenshot({ path: shot });
  results.push({ viewport: vp.name, ...metrics, shot });
  await context.close();
}

await browser.close();
fs.writeFileSync(path.join(outDir, "metrics.json"), JSON.stringify(results, null, 2));
console.log("HAVKAR_AI_PHOTO_LIST_VISUAL_OK");
console.log(JSON.stringify(results, null, 2));
