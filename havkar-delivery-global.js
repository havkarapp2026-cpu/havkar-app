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
    { id: "passenger", label: "Passenger transfer", icon: "fa-car-side", panel: "panel-passenger-gated" },
    { id: "group", label: "Group transfer", icon: "fa-users", panel: "panel-passenger-gated" },
    { id: "tracking", label: "Shipment tracking", icon: "fa-location-crosshairs", panel: "panel-tracking" },
    { id: "my_requests", label: "My requests", icon: "fa-list-check", panel: "panel-my-requests" },
    { id: "drivers_companies", label: "Drivers & companies", icon: "fa-id-card", panel: "panel-drivers-companies" },
    { id: "subscriptions", label: "Subscriptions & tariffs", icon: "fa-tags", panel: "panel-subscriptions" },
    { id: "support", label: "Support", icon: "fa-life-ring", panel: "panel-support" }
  ];

  var TIERS = [
    { id: "driver_light", label: "Light driver", eur: "€9.99", note: "1 vehicle · local light" },
    { id: "driver_pro", label: "Professional driver", eur: "€19.99", note: "2 vehicles · light/medium" },
    { id: "carrier_medium", label: "Medium haul", eur: "€39.99", note: "Regional medium" },
    { id: "carrier_heavy", label: "Heavy freight", eur: "€69.99", note: "Licensed heavy (gated)" },
    { id: "company_small", label: "Small company", eur: "€99.99", note: "Up to 10 vehicles" },
    { id: "company_medium", label: "Medium company", eur: "€199.99", note: "Up to 40 vehicles" },
    { id: "company_large", label: "Large company", eur: "€399.99", note: "Up to 200 vehicles" },
    { id: "enterprise", label: "Enterprise", eur: "Contract", note: "Custom fleet" }
  ];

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

  function renderTiers(host) {
    host.innerHTML = "";
    var grid = el("div", { className: "hk-tier-grid" });
    TIERS.forEach(function (tier) {
      grid.appendChild(
        el("article", { className: "hk-tier-card" }, [
          el("div", { className: "price", text: tier.eur + (tier.eur.indexOf("€") === 0 ? " / mo" : "") }),
          el("h3", { text: t(tier.label), style: "margin:6px 0;font-size:1rem" }),
          el("p", { text: t(tier.note), style: "margin:0;color:#5a6b5c;font-size:.85rem" }),
          el("span", {
            className: "hk-tier-badge",
            text: t("Design proposal only — not Owner-approved · checkout OFF")
          })
        ])
      );
    });
    host.appendChild(grid);
    host.appendChild(
      el("p", {
        className: "form-note",
        style: "margin-top:12px",
        text: t(
          "Customers do not need a subscription to search or place an initial delivery request. Paid plans stay gated until Owner price approval."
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
      host.innerHTML =
        "<strong>HAVKAR Delivery honesty</strong> · Displayable " +
        (pay.displayable && pay.displayable.total) +
        " (133+XLM) · Payable " +
        (pay.payable && pay.payable.total) +
        " · Refundable " +
        (pay.refundable && pay.refundable.total) +
        " · Settleable " +
        (pay.settleable && pay.settleable.total) +
        " · Live charges OFF · Paid subscriptions OFF · Truck routing " +
        (map.truck_routing && map.truck_routing.available ? "ON" : "DISABLED") +
        " · Live driver GPS " +
        (map.live_driver_telemetry && map.live_driver_telemetry.available ? "ON" : "DISABLED");
      var cap = document.getElementById("hkMapCapabilityNote");
      if (cap) {
        cap.textContent =
          (map.truck_routing && map.truck_routing.reason) ||
          "OSM basemap + TomTom car routing when configured. Truck height/weight routing is not claimed.";
      }
    } catch (_e) {
      host.textContent =
        "Delivery payments stay unproven (payable=0). Truck routing and live GPS stay disabled until licensed providers are armed.";
    }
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
    };
    root.HAVKAR_DELIVERY_GLOBAL.filterItems = applyJobFilters;
  }

  function init() {
    document.body.classList.add("hk-delivery-global");
    var hub = document.getElementById("hkDeliveryHub");
    if (hub) renderHub(hub);
    var tiers = document.getElementById("hkSubscriptionTiers");
    if (tiers) renderTiers(tiers);
    expandVehicleSelect();
    wireWaypoints();
    wireFilters();
    wireCompanyForm();
    enhanceRequestFields();
    loadHonestyBanner();
    showPanel("panel-request");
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
