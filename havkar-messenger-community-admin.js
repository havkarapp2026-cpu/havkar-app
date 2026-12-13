/**
 * HAVKAR Messenger — community admin (members, invite, join requests, transfer, leave, delete).
 */
(function (global) {
  "use strict";

  var I18N = {
    en: {
      manage: "Community settings",
      members: "Members",
      requests: "Join requests",
      invite: "Invite link",
      leave: "Leave community",
      delete: "Delete community",
      transfer: "Transfer ownership",
      close: "Close",
      remove: "Remove",
      approve: "Approve",
      reject: "Reject",
      makeAdmin: "Make admin",
      makeMember: "Make member",
      requestJoin: "Request to join",
      saved: "Saved",
      owner: "Owner",
      admin: "Admin",
      member: "Member",
      confirmLeave: "Leave this community?",
      confirmRemove: "Remove this member?",
      confirmDelete: 'Type "delete" to confirm community deletion',
      confirmTransfer: 'Type "transfer" and pick the new owner',
      noAnnounce: "Announcements channel missing"
    },
    fa: {
      manage: "تنظیمات اجتماع",
      members: "اعضا",
      requests: "درخواست‌های عضویت",
      invite: "لینک دعوت",
      leave: "ترک اجتماع",
      delete: "حذف اجتماع",
      transfer: "انتقال مالکیت",
      close: "بستن",
      remove: "حذف",
      approve: "تأیید",
      reject: "رد",
      makeAdmin: "ادمین کردن",
      makeMember: "عضو کردن",
      requestJoin: "درخواست عضویت",
      saved: "ذخیره شد",
      owner: "مالک",
      admin: "ادمین",
      member: "عضو",
      confirmLeave: "از اجتماع خارج می‌شوید؟",
      confirmRemove: "این عضو حذف شود؟",
      confirmDelete: 'برای حذف اجتماع «delete» را بنویسید',
      confirmTransfer: 'برای انتقال مالکیت «transfer» را بنویسید و عضو جدید را انتخاب کنید',
      noAnnounce: "کانال اطلاعیه موجود نیست"
    },
    it: {
      manage: "Impostazioni community",
      members: "Membri",
      requests: "Richieste di accesso",
      invite: "Link invito",
      leave: "Esci",
      delete: "Elimina community",
      transfer: "Trasferisci proprietà",
      close: "Chiudi",
      remove: "Rimuovi",
      approve: "Approva",
      reject: "Rifiuta",
      makeAdmin: "Rendi admin",
      makeMember: "Rendi membro",
      requestJoin: "Richiedi accesso",
      saved: "Salvato",
      owner: "Proprietario",
      admin: "Admin",
      member: "Membro",
      confirmLeave: "Uscire dalla community?",
      confirmRemove: "Rimuovere questo membro?",
      confirmDelete: 'Digita "delete" per confermare',
      confirmTransfer: 'Digita "transfer" e scegli il nuovo proprietario',
      noAnnounce: "Canale annunci mancante"
    },
    sv: {
      manage: "Community-inställningar",
      members: "Medlemmar",
      requests: "Ansökningsförfrågningar",
      invite: "Inbjudningslänk",
      leave: "Lämna",
      delete: "Ta bort community",
      transfer: "Överför ägarskap",
      close: "Stäng",
      remove: "Ta bort",
      approve: "Godkänn",
      reject: "Avvisa",
      makeAdmin: "Gör admin",
      makeMember: "Gör medlem",
      requestJoin: "Ansök",
      saved: "Sparat",
      owner: "Ägare",
      admin: "Admin",
      member: "Medlem",
      confirmLeave: "Lämna community?",
      confirmRemove: "Ta bort medlemmen?",
      confirmDelete: 'Skriv "delete" för att bekräfta',
      confirmTransfer: 'Skriv "transfer" och välj ny ägare',
      noAnnounce: "Meddelandekanal saknas"
    },
    ckb: {
      manage: "ڕێکخستنی کۆمەڵگە",
      members: "ئەندامان",
      requests: "داواکارییەکانی بەشداری",
      invite: "بەستەری بانگهێشت",
      leave: "جێهێشتن",
      delete: "سڕینەوەی کۆمەڵگە",
      transfer: "گواستنەوەی خاوەنداری",
      close: "داخستن",
      remove: "سڕینەوە",
      approve: "پەسەند",
      reject: "ڕەت",
      makeAdmin: "بیکە ئەدمین",
      makeMember: "بیکە ئەندام",
      requestJoin: "داواکاری بەشداری",
      saved: "پاشەکەوت کرا",
      owner: "خاوەن",
      admin: "ئەدمین",
      member: "ئەندام",
      confirmLeave: "لە کۆمەڵگە دەچیتە دەرەوە؟",
      confirmRemove: "ئەم ئەندامە بسڕدرێتەوە؟",
      confirmDelete: '«delete» بنووسە بۆ دڵنیابوونەوە',
      confirmTransfer: '«transfer» بنووسە و خاوەنی نوێ هەڵبژێرە',
      noAnnounce: "کەناڵی ئاگاداری نییە"
    },
    kmr: {
      manage: "Mîhengên civakê",
      members: "Endam",
      requests: "Daxwazên tevlîbûnê",
      invite: "Girêdana vexwendinê",
      leave: "Derkeve",
      delete: "Civakê jê bibe",
      transfer: "Xwedîtiyê biguherîne",
      close: "Bigire",
      remove: "Rake",
      approve: "Pejirandin",
      reject: "Redkirin",
      makeAdmin: "Bike admin",
      makeMember: "Bike endam",
      requestJoin: "Tevlîbûnê bixwaze",
      saved: "Hate tomarkirin",
      owner: "Xwedî",
      admin: "Admin",
      member: "Endam",
      confirmLeave: "Ji civakê derkeve?",
      confirmRemove: "Vê endamê rake?",
      confirmDelete: 'Ji bo jêbirinê «delete» binivîse',
      confirmTransfer: '«transfer» binivîse û xwediyê nû hilbijêre',
      noAnnounce: "Kanala agahdariyê tune"
    }
  };

  function $(id) {
    return document.getElementById(id);
  }

  function uiLang() {
    try {
      if (typeof global.hmUiLang === "function") return global.hmUiLang();
    } catch (_e) {}
    return "en";
  }

  function t(key) {
    var pack = I18N[uiLang()] || I18N.en;
    return (pack && pack[key]) || I18N.en[key] || key;
  }

  function toast(msg, kind) {
    if (typeof global.showToast === "function") global.showToast(msg, kind || "info");
  }

  function getClient() {
    return global.supabaseClient || null;
  }

  function meId() {
    try {
      return global.state && global.state.currentUser && global.state.currentUser.id
        ? String(global.state.currentUser.id)
        : null;
    } catch (_e) {
      return null;
    }
  }

  function closePanel() {
    var el = $("hmCommunityAdmin");
    if (el) el.remove();
  }

  async function openCommunityAdmin(communityId) {
    closePanel();
    var client = getClient();
    if (!client || !communityId) return;
    var meta = await client
      .from("messenger_communities")
      .select("id,title,description,announce_conversation_id,join_mode,owner_id,deleted_at")
      .eq("id", communityId)
      .maybeSingle();
    if (meta.error || !meta.data || meta.data.deleted_at) {
      toast((meta.error && meta.error.message) || "Community", "error");
      return;
    }
    var c = meta.data;
    var backdrop = document.createElement("div");
    backdrop.id = "hmCommunityAdmin";
    backdrop.className = "hm-group-admin-backdrop";
    backdrop.innerHTML =
      '<div class="hm-group-admin-sheet" role="dialog" aria-modal="true">' +
      "<h3>" +
      t("manage") +
      "</h3>" +
      "<p class=\"hint\">" +
      String(c.title || "").replace(/</g, "&lt;") +
      '</p><div class="hm-group-admin-actions">' +
      '<button type="button" class="hm-ga-btn" id="hmCaInvite">' +
      t("invite") +
      "</button>" +
      '<button type="button" class="hm-ga-btn" id="hmCaReport">Report</button></div>' +
      "<h3>" +
      t("requests") +
      '</h3><div id="hmCaRequests"></div><h3>' +
      t("members") +
      '</h3><div id="hmCaMembers"></div>' +
      '<div class="hm-group-admin-actions">' +
      '<button type="button" class="hm-ga-btn" id="hmCaTransfer">' +
      t("transfer") +
      "</button>" +
      '<button type="button" class="hm-ga-btn danger" id="hmCaLeave">' +
      t("leave") +
      "</button>" +
      '<button type="button" class="hm-ga-btn danger" id="hmCaDelete">' +
      t("delete") +
      "</button>" +
      '<button type="button" class="hm-ga-btn" id="hmCaClose">' +
      t("close") +
      "</button></div></div>";
    document.body.appendChild(backdrop);
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop) closePanel();
    });
    $("hmCaClose").onclick = closePanel;

    var myRole = "member";

    async function paintMembers() {
      var host = $("hmCaMembers");
      host.textContent = "…";
      var res = await client
        .from("messenger_community_members")
        .select("user_id,role,joined_at")
        .eq("community_id", communityId)
        .order("joined_at", { ascending: true });
      var rows = (res.data || []).filter(Boolean);
      var me = meId();
      var meRow = rows.find(function (r) {
        return String(r.user_id) === String(me);
      });
      myRole = meRow ? meRow.role : "none";
      var canAdmin = myRole === "owner" || myRole === "admin";
      var html = "";
      for (var i = 0; i < rows.length; i += 1) {
        var r = rows[i];
        var acts = "";
        if (canAdmin && myRole === "owner" && r.role !== "owner") {
          if (r.role !== "admin") {
            acts +=
              '<button type="button" data-ca-role="admin" data-uid="' +
              r.user_id +
              '">' +
              t("makeAdmin") +
              "</button>";
          } else {
            acts +=
              '<button type="button" data-ca-role="member" data-uid="' +
              r.user_id +
              '">' +
              t("makeMember") +
              "</button>";
          }
          acts +=
            '<button type="button" class="danger" data-ca-remove="' +
            r.user_id +
            '">' +
            t("remove") +
            "</button>";
        }
        html +=
          '<div class="hm-group-member"><div class="meta"><strong>' +
          String(r.user_id).slice(0, 8) +
          "</strong><span>" +
          t(r.role === "owner" ? "owner" : r.role === "admin" ? "admin" : "member") +
          '</span></div><div class="acts">' +
          acts +
          "</div></div>";
      }
      host.innerHTML = html || "<p class='hint'>—</p>";
      host.querySelectorAll("[data-ca-role]").forEach(function (btn) {
        btn.onclick = async function () {
          try {
            var out = await client.rpc("havkar_set_community_member_role", {
              p_community_id: communityId,
              p_user_id: btn.getAttribute("data-uid"),
              p_role: btn.getAttribute("data-ca-role")
            });
            if (out.error) throw out.error;
            toast(t("saved"), "success");
            paintMembers();
          } catch (err) {
            toast((err && err.message) || "error", "error");
          }
        };
      });
      host.querySelectorAll("[data-ca-remove]").forEach(function (btn) {
        btn.onclick = async function () {
          if (!window.confirm(t("confirmRemove"))) return;
          try {
            var out = await client.rpc("havkar_remove_community_member", {
              p_community_id: communityId,
              p_user_id: btn.getAttribute("data-ca-remove")
            });
            if (out.error) throw out.error;
            toast(t("saved"), "success");
            paintMembers();
          } catch (err) {
            toast((err && err.message) || "error", "error");
          }
        };
      });
      $("hmCaDelete").hidden = myRole !== "owner";
      $("hmCaTransfer").hidden = myRole !== "owner";
    }

    async function paintRequests() {
      var host = $("hmCaRequests");
      host.textContent = "";
      if (myRole !== "owner" && myRole !== "admin") {
        if (c.join_mode === "request" && myRole === "none") {
          host.innerHTML =
            '<button type="button" class="hm-ga-btn" id="hmCaRequestJoin">' +
            t("requestJoin") +
            "</button>";
          $("hmCaRequestJoin").onclick = async function () {
            try {
              var out = await client.rpc("havkar_request_community_join", {
                p_community_id: communityId
              });
              if (out.error) throw out.error;
              toast(t("saved"), "success");
            } catch (err) {
              toast((err && err.message) || "error", "error");
            }
          };
        }
        return;
      }
      var res = await client
        .from("messenger_community_join_requests")
        .select("id,user_id,status,created_at")
        .eq("community_id", communityId)
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      var pending = res.data || [];
      host.innerHTML = pending.length
        ? pending
            .map(function (r) {
              return (
                '<div class="hm-group-member"><div class="meta"><strong>' +
                String(r.user_id).slice(0, 8) +
                '</strong></div><div class="acts">' +
                '<button type="button" data-ca-approve="' +
                r.id +
                '">' +
                t("approve") +
                "</button>" +
                '<button type="button" class="danger" data-ca-reject="' +
                r.id +
                '">' +
                t("reject") +
                "</button></div></div>"
              );
            })
            .join("")
        : "<p class='hint'>—</p>";
      host.querySelectorAll("[data-ca-approve]").forEach(function (btn) {
        btn.onclick = async function () {
          try {
            var out = await client.rpc("havkar_resolve_community_join_request", {
              p_request_id: btn.getAttribute("data-ca-approve"),
              p_approve: true
            });
            if (out.error) throw out.error;
            toast(t("saved"), "success");
            paintMembers();
            paintRequests();
          } catch (err) {
            toast((err && err.message) || "error", "error");
          }
        };
      });
      host.querySelectorAll("[data-ca-reject]").forEach(function (btn) {
        btn.onclick = async function () {
          try {
            var out = await client.rpc("havkar_resolve_community_join_request", {
              p_request_id: btn.getAttribute("data-ca-reject"),
              p_approve: false
            });
            if (out.error) throw out.error;
            toast(t("saved"), "success");
            paintRequests();
          } catch (err) {
            toast((err && err.message) || "error", "error");
          }
        };
      });
    }

    $("hmCaInvite").onclick = async function () {
      if (!c.announce_conversation_id) {
        toast(t("noAnnounce"), "error");
        return;
      }
      if (
        global.HAVKAR_MESSENGER_SOCIAL &&
        typeof global.HAVKAR_MESSENGER_SOCIAL.openGroupInviteForConversation === "function"
      ) {
        await global.HAVKAR_MESSENGER_SOCIAL.openGroupInviteForConversation(
          c.announce_conversation_id
        );
        return;
      }
      toast(t("noAnnounce"), "error");
    };

    $("hmCaReport").onclick = async function () {
      if (!c.announce_conversation_id) return;
      var reason = window.prompt("Reason (optional)", "");
      try {
        var out = await client.rpc("havkar_report_messenger_conversation", {
          p_conversation_id: c.announce_conversation_id,
          p_reason: String(reason || "").slice(0, 500)
        });
        if (out.error) throw out.error;
        toast(t("saved"), "success");
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    $("hmCaLeave").onclick = async function () {
      if (!window.confirm(t("confirmLeave"))) return;
      try {
        var out = await client.rpc("havkar_leave_community", { p_community_id: communityId });
        if (out.error) throw out.error;
        closePanel();
        toast(t("saved"), "success");
        if (global.HAVKAR_MESSENGER_SOCIAL && global.HAVKAR_MESSENGER_SOCIAL.refreshCommunitiesList) {
          global.HAVKAR_MESSENGER_SOCIAL.refreshCommunitiesList();
        }
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    $("hmCaDelete").onclick = async function () {
      var confirmText = window.prompt(t("confirmDelete"), "");
      if (String(confirmText || "").toLowerCase() !== "delete") return;
      try {
        var out = await client.rpc("havkar_delete_community", {
          p_community_id: communityId,
          p_confirm: "delete"
        });
        if (out.error) throw out.error;
        closePanel();
        toast(t("saved"), "success");
        if (global.HAVKAR_MESSENGER_SOCIAL && global.HAVKAR_MESSENGER_SOCIAL.refreshCommunitiesList) {
          global.HAVKAR_MESSENGER_SOCIAL.refreshCommunitiesList();
        }
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    $("hmCaTransfer").onclick = async function () {
      var confirmText = window.prompt(t("confirmTransfer"), "");
      if (String(confirmText || "").toLowerCase() !== "transfer") return;
      var newOwner = window.prompt("New owner user id", "");
      if (!newOwner) return;
      try {
        var out = await client.rpc("havkar_transfer_community_ownership", {
          p_community_id: communityId,
          p_new_owner_id: String(newOwner).trim(),
          p_confirm: "transfer"
        });
        if (out.error) throw out.error;
        toast(t("saved"), "success");
        paintMembers();
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    await paintMembers();
    await paintRequests();
  }

  function init() {
    global.HAVKAR_MESSENGER_COMMUNITY_ADMIN = {
      openCommunityAdmin: openCommunityAdmin
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(typeof window !== "undefined" ? window : globalThis);