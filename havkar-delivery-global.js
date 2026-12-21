/**
 * HAS-44 Delivery Global — hub UI, honesty banners, gated catalogs.
 * Preserves existing Request / Active / Recent / Driver flows.
 */
(function (root) {
  "use strict";

  var HUB = [
    { id: "package", label: "Send a package", icon: "fa-box", panel: "panel-request" },
    { id: "city_courier", label: "City courier", icon: "fa-motorcycle", panel: "panel-request" },
    { id: "goods", label: "Goods transport", icon: "fa-truck", panel: "panel-request" },
    { id: "heavy", label: "Heavy freight", icon: "fa-truck-moving", panel: "panel-heavy-gated" },
    { id: "transit", label: "International transit", icon: "fa-globe", panel: "panel-transit-gated" },
    { id: "passenger", label: "Passenger transfer", icon: "fa-car-side", panel: "panel-taxi-airport" },
    { id: "group", label: "Group transfer", icon: "fa-users", panel: "panel-taxi-airport" },
    { id: "tracking", label: "Shipment tracking", icon: "fa-location-crosshairs", panel: "panel-tracking" },
    { id: "my_requests", label: "My requests", icon: "fa-list-check", panel: "panel-my-requests" },
    { id: "drivers_companies", label: "Drivers & companies", icon: "fa-id-card", panel: "panel-drivers-companies" },
    { id: "subscriptions", label: "Subscriptions & tariffs", icon: "fa-tags", panel: "panel-subscriptions" },
    { id: "support", label: "Support", icon: "fa-life-ring", panel: "panel-support" }
  ];

  var TIERS = [
    { id: "driver_light", label: "Light driver", eur: "€9.99", note: "1 vehicle · local light", contractual: false },
    { id: "driver_pro", label: "Professional driver", eur: "€19.99", note: "2 vehicles · light/medium", contractual: false },
    { id: "carrier_medium", label: "Medium haul", eur: "€39.99", note: "Regional medium", contractual: false },
    { id: "carrier_heavy", label: "Heavy freight", eur: "€69.99", note: "Licensed heavy (gated)", contractual: false },
    { id: "company_small", label: "Small company", eur: "€99.99", note: "Up to 10 vehicles", contractual: false },
    { id: "company_medium", label: "Medium company", eur: "€199.99", note: "Up to 40 vehicles", contractual: false },
    { id: "company_large", label: "Large company", eur: "€399.99", note: "Up to 200 vehicles", contractual: false },
    { id: "enterprise", label: "Enterprise", eur: "Contract", note: "Custom fleet · contractual only", contractual: true }
  ];

  var billingSnapshot = null;

  var OPERATIONAL_VEHICLES = [
    { value: "bicycle", label: "Bicycle" },
    { value: "ebike", label: "E-bike" },
    { value: "motorcycle", label: "Motorcycle" },
    { value: "scooter", label: "Licensed scooter" },
    { value: "car", label: "Passenger car" },
    { value: "van_small", label: "Small van" },
    { value: "van", label: "Large van (package delivery)" }
  ];

  var GATED_VEHICLE_NOTE =
    "Truck / refrigerated / passenger commercial / multimodal stay catalog-only until licensed routing + permits are proven.";

  var draftWaypoints = [];
  var taxiStops = [];

  function t(key) {
    if (typeof root.havkarDeliveryT === "function") {
      var v = root.havkarDeliveryT(key);
      if (v) return v;
    }
    return key;
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "className") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else if (k === "html") node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === "on" && typeof attrs[k] === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        } else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function showPanel(panelId) {
    document.querySelectorAll(".hk-delivery-panel").forEach(function (p) {
      p.classList.toggle("show", p.id === panelId);
    });
    document.querySelectorAll(".hk-delivery-hub-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-panel") === panelId);
    });
    var target = document.getElementById(panelId);
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderHub(host) {
    host.innerHTML = "";
    HUB.forEach(function (item) {
      var btn = el(
        "button",
        {
          type: "button",
          className: "hk-delivery-hub-btn",
          "data-panel": item.panel,
          "data-hub": item.id,
          onclick: function () {
            showPanel(item.panel);
          }
        },
        [
          el("i", { className: "fas " + item.icon, "aria-hidden": "true" }),
          el("span", { text: t(item.label) })
        ]
      );
      host.appendChild(btn);
    });
  }

  function authHeaders() {
    var headers = { "Content-Type": "application/json", Accept: "application/json" };
    try {
      var session =
        root.havkarSupabase &&
        root.havkarSupabase.auth &&
        root.havkarSupabase.auth.session &&
        root.havkarSupabase.auth.session();
      var token =
        (session && session.access_token) ||
        (root.havkarSession && root.havkarSession.access_token) ||
        null;
      if (!token && root.havkarSupabase && root.havkarSupabase.auth && root.havkarSupabase.auth.getSession) {
        /* async path handled by callers that already have token */
      }
      if (token) headers.Authorization = "Bearer " + token;
    } catch (_e) {}
    return headers;
  }

  async function bearerHeaders() {
    var headers = { "Content-Type": "application/json", Accept: "application/json" };
    try {
      var sb = root.havkarSupabase;
      if (sb && sb.auth && typeof sb.auth.getSession === "function") {
        var res = await sb.auth.getSession();
        var token = res && res.data && res.data.session && res.data.session.access_token;
        if (token) headers.Authorization = "Bearer " + token;
      }
    } catch (_e) {}
    return headers;
  }

  async function startTierSubscribe(tierId) {
    if (!root.currentUser) {
      if (typeof root.showToast === "function") {
        root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
      }
      return;
    }
    var headers = await bearerHeaders();
    if (!headers.Authorization) {
      if (typeof root.showToast === "function") {
        root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
      }
      return;
    }
    try {
      var res = await fetch("/api/create-event-checkout", {
        method: "POST",
        headers: headers,
        body: JSON.stringify({
          action: "delivery_subscription_checkout",
          tier_id: tierId
        })
      });
      var body = await res.json();
      if (!body || !body.ok || !body.checkout_url) {
        if (typeof root.showToast === "function") {
          root.showToast(
            (body && body.error) ||
              t("Subscription checkout is OFF until Owner arms Stripe Price IDs and flags."),
            "error"
          );
        }
        return;
      }
      window.location.href = body.checkout_url;
    } catch (_err) {
      if (typeof root.showToast === "function") {
        root.showToast(t("Unable to start subscription checkout."), "error");
      }
    }
  }

  function renderTiers(host) {
    host.innerHTML = "";
    var armed = Boolean(billingSnapshot && billingSnapshot.armed);
    var grid = el("div", { className: "hk-tier-grid" });
    TIERS.forEach(function (tier) {
      var badge = tier.contractual
        ? t("Contractual only — contact Owner")
        : armed
          ? t("Owner FINAL price · Stripe Checkout (consent required)")
          : t("Owner FINAL price · checkout OFF until Price IDs + flags");
      var actions = [];
      if (tier.contractual) {
        actions.push(
          el("button", {
            type: "button",
            className: "request-btn",
            disabled: "disabled",
            text: t("Enterprise — contractual only")
          })
        );
      } else {
        actions.push(
          el("button", {
            type: "button",
            className: "request-btn",
            disabled: armed ? null : "disabled",
            text: armed ? t("Subscribe (Stripe Checkout)") : t("Checkout OFF"),
            onclick: function () {
              if (!armed) return;
              startTierSubscribe(tier.id);
            }
          })
        );
      }
      grid.appendChild(
        el("article", { className: "hk-tier-card" }, [
          el("div", { className: "price", text: tier.eur + (tier.eur.indexOf("€") === 0 ? " / mo" : "") }),
          el("h3", { text: t(tier.label), style: "margin:6px 0;font-size:1rem" }),
          el("p", { text: t(tier.note), style: "margin:0;color:#5a6b5c;font-size:.85rem" }),
          el("span", { className: "hk-tier-badge", text: badge }),
          el("div", { style: "margin-top:10px" }, actions)
        ])
      );
    });
    host.appendChild(grid);
    host.appendChild(
      el("p", {
        className: "form-note",
        style: "margin-top:12px",
        text: t(
          "Customers do not need a subscription to search or place an initial delivery request. Tax is transparent (exclusive) when Stripe Tax is armed. No invented fees. No silent charges."
        )
      })
    );
  }

  function expandVehicleSelect() {
    var select = document.getElementById("vehicleType");
    if (!select) return;
    var current = select.value;
    select.innerHTML = "";
    select.appendChild(el("option", { value: "", text: t("Select vehicle") }));
    OPERATIONAL_VEHICLES.forEach(function (v) {
      select.appendChild(el("option", { value: v.value, text: t(v.label) }));
    });
    // Keep truck visible but mark gated in label — applications still stored for review.
    select.appendChild(
      el("option", {
        value: "truck",
        text: t("Truck (cargo) — review required · truck routing OFF")
      })
    );
    if (current) select.value = current;
    var note = document.getElementById("vehicleCatalogNote");
    if (note) note.textContent = t(GATED_VEHICLE_NOTE);
  }

  function renderWaypoints() {
    var list = document.getElementById("hkWaypointList");
    if (!list) return;
    list.innerHTML = "";
    if (!draftWaypoints.length) {
      list.appendChild(
        el("p", {
          className: "form-note",
          text: t("No extra stops yet. Pickup and drop-off remain the primary points.")
        })
      );
      return;
    }
    draftWaypoints.forEach(function (wp, idx) {
      list.appendChild(
        el("div", { className: "hk-waypoint-row" }, [
          el("div", {}, [
            el("label", { className: "input-label", text: t("Stop type") }),
            el("select", {
              className: "input-field select-field",
              onchange: function (e) {
                draftWaypoints[idx].kind = e.target.value;
              }
            }, [
              "stop",
              "warehouse",
              "distribution_center",
              "terminal",
              "border",
              "customs",
              "loading",
              "unloading",
              "final_delivery"
            ].map(function (k) {
              return el("option", {
                value: k,
                text: t(k),
                selected: wp.kind === k ? "selected" : null
              });
            }))
          ]),
          el("div", {}, [
            el("label", { className: "input-label", text: t("Address") }),
            el("input", {
              className: "input-field",
              type: "text",
              value: wp.address || "",
              oninput: function (e) {
                draftWaypoints[idx].address = e.target.value;
              }
            })
          ]),
          el("button", {
            type: "button",
            className: "cancel-delivery-btn",
            style: "width:auto;padding:10px 12px",
            onclick: function () {
              draftWaypoints.splice(idx, 1);
              renderWaypoints();
            },
            text: t("Remove")
          })
        ])
      );
    });
  }

  function wireWaypoints() {
    var addBtn = document.getElementById("hkAddWaypointBtn");
    if (!addBtn) return;
    addBtn.addEventListener("click", function () {
      draftWaypoints.push({ kind: "stop", address: "" });
      renderWaypoints();
    });
    renderWaypoints();
  }

  async function persistWaypointsForDelivery(deliveryId, userId, supabase) {
    if (!deliveryId || !userId || !supabase || !draftWaypoints.length) return;
    var rows = draftWaypoints
      .map(function (wp, i) {
        var address = String(wp.address || "").trim();
        if (!address) return null;
        return {
          delivery_id: deliveryId,
          user_id: userId,
          sort_order: i + 1,
          point_kind: wp.kind || "stop",
          address: address
        };
      })
      .filter(Boolean);
    if (!rows.length) return;
    var res = await supabase.from("delivery_waypoints").insert(rows);
    if (res && res.error) {
      console.warn("HAVKAR delivery waypoints insert:", res.error.message || res.error);
    }
  }

  function applyJobFilters(items) {
    var status = (document.getElementById("hkFilterStatus") || {}).value || "";
    var vehicle = (document.getElementById("hkFilterVehicle") || {}).value || "";
    var city = String((document.getElementById("hkFilterCity") || {}).value || "")
      .trim()
      .toLowerCase();
    var chips = document.getElementById("hkActiveFilterChips");
    if (chips) {
      chips.innerHTML = "";
      [
        status && { k: "status", v: status },
        vehicle && { k: "vehicle", v: vehicle },
        city && { k: "city", v: city }
      ]
        .filter(Boolean)
        .forEach(function (c) {
          chips.appendChild(
            el("span", { className: "hk-chip" }, [
              document.createTextNode(c.k + ": " + c.v),
              el("button", {
                type: "button",
                "aria-label": "clear",
                text: "×",
                onclick: function () {
                  if (c.k === "status") document.getElementById("hkFilterStatus").value = "";
                  if (c.k === "vehicle") document.getElementById("hkFilterVehicle").value = "";
                  if (c.k === "city") document.getElementById("hkFilterCity").value = "";
                  if (typeof root.loadDriverJobs === "function") root.loadDriverJobs();
                  if (typeof root.loadDeliveries === "function") root.loadDeliveries();
                }
              })
            ])
          );
        });
    }
    return (items || []).filter(function (item) {
      if (status && String(item.status) !== status) return false;
      if (city) {
        var hay = (
          String(item.pickup_address || "") +
          " " +
          String(item.delivery_address || "") +
          " " +
          String(item.city || "")
        ).toLowerCase();
        if (hay.indexOf(city) === -1) return false;
      }
      if (vehicle && item.vehicle_preference && String(item.vehicle_preference) !== vehicle) {
        return false;
      }
      return true;
    });
  }

  function wireFilters() {
    ["hkFilterStatus", "hkFilterVehicle", "hkFilterCity"].forEach(function (id) {
      var node = document.getElementById(id);
      if (!node) return;
      node.addEventListener("change", function () {
        if (typeof root.loadDriverJobs === "function") root.loadDriverJobs();
        if (typeof root.loadDeliveries === "function") root.loadDeliveries();
      });
      if (node.tagName === "INPUT") {
        node.addEventListener("input", function () {
          clearTimeout(node._hkT);
          node._hkT = setTimeout(function () {
            if (typeof root.loadDriverJobs === "function") root.loadDriverJobs();
            if (typeof root.loadDeliveries === "function") root.loadDeliveries();
          }, 350);
        });
      }
    });
    var clear = document.getElementById("hkFilterClearAll");
    if (clear) {
      clear.addEventListener("click", function () {
        var s = document.getElementById("hkFilterStatus");
        var v = document.getElementById("hkFilterVehicle");
        var c = document.getElementById("hkFilterCity");
        if (s) s.value = "";
        if (v) v.value = "";
        if (c) c.value = "";
        if (typeof root.loadDriverJobs === "function") root.loadDriverJobs();
        if (typeof root.loadDeliveries === "function") root.loadDeliveries();
      });
    }
  }

  function deliveryLang() {
    try {
      return String(root.localStorage.getItem("havkar_language") || "en").toLowerCase();
    } catch (_e) {
      return "en";
    }
  }

  function honestyText(kind) {
    var lang = deliveryLang();
    var rows = {
      fallback: {
        en: "Delivery mission payments are not confirmed. Subscription checkout stays off until it is armed.",
        zh: "配送任务付款尚未确认。订阅结账在启用前保持关闭。",
        fa: "پرداخت مأموریت ارسال هنوز تأیید نشده است. پرداخت اشتراک تا زمان فعال‌سازی خاموش می‌ماند.",
        it: "I pagamenti della missione di consegna non sono confermati. Il checkout degli abbonamenti resta spento finché non viene attivato.",
        de: "Zahlungen für Lieferaufträge sind nicht bestätigt. Der Abo-Checkout bleibt aus, bis er aktiviert wird.",
        fr: "Les paiements de mission de livraison ne sont pas confirmés. Le paiement des abonnements reste désactivé tant qu’il n’est pas activé.",
        es: "Los pagos de la misión de entrega no están confirmados. El pago de suscripciones sigue apagado hasta que se active.",
        ar: "مدفوعات مهمة التوصيل غير مؤكدة. دفع الاشتراك يبقى متوقفاً حتى يتم تفعيله.",
        pt: "Os pagamentos da missão de entrega não estão confirmados. O checkout das assinaturas fica desligado até ser ativado.",
        nl: "Betalingen voor bezorgopdrachten zijn niet bevestigd. Abonnementsafrekenen blijft uit tot het wordt ingeschakeld.",
        sv: "Betalningar för leveransuppdrag är inte bekräftade. Prenumerationskassan förblir av tills den aktiveras.",
        pl: "Płatności za zlecenia dostawy nie są potwierdzone. Płatność subskrypcji pozostaje wyłączona, dopóki nie zostanie włączona.",
        id: "Pembayaran misi pengiriman belum dikonfirmasi. Checkout langganan tetap mati sampai diaktifkan.",
        ja: "配送ミッションの支払いは未確認です。定期購入の決済は有効になるまでオフのままです。",
        ko: "배송 작업 결제는 확인되지 않았습니다. 구독 결제는 켜질 때까지 꺼져 있습니다.",
        hi: "डिलीवरी मिशन भुगतान पुष्ट नहीं हैं। सदस्यता चेकआउट चालू होने तक बंद रहता है।",
        ru: "Платежи по доставке не подтверждены. Оплата подписки остаётся выключенной, пока её не включат.",
        tr: "Teslimat görevi ödemeleri doğrulanmadı. Abonelik ödemesi açılana kadar kapalı kalır.",
        ur: "ڈیلیوری مشن کی ادائیگیاں تصدیق شدہ نہیں۔ سبسکرپشن چیک آؤٹ فعال ہونے تک بند رہتا ہے۔",
        ckb: "پارەدانی ئەرکی گەیاندن پشتڕاست نەکراوەتەوە. پارەدانی بەشداری تا چالاککردن کوژاوە دەمێنێتەوە.",
        kmr: "Dayînên erkê gihandinê nehatine piştrastkirin. Dayîna abonetiyê heta were vekirin girtî dimîne."
      },
      title: {
        en: "Delivery payment status",
        zh: "配送付款状态",
        fa: "وضعیت پرداخت ارسال",
        it: "Stato pagamento consegna",
        de: "Zahlungsstatus der Lieferung",
        fr: "État du paiement de livraison",
        es: "Estado del pago de entrega",
        ar: "حالة دفع التوصيل",
        pt: "Estado do pagamento da entrega",
        nl: "Betalingsstatus van de bezorging",
        sv: "Betalningsstatus för leverans",
        pl: "Status płatności dostawy",
        id: "Status pembayaran pengiriman",
        ja: "配送の支払い状況",
        ko: "배송 결제 상태",
        hi: "डिलीवरी भुगतान स्थिति",
        ru: "Статус оплаты доставки",
        tr: "Teslimat ödeme durumu",
        ur: "ڈیلیوری ادائیگی کی حالت",
        ckb: "دۆخی پارەدانی گەیاندن",
        kmr: "Rewşa dayîna gihandinê"
      },
      shown: {
        en: "Shown currencies",
        zh: "显示的货币",
        fa: "ارزهای نمایش‌داده‌شده",
        it: "Valute mostrate",
        de: "Angezeigte Währungen",
        fr: "Devises affichées",
        es: "Monedas mostradas",
        ar: "العملات المعروضة",
        pt: "Moedas mostradas",
        nl: "Getoonde valuta",
        sv: "Visade valutor",
        pl: "Pokazane waluty",
        id: "Mata uang yang ditampilkan",
        ja: "表示通貨",
        ko: "표시 통화",
        hi: "दिखाई गई मुद्राएँ",
        ru: "Показанные валюты",
        tr: "Gösterilen para birimleri",
        ur: "دکھائی گئی کرنسیاں",
        ckb: "دراوە پیشاندراوەکان",
        kmr: "Diravên nîşandayî"
      },
      payable: {
        en: "Payable now",
        zh: "当前可支付",
        fa: "قابل پرداخت اکنون",
        it: "Pagabile ora",
        de: "Jetzt zahlbar",
        fr: "Payable maintenant",
        es: "Pagable ahora",
        ar: "قابل للدفع الآن",
        pt: "Pagável agora",
        nl: "Nu betaalbaar",
        sv: "Betalbar nu",
        pl: "Do zapłaty teraz",
        id: "Dapat dibayar sekarang",
        ja: "現在支払い可能",
        ko: "지금 결제 가능",
        hi: "अभी देय",
        ru: "Можно оплатить сейчас",
        tr: "Şimdi ödenebilir",
        ur: "ابھی قابل ادائیگی",
        ckb: "ئێستا دەتوانرێت بدرێت",
        kmr: "Niha dikare were dayîn"
      },
      refundable: {
        en: "Refundable",
        zh: "可退款",
        fa: "قابل بازپرداخت",
        it: "Rimborsabile",
        de: "Erstattbar",
        fr: "Remboursable",
        es: "Reembolsable",
        ar: "قابل للاسترداد",
        pt: "Reembolsável",
        nl: "Terugbetaalbaar",
        sv: "Återbetalningsbar",
        pl: "Podlega zwrotowi",
        id: "Dapat dikembalikan",
        ja: "返金可能",
        ko: "환불 가능",
        hi: "वापसी योग्य",
        ru: "Подлежит возврату",
        tr: "İade edilebilir",
        ur: "قابل واپسی",
        ckb: "دەتوانرێت بگەڕێندرێتەوە",
        kmr: "Dikare were vegerandin"
      },
      chargesOff: {
        en: "Mission card charges are off",
        zh: "任务刷卡收费已关闭",
        fa: "پرداخت کارتی مأموریت خاموش است",
        it: "Gli addebiti con carta della missione sono spenti",
        de: "Kartenzahlungen für Aufträge sind aus",
        fr: "Les paiements par carte de mission sont désactivés",
        es: "Los cobros con tarjeta de la misión están apagados",
        ar: "رسوم البطاقة للمهمة متوقفة",
        pt: "Os débitos com cartão da missão estão desligados",
        nl: "Kaartkosten voor opdrachten staan uit",
        sv: "Kortavgifter för uppdrag är av",
        pl: "Opłaty kartą za zlecenie są wyłączone",
        id: "Tagihan kartu misi dimatikan",
        ja: "ミッションのカード請求はオフです",
        ko: "작업 카드 청구는 꺼져 있습니다",
        hi: "मिशन कार्ड शुल्क बंद हैं",
        ru: "Списание с карты за миссию выключено",
        tr: "Görev kart tahsilatı kapalı",
        ur: "مشن کارڈ چارجز بند ہیں",
        ckb: "پارەدانی کارت بۆ ئەرک کوژاوەیە",
        kmr: "Dayîna kartê ya erkê girtî ye"
      },
      subsOff: {
        en: "Subscriptions off",
        zh: "订阅已关闭",
        fa: "اشتراک خاموش است",
        it: "Abbonamenti spenti",
        de: "Abos aus",
        fr: "Abonnements désactivés",
        es: "Suscripciones apagadas",
        ar: "الاشتراكات متوقفة",
        pt: "Assinaturas desligadas",
        nl: "Abonnementen uit",
        sv: "Prenumerationer av",
        pl: "Subskrypcje wyłączone",
        id: "Langganan mati",
        ja: "定期購入はオフ",
        ko: "구독 꺼짐",
        hi: "सदस्यता बंद",
        ru: "Подписки выключены",
        tr: "Abonelikler kapalı",
        ur: "سبسکرپشنز بند",
        ckb: "بەشدارییەکان کوژاوەن",
        kmr: "Abonetî girtî ne"
      },
      subsConsent: {
        en: "Subscriptions available after checkout consent",
        zh: "订阅需在结账同意后可用",
        fa: "اشتراک پس از رضایت در پرداخت در دسترس است",
        it: "Abbonamenti disponibili dopo il consenso al checkout",
        de: "Abos nach Zustimmung beim Checkout verfügbar",
        fr: "Abonnements disponibles après consentement au paiement",
        es: "Suscripciones disponibles tras el consentimiento en el pago",
        ar: "الاشتراكات متاحة بعد الموافقة عند الدفع",
        pt: "Assinaturas disponíveis após o consentimento no checkout",
        nl: "Abonnementen beschikbaar na toestemming bij afrekenen",
        sv: "Prenumerationer tillgängliga efter samtycke i kassan",
        pl: "Subskrypcje dostępne po zgodzie przy płatności",
        id: "Langganan tersedia setelah persetujuan checkout",
        ja: "定期購入は決済の同意後に利用できます",
        ko: "구독은 결제 동의 후 이용할 수 있습니다",
        hi: "चेकआउट सहमति के बाद सदस्यता उपलब्ध",
        ru: "Подписки доступны после согласия при оплате",
        tr: "Abonelikler ödeme onayından sonra kullanılabilir",
        ur: "سبسکرپشن چیک آؤٹ رضامندی کے بعد دستیاب",
        ckb: "بەشداری دوای ڕەزامەندی پارەدان بەردەستە",
        kmr: "Abonetî piştî razîbûna dayînê berdest in"
      },
      truck: {
        en: "Truck routing",
        zh: "货车路线",
        fa: "مسیریابی کامیون",
        it: "Percorso camion",
        de: "Lkw-Route",
        fr: "Itinéraire camion",
        es: "Ruta de camión",
        ar: "مسار الشاحنة",
        pt: "Rota de camião",
        nl: "Vrachtwagenroute",
        sv: "Lastbilsrutt",
        pl: "Trasa ciężarówki",
        id: "Rute truk",
        ja: "トラック経路",
        ko: "트럭 경로",
        hi: "ट्रक मार्ग",
        ru: "Маршрут грузовика",
        tr: "Kamyon rotası",
        ur: "ٹرک راستہ",
        ckb: "ڕێگای بارهەڵگر",
        kmr: "Rêya kamyonê"
      },
      live: {
        en: "Live driver location",
        zh: "司机实时位置",
        fa: "موقعیت زنده راننده",
        it: "Posizione live dell’autista",
        de: "Live-Standort des Fahrers",
        fr: "Position en direct du chauffeur",
        es: "Ubicación en vivo del conductor",
        ar: "موقع السائق المباشر",
        pt: "Localização em direto do motorista",
        nl: "Live locatie van de chauffeur",
        sv: "Förarens liveposition",
        pl: "Lokalizacja kierowcy na żywo",
        id: "Lokasi pengemudi langsung",
        ja: "ドライバーの現在地",
        ko: "기사 실시간 위치",
        hi: "ड्राइवर का लाइव स्थान",
        ru: "Текущее местоположение водителя",
        tr: "Sürücünün canlı konumu",
        ur: "ڈرائیور کا لائیو مقام",
        ckb: "شوێنی زیندووی شۆفێر",
        kmr: "Cihê zindî yê ajokar"
      },
      consentOnly: {
        en: "only with driver consent",
        zh: "仅在司机同意后",
        fa: "فقط با رضایت راننده",
        it: "solo con il consenso dell’autista",
        de: "nur mit Zustimmung des Fahrers",
        fr: "uniquement avec le consentement du chauffeur",
        es: "solo con el consentimiento del conductor",
        ar: "فقط بموافقة السائق",
        pt: "apenas com o consentimento do motorista",
        nl: "alleen met toestemming van de chauffeur",
        sv: "endast med förarens samtycke",
        pl: "tylko za zgodą kierowcy",
        id: "hanya dengan persetujuan pengemudi",
        ja: "ドライバーの同意がある場合のみ",
        ko: "기사 동의가 있을 때만",
        hi: "केवल ड्राइवर की सहमति से",
        ru: "только с согласия водителя",
        tr: "yalnızca sürücü onayıyla",
        ur: "صرف ڈرائیور کی رضامندی سے",
        ckb: "تەنها بە ڕەزامەندی شۆفێر",
        kmr: "tenê bi razîbûna ajokar"
      },
      available: {
        en: "available",
        zh: "可用",
        fa: "در دسترس",
        it: "disponibile",
        de: "verfügbar",
        fr: "disponible",
        es: "disponible",
        ar: "متاح",
        pt: "disponível",
        nl: "beschikbaar",
        sv: "tillgänglig",
        pl: "dostępne",
        id: "tersedia",
        ja: "利用可能",
        ko: "사용 가능",
        hi: "उपलब्ध",
        ru: "доступно",
        tr: "kullanılabilir",
        ur: "دستیاب",
        ckb: "بەردەستە",
        kmr: "berdest e"
      },
      off: {
        en: "off",
        zh: "关闭",
        fa: "خاموش",
        it: "spento",
        de: "aus",
        fr: "désactivé",
        es: "apagado",
        ar: "متوقف",
        pt: "desligado",
        nl: "uit",
        sv: "av",
        pl: "wyłączone",
        id: "mati",
        ja: "オフ",
        ko: "꺼짐",
        hi: "बंद",
        ru: "выкл.",
        tr: "kapalı",
        ur: "بند",
        ckb: "کوژاوە",
        kmr: "girtî"
      }
    };
    var row = rows[kind] || {};
    return row[lang] || row.en;
  }

  async function loadHonestyBanner() {
    var host = document.getElementById("hkDeliveryHonesty");
    if (!host) return;
    try {
      var res = await fetch("/api/create-event-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ action: "delivery_global_completion" })
      });
      var body = await res.json();
      if (!body || !body.ok) throw new Error("completion_unavailable");
      var pay = body.payments || {};
      var map = body.map || {};
      var subArmed = Boolean(body.paid_subscriptions_armed);
      host.innerHTML =
        "<strong>" + honestyText("title") + "</strong> · " +
        honestyText("shown") + " " +
        (pay.displayable && pay.displayable.total) +
        " · " + honestyText("payable") + " " +
        (pay.payable && pay.payable.total) +
        " · " + honestyText("refundable") + " " +
        (pay.refundable && pay.refundable.total) +
        " · " + honestyText("chargesOff") +
        " · " + (subArmed ? honestyText("subsConsent") : honestyText("subsOff")) +
        " · " + honestyText("truck") + " " +
        (map.truck_routing && map.truck_routing.available ? honestyText("available") : honestyText("off")) +
        " · " + honestyText("live") + " " +
        (map.live_driver_telemetry && map.live_driver_telemetry.available
          ? honestyText("consentOnly")
          : honestyText("off"));
      var cap = document.getElementById("hkMapCapabilityNote");
      if (cap) {
        var capText =
          (map.truck_routing && map.truck_routing.reason) ||
          "OSM basemap + TomTom car/truck routing when configured.";
        cap.textContent =
          typeof window.havkarDeliveryT === "function"
            ? window.havkarDeliveryT(capText)
            : capText;
      }
      var trackNote = document.getElementById("hkTrackingStatusNote");
      if (trackNote) {
        trackNote.textContent =
          (map.live_driver_telemetry && map.live_driver_telemetry.reason) ||
          trackNote.textContent;
      }
    } catch (_e) {
      host.textContent = honestyText("fallback");
    }
  }

  async function loadBillingSnapshot() {
    try {
      var res = await fetch("/api/create-event-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ action: "delivery_subscription_status" })
      });
      var body = await res.json();
      if (body && body.ok) {
        billingSnapshot = body;
        var tiers = document.getElementById("hkSubscriptionTiers");
        if (tiers) renderTiers(tiers);
      }
    } catch (_e) {}
  }

  function wireTrackingConsent() {
    var grantBtn = document.getElementById("hkTrackingGrantBtn");
    var revokeBtn = document.getElementById("hkTrackingRevokeBtn");
    var deliveryInput = document.getElementById("hkTrackingDeliveryId");
    var statusEl = document.getElementById("hkTrackingLiveStatus");
    if (!grantBtn || !deliveryInput) return;

    async function upsertConsent(given) {
      var sb = root.havkarSupabase;
      var user = root.currentUser;
      if (!sb || !user) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
        }
        return null;
      }
      var deliveryId = Number(deliveryInput.value);
      if (!Number.isFinite(deliveryId) || deliveryId <= 0) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Enter a valid delivery id for consent."), "error");
        }
        return null;
      }
      var payload = {
        delivery_id: deliveryId,
        driver_id: user.id,
        consent_given: given === true,
        consented_at: given ? new Date().toISOString() : null,
        revoked_at: given ? null : new Date().toISOString()
      };
      var { error } = await sb.from("delivery_tracking_consent").upsert(payload, {
        onConflict: "delivery_id"
      });
      if (error) {
        if (typeof root.showToast === "function") {
          root.showToast(error.message || t("Unable to update tracking consent."), "error");
        }
        return null;
      }
      return deliveryId;
    }

    var watchId = null;
    function stopWatch() {
      if (watchId != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (statusEl) statusEl.textContent = t("Live sharing stopped / consent revoked.");
    }

    grantBtn.addEventListener("click", async function () {
      var deliveryId = await upsertConsent(true);
      if (!deliveryId) return;
      if (!navigator.geolocation) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Device geolocation unavailable."), "error");
        }
        return;
      }
      if (statusEl) statusEl.textContent = t("Consent granted. Sharing real device GPS…");
      watchId = navigator.geolocation.watchPosition(
        async function (pos) {
          var sb = root.havkarSupabase;
          var user = root.currentUser;
          if (!sb || !user || !pos || !pos.coords) return;
          var ageMs = Date.now() - Number(pos.timestamp || Date.now());
          if (ageMs > 120000) {
            if (statusEl) {
              statusEl.textContent = t("Stale GPS ignored (never shown as live).");
            }
            return;
          }
          await sb.from("delivery_tracking_points").insert({
            delivery_id: deliveryId,
            driver_id: user.id,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            recorded_at: new Date(pos.timestamp || Date.now()).toISOString(),
            accuracy_m: pos.coords.accuracy || null,
            source: "device_gps"
          });
          if (statusEl) {
            statusEl.textContent =
              t("Live point recorded") +
              " · ±" +
              Math.round(pos.coords.accuracy || 0) +
              "m · " +
              new Date().toLocaleTimeString();
          }
        },
        function (err) {
          if (statusEl) {
            statusEl.textContent = t("GPS error") + ": " + (err && err.message ? err.message : "denied");
          }
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 }
      );
    });

    if (revokeBtn) {
      revokeBtn.addEventListener("click", async function () {
        await upsertConsent(false);
        stopWatch();
      });
    }
  }

  function wireProofUpload() {
    var form = document.getElementById("hkProofForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var sb = root.havkarSupabase;
      var user = root.currentUser;
      if (!sb || !user) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
        }
        return;
      }
      var deliveryId = Number((document.getElementById("hkProofDeliveryId") || {}).value);
      var kind = String((document.getElementById("hkProofKind") || {}).value || "delivery_photo");
      var fileInput = document.getElementById("hkProofFile");
      var file = fileInput && fileInput.files && fileInput.files[0];
      if (!Number.isFinite(deliveryId) || deliveryId <= 0 || !file) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Delivery id and proof file are required."), "error");
        }
        return;
      }
      var ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      var path = user.id + "/" + deliveryId + "/" + Date.now() + "." + ext;
      var up = await sb.storage.from("delivery-proofs").upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false
      });
      if (up.error) {
        if (typeof root.showToast === "function") {
          root.showToast(up.error.message || t("Proof upload failed."), "error");
        }
        return;
      }
      var { error } = await sb.from("delivery_proofs").insert({
        delivery_id: deliveryId,
        user_id: user.id,
        kind: kind,
        storage_path: path,
        mime_type: file.type || null,
        note: String((document.getElementById("hkProofNote") || {}).value || "").trim() || null
      });
      if (error) {
        if (typeof root.showToast === "function") {
          root.showToast(error.message || t("Unable to save proof record."), "error");
        }
        return;
      }
      if (typeof root.showToast === "function") {
        root.showToast(t("Proof of delivery uploaded."));
      }
      form.reset();
    });
  }

  function wireCompanyForm() {
    var form = document.getElementById("hkCompanyForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var sb = root.havkarSupabase;
      var user = root.currentUser;
      if (!sb || !user) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
        }
        return;
      }
      var payload = {
        user_id: user.id,
        company_name: String(document.getElementById("hkCompanyName").value || "").trim(),
        registration_number: String(document.getElementById("hkCompanyReg").value || "").trim() || null,
        tax_id: String(document.getElementById("hkCompanyTax").value || "").trim() || null,
        transport_license_ref: String(document.getElementById("hkCompanyLicense").value || "").trim() || null,
        legal_contact_name: String(document.getElementById("hkCompanyContact").value || "").trim(),
        phone: String(document.getElementById("hkCompanyPhone").value || "").trim(),
        email: String(document.getElementById("hkCompanyEmail").value || "").trim() || null,
        countries: String(document.getElementById("hkCompanyCountries").value || "").trim() || null,
        fleet_size: Number(document.getElementById("hkCompanyFleet").value) || null,
        notes: String(document.getElementById("hkCompanyNotes").value || "").trim() || null,
        taxi_operator_license_ref:
          String((document.getElementById("hkCompanyTaxiLicense") || {}).value || "").trim() || null,
        airport_permit_ref:
          String((document.getElementById("hkCompanyAirportPermit") || {}).value || "").trim() || null,
        service_categories: (function () {
          var sel = document.getElementById("hkCompanyServices");
          if (!sel) return ["package"];
          var picked = Array.prototype.slice
            .call(sel.selectedOptions || [])
            .map(function (o) {
              return o.value;
            });
          return picked.length ? picked : ["package"];
        })(),
        status: "pending"
      };
      if (!payload.company_name || !payload.legal_contact_name || !payload.phone) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Please complete required company fields."), "error");
        }
        return;
      }
      var btn = document.getElementById("hkCompanySubmit");
      if (btn) btn.disabled = true;
      var { error } = await sb.from("delivery_company_applications").upsert(payload, {
        onConflict: "user_id"
      });
      if (btn) btn.disabled = false;
      if (error) {
        console.error("HAVKAR company application:", error);
        if (typeof root.showToast === "function") {
          root.showToast(error.message || t("Unable to submit company application."), "error");
        }
        return;
      }
      if (typeof root.showToast === "function") {
        root.showToast(
          t("Company application submitted for license review. Not operational until approved.")
        );
      }
      form.reset();
    });
  }

  function enhanceRequestFields() {
    var form = document.getElementById("deliveryForm");
    if (!form || form.getAttribute("data-hk-global") === "1") return;
    form.setAttribute("data-hk-global", "1");
    // Hook submit after existing listener by wrapping insert path via custom event bridge.
    root.HAVKAR_DELIVERY_GLOBAL = root.HAVKAR_DELIVERY_GLOBAL || {};
    root.HAVKAR_DELIVERY_GLOBAL.getExtraRequestFields = function () {
      return {
        service_type: String((document.getElementById("hkServiceType") || {}).value || "").trim() || null,
        vehicle_preference: String((document.getElementById("hkVehiclePreference") || {}).value || "").trim() || null,
        cargo_type: String((document.getElementById("hkCargoType") || {}).value || "").trim() || null,
        weight_kg: Number((document.getElementById("hkWeightKg") || {}).value) || null,
        package_count: Number((document.getElementById("hkPackageCount") || {}).value) || null,
        urgency: String((document.getElementById("hkUrgency") || {}).value || "").trim() || null,
        country_code: String((document.getElementById("hkCountryCode") || {}).value || "")
          .trim()
          .toUpperCase() || null,
        city: String((document.getElementById("hkCity") || {}).value || "").trim() || null
      };
    };
    root.HAVKAR_DELIVERY_GLOBAL.afterDeliveryCreated = async function (deliveryId, userId, supabase) {
      await persistWaypointsForDelivery(deliveryId, userId, supabase);
      draftWaypoints = [];
      renderWaypoints();
      try {
        await supabase.from("delivery_notification_events").insert({
          user_id: userId,
          delivery_id: deliveryId,
          event_type: "request_received",
          dedupe_key: "dlv:request_received:" + userId + ":" + deliveryId + ":created:x",
          channel: "in_app",
          payload_json: { delivery_id: deliveryId }
        });
      } catch (_e) {}
    };
    root.HAVKAR_DELIVERY_GLOBAL.filterItems = applyJobFilters;
  }

  function renderTaxiStops() {
    var host = document.getElementById("hkTaxiStopList");
    if (!host) return;
    host.innerHTML = "";
    taxiStops.forEach(function (stop, idx) {
      host.appendChild(
        el("div", { className: "hk-waypoint-row" }, [
          el("input", {
            className: "input-field",
            type: "text",
            value: stop.address || "",
            placeholder: t("Stop address"),
            oninput: function (e) {
              taxiStops[idx].address = e.target.value;
            }
          }),
          el("button", {
            type: "button",
            className: "cancel-delivery-btn",
            style: "width:auto;padding:10px 12px",
            text: t("Remove"),
            onclick: function () {
              taxiStops.splice(idx, 1);
              renderTaxiStops();
            }
          })
        ])
      );
    });
  }

  function wireTaxiAirport() {
    var addStop = document.getElementById("hkTaxiAddStopBtn");
    if (addStop) {
      addStop.addEventListener("click", function () {
        taxiStops.push({ address: "" });
        renderTaxiStops();
      });
    }
    renderTaxiStops();

    var form = document.getElementById("hkTaxiIntentForm");
    if (form) {
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        var sb = root.havkarSupabase;
        var user = root.currentUser;
        if (!sb || !user) {
          if (typeof root.showToast === "function") {
            root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
          }
          return;
        }
        var pickup = String((document.getElementById("hkTaxiPickup") || {}).value || "").trim();
        var dropoff = String((document.getElementById("hkTaxiDropoff") || {}).value || "").trim();
        if (!pickup || !dropoff) {
          if (typeof root.showToast === "function") {
            root.showToast(t("Please complete pickup and drop-off."), "error");
          }
          return;
        }
        var flightDtRaw = String((document.getElementById("hkTaxiFlightDt") || {}).value || "").trim();
        var payload = {
          user_id: user.id,
          service_kind: String((document.getElementById("hkTaxiKind") || {}).value || "taxi"),
          pickup_address: pickup,
          dropoff_address: dropoff,
          stops_json: taxiStops
            .map(function (s) {
              return { address: String(s.address || "").trim() };
            })
            .filter(function (s) {
              return s.address;
            }),
          flight_number: String((document.getElementById("hkTaxiFlight") || {}).value || "").trim() || null,
          flight_datetime: flightDtRaw ? new Date(flightDtRaw).toISOString() : null,
          airport_code: String((document.getElementById("hkTaxiAirport") || {}).value || "")
            .trim()
            .toUpperCase() || null,
          passenger_count: Number((document.getElementById("hkTaxiPax") || {}).value) || 1,
          luggage_count: Number((document.getElementById("hkTaxiLuggage") || {}).value) || 0,
          vehicle_preference: String((document.getElementById("hkTaxiVehicle") || {}).value || "").trim() || null,
          notes: String((document.getElementById("hkTaxiNotes") || {}).value || "").trim() || null,
          status: "draft",
          booking_armed: false,
          money_armed: false
        };
        var btn = document.getElementById("hkTaxiIntentSubmit");
        if (btn) btn.disabled = true;
        var { data, error } = await sb
          .from("delivery_taxi_intents")
          .insert(payload)
          .select("id,service_kind,status,booking_armed,money_armed,created_at")
          .maybeSingle();
        if (btn) btn.disabled = false;
        if (error) {
          if (typeof root.showToast === "function") {
            root.showToast(error.message || t("Unable to save taxi draft."), "error");
          }
          return;
        }
        if (typeof root.showToast === "function") {
          root.showToast(t("Taxi/airport draft saved. Booking and money stay OFF."));
        }
        try {
          await sb.from("delivery_notification_events").insert({
            user_id: user.id,
            event_type: "taxi_intent_saved",
            dedupe_key:
              "dlv:taxi_intent_saved:" +
              user.id +
              ":none:draft:" +
              (data && data.id ? String(data.id) : "x"),
            channel: "in_app",
            payload_json: { intent_id: data && data.id }
          });
        } catch (_e) {}
        form.reset();
        taxiStops = [];
        renderTaxiStops();
        loadTaxiIntents();
      });
    }

    var docForm = document.getElementById("hkTaxiDriverRegForm");
    if (docForm) {
      docForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        var sb = root.havkarSupabase;
        var user = root.currentUser;
        var statusEl = document.getElementById("hkTaxiDocStatus");
        if (!sb || !user) {
          if (typeof root.showToast === "function") {
            root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
          }
          return;
        }
        var fileInput = document.getElementById("hkTaxiDocFile");
        var file = fileInput && fileInput.files && fileInput.files[0];
        var docKind = String((document.getElementById("hkTaxiDocKind") || {}).value || "").trim();
        if (!file || !docKind) {
          if (typeof root.showToast === "function") {
            root.showToast(t("Document kind and file are required."), "error");
          }
          return;
        }
        var category = String((document.getElementById("hkTaxiDrvCategory") || {}).value || "taxi");
        var vehicle = String((document.getElementById("hkTaxiDrvVehicle") || {}).value || "taxi");
        var taxiLic = String((document.getElementById("hkTaxiDrvLicense") || {}).value || "").trim() || null;
        var permit = String((document.getElementById("hkTaxiDrvPermit") || {}).value || "").trim() || null;

        // Keep / refresh application row with taxi category (pending until Owner review).
        var appPatch = {
          user_id: user.id,
          full_name: String((user.user_metadata && user.user_metadata.full_name) || user.email || "Driver").slice(0, 120),
          phone: String((user.phone) || "pending").slice(0, 40),
          city: "pending",
          vehicle_type: vehicle,
          service_category: category,
          taxi_license_ref: taxiLic,
          passenger_permit_ref: permit,
          status: "pending"
        };
        var existing = await sb
          .from("driver_applications")
          .select("id,full_name,phone,city")
          .eq("user_id", user.id)
          .maybeSingle();
        if (existing.data) {
          appPatch.full_name = existing.data.full_name;
          appPatch.phone = existing.data.phone;
          appPatch.city = existing.data.city;
        }
        await sb.from("driver_applications").upsert(appPatch, { onConflict: "user_id" });

        var ext = (file.name.split(".").pop() || "jpg").toLowerCase();
        var path = user.id + "/" + docKind + "/" + Date.now() + "." + ext;
        var up = await sb.storage.from("delivery-docs").upload(path, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false
        });
        if (up.error) {
          if (statusEl) statusEl.textContent = up.error.message || t("Upload failed.");
          return;
        }
        var { error } = await sb.from("delivery_driver_documents").insert({
          user_id: user.id,
          application_kind: "driver",
          doc_kind: docKind,
          storage_path: path,
          mime_type: file.type || null,
          label: file.name,
          status: "pending"
        });
        if (error) {
          if (statusEl) statusEl.textContent = error.message || t("Unable to save document record.");
          return;
        }
        if (statusEl) {
          statusEl.textContent = t(
            "Document uploaded for Owner review. Unapproved applicants stay blocked from passenger missions."
          );
        }
        if (typeof root.showToast === "function") {
          root.showToast(t("Document submitted for Owner review."));
        }
        docForm.reset();
      });
    }

    loadTaxiIntents();
    loadVicantStatus();
  }

  async function loadTaxiIntents() {
    var host = document.getElementById("hkTaxiIntentList");
    if (!host) return;
    var sb = root.havkarSupabase;
    var user = root.currentUser;
    if (!sb || !user) {
      host.textContent = t("Sign in to see your taxi/airport drafts.");
      return;
    }
    var { data, error } = await sb
      .from("delivery_taxi_intents")
      .select("id,service_kind,pickup_address,dropoff_address,passenger_count,status,booking_armed,money_armed,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) {
      host.textContent = error.message || t("Unable to load drafts.");
      return;
    }
    host.innerHTML = "";
    if (!data || !data.length) {
      host.appendChild(el("p", { className: "form-note", text: t("No taxi/airport drafts yet.") }));
      return;
    }
    data.forEach(function (row) {
      host.appendChild(
        el("div", { className: "hk-taxi-intent-card" }, [
          el("strong", {
            text: "#" + row.id + " · " + row.service_kind + " · " + row.status
          }),
          el("div", {
            className: "form-note",
            text:
              row.pickup_address +
              " → " +
              row.dropoff_address +
              " · pax " +
              row.passenger_count +
              " · booking=" +
              String(row.booking_armed) +
              " · money=" +
              String(row.money_armed)
          })
        ])
      );
    });
  }

  async function loadVicantStatus() {
    var note = document.getElementById("hkVicantStatusNote");
    var list = document.getElementById("hkVicantLimits");
    try {
      var res = await fetch("/api/create-event-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ action: "delivery_vicant_status" })
      });
      var body = await res.json();
      if (!body || !body.ok) throw new Error("vicant_unavailable");
      if (note) {
        note.textContent =
          "Vicant: architecture only · live_http=" +
          String(body.live_http_calls) +
          " · fake_calls=" +
          String(body.fake_calls) +
          " · booking_armed=" +
          String(body.booking_armed) +
          " · " +
          (body.reason || "");
      }
      if (list) {
        list.innerHTML = "";
        var limits = (body.exit_and_contract_limits && body.exit_and_contract_limits.owner_checklist) || [];
        limits.forEach(function (item) {
          list.appendChild(el("li", { text: item }));
        });
      }
    } catch (_e) {
      if (note) {
        note.textContent = t("Vicant adapter architecture status unavailable.");
      }
    }
  }

  function wireFleetForm() {
    var form = document.getElementById("hkFleetForm");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var sb = root.havkarSupabase;
      var user = root.currentUser;
      if (!sb || !user) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
        }
        return;
      }
      var payload = {
        company_user_id: user.id,
        plate: String((document.getElementById("hkFleetPlate") || {}).value || "").trim(),
        vehicle_class: String((document.getElementById("hkFleetClass") || {}).value || "taxi"),
        make: String((document.getElementById("hkFleetMake") || {}).value || "").trim() || null,
        model: String((document.getElementById("hkFleetModel") || {}).value || "").trim() || null,
        model_year: Number((document.getElementById("hkFleetYear") || {}).value) || null,
        seats: Number((document.getElementById("hkFleetSeats") || {}).value) || null,
        luggage_capacity: Number((document.getElementById("hkFleetLuggage") || {}).value) || null,
        status: "pending"
      };
      if (!payload.plate) {
        if (typeof root.showToast === "function") {
          root.showToast(t("Plate is required."), "error");
        }
        return;
      }
      var { error } = await sb.from("delivery_fleet_vehicles").insert(payload);
      if (error) {
        if (typeof root.showToast === "function") {
          root.showToast(error.message || t("Unable to add fleet vehicle."), "error");
        }
        return;
      }
      if (typeof root.showToast === "function") {
        root.showToast(t("Fleet vehicle added as pending."));
      }
      form.reset();
      loadFleetList();
    });
    loadFleetList();
  }

  async function loadFleetList() {
    var host = document.getElementById("hkFleetList");
    if (!host) return;
    var sb = root.havkarSupabase;
    var user = root.currentUser;
    if (!sb || !user) {
      host.textContent = "";
      return;
    }
    var { data, error } = await sb
      .from("delivery_fleet_vehicles")
      .select("id,plate,vehicle_class,make,model,status,seats")
      .eq("company_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) {
      host.textContent = error.message || "";
      return;
    }
    host.innerHTML = "";
    (data || []).forEach(function (row) {
      host.appendChild(
        el("div", { className: "form-note" }, [
          document.createTextNode(
            "#" +
              row.id +
              " · " +
              row.plate +
              " · " +
              row.vehicle_class +
              " · " +
              (row.make || "") +
              " " +
              (row.model || "") +
              " · " +
              row.status
          )
        ])
      );
    });
  }

  function wireSavedRoutes() {
    var saveBtn = document.getElementById("hkSaveRouteBtn");
    if (saveBtn) {
      saveBtn.addEventListener("click", async function () {
        var sb = root.havkarSupabase;
        var user = root.currentUser;
        if (!sb || !user) {
          if (typeof root.showToast === "function") {
            root.showToast(t("Please sign in to use HAVKAR Delivery."), "error");
          }
          return;
        }
        var title = String((document.getElementById("hkSavedRouteTitle") || {}).value || "").trim();
        var pickup = String((document.getElementById("pickupAddress") || {}).value || "").trim();
        var dropoff = String((document.getElementById("deliveryAddress") || {}).value || "").trim();
        if (!title || !pickup || !dropoff) {
          if (typeof root.showToast === "function") {
            root.showToast(t("Title, pickup and delivery addresses are required to save a route."), "error");
          }
          return;
        }
        var { error } = await sb.from("delivery_saved_routes").insert({
          user_id: user.id,
          title: title,
          pickup_address: pickup,
          delivery_address: dropoff,
          waypoints_json: draftWaypoints
            .map(function (wp) {
              return { kind: wp.kind || "stop", address: String(wp.address || "").trim() };
            })
            .filter(function (wp) {
              return wp.address;
            })
        });
        if (error) {
          if (typeof root.showToast === "function") {
            root.showToast(error.message || t("Unable to save route."), "error");
          }
          return;
        }
        if (typeof root.showToast === "function") {
          root.showToast(t("Route saved."));
        }
        var titleEl = document.getElementById("hkSavedRouteTitle");
        if (titleEl) titleEl.value = "";
        loadSavedRoutes();
      });
    }
    loadSavedRoutes();
  }

  async function loadSavedRoutes() {
    var host = document.getElementById("hkSavedRoutesList");
    if (!host) return;
    var sb = root.havkarSupabase;
    var user = root.currentUser;
    if (!sb || !user) {
      host.innerHTML = "";
      return;
    }
    var { data, error } = await sb
      .from("delivery_saved_routes")
      .select("id,title,pickup_address,delivery_address,waypoints_json")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8);
    if (error) {
      host.textContent = error.message || "";
      return;
    }
    host.innerHTML = "";
    (data || []).forEach(function (row) {
      var btn = el("button", {
        type: "button",
        className: "hk-chip",
        text: row.title,
        onclick: function () {
          var p = document.getElementById("pickupAddress");
          var d = document.getElementById("deliveryAddress");
          if (p) p.value = row.pickup_address || "";
          if (d) d.value = row.delivery_address || "";
          draftWaypoints = Array.isArray(row.waypoints_json)
            ? row.waypoints_json.map(function (wp) {
                return { kind: wp.kind || "stop", address: wp.address || "" };
              })
            : [];
          renderWaypoints();
        }
      });
      host.appendChild(btn);
    });
  }

  function init() {
    document.body.classList.add("hk-delivery-global");
    var hub = document.getElementById("hkDeliveryHub");
    if (hub) renderHub(hub);
    var tiers = document.getElementById("hkSubscriptionTiers");
    if (tiers) renderTiers(tiers);
    expandVehicleSelect();
    wireWaypoints();
    wireSavedRoutes();
    wireFilters();
    wireCompanyForm();
    wireFleetForm();
    wireTaxiAirport();
    wireTrackingConsent();
    wireProofUpload();
    enhanceRequestFields();
    loadHonestyBanner();
    loadBillingSnapshot();
    loadTaxiHonestyBanner();
    showPanel("panel-request");
  }

  async function loadTaxiHonestyBanner() {
    var note = document.getElementById("hkTaxiHonestyNote");
    var heavy = document.getElementById("hkHeavyMapRestrictionNote");
    try {
      var res = await fetch("/api/create-event-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ action: "delivery_taxi_completion" })
      });
      var body = await res.json();
      if (!body || !body.ok) return;
      if (note) {
        note.textContent =
          "HAS-51 · booking=" +
          String(body.taxi && body.taxi.ui && body.taxi.ui.booking_armed) +
          " · money=" +
          String(body.taxi && body.taxi.ui && body.taxi.ui.money_armed) +
          " · Vicant architecture only · Checkout OFF · payable=" +
          (body.payments && body.payments.payable);
      }
      if (heavy && body.maps && body.maps.truck_routing) {
        heavy.textContent =
          body.maps.truck_routing.reason ||
          "Existing TomTom truck mode only — no new paid map vendor.";
      }
    } catch (_e) {}
  }

  root.HAVKAR_DELIVERY_GLOBAL = {
    init: init,
    showPanel: showPanel,
    filterItems: applyJobFilters,
    getDraftWaypoints: function () {
      return draftWaypoints.slice();
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(typeof window !== "undefined" ? window : globalThis);
