import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const chat = read("chat.html");
const theme = read("havkar-messenger-theme.css");
const sw = read("sw.js");
const index = read("index.html");

assert.match(chat, /Messages-simple: hide only real call payloads/);
assert.match(chat, /if\(parsedCall \|\| text\.indexOf\("\[havkar-call\]"\) === 0\)/);
assert.doesNotMatch(
  chat,
  /const callPreview =\s*HAVKAR_MESSENGER_RICH\.formatCallPreview\([\s\S]{0,180}if\(window\.HAVKAR_MESSAGES_SIMPLE \|\| window\.HAVKAR_MESSAGES_ONLY\)\{\s*return "";/
);
assert.match(chat, /previewYou/);
assert.match(chat, /previewPhoto: "عکس"/);
assert.match(chat, /previewPdf: "PDF"/);
assert.match(chat, /isPdf/);
assert.match(chat, /application\/pdf/);
assert.match(chat, /bumpInboxFromMessage\(\s*message\s*\)/);
assert.match(chat, /renderConversationList\(\);/);
assert.match(chat, /havkar-inbox-conversations-/);
assert.match(chat, /startInboxPreviewPoll/);
assert.doesNotMatch(
  chat,
  /table:"messages"[\s\S]{0,900}table:"conversations"/
);

assert.match(chat, /id="hmActionReasonKind"/);
assert.match(chat, /needReasonKind: true/);
assert.match(chat, /reportReasonHarassment/);
assert.match(chat, /reportReasonFraud/);
assert.match(chat, /reportReasonInappropriate/);
assert.match(chat, /reportReasonUnwanted/);
assert.match(chat, /reportReasonOther/);
assert.match(chat, /آزار و اذیت/);
assert.match(chat, /کلاهبرداری/);
assert.match(chat, /محتوای نامناسب/);
assert.match(chat, /پیام‌های ناخواسته/);
assert.match(chat, /havkar_report_messenger_conversation/);
assert.match(chat, /hmReportInFlight/);
assert.match(chat, /confirmBtn\.disabled = true/);
assert.match(chat, /id="hmActionPeerName"/);
assert.match(theme, /\.hm-action-reason-kind/);

assert.match(chat, /hm-tick/);
assert.match(chat, /hm-read-ring/);
assert.match(chat, /data-hm-count-live="loading"/);
assert.match(chat, /گفت‌وگو/);
assert.match(index, /\.tile-unread\{[\s\S]*background:#8A4B08/);
assert.match(index, /\.tile-unread\{[\s\S]*color:#FFFFFF/);
assert.doesNotMatch(index, /\.tile-unread\{[\s\S]*#f0c14a/);
assert.equal((index.match(/class="menu-item"/g) || []).length, 12);
assert.match(index, /href="wallet.html"/);
assert.match(index, /href="delivery.html"/);

assert.match(sw, /havkar-sw-20261217-text-s/);
assert.match(chat, /hm-chat-text-sizes-dec17s/);
assert.doesNotMatch(chat, /googleapis\.com\/language\/translate/);

console.log("messages-inbox-report-fix.test.mjs ok");
