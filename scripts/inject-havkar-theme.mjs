#!/usr/bin/env node
/**
 * Inject HAVKAR theme boot/css/js into all root HTML pages (idempotent).
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const BOOT =
  '<script src="/havkar-theme-boot.js"></script>\n<link rel="stylesheet" href="/havkar-theme.css">';
const RUNTIME = '<script src="/havkar-theme.js"></script>';

const files = fs
  .readdirSync(root)
  .filter((name) => name.endsWith(".html"))
  .map((name) => path.join(root, name));

let changed = 0;
for (const file of files) {
  let html = fs.readFileSync(file, "utf8");
  const original = html;

  if (!html.includes("havkar-theme-boot.js")) {
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1>\n${BOOT}`);
    } else {
      html = `${BOOT}\n${html}`;
    }
  }

  if (!html.includes('src="/havkar-theme.js"') && !html.includes("src='/havkar-theme.js'")) {
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${RUNTIME}\n</body>`);
    } else if (/<\/html>/i.test(html)) {
      html = html.replace(/<\/html>/i, `${RUNTIME}\n</html>`);
    } else {
      html = `${html}\n${RUNTIME}\n`;
    }
  }

  if (html !== original) {
    fs.writeFileSync(file, html);
    changed += 1;
    console.log("updated", path.basename(file));
  }
}

console.log(`done: ${changed}/${files.length} files changed`);
