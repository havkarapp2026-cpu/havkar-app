/**
 * HAVKAR Messenger Market — shared commercial contact path.
 * Opens / creates a Market-inbox conversation with product/service context.
 * Anti-harassment (max 2 customer messages before real provider reply) is SERVER-SIDE.
 */
(function (global) {
  "use strict";

  var CATEGORIES = {
    listing: true,
    jobs: true,
    services: true,
    accommodation: true,
    health: true,
    transport: true,
    delivery: true,
    advertising: true,
    tickets: true,
    events: true,
    other: true
  };

  function clean(value) {
    if (value == null) return "";
    return String(value).trim();
  }

  function supabaseClient() {
    if (global.supabaseClient && global.supabaseClient.rpc) {
      return global.supabaseClient;
    }
    if (global.HAVKAR && global.HAVKAR.supabase && global.HAVKAR.supabase.rpc) {
      return global.HAVKAR.supabase;
    }
    // Common page aliases used across HAVKAR HTML surfaces
    if (global.havkarSupabase && global.havkarSupabase.rpc) {
      return global.havkarSupabase;
    }
    if (global.db && global.db.rpc) return global.db;
    if (global.supabaseClientLocal && global.supabaseClientLocal.rpc) {
      return global.supabaseClientLocal;
    }
    // Some pages assign module client to window.supabase (rare; avoid CDN namespace)
    if (
      global.supabase &&
      typeof global.supabase.rpc === "function" &&
      typeof global.supabase.createClient !== "function"
    ) {
      return global.supabase;
    }
    return null;
  }

  function chatUrl(conversationId, extras) {
    var params = new URLSearchParams();
    params.set("conversation_id", String(conversationId));
    params.set("inbox", "market");
    params.set("v", "marketcontact1");
    var extra = extras || {};
    Object.keys(extra).forEach(function (key) {
      if (extra[key] != null && String(extra[key]) !== "") {
        params.set(key, String(extra[key]));
      }
    });
    return "chat.html?" + params.toString();
  }

  /**
   * @param {object} input
   * @param {string} input.category - market_category
   * @param {string|number} [input.contextRef]
   * @param {string} [input.providerId]
   * @param {number} [input.listingId]
   * @param {object} [input.context] - { title, href }
   * @param {boolean} [input.redirect=true]
   * @param {object} [input.client] - supabase client override
   */
  async function openMarketContact(input) {
    var src = input || {};
    var category = clean(src.category).toLowerCase();
    if (!CATEGORIES[category]) {
      return { ok: false, error: "invalid_market_category" };
    }

    var client = src.client || supabaseClient();
    if (!client || !client.rpc) {
      return { ok: false, error: "supabase_unavailable" };
    }

    var contextRef = clean(src.contextRef || src.ref || src.listingId || "");
    var listingId =
      src.listingId != null && Number.isFinite(Number(src.listingId))
        ? Number(src.listingId)
        : null;
    var providerId = clean(src.providerId || "") || null;
    var context = src.context && typeof src.context === "object" ? src.context : {};

    // Health: never put clinical text into market context
    if (category === "health") {
      context = {
        title: clean(context.title) || "Health provider",
        href: clean(context.href) || "",
        category: "health"
      };
    }

    var payload = {
      p_market_category: category,
      p_context_ref: contextRef || (listingId != null ? String(listingId) : ""),
      p_provider_id: providerId,
      p_context: context,
      p_listing_id: listingId
    };

    var result = await client.rpc("havkar_get_or_create_market_contact", payload);
    if (result.error || !result.data) {
      var msg =
        (result.error && (result.error.message || result.error.code)) ||
        "market_contact_failed";
      return { ok: false, error: String(msg) };
    }

    var row = Array.isArray(result.data) ? result.data[0] : result.data;
    if (!row || !row.id) {
      return { ok: false, error: "market_contact_empty" };
    }

    var redirect = src.redirect !== false;
    var url = chatUrl(row.id, {
      market_category: category,
      seller_id: row.seller_id,
      ad_id: row.ad_id || "",
      market_deal_id: row.market_deal_id || ""
    });

    if (redirect && typeof global.location !== "undefined") {
      global.location.href = url;
    }

    return {
      ok: true,
      conversationId: row.id,
      conversation: row,
      url: url,
      inbox_kind: "market",
      market_category: category
    };
  }

  async function contactAllowsAction(conversationId, client) {
    var db = client || supabaseClient();
    if (!db || !db.rpc) return { ok: false, error: "supabase_unavailable" };
    var res = await db.rpc("havkar_market_contact_allows_action", {
      p_conversation_id: conversationId,
      p_user_id: null
    });
    if (res.error) {
      return { ok: false, error: res.error.message || "gate_failed" };
    }
    return { ok: true, gate: res.data };
  }

  global.HAVKAR_MARKET_CONTACT = {
    open: openMarketContact,
    allowsAction: contactAllowsAction,
    categories: Object.keys(CATEGORIES),
    chatUrl: chatUrl
  };
})(typeof window !== "undefined" ? window : globalThis);
