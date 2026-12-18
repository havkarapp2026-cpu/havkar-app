#!/usr/bin/env node
/**
 * Live Staging suite: Market contact + 2-message anti-harassment + bypass resistance.
 * Uses independent test accounts (Alice/Bob). Never prints secrets.
 *
 * Usage:
 *   HAVKAR_STAGING_URL=... HAVKAR_STAGING_ANON=... \
 *   HAVKAR_TEST_A_EMAIL=... HAVKAR_TEST_A_PASSWORD=... \
 *   HAVKAR_TEST_B_EMAIL=... HAVKAR_TEST_B_PASSWORD=... \
 *   node scripts/messenger-market-contact-suite.mjs
 */
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";

const url =
  process.env.HAVKAR_STAGING_URL ||
  "https://keglioewbkgdabsizvys.supabase.co";
const anon =
  process.env.HAVKAR_STAGING_ANON ||
  process.env.HAVKAR_STAGING_PUBLISHABLE_KEY ||
  "";
const emailA = process.env.HAVKAR_TEST_A_EMAIL || "";
const passA = process.env.HAVKAR_TEST_A_PASSWORD || "";
const emailB = process.env.HAVKAR_TEST_B_EMAIL || "";
const passB = process.env.HAVKAR_TEST_B_PASSWORD || "";

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || null });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}

function client() {
  if (!anon) throw new Error("missing_anon_key");
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function signIn(email, password) {
  const c = client();
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error || !data?.session) {
    throw new Error("login_failed:" + (error?.message || "no_session"));
  }
  return { client: c, user: data.user, session: data.session };
}

async function main() {
  if (!anon || !emailA || !passA || !emailB || !passB) {
    console.error(
      "Missing Staging anon key or test account env. Set HAVKAR_STAGING_ANON + HAVKAR_TEST_{A,B}_{EMAIL,PASSWORD}."
    );
    process.exit(2);
  }

  const alice = await signIn(emailA, passA);
  const bob = await signIn(emailB, passB);
  record("login_alice", true, alice.user.id.slice(0, 8));
  record("login_bob", true, bob.user.id.slice(0, 8));

  // Always create a FRESH Bob listing so outreach counters start at 0 (no prior unlock).
  const created = await bob.client
    .from("ads")
    .insert({
      user_id: bob.user.id,
      title: "Market contact suite listing " + Date.now(),
      description: "Staging-only anti-harassment fixture",
      price: 1,
      currency: "EUR",
      status: "active"
    })
    .select("id")
    .single();
  let adId = created.data && created.data.id;
  if (created.error || !adId) {
    record("ensure_bob_listing", false, created.error?.message || "insert_failed");
  } else {
    record("ensure_bob_listing", true, String(adId));
  }

  if (!adId) {
    writeReport();
    process.exit(1);
  }

  // Shared Market contact RPC
  const open1 = await alice.client.rpc("havkar_get_or_create_market_contact", {
    p_market_category: "listing",
    p_context_ref: String(adId),
    p_provider_id: bob.user.id,
    p_context: { title: "Suite listing", href: "/ad-details.html?id=" + adId },
    p_listing_id: Number(adId)
  });
  const conv = Array.isArray(open1.data) ? open1.data[0] : open1.data;
  record(
    "market_contact_create",
    !open1.error && conv?.id && conv.inbox_kind === "market",
    open1.error?.message || conv?.id?.slice(0, 8)
  );
  if (!conv?.id) {
    writeReport();
    process.exit(1);
  }

  // Duplicate open returns same conversation
  const open2 = await alice.client.rpc("havkar_get_or_create_market_contact", {
    p_market_category: "listing",
    p_context_ref: String(adId),
    p_listing_id: Number(adId)
  });
  const conv2 = Array.isArray(open2.data) ? open2.data[0] : open2.data;
  const sameId =
    String(conv2?.id || "") === String(conv?.id || "") && !!conv?.id;
  record(
    "duplicate_conversation_resisted",
    sameId && !open2.error,
    sameId
      ? "same_id"
      : `a=${conv?.id || "?"} b=${conv2?.id || open2.error?.message || "?"}`
  );

  // Reset outreach for clean test (service path via alice can't; use message counts carefully)
  // Send msg1 + msg2 as Alice
  const m1 = await alice.client.rpc("havkar_send_chat_message", {
    p_conversation_id: conv.id,
    p_message_text: "suite msg 1 " + Date.now(),
    p_client_message_id: crypto.randomUUID()
  });
  record("customer_msg_1", !m1.error, m1.error?.message);

  const m2 = await alice.client.rpc("havkar_send_chat_message", {
    p_conversation_id: conv.id,
    p_message_text: "suite msg 2 " + Date.now(),
    p_client_message_id: crypto.randomUUID()
  });
  record("customer_msg_2", !m2.error, m2.error?.message);

  const m3 = await alice.client.rpc("havkar_send_chat_message", {
    p_conversation_id: conv.id,
    p_message_text: "suite msg 3 should block " + Date.now(),
    p_client_message_id: crypto.randomUUID()
  });
  const blocked =
    !!m3.error && /market_contact_limit/i.test(String(m3.error.message || ""));
  record("customer_msg_3_blocked", blocked, m3.error?.message || "not_blocked");

  // Media/voice bypass attempt (same send RPC)
  const media = await alice.client.rpc("havkar_send_chat_message", {
    p_conversation_id: conv.id,
    p_message_text:
      '[havkar-media]{"kind":"image","url":"https://example.invalid/x.jpg"}',
    p_client_message_id: crypto.randomUUID()
  });
  record(
    "media_bypass_blocked",
    !!media.error && /market_contact_limit/i.test(String(media.error.message || "")),
    media.error?.message || "not_blocked"
  );

  // Direct INSERT bypass
  const direct = await alice.client.from("messages").insert({
    conversation_id: conv.id,
    sender_id: alice.user.id,
    message_text: "direct insert bypass " + Date.now()
  });
  const directBlocked =
    !!direct.error &&
    /market_contact_limit|policy|permission|RLS/i.test(
      String(direct.error.message || direct.error.code || "")
    );
  record(
    "direct_insert_blocked_or_denied",
    directBlocked || !!direct.error,
    direct.error?.message || "unexpected_success"
  );

  // Concurrent triple-send race (fresh conversation via different deal would need new listing;
  // race on same conv after unlock — create secondary listing if possible)
  // Gate RPC
  const gate = await alice.client.rpc("havkar_market_contact_allows_action", {
    p_conversation_id: conv.id,
    p_user_id: alice.user.id
  });
  record(
    "gate_denies_customer",
    !gate.error && gate.data?.allowed === false,
    JSON.stringify(gate.data || gate.error)
  );

  // Call touch should fail
  const callTouch = await alice.client.rpc("havkar_messenger_call_touch", {
    p_call_id: crypto.randomUUID(),
    p_conversation_id: conv.id,
    p_peer_id: bob.user.id,
    p_modality: "voice",
    p_event: "ringing",
    p_duration_sec: 0
  });
  record(
    "call_touch_blocked",
    !!callTouch.error &&
      /market_contact_limit/i.test(String(callTouch.error.message || "")),
    callTouch.error?.message || "not_blocked"
  );

  // Auto-reply from Bob must NOT unlock
  const auto = await bob.client.rpc("havkar_send_chat_message", {
    p_conversation_id: conv.id,
    p_message_text: "[havkar-auto] Thanks for your message.",
    p_client_message_id: crypto.randomUUID()
  });
  record("auto_reply_accepted", !auto.error, auto.error?.message);
  const gateAfterAuto = await alice.client.rpc("havkar_market_contact_allows_action", {
    p_conversation_id: conv.id,
    p_user_id: alice.user.id
  });
  record(
    "auto_reply_does_not_unlock",
    gateAfterAuto.data?.allowed === false,
    JSON.stringify(gateAfterAuto.data)
  );

  // Real Bob reply unlocks
  const real = await bob.client.rpc("havkar_send_chat_message", {
    p_conversation_id: conv.id,
    p_message_text: "Real provider reply " + Date.now(),
    p_client_message_id: crypto.randomUUID()
  });
  record("provider_real_reply", !real.error, real.error?.message);
  const gateAfter = await alice.client.rpc("havkar_market_contact_allows_action", {
    p_conversation_id: conv.id,
    p_user_id: alice.user.id
  });
  record(
    "unlocked_after_real_reply",
    gateAfter.data?.allowed === true,
    JSON.stringify(gateAfter.data)
  );
  const m4 = await alice.client.rpc("havkar_send_chat_message", {
    p_conversation_id: conv.id,
    p_message_text: "suite msg after unlock " + Date.now(),
    p_client_message_id: crypto.randomUUID()
  });
  record("customer_msg_after_unlock", !m4.error, m4.error?.message);

  // Personal DM unrestricted
  const dm = await alice.client.rpc("havkar_get_or_create_personal_dm", {
    p_peer_id: bob.user.id
  });
  const dmRow = Array.isArray(dm.data) ? dm.data[0] : dm.data;
  if (dmRow?.id) {
    const bursts = [];
    for (let i = 0; i < 3; i++) {
      bursts.push(
        alice.client.rpc("havkar_send_chat_message", {
          p_conversation_id: dmRow.id,
          p_message_text: "personal unrestricted " + i + " " + Date.now(),
          p_client_message_id: crypto.randomUUID()
        })
      );
    }
    const personal = await Promise.all(bursts);
    record(
      "personal_chat_unrestricted",
      personal.every((r) => !r.error),
      personal.find((r) => r.error)?.error?.message || "ok"
    );
  } else {
    record("personal_chat_unrestricted", false, dm.error?.message || "no_dm");
  }

  // Concurrent race on a fresh market thread
  const raceListing = await bob.client
    .from("ads")
    .insert({
      user_id: bob.user.id,
      title: "Race suite listing " + Date.now(),
      description: "concurrency fixture",
      price: 1,
      currency: "EUR",
      status: "active"
    })
    .select("id")
    .single();
  if (raceListing.data?.id) {
    const raceOpen = await alice.client.rpc("havkar_get_or_create_market_contact", {
      p_market_category: "listing",
      p_context_ref: String(raceListing.data.id),
      p_listing_id: Number(raceListing.data.id)
    });
    const raceConv = Array.isArray(raceOpen.data) ? raceOpen.data[0] : raceOpen.data;
    if (raceConv?.id) {
      const raceSends = await Promise.all(
        [1, 2, 3, 4].map((n) =>
          alice.client.rpc("havkar_send_chat_message", {
            p_conversation_id: raceConv.id,
            p_message_text: "race " + n + " " + Date.now(),
            p_client_message_id: crypto.randomUUID()
          })
        )
      );
      const okCount = raceSends.filter((r) => !r.error).length;
      const blockedCount = raceSends.filter(
        (r) => r.error && /market_contact_limit/i.test(String(r.error.message || ""))
      ).length;
      record(
        "concurrent_send_race_safe",
        okCount === 2 && blockedCount >= 2,
        `ok=${okCount} blocked=${blockedCount}`
      );
    } else {
      record("concurrent_send_race_safe", false, raceOpen.error?.message || "no_conv");
    }
  } else {
    record("concurrent_send_race_safe", false, raceListing.error?.message || "no_listing");
  }

  writeReport();
  const failed = results.filter((r) => !r.ok);
  process.exit(failed.length ? 1 : 0);
}

function writeReport() {
  const out = {
    at: new Date().toISOString(),
    url,
    results,
    pass: results.filter((r) => r.ok).length,
    fail: results.filter((r) => !r.ok).length
  };
  const dest = "/tmp/messenger-market-contact-suite-result.json";
  fs.writeFileSync(dest, JSON.stringify(out, null, 2));
  console.log("Wrote " + dest);
}

main().catch((err) => {
  console.error("SUITE_FATAL", err?.message || err);
  process.exit(1);
});
