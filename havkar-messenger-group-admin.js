/**
 * HAVKAR Messenger — real group/community admin panel (non-call).
 * Uses existing + new RPCs: invite, remove, set role, rename, leave.
 */
(function (global) {
  "use strict";

  var I18N = {
    en: {
      manageGroup: "Group settings",
      members: "Members",
      rename: "Rename",
      leave: "Leave group",
      addMember: "Add member (user id)",
      add: "Add",
      makeAdmin: "Make admin",
      makeMember: "Make member",
      remove: "Remove",
      close: "Close",
      owner: "Owner",
      admin: "Admin",
      member: "Member",
      saved: "Saved",
      notGroup: "This is not a group chat.",
      confirmLeave: "Leave this group?",
      confirmRemove: "Remove this member?",
      community: "Community",
      openAnnounce: "Open announcements",
      inviteLink: "Invite link",
      transferOwner: "Transfer ownership",
      transferPrompt: 'Type "transfer" to confirm',
      newOwnerId: "New owner user id"
    },
    fa: {
      manageGroup: "تنظیمات گروه",
      members: "اعضا",
      rename: "تغییر نام",
      leave: "ترک گروه",
      addMember: "افزودن عضو (شناسه کاربر)",
      add: "افزودن",
      makeAdmin: "ادمین کردن",
      makeMember: "عضو کردن",
      remove: "حذف",
      close: "بستن",
      owner: "مالک",
      admin: "ادمین",
      member: "عضو",
      saved: "ذخیره شد",
      notGroup: "این گفت‌وگو گروه نیست.",
      confirmLeave: "از گروه خارج می‌شوید؟",
      confirmRemove: "این عضو حذف شود؟",
      community: "اجتماع",
      openAnnounce: "باز کردن اطلاعیه",
      inviteLink: "لینک دعوت",
      transferOwner: "انتقال مالکیت",
      transferPrompt: 'برای تأیید «transfer» را بنویسید',
      newOwnerId: "شناسهٔ مالک جدید"
    },
    it: {
      manageGroup: "Impostazioni gruppo",
      members: "Membri",
      rename: "Rinomina",
      leave: "Esci",
      addMember: "Aggiungi membro (id utente)",
      add: "Aggiungi",
      makeAdmin: "Rendi admin",
      makeMember: "Rendi membro",
      remove: "Rimuovi",
      close: "Chiudi",
      owner: "Proprietario",
      admin: "Admin",
      member: "Membro",
      saved: "Salvato",
      notGroup: "Non è un gruppo.",
      confirmLeave: "Uscire dal gruppo?",
      confirmRemove: "Rimuovere questo membro?",
      community: "Community",
      openAnnounce: "Apri annunci"
    },
    sv: {
      manageGroup: "Gruppinställningar",
      members: "Medlemmar",
      rename: "Byt namn",
      leave: "Lämna gruppen",
      addMember: "Lägg till medlem (användar-id)",
      add: "Lägg till",
      makeAdmin: "Gör admin",
      makeMember: "Gör medlem",
      remove: "Ta bort",
      close: "Stäng",
      owner: "Ägare",
      admin: "Admin",
      member: "Medlem",
      saved: "Sparat",
      notGroup: "Detta är inte en grupp.",
      confirmLeave: "Lämna gruppen?",
      confirmRemove: "Ta bort medlemmen?",
      community: "Community",
      openAnnounce: "Öppna meddelanden"
    },
    ckb: {
      manageGroup: "ڕێکخستنی گرووپ",
      members: "ئەندامان",
      rename: "گۆڕینی ناو",
      leave: "جێهێشتنی گرووپ",
      addMember: "زیادکردنی ئەندام (ناسنامەی بەکارهێنەر)",
      add: "زیادکردن",
      makeAdmin: "بیکە ئەدمین",
      makeMember: "بیکە ئەندام",
      remove: "سڕینەوە",
      close: "داخستن",
      owner: "خاوەن",
      admin: "ئەدمین",
      member: "ئەندام",
      saved: "پاشەکەوت کرا",
      notGroup: "ئەمە گرووپ نییە.",
      confirmLeave: "لە گرووپ دەچیتە دەرەوە؟",
      confirmRemove: "ئەم ئەندامە بسڕدرێتەوە؟",
      community: "کۆمەڵگە",
      openAnnounce: "کردنەوەی ئاگادارییەکان"
    },
    kmr: {
      manageGroup: "Mîhengên komê",
      members: "Endam",
      rename: "Nav biguherîne",
      leave: "Ji komê derkeve",
      addMember: "Endam zêde bike (id)",
      add: "Zêde bike",
      makeAdmin: "Bike admin",
      makeMember: "Bike endam",
      remove: "Rake",
      close: "Bigire",
      owner: "Xwedî",
      admin: "Admin",
      member: "Endam",
      saved: "Hate tomarkirin",
      notGroup: "Ev ne kom e.",
      confirmLeave: "Ji komê derkeve?",
      confirmRemove: "Vê endamê rake?",
      community: "Civak",
      openAnnounce: "Agahdariyan veke"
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

  function currentUserId() {
    try {
      return global.state && global.state.currentUser && global.state.currentUser.id
        ? String(global.state.currentUser.id)
        : null;
    } catch (_e) {
      return null;
    }
  }

  function closePanel() {
    var el = $("hmGroupAdmin");
    if (el) el.remove();
  }

  async function fetchMembers(conversationId) {
    var client = getClient();
    if (!client) return [];
    var res = await client
      .from("conversation_participants")
      .select("user_id,role,joined_at")
      .eq("conversation_id", conversationId)
      .order("joined_at", { ascending: true });
    if (res.error) throw res.error;
    return res.data || [];
  }

  async function labelForUser(userId) {
    var client = getClient();
    if (!client || !userId) return String(userId || "").slice(0, 8);
    try {
      var res = await client
        .from("profiles")
        .select("display_name,full_name,username")
        .eq("id", userId)
        .maybeSingle();
      var row = res && res.data;
      return (
        (row && (row.display_name || row.full_name || row.username)) ||
        String(userId).slice(0, 8)
      );
    } catch (_e) {
      return String(userId).slice(0, 8);
    }
  }

  function isGroupConversation(conv) {
    if (!conv) return false;
    if (conv.is_group === true) return true;
    if (String(conv.kind || "").toLowerCase() === "group") return true;
    if (conv.community_id) return true;
    return false;
  }

  async function openGroupAdmin(conversation) {
    closePanel();
    var conv = conversation || (global.state && global.state.currentConversation);
    var cid =
      (conv && conv.id) ||
      (global.state && global.state.currentConversationId) ||
      null;
    if (!cid) {
      toast("No chat", "error");
      return;
    }
    if (!isGroupConversation(conv)) {
      toast(t("notGroup"), "error");
      return;
    }

    var backdrop = document.createElement("div");
    backdrop.id = "hmGroupAdmin";
    backdrop.className = "hm-group-admin-backdrop";
    backdrop.innerHTML =
      '<div class="hm-group-admin-sheet" role="dialog" aria-modal="true">' +
      "<h3>" +
      t("manageGroup") +
      "</h3>" +
      '<p class="hint" id="hmGaTitleHint"></p>' +
      '<div class="hm-group-admin-actions">' +
      '<input id="hmGaRenameInput" maxlength="120" />' +
      '<button type="button" class="hm-ga-btn" id="hmGaRenameBtn">' +
      t("rename") +
      "</button></div>" +
      '<div class="hm-group-admin-actions">' +
      '<input id="hmGaAddInput" placeholder="' +
      t("addMember") +
      '" />' +
      '<button type="button" class="hm-ga-btn" id="hmGaAddBtn">' +
      t("add") +
      "</button></div>" +
      "<h3>" +
      t("members") +
      '</h3><div id="hmGaMembers"></div>' +
      '<div class="hm-group-admin-actions">' +
      '<button type="button" class="hm-ga-btn" id="hmGaInviteBtn">' +
      t("inviteLink") +
      "</button>" +
      '<button type="button" class="hm-ga-btn" id="hmGaTransferBtn">' +
      t("transferOwner") +
      "</button>" +
      '<button type="button" class="hm-ga-btn danger" id="hmGaLeaveBtn">' +
      t("leave") +
      "</button>" +
      '<button type="button" class="hm-ga-btn" id="hmGaCloseBtn">' +
      t("close") +
      "</button></div></div>";
    document.body.appendChild(backdrop);
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop) closePanel();
    });
    $("hmGaCloseBtn").onclick = closePanel;

    var title = (conv && (conv.title || conv.name)) || "";
    $("hmGaTitleHint").textContent = title;
    $("hmGaRenameInput").value = title;

    var me = currentUserId();
    var myRole = "member";

    async function paint() {
      var host = $("hmGaMembers");
      host.textContent = "…";
      var rows = await fetchMembers(cid);
      var meRow = rows.find(function (r) {
        return String(r.user_id) === String(me);
      });
      myRole = (meRow && meRow.role) || "member";
      var canAdmin = myRole === "owner" || myRole === "admin";
      var html = "";
      for (var i = 0; i < rows.length; i += 1) {
        var r = rows[i];
        var label = await labelForUser(r.user_id);
        var roleLabel = t(r.role === "owner" ? "owner" : r.role === "admin" ? "admin" : "member");
        var acts = "";
        if (canAdmin && String(r.user_id) !== String(me) && r.role !== "owner") {
          if (myRole === "owner") {
            if (r.role !== "admin") {
              acts +=
                '<button type="button" data-ga-role="admin" data-uid="' +
                r.user_id +
                '">' +
                t("makeAdmin") +
                "</button>";
            } else {
              acts +=
                '<button type="button" data-ga-role="member" data-uid="' +
                r.user_id +
                '">' +
                t("makeMember") +
                "</button>";
            }
          }
          if (myRole === "owner" || r.role === "member") {
            acts +=
              '<button type="button" class="danger" data-ga-remove="' +
              r.user_id +
              '">' +
              t("remove") +
              "</button>";
          }
        }
        html +=
          '<div class="hm-group-member"><div class="meta"><strong>' +
          String(label).replace(/</g, "&lt;") +
          "</strong><span>" +
          roleLabel +
          '</span></div><div class="acts">' +
          acts +
          "</div></div>";
      }
      host.innerHTML = html || "<p class='hint'>—</p>";
      host.querySelectorAll("[data-ga-role]").forEach(function (btn) {
        btn.onclick = async function () {
          var client = getClient();
          try {
            var res = await client.rpc("havkar_set_participant_role", {
              p_conversation_id: cid,
              p_user_id: btn.getAttribute("data-uid"),
              p_role: btn.getAttribute("data-ga-role")
            });
            if (res.error) throw res.error;
            toast(t("saved"), "success");
            paint();
          } catch (err) {
            toast((err && err.message) || "error", "error");
          }
        };
      });
      host.querySelectorAll("[data-ga-remove]").forEach(function (btn) {
        btn.onclick = async function () {
          if (!window.confirm(t("confirmRemove"))) return;
          var client = getClient();
          try {
            var res = await client.rpc("havkar_remove_conversation_member", {
              p_conversation_id: cid,
              p_user_id: btn.getAttribute("data-ga-remove")
            });
            if (res.error) throw res.error;
            toast(t("saved"), "success");
            paint();
          } catch (err) {
            toast((err && err.message) || "error", "error");
          }
        };
      });
      $("hmGaRenameBtn").disabled = !canAdmin;
      $("hmGaAddBtn").disabled = !canAdmin;
      $("hmGaRenameInput").disabled = !canAdmin;
      $("hmGaAddInput").disabled = !canAdmin;
    }

    $("hmGaRenameBtn").onclick = async function () {
      var client = getClient();
      var titleNext = $("hmGaRenameInput").value;
      try {
        var res = await client.rpc("havkar_rename_conversation", {
          p_conversation_id: cid,
          p_title: titleNext
        });
        if (res.error) throw res.error;
        if (global.state && global.state.currentConversation) {
          global.state.currentConversation.title = titleNext;
        }
        var person = $("chatPerson");
        if (person) person.textContent = titleNext;
        $("hmGaTitleHint").textContent = titleNext;
        toast(t("saved"), "success");
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    $("hmGaAddBtn").onclick = async function () {
      var client = getClient();
      var uid = String($("hmGaAddInput").value || "").trim();
      if (!uid) return;
      try {
        var res = await client.rpc("havkar_invite_conversation_member", {
          p_conversation_id: cid,
          p_user_id: uid,
          p_role: "member"
        });
        if (res.error) throw res.error;
        $("hmGaAddInput").value = "";
        toast(t("saved"), "success");
        paint();
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    $("hmGaInviteBtn").onclick = async function () {
      if (
        global.HAVKAR_MESSENGER_SOCIAL &&
        typeof global.HAVKAR_MESSENGER_SOCIAL.openGroupInviteForConversation === "function"
      ) {
        await global.HAVKAR_MESSENGER_SOCIAL.openGroupInviteForConversation(cid);
        return;
      }
      toast("Invite", "error");
    };

    $("hmGaTransferBtn").onclick = async function () {
      if (myRole !== "owner") {
        toast(t("saved"), "error");
        return;
      }
      var confirmText = window.prompt(t("transferPrompt"), "");
      if (String(confirmText || "").toLowerCase() !== "transfer") return;
      var newOwner = window.prompt(t("newOwnerId"), "");
      if (!newOwner) return;
      var client = getClient();
      try {
        var res = await client.rpc("havkar_transfer_group_ownership", {
          p_conversation_id: cid,
          p_new_owner_id: String(newOwner).trim(),
          p_confirm: "transfer"
        });
        if (res.error) throw res.error;
        toast(t("saved"), "success");
        paint();
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    $("hmGaLeaveBtn").onclick = async function () {
      if (!window.confirm(t("confirmLeave"))) return;
      var client = getClient();
      try {
        var res = await client.rpc("havkar_leave_conversation", {
          p_conversation_id: cid
        });
        if (res.error) throw res.error;
        closePanel();
        toast(t("saved"), "success");
        if (typeof global.loadConversations === "function") global.loadConversations();
        var back = $("chatBackButton");
        if (back) back.click();
      } catch (err) {
        toast((err && err.message) || "error", "error");
      }
    };

    try {
      await paint();
    } catch (err) {
      toast((err && err.message) || "error", "error");
    }
  }

  function patchShowChatInfo() {
    var prev = global.showChatInfo;
    global.showChatInfo = function () {
      var conv = global.state && global.state.currentConversation;
      if (isGroupConversation(conv)) {
        openGroupAdmin(conv);
        return;
      }
      if (typeof prev === "function") return prev();
      toast("HAVKAR conversation");
    };
  }

  function init() {
    try {
      patchShowChatInfo();
      global.HAVKAR_MESSENGER_GROUP_ADMIN = {
        openGroupAdmin: openGroupAdmin,
        isGroupConversation: isGroupConversation
      };
    } catch (err) {
      console.warn("[HAVKAR] group-admin init", err);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      setTimeout(init, 220);
    });
  } else {
    setTimeout(init, 220);
  }
})(typeof window !== "undefined" ? window : globalThis);
