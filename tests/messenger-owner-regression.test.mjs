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

test("Messenger home tile uses light mint plate with label clearance", async () => {
  const index = read("index.html");
  assert.match(
    index,
    /data-havkar-tile="messenger"[\s\S]{0,280}?assets\/home\/chat\.png\?v=hm-logo-20261215d/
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
      "from PIL import Image\nim=Image.open('assets/home/chat.png').convert('RGBA')\nassert im.size==(248,236)\nc=im.getpixel((8,8))\nassert c[3]>200 and c[1]>=230 and c[0]>=220\nmaxy=0\nfor y in range(236):\n for x in range(248):\n  r,g,b,a=im.getpixel((x,y))\n  if a>20 and not (r>235 and g>235 and b>235) and not (g>r+5 and g>200 and r>180):\n   maxy=max(maxy,y)\nprint(im.size[0],im.size[1],maxy,235-maxy)\nassert 235-maxy>=35",
    ],
    { cwd: root, encoding: "utf8" }
  );
  assert.equal(py.status, 0, py.stderr || py.stdout);
});

test("dark theme keeps messenger tile CSS chrome identical to generic menu-item", () => {
  const index = read("index.html");
  // No messenger-only dark card override that would diverge computed styles from neighbors.
  assert.doesNotMatch(
    index,
    /html\[data-theme="dark"\][^{]*\[data-havkar-tile="messenger"\](?![^{]*img)[^{]*\{[^}]*background/
  );
  // Labels stay deep green on light tile plates in dark mode.
  assert.match(
    index,
    /html\[data-theme="dark"\]\s*\.menu-item\s*\.tile-label\s*\{[\s\S]*?color:\s*#063216\s*!important/
  );
});

test("goHome seeds language and assigns index.html (home)", () => {
  const html = read("chat.html");
  assert.match(html, /function goHome\s*\(/);
  assert.match(html, /havkar_language/);
  assert.match(html, /location\.assign\(\s*"index\.html"\s*\)/);
  assert.match(html, /\$\("navHome"\)/);
  assert.match(html, /\$\("actionNewDm"\)/);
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
