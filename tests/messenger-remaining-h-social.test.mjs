import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const require = createRequire(import.meta.url);

test("H migration: redeem invite + story media read + gif/svg mimes", () => {
  const sql = read(
    "supabase/migrations/20261212_messenger_h_stories_qr_redeem_media.sql"
  );
  assert.match(sql, /havkar_redeem_invite_token/);
  assert.match(sql, /messenger_social_storage_active_story_read/);
  assert.match(sql, /image\/gif/);
  assert.match(sql, /image\/svg\+xml/);
  assert.match(sql, /marketplace-media/);
  assert.match(sql, /messenger-social/);
  assert.doesNotMatch(sql, /DROP TABLE/i);
});

test("H story select uses SECURITY DEFINER helper (contacts RLS safe)", () => {
  const sql = read(
    "supabase/migrations/20261212_messenger_h_story_select_definer_fix.sql"
  );
  assert.match(sql, /havkar_can_view_messenger_story\(id\)/);
  assert.match(sql, /havkar_can_view_messenger_story_media/);
  assert.match(sql, /SECURITY DEFINER/);
});

test("social client covers photo/video stories, QR scan/redeem", () => {
  const js = read("havkar-messenger-social.js");
  assert.match(js, /uploadStoryMedia/);
  assert.match(js, /p_kind:\s*pubKind|p_kind:\s*uploaded\.kind|messenger-social/);
  assert.match(js, /openQrScan/);
  assert.match(js, /havkar_redeem_invite_token/);
  assert.match(js, /HAVKAR_QR/);
  assert.match(js, /BarcodeDetector|hm_invite/);
  assert.match(js, /storyPhoto|chooseMedia|hmStoryMedia/);
});

test("QR encode helper produces SVG data URL", async () => {
  const code = read("havkar-qr.js");
  const ctx = { window: {}, globalThis: {} };
  ctx.global = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { timeout: 5000 });
  const QR = ctx.window.HAVKAR_QR;
  assert.ok(QR && typeof QR.toDataURL === "function");
  const url = await QR.toDataURL(
    "https://havkar.online/chat.html?hm_invite=abcdef0123456789abcdef0123456789"
  );
  assert.match(url, /^data:image\/svg\+xml/);
  assert.match(url, /svg/i);
});

test("animated pack is local CC0 with SVG loops", () => {
  const pack = JSON.parse(
    read("assets/messenger-animated/pack.json")
  );
  assert.equal(pack.license, "CC0-1.0");
  assert.ok(Array.isArray(pack.stickers) && pack.stickers.length >= 4);
  for (const st of pack.stickers) {
    assert.ok(fs.existsSync(path.join(root, st.file.replace(/^\//, ""))));
  }
});

test("messaging exposes user GIF upload + pack tabs; rich renders gif loops", () => {
  const msg = read("havkar-messenger-messaging.js");
  const rich = read("havkar-messenger-rich.js");
  assert.match(msg, /hmGifUploadInput/);
  assert.match(msg, /messenger-animated\/pack\.json/);
  assert.match(msg, /CC0/);
  assert.doesNotMatch(msg, /giphy|tenor|api[_-]?key/i);
  assert.match(rich, /data-hm-gif-loop|isGifLoop|isLoopVideo/);
});

test("chat.html loads QR + bumped social tip", () => {
  const chat = read("chat.html");
  assert.match(chat, /havkar-qr\.js\?v=hm-social-20261212h/);
  assert.match(chat, /havkar-messenger-social\.js\?v=hm-social-20261212h/);
  assert.match(chat, /havkar-messenger-messaging\.js\?v=hm-social-20261212h/);
});
