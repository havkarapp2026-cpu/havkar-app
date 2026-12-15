/**
 * HAS-83: Only Messenger + Doctors/Pharmacies home tiles get mint frame + green bar.
 * Other 10 tiles and header must stay untouched. Persian titles start with «پ».
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const md5 = (rel) =>
  createHash("md5").update(fs.readFileSync(path.join(root, rel))).digest("hex");

const UNCHANGED = {
  "assets/home/buy-sell.png": "60905f464b8d2d01f02bf81af7cfa9c9",
  "assets/home/jobs.png": "dad78085b6b47062b38ef9365eb51444",
  "assets/home/services.png": "ff7269de8db0413d751449e6f9bd7044",
  "assets/home/wallet.png": "91533c28dd8c12290e6e4939f95f6d21",
  "assets/home/tickets.png": "1bc4f739862afba049e4a33f82c8fe5f",
  "assets/home/accommodation.png": "116c0681365491c1bfed3487b3419225",
  "assets/home/ads.png": "9de78e9557251c6f6d42756c06616095",
  "assets/home/delivery.png": "bc966177d141e9125f1b699e0aaa8190",
  "assets/home/events.png": "c7f32ccc7b3dd953d362b3f42248be39",
  "assets/home/havkar-ai.png": "429bac88bd65ce9d995f64907d7adc44",
};

test("HAS-83 changes only messenger + doctors tile assets among home tiles", () => {
  for (const [rel, hash] of Object.entries(UNCHANGED)) {
    assert.equal(md5(rel), hash, `${rel} must stay unchanged`);
  }
  assert.notEqual(
    md5("assets/home/chat.png"),
    "64f823cc8f1c7354f29146fe1bb07dee",
    "chat.png must be rebuilt for mint frame"
  );
  assert.notEqual(
    md5("assets/home/doctors-pharmacies.png"),
    "c20186841479a1d8ed68e9597a65487c",
    "doctors-pharmacies.png must be rebuilt for mint frame"
  );
});

test("HAS-83 index wires both tiles at 248×236 with shared cache-bust and no white plate", () => {
  const index = read("index.html");
  assert.match(
    index,
    /data-havkar-tile="messenger"[\s\S]{0,280}?chat\.png\?v=hm-logo-20261215d[^>]*width="248" height="236"/
  );
  assert.match(
    index,
    /data-havkar-tile="health"[\s\S]{0,280}?doctors-pharmacies\.png\?v=has83-frame-mint-bar[^>]*width="248" height="236"/
  );
  assert.equal([...index.matchAll(/class="menu-item"/g)].length, 12);
  assert.doesNotMatch(
    index,
    /data-havkar-tile="messenger"[\s\S]{0,360}?background:#FFFFFF/
  );
  assert.match(index, /Vazirmatn/);
});

test("HAS-83 doctors keeps mint green bar; chat tile has light mint plate + label clearance", () => {
  const py = spawnSync(
    "python3",
    [
      "-c",
      [
        "from PIL import Image",
        "doc=Image.open('assets/home/doctors-pharmacies.png').convert('RGBA')",
        "assert doc.size==(248,236)",
        "g=0",
        "for y in range(20):",
        " for x in range(doc.width):",
        "  r,gg,b,a=doc.getpixel((x,y))",
        "  if gg>r+15 and gg>b+5 and gg>140 and r<230: g+=1",
        "assert g>2000, 'doctors missing green bar'",
        "c=doc.getpixel((8,8))[:3]",
        "assert c!=(255,255,255), 'doctors pure white corner'",
        "chat=Image.open('assets/home/chat.png').convert('RGBA')",
        "assert chat.size==(248,236)",
        "c8=chat.getpixel((8,8))",
        "assert c8[3]>200, 'chat corner must be opaque mint plate'",
        "assert c8[1]>=c8[0] and c8[1]>=230, 'chat corner must be light mint'",
        "assert c8[0]>=220, 'chat corner too dark for light plate'",
        "maxy=0; miny=236; opaque=0",
        "for y in range(236):",
        " for x in range(248):",
        "  r,gg,b,a=chat.getpixel((x,y))",
        "  if a>20 and not (r>235 and gg>235 and b>235) and not (gg>r+5 and gg>200 and r>180):",
        "   opaque+=1; maxy=max(maxy,y); miny=min(miny,y)",
        "assert opaque>5000, 'chat artwork missing'",
        "assert 235-maxy>=35, 'chat needs bottom clear for tile label'",
        "print('chat', opaque, miny, maxy, 235-maxy, ','.join(map(str,c8[:3])))",
        "print('doctors', g, ','.join(map(str,c)))",
      ].join("\n"),
    ],
    { cwd: root, encoding: "utf8" }
  );
  assert.equal(py.status, 0, py.stderr || py.stdout);
});

test("HAS-83 Persian titles for both tiles start with پ", () => {
  const i18n = read("havkar-ui-i18n21.js");
  assert.match(i18n, /fa:"پیام‌ها"/);
  assert.match(i18n, /"Doctors & Pharmacies":"پزشکان و داروخانه‌ها"/);
  const pe = "پ";
  assert.equal(pe.codePointAt(0), 0x067e);
  assert.equal("پیام‌ها"[0], pe);
  assert.equal("پزشکان و داروخانه‌ها"[0], pe);
});
