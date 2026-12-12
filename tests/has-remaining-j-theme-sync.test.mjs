/**
 * Workstream J item 12 — theme / settings sync guards.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "url";
import http from "http";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const themeJs = fs.readFileSync(path.join(root, "havkar-theme.js"), "utf8");

test("hydrate checks raw account meta before normalizePref", () => {
  assert.match(themeJs, /rawMeta/);
  assert.match(
    themeJs,
    /Raw meta must be checked BEFORE normalizePref/
  );
  assert.match(themeJs, /watchAuth/);
  assert.match(themeJs, /onAuthStateChange/);
  assert.match(themeJs, /SIGNED_IN/);
  assert.match(themeJs, /watchCrossTabStorage/);
  assert.match(themeJs, /addEventListener\("storage"/);
});

test("two browser contexts sync appearance via shared account meta simulation", async () => {
  const server = http.createServer((req, res) => {
    const url = req.url.split("?")[0];
    if (url === "/havkar-theme.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.end(themeJs);
      return;
    }
    if (url === "/havkar-theme-boot.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.end(fs.readFileSync(path.join(root, "havkar-theme-boot.js")));
      return;
    }
    if (url === "/havkar-theme.css") {
      res.writeHead(200, { "Content-Type": "text/css" });
      res.end(fs.readFileSync(path.join(root, "havkar-theme.css")));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><head>
      <script src="/havkar-theme-boot.js"></script>
      <link rel="stylesheet" href="/havkar-theme.css">
      </head><body>
      <div id="hkAppearanceGroup">
        <button type="button" data-hk-appearance="light">Light</button>
        <button type="button" data-hk-appearance="dark">Dark</button>
        <button type="button" data-hk-appearance="system">System</button>
      </div>
      <p class="hk-appearance-hint" data-i18n="appearanceSyncNote"></p>
      <script>
        /* Mock signed-in Supabase for account sync without real credentials. */
        window.__hkMeta = window.__hkMetaStore || { havkar_appearance: null };
        window.__hkMetaStore = window.__hkMeta;
        window.supabase = {
          auth: {
            getSession: async function () {
              return { data: { session: { user: { user_metadata: window.__hkMetaStore } } } };
            },
            updateUser: async function (payload) {
              var data = (payload && payload.data) || {};
              Object.keys(data).forEach(function (k) {
                window.__hkMetaStore[k] = data[k];
              });
              return { data: { user: { user_metadata: window.__hkMetaStore } }, error: null };
            },
            onAuthStateChange: function (cb) {
              window.__hkAuthCb = cb;
              return { data: { subscription: { unsubscribe: function () {} } } };
            }
          }
        };
      </script>
      <script src="/havkar-theme.js"></script>
      </body></html>`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = "http://127.0.0.1:" + port + "/";

  const browser = await chromium.launch({ headless: true });
  try {
    /* Same browser, two isolated contexts = two devices. */
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    await pageA.goto(base);
    await pageB.goto(base);
    await pageA.waitForFunction(() => window.HAVKAR_THEME && window.HAVKAR_THEME.syncSupported);

    /* Bug regression: empty account meta must NOT wipe local dark to system. */
    await pageA.evaluate(async () => {
      window.__hkMetaStore.havkar_appearance = null;
      /* apply() so DOM + localStorage agree before hydrate. */
      window.HAVKAR_THEME.apply("dark", { skipAccountSync: true });
      await window.HAVKAR_THEME.hydrateFromAccount();
    });
    const afterEmpty = await pageA.evaluate(() => ({
      pref: window.HAVKAR_THEME.getPreference(),
      meta: window.__hkMetaStore.havkar_appearance,
      theme: document.documentElement.getAttribute("data-theme")
    }));
    assert.equal(afterEmpty.pref, "dark");
    assert.equal(afterEmpty.meta, "dark");
    assert.equal(afterEmpty.theme, "dark");

    /* Device A sets light and persists to account meta. */
    await pageA.evaluate(() => window.HAVKAR_THEME.setPreference("light"));
    const metaFromA = await pageA.evaluate(() => window.__hkMetaStore.havkar_appearance);
    assert.equal(metaFromA, "light");

    /* Device B starts with different local, then hydrates account meta. */
    await pageB.evaluate((meta) => {
      window.__hkMetaStore.havkar_appearance = meta;
      localStorage.setItem("havkar_appearance", "dark");
      return window.HAVKAR_THEME.hydrateFromAccount();
    }, metaFromA);
    const onB = await pageB.evaluate(() => ({
      pref: window.HAVKAR_THEME.getPreference(),
      theme: document.documentElement.getAttribute("data-theme")
    }));
    assert.equal(onB.pref, "light");
    assert.equal(onB.theme, "light");

    /* Auto / system mode. */
    await pageA.evaluate(() => window.HAVKAR_THEME.setPreference("system"));
    const sys = await pageA.evaluate(() => window.HAVKAR_THEME.getPreference());
    assert.equal(sys, "system");

    /* Same-context two pages: storage event cross-tab. */
    const pageA2 = await ctxA.newPage();
    await pageA2.goto(base);
    await pageA2.waitForFunction(() => window.HAVKAR_THEME);
    await pageA.evaluate(() => window.HAVKAR_THEME.setPreference("dark"));
    await pageA2.waitForFunction(
      () => window.HAVKAR_THEME.getPreference() === "dark",
      null,
      { timeout: 5000 }
    );
    const tab2 = await pageA2.evaluate(() => window.HAVKAR_THEME.getPreference());
    assert.equal(tab2, "dark");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
