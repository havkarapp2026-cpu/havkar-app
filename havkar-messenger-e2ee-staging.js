/**
 * Browser staging E2EE orchestration (requires havkar-messenger-e2ee-wire.bundle.js).
 * Never enables on Production hosts with e2ee_public / production DB only.
 */
(function (root) {
  "use strict";

  var BUILD = "hm-e2ee-staging-20261213f";
  var STORE_KEY = "havkar_e2ee_wire_device_v1";
  var DEVICE_ID = 1;

  function isProductionHost() {
    try {
      var h = String(location.hostname || "").toLowerCase();
      return (
        h === "havkar.online" ||
        h === "www.havkar.online" ||
        h === "havkar-app.vercel.app"
      );
    } catch (_e) {
      return true;
    }
  }

  function wantsStaging() {
    try {
      if (isProductionHost()) {
        var params = new URLSearchParams(location.search || "");
        if (params.get("havkar_db") === "staging") return true;
        if (localStorage.getItem("havkar_db") === "staging") return true;
        if (sessionStorage.getItem("havkar_db") === "staging") return true;
        return false;
      }
      var auth = root.HAVKAR_MESSENGER_AUTH;
      if (auth && typeof auth.wantsStagingDb === "function") return auth.wantsStagingDb();
    } catch (_e) {}
    var host = String(location.hostname || "").toLowerCase();
    return host === "staging.havkar.online" || host.endsWith(".vercel.app");
  }

  function wireLib() {
    return root.HavkarMessengerE2EEWire || null;
  }

  function readSavedUserId() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var j = JSON.parse(raw);
      return j && j.userId ? String(j.userId) : null;
    } catch (_e) {
      return null;
    }
  }

  function saveDeviceMeta(userId) {
    try {
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({ userId: String(userId), deviceId: DEVICE_ID, build: BUILD })
      );
    } catch (_e) {}
  }

  async function ensureLocalDevice(userId) {
    var lib = wireLib();
    if (!lib) throw new Error("e2ee_wire_bundle_missing");
    var store = lib.createMemoryStore(userId + "." + DEVICE_ID);
    var dev = await lib.bootstrapDevice(String(userId), DEVICE_ID, store);
    saveDeviceMeta(userId);
    return dev;
  }

  async function publishBundle(client, device) {
    var lib = wireLib();
    if (!lib || !client) return { ok: false, error: "client_missing" };
    var bundle = lib.exportPublicBundle(device);
    var res = await client.rpc("havkar_e2ee_publish_device_bundle", {
      p_bundle: bundle
    });
    if (res.error) return { ok: false, error: res.error.message || "publish_failed" };
    return { ok: true };
  }

  async function fetchPeerBundle(client, peerUserId) {
    var res = await client.rpc("havkar_e2ee_fetch_peer_bundles", {
      p_peer_user_id: peerUserId
    });
    if (res.error) throw new Error(res.error.message || "fetch_peer_failed");
    var rows = res.data || [];
    if (!rows.length) throw new Error("peer_bundle_missing");
    return rows[0];
  }

  var cachedDevice = null;
  var serverWireFlag = null;

  async function refreshServerWireFlag(client) {
    if (!client) {
      serverWireFlag = false;
      return false;
    }
    try {
      var res = await client.from("messenger_feature_flags").select("enabled").eq("flag_key", "e2ee_staging_wire").maybeSingle();
      serverWireFlag = !!(res.data && res.data.enabled === true);
    } catch (_e) {
      serverWireFlag = false;
    }
    return serverWireFlag === true;
  }

  function isStagingWireActive() {
    if (!wantsStaging()) return false;
    if (!wireLib()) return false;
    return serverWireFlag === true;
  }

  async function init(userId, client) {
    if (!wantsStaging() || (isProductionHost() && !wantsStaging())) {
      return { ok: false, reason: "not_staging" };
    }
    await refreshServerWireFlag(client);
    if (!serverWireFlag) {
      return { ok: false, reason: "e2ee_staging_wire_off" };
    }
    cachedDevice = await ensureLocalDevice(userId);
    var published = await publishBundle(client, cachedDevice);
    if (!published.ok) {
      return {
        ok: false,
        reason: published.error || "publish_failed",
        build: BUILD
      };
    }
    return { ok: true, build: BUILD };
  }

  async function encryptOutbound(plaintext, peerUserId, client) {
    if (!isStagingWireActive()) throw new Error("HAVKAR_E2EE_STAGING_OFF");
    if (!cachedDevice) {
      throw new Error("e2ee_device_not_initialized");
    }
    var bundleRow = await fetchPeerBundle(client, peerUserId);
    var lib = wireLib();
    return lib.encryptPlaintext(cachedDevice, peerUserId, bundleRow, plaintext);
  }

  async function decryptInbound(message, client) {
    if (!message || !message.e2ee_v || message.e2ee_v < 1) {
      return String(message && message.message_text ? message.message_text : "");
    }
    if (!isStagingWireActive()) {
      return "[encrypted — staging E2EE off]";
    }
    if (!cachedDevice) return "[encrypted — unlock staging E2EE]";
    var lib = wireLib();
    var env = message.e2ee_envelope || {};
    var remote = String(
      message.sender_id || env.sender_user_id || env.remote_user_id || ""
    );
    if (!remote) return "[encrypted — missing sender]";
    try {
      return await lib.decryptPayload(
        cachedDevice,
        remote,
        env,
        message.ciphertext
      );
    } catch (err) {
      return "[encrypted — decrypt failed]";
    }
  }

  root.HavkarMessengerE2EEStaging = {
    BUILD: BUILD,
    wantsStaging: wantsStaging,
    isStagingWireActive: isStagingWireActive,
    init: init,
    encryptOutbound: encryptOutbound,
    decryptInbound: decryptInbound,
    refreshServerWireFlag: refreshServerWireFlag
  };
})(typeof window !== "undefined" ? window : globalThis);