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
        "<strong>HAVKAR Delivery honesty</strong> · Displayable " +
        (pay.displayable && pay.displayable.total) +
        " (133+XLM) · Payable " +
        (pay.payable && pay.payable.total) +
        " · Refundable " +
        (pay.refundable && pay.refundable.total) +
        " · Settleable " +
        (pay.settleable && pay.settleable.total) +
        " · Mission live charges OFF · Subscriptions " +
        (subArmed ? "armed (Checkout consent)" : "OFF (Owner FINAL prices registered)") +
        " · Truck routing " +
        (map.truck_routing && map.truck_routing.available ? "ON (TomTom)" : "DISABLED") +
        " · Live driver GPS " +
        (map.live_driver_telemetry && map.live_driver_telemetry.available
          ? "consent-based device GPS"
          : "DISABLED");
      var cap = document.getElementById("hkMapCapabilityNote");
      if (cap) {
        cap.textContent =
          (map.truck_routing && map.truck_routing.reason) ||
          "OSM basemap + TomTom car/truck routing when configured.";
      }
      var trackNote = document.getElementById("hkTrackingStatusNote");
      if (trackNote) {
        trackNote.textContent =
          (map.live_driver_telemetry && map.live_driver_telemetry.reason) ||
          trackNote.textContent;
      }
    } catch (_e) {
      host.textContent =
        "Delivery mission payments stay unproven (payable=0). Owner FINAL subscription prices are registered; Checkout stays OFF until armed.";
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
    wireTrackingConsent();
    wireProofUpload();
    enhanceRequestFields();
    loadHonestyBanner();
    loadBillingSnapshot();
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
