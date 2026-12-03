/**
 * Fail-closed Owner regressions for Messenger.
 * These assertions encode the Production parse bug and tile/logo rules.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

/* Extra `}` + `);` after notificationsButton listener — Production Unexpected token ')'. */
const PRODUCTION_PARSE_BUG =
  /goNotifications\(\);[\s\S]{0,80}?\}\s*\n\s*\)\s*;\s*\n\}\s*\n\s*\)\s*;\s*\n\s*\$\("blockUserButton"\)/;

test("chat.html inline script must parse (blocks Production Unexpected token ')' bug)", () => {
  const html = read("chat.html");
  const script =
    html.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/)?.[1] || "";
  assert.ok(script.length > 1000, "inline chat script missing");
  assert.equal(
    PRODUCTION_PARSE_BUG.test(script),
    false,
    "Production premature setupEvents close must not exist"
  );
  assert.doesNotThrow(() => new Function(script));
});

test("Messenger home tile uses approved logo on mint frame with green top bar (HAS-83)", async () => {
  const index = read("index.html");
  assert.match(
    index,
    /data-havkar-tile="messenger"[\s\S]{0,280}?assets\/home\/chat\.png\?v=has83-frame-mint-bar/
  );
  assert.doesNotMatch(
    index,
    /data-havkar-tile="messenger"[\s\S]{0,320}?background:#FFFFFF/
  );
  const tiles = [...index.matchAll(/class="menu-item"/g)];
  assert.equal(tiles.length, 12, "home must keep exactly 12 tiles");
  const pngPath = path.join(root, "assets/home/chat.png");
  assert.ok(fs.existsSync(pngPath), "chat.png missing");
  const { spawnSync } = await import("node:child_process");
  const py = spawnSync(
    "python3",
    [
      "-c",
      "from PIL import Image\nim=Image.open('assets/home/chat.png').convert('RGBA')\ng=0\nfor y in range(20):\n\n for x in range(im.width):\n  r,gg,b,a=im.getpixel((x,y))\n  if gg>r+15 and gg>b+5 and gg>140 and r<230: g+=1\nc=im.getpixel((8,8))[:3]\nprint(im.size[0],im.size[1],g,c[0],c[1],c[2])",
    ],
    { cwd: root, encoding: "utf8" }
  );
  assert.equal(py.status, 0, py.stderr);
  const parts = py.stdout.trim().split(/\s+/).map(Number);
  const [w, h, greenish, cr, cg, cb] = parts;
  assert.equal(w, 248);
  assert.equal(h, 236);
  assert.ok(greenish > 2000, `missing baked green top bar (greenish=${greenish})`);
  assert.notDeepEqual([cr, cg, cb], [255, 255, 255], `corner still pure white: ${[cr, cg, cb]}`);
});

test("goHome seeds language and assigns index.html (home)", () => {
  const html = read("chat.html");
  const script =
    html.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/)?.[1] || "";
  assert.match(script, /function goHome\(\)\{/);
  assert.match(script, /havkar_language/);
  assert.match(script, /location\.assign\(\s*"index\.html"\s*\)/);
  assert.match(html, /id="navHome"/);
  assert.match(html, /id="actionNewDm"/);
});

test("fixture of Production bug pattern is detected by the same regex", () => {
  const broken = `
                goNotifications();

            }
        );
}
        );

    $("blockUserButton")
`;
  assert.equal(PRODUCTION_PARSE_BUG.test(broken), true);
});
