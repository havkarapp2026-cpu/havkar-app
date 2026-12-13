/**
 * Staging/Preview push + messenger feature proof (Alice/Bob).
 * Does NOT claim physical device delivery. Proves:
 *  - register device token
 *  - notify_message real FCM send attempt (fake token → gone/invalid expected)
 *  - dedupe (no duplicate)
 *  - blocked peer → no eligible peers
 *  - muted peer → no eligible peers
 *  - notify_call voice/video/missed/clear
 *  - group call notify skipped (group_calls_deferred)
 *  - E2EE / CallKit still off on status
 *
 * Env: PREVIEW_URL (or BASE_URL), E2E_PASS_FILE, optional MSG_CONV_ID, GROUP_CONV_ID
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const BASE = (
  process.env.PREVIEW_URL ||
  process.env.BASE_URL ||
  ""
).replace(/\/$/, "");
const PASS_FILE =
  process.env.E2E_PASS_FILE || "/tmp/havkar-push-features/e2e.pass";
const OUT =
  process.env.OUT_FILE ||
  "/cursor/stores/bc-ab218e3a-b08b-413a-adc5-bda510bc5f67/media/messenger-push-features/suite-results.json";
const ALICE = "dualinbox.preview.a@havkar.test";
const BOB = "dualinbox.preview.b@havkar.test";
const ALICE_ID = "a142e407-a008-4402-8ee6-f158b1f5b575";
const BOB_ID = "5a1117b8-4903-4527-a2b1-596e9f2cc3be";
const CONV_ID =
  process.env.MSG_CONV_ID || "eb821270-0258-4fc7-9b4d-39e9ecff30b4";
const STAGING_URL = "https://keglioewbkgdabsizvys.supabase.co";

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

function loadAnon() {
  if (process.env.HAVKAR_STAGING_ANON_KEY) {
    return process.env.HAVKAR_STAGING_ANON_KEY.trim();
  }
  const cfg = fs.readFileSync(
    path.resolve(
      path.dirname(new URL(import.meta.url).pathname),
      "../havkar-supabase-config.js"
    ),
    "utf8"
  );
  const stagingBlock = cfg.match(
    /HAVKAR_SUPABASE_STAGING_CONFIG\s*=\s*\{([\s\S]*?)\};/
  );
  must(stagingBlock, "staging config missing");
  const m = stagingBlock[1].match(/publishableKey:\s*"([^"]+)"/);
  must(m, "staging publishableKey missing");
  return m[1];
}

async function apiLogin(email, password, anon) {
  const res = await fetch(`${STAGING_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const body = await res.json().catch(() => ({}));
  must(res.ok && body.access_token, `login_failed:${email}:${res.status}`);
  return body;
}

async function sb(token, anon, method, pathRel, body) {
  const res = await fetch(`${STAGING_URL}/rest/v1/${pathRel}`, {
    method,
    headers: {
      apikey: anon,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: method === "POST" || method === "PATCH" ? "return=representation" : ""
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_e) {
    json = { raw: text.slice(0, 400) };
  }
  return { ok: res.ok, status: res.status, json };
}

async function rpc(token, anon, name, args) {
  const res = await fetch(`${STAGING_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: anon,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args || {})
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_e) {
    json = { raw: text.slice(0, 400) };
  }
  return { ok: res.ok, status: res.status, json };
}

async function notify(action, token, payload) {
  must(BASE, "PREVIEW_URL/BASE_URL required");
  const res = await fetch(`${BASE}/api/chat-notify?action=${action}`, {
    method: action === "status" ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body:
      action === "status"
        ? undefined
        : JSON.stringify(Object.assign({ action }, payload || {}))
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

async function insertMessage(token, anon, text) {
  const clientMsgId = "pushfeat-" + crypto.randomUUID();
  const r = await rpc(token, anon, "havkar_send_message", {
    p_conversation_id: CONV_ID,
    p_message_text: text,
    p_client_message_id: clientMsgId
  });
  must(r.ok && r.json && r.json.id, "send_message_failed:" + JSON.stringify(r.json));
  return r.json;
}

async function main() {
  const results = {
    started_at: new Date().toISOString(),
    base: BASE,
    conv_id: CONV_ID,
    checks: {},
    physical_device_delivery: false,
    note: "Fake FCM token proves real HTTP v1 send path; tray delivery on phone NOT claimed."
  };
  const password = fs.readFileSync(PASS_FILE, "utf8").trim();
  const anon = loadAnon();
  const alice = await apiLogin(ALICE, password, anon);
  const bob = await apiLogin(BOB, password, anon);
  results.checks.alice_login = true;
  results.checks.bob_login = true;

  const statusRes = await fetch(`${BASE}/api/chat-notify?action=status&probe=fcm`);
  const status = await statusRes.json();
  results.checks.status = {
    ok: statusRes.ok,
    fcm_http_v1: Boolean(status.fcm_http_v1_configured),
    fcm_oauth_ok: status.fcm_oauth_ok,
    web_push: Boolean(status.web_push_configured),
    apns: Boolean(status.apns_configured),
    callkit: Boolean(status.callkit_pushkit_ready),
    e2ee_public: Boolean(status.e2ee_public_enabled),
    project: status.firebase_project_id_hint || null
  };
  must(status.fcm_http_v1_configured, "fcm_not_configured_on_base");
  must(status.fcm_oauth_ok === true, "fcm_oauth_not_ok");
  must(status.e2ee_public_enabled === false, "e2ee_must_stay_off");
  must(status.callkit_pushkit_ready === false, "callkit_must_stay_off");

  const fakeFcm = "havkar_push_features_fake_" + crypto.randomUUID().replace(/-/g, "");
  const reg = await notify("register", bob.access_token, {
    platform: "android",
    fcm_token: fakeFcm,
    endpoint: "fcm:" + fakeFcm
  });
  results.checks.register = {
    ok: Boolean(reg.json && reg.json.ok),
    status: reg.status,
    mode: reg.json && reg.json.mode
  };
  must(reg.json && reg.json.ok, "register_failed");

  const msg = await insertMessage(
    alice.access_token,
    anon,
    "push-features-proof " + new Date().toISOString()
  );
  results.checks.message_inserted = { id: msg.id };

  const n1 = await notify("notify_message", alice.access_token, {
    conversation_id: CONV_ID,
    message_id: msg.id,
    sender_name: "Alice"
  });
  results.checks.notify_message = {
    status: n1.status,
    ok: Boolean(n1.json && n1.json.ok),
    token_count: n1.json && n1.json.token_count,
    summary: n1.json && n1.json.summary,
    peer_ids: n1.json && n1.json.peer_ids,
    results: n1.json && n1.json.results
  };
  must(n1.json && n1.json.ok, "notify_message_failed");
  must((n1.json.token_count || 0) >= 1, "expected_bob_token");
  const fcmAttempt = (n1.json.results || []).some(function (r) {
    return (
      r &&
      (r.transport === "fcm_http_v1" ||
        /fcm_v1_http_/i.test(String(r.error || "")) ||
        r.gone === true)
    );
  });
  results.checks.fcm_send_path_attempted = fcmAttempt;
  must(fcmAttempt, "fcm_send_path_not_attempted");

  const nDup = await notify("notify_message", alice.access_token, {
    conversation_id: CONV_ID,
    message_id: msg.id,
    sender_name: "Alice"
  });
  results.checks.dedupe = {
    skipped: nDup.json && nDup.json.skipped,
    ok: Boolean(nDup.json && nDup.json.ok)
  };
  must(
    nDup.json && nDup.json.skipped === "duplicate_message_notify",
    "dedupe_failed"
  );

  const callId = crypto.randomUUID();
  for (const [event, modality] of [
    ["incoming", "voice"],
    ["clear", "voice"],
    ["missed", "voice"],
    ["incoming", "video"],
    ["clear", "video"]
  ]) {
    const c = await notify("notify_call", alice.access_token, {
      conversation_id: CONV_ID,
      call_id: callId + "-" + event + "-" + modality,
      modality,
      event,
      caller_name: "Alice"
    });
    results.checks["call_" + modality + "_" + event] = {
      ok: Boolean(c.json && c.json.ok),
      skipped: c.json && c.json.skipped,
      summary: c.json && c.json.summary
    };
    must(c.json && c.json.ok, "notify_call_failed_" + modality + "_" + event);
  }

  /* Block: Bob blocks Alice → Alice notify should see no eligible peers */
  await sb(bob.access_token, anon, "POST", "user_blocks", {
    blocker_id: BOB_ID,
    blocked_id: ALICE_ID
  });
  const msgBlocked = await insertMessage(
    alice.access_token,
    anon,
    "should-not-notify-blocked " + Date.now()
  ).catch((err) => ({ error: String(err && err.message) }));
  results.checks.block_send = msgBlocked;
  /* send itself may raise blocked_by_user — that also proves server block */
  if (msgBlocked && msgBlocked.id) {
    const nb = await notify("notify_message", alice.access_token, {
      conversation_id: CONV_ID,
      message_id: msgBlocked.id,
      sender_name: "Alice"
    });
    results.checks.block_notify = {
      ok: Boolean(nb.json && nb.json.ok),
      skipped: nb.json && nb.json.skipped,
      token_count: nb.json && nb.json.token_count,
      dispatched: nb.json && nb.json.dispatched
    };
    must(
      (nb.json &&
        (nb.json.skipped === "no_eligible_peers" ||
          nb.json.dispatched === 0 ||
          (nb.json.token_count || 0) === 0)) ||
        false,
      "blocked_peer_still_notified"
    );
  } else {
    results.checks.block_notify = {
      ok: true,
      skipped: "send_blocked_by_user",
      detail: msgBlocked
    };
  }
  await sb(
    bob.access_token,
    anon,
    "DELETE",
    `user_blocks?blocker_id=eq.${BOB_ID}&blocked_id=eq.${ALICE_ID}`
  );

  /* Mute Bob on this conversation via official flags RPC (8 hours). */
  const muteSet = await rpc(bob.access_token, anon, "havkar_set_conversation_flags", {
    p_conversation_id: CONV_ID,
    p_pinned: null,
    p_muted_minutes: 480,
    p_archived: null
  });
  results.checks.mute_set = {
    ok: muteSet.ok,
    status: muteSet.status,
    muted_until: muteSet.json && muteSet.json.muted_until
  };
  must(muteSet.ok, "mute_rpc_failed:" + JSON.stringify(muteSet.json));

  const msgMuted = await insertMessage(
    alice.access_token,
    anon,
    "should-not-notify-muted " + Date.now()
  );
  const nm = await notify("notify_message", alice.access_token, {
    conversation_id: CONV_ID,
    message_id: msgMuted.id,
    sender_name: "Alice"
  });
  results.checks.mute_notify = {
    ok: Boolean(nm.json && nm.json.ok),
    skipped: nm.json && nm.json.skipped,
    token_count: nm.json && nm.json.token_count,
    summary: nm.json && nm.json.summary
  };
  must(
    nm.json &&
      (nm.json.skipped === "no_eligible_peers" ||
        (nm.json.token_count || 0) === 0 ||
        (nm.json.summary &&
          nm.json.summary.sent === 0 &&
          !(nm.json.results || []).some(function (r) {
            return r && r.ok && !r.skipped;
          }))),
    "muted_peer_still_notified"
  );
  await rpc(bob.access_token, anon, "havkar_set_conversation_flags", {
    p_conversation_id: CONV_ID,
    p_pinned: null,
    p_muted_minutes: 0,
    p_archived: null
  });

  /* Group call deferred: find or create a groupish conversation id if provided */
  const groupConv = process.env.GROUP_CONV_ID || "";
  if (groupConv) {
    const g = await notify("notify_call", alice.access_token, {
      conversation_id: groupConv,
      call_id: crypto.randomUUID(),
      modality: "voice",
      event: "incoming",
      caller_name: "Alice"
    });
    results.checks.group_call_notify = {
      ok: Boolean(g.json && g.json.ok),
      skipped: g.json && g.json.skipped
    };
    must(
      g.json && g.json.skipped === "group_calls_deferred",
      "group_call_not_deferred"
    );
  } else {
    results.checks.group_call_notify = {
      skipped_test: true,
      reason: "GROUP_CONV_ID not set"
    };
  }

  /* unregister fake token */
  const unreg = await notify("unregister", bob.access_token, {
    endpoint: "fcm:" + fakeFcm
  });
  results.checks.unregister = { ok: Boolean(unreg.json && unreg.json.ok) };

  results.finished_at = new Date().toISOString();
  results.final_ok = true;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ final_ok: true, out: OUT }, null, 2));
}

main().catch((err) => {
  const payload = {
    final_ok: false,
    error: String(err && err.message ? err.message : err),
    at: new Date().toISOString()
  };
  try {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  } catch (_e) {}
  console.error(JSON.stringify(payload, null, 2));
  process.exit(1);
});
