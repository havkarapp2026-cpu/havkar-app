import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(root, "havkar-messenger-data-media.js"), "utf8");
const chat = fs.readFileSync(path.join(root, "chat.html"), "utf8");

function loadApi(storage) {
  const localStorage = {
    _d: Object.assign({}, storage || {}),
    getItem(k) {
      return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null;
    },
    setItem(k, v) {
      this._d[k] = String(v);
    },
    removeItem(k) {
      delete this._d[k];
    }
  };
  const sandbox = {
    window: {},
    document: {
      readyState: "complete",
      getElementById() {
        return null;
      },
      createElement() {
        return {
          style: {},
          setAttribute() {},
          appendChild() {},
          addEventListener() {},
          querySelectorAll() {
            return [];
          }
        };
      },
      head: { appendChild() {} },
      body: { appendChild() {}, querySelectorAll() { return []; } },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      addEventListener() {}
    },
    localStorage,
    navigator: { connection: { type: "wifi", effectiveType: "4g", saveData: false, addEventListener() {} } },
    console,
    setTimeout(fn) {
      if (typeof fn === "function") fn();
      return 0;
    },
    MutationObserver: function () {
      this.observe = function () {};
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.state = { currentUser: { id: "user-a" } };
  vm.runInNewContext(src, sandbox, { timeout: 2000 });
  return sandbox.HAVKAR_MESSENGER_DATA_MEDIA;
}

test("chat.html loads data-media module", () => {
  assert.match(chat, /havkar-messenger-data-media\.js\?v=hm-wa-20261213r/);
});

test("wifi vs cellular and low-data rules are real", () => {
  const api = loadApi();
  assert.equal(api.detectNetwork().kind, "wifi");
  api.saveRules({
    lowData: false,
    wifi: { photo: true, video: true, audio: true, file: true },
    cellular: { photo: true, video: false, audio: true, file: false }
  });
  assert.equal(api.shouldAutoDownload("image"), true);
  assert.equal(api.shouldAutoDownload("video"), true);
  api.saveRules({
    lowData: true,
    wifi: { photo: true, video: true, audio: true, file: true },
    cellular: { photo: true, video: false, audio: true, file: false }
  });
  assert.equal(api.shouldAutoDownload("video"), false);
  assert.equal(api.shouldAutoDownload("file"), false);
  assert.equal(api.shouldAutoDownload("image"), true);
  assert.equal(api.mediaBucket("pdf", "application/pdf", "a.pdf"), "file");
});

test("rules persist per user id", () => {
  const api = loadApi();
  api.saveRules({
    lowData: true,
    wifi: { photo: false, video: false, audio: false, file: false },
    cellular: { photo: false, video: false, audio: false, file: false }
  });
  const again = loadApi({
    "havkar_messenger_data_usage_v1:user-a": JSON.stringify({
      lowData: true,
      wifi: { photo: false, video: false, audio: false, file: false },
      cellular: { photo: false, video: false, audio: false, file: false }
    })
  });
  assert.equal(again.loadRules().lowData, true);
  assert.equal(again.loadRules().wifi.photo, false);
});

test("i18n covers Owner languages including ckb/kmr/sv", () => {
  assert.match(src, /ckb:\s*\{/);
  assert.match(src, /kmr:\s*\{/);
  assert.match(src, /sv:\s*\{/);
  assert.match(src, /mediaManager/);
  assert.match(src, /openMediaManager/);
  assert.match(src, /shouldAutoDownload/);
  assert.match(src, /chat-screen-header/);
});
