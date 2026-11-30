import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const accommodation = window.HAVKAR_ACCOMMODATION;
const message = document.getElementById("message");
const form = document.getElementById("tools");
const propertySelect = document.getElementById("propertyId");
const emptyHostState = document.getElementById("emptyHostState");

function show(text) {
  message.textContent = text || "";
}

function showEmptyHostState(text) {
  if (emptyHostState) {
    emptyHostState.hidden = false;
  }
  if (form) {
    form.hidden = true;
  }
  show(
    text ||
      "No property file is linked to this signed-in account. Register a real stay to continue."
  );
}

function selectedProperty() {
  return propertySelect.value || "";
}

async function start() {
  const config = window.HAVKAR_SUPABASE_CONFIG;
  const authLinks = document.getElementById("authLinks");

  if (!config || !accommodation) {
    show("Property tools are not available.");
    return;
  }

  const db = createClient(config.url, config.publishableKey);
  const session = await db.auth.getSession();
  const user = session.data.session && session.data.session.user;

  if (authLinks && user) {
    authLinks.hidden = true;
  }

  if (!user) {
    show("Sign in before managing a property.");
    return;
  }

  const booking = await db.rpc("havkar_accommodation_booking_enabled");

  if (booking.error) {
    show("Property tools are not available until the database migration is applied.");
    return;
  }

  if (booking.data !== false) {
    show("Stay booking is not available.");
    return;
  }

  const operator = await db
    .from("accommodation_operators")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (operator.error || !operator.data) {
    showEmptyHostState(
      "Create a property application before using these tools. Use Register a real stay below."
    );
    return;
  }

  const properties = await db
    .from("accommodation_properties")
    .select("id,display_name,property_status")
    .eq("operator_id", operator.data.id);

  if (properties.error) {
    show(properties.error.message || "Property file lookup failed.");
    return;
  }

  if (!properties.data || !properties.data.length) {
    showEmptyHostState(
      "No property file is linked to this signed-in account. Register a real stay — this panel never shows another host’s file."
    );
    return;
  }

  if (emptyHostState) {
    emptyHostState.hidden = true;
  }

  properties.data.forEach(function(property) {
    const option = document.createElement("option");
    option.value = property.id;
    option.textContent = property.display_name + " · unpublished";
    propertySelect.appendChild(option);
  });

  form.hidden = false;
  show("Photos stay private. Draft prices are not charged. Stays are not accepted. Live payouts stay OFF. Only your own properties appear here.");

  const payoutNote = document.getElementById("ownerPayoutNote");
  const reuseNote = document.getElementById("identityReuseNote");
  const connectTechEl = document.getElementById("connectTechSignal");
  const legalUnlockEl = document.getElementById("legalUnlockSignal");
  try {
    const sessionToken =
      session.data.session && session.data.session.access_token;
    if (sessionToken) {
      const params = new URLSearchParams(window.location.search || "");
      const connectReturn = params.get("connect");
      const statusBody = { action: "hotels_owner_status" };
      if (connectReturn === "return" || connectReturn === "refresh") {
        statusBody.sync = true;
        statusBody.connect_return = connectReturn;
      }
      const statusRes = await fetch("/api/hotels", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + sessionToken
        },
        body: JSON.stringify(statusBody)
      });
      const statusJson = await statusRes.json().catch(function () {
        return null;
      });
      if (statusJson && statusJson.ok) {
        const badges = Array.isArray(statusJson.verification_badges)
          ? statusJson.verification_badges
          : [];
        const badgeTypes = badges
          .map(function (row) {
            return row && row.badge_type ? row.badge_type : "";
          })
          .filter(Boolean)
          .join(", ");
        const connect = statusJson.stripe_connect || {};
        if (payoutNote) {
          payoutNote.textContent =
            "Payouts eligible: " +
            (statusJson.payouts_eligible === true ? "yes" : "no") +
            ". Connect charges_enabled=" +
            String(connect.charges_enabled === true) +
            ", payouts_enabled=" +
            String(connect.payouts_enabled === true) +
            (connect.stripe_synced === true ? " · live-synced from Stripe" : "") +
            ". Guest hotel charges OFF.";
        }
        if (reuseNote) {
          reuseNote.textContent =
            "Identity: Auth + display badges" +
            (badgeTypes ? " (" + badgeTypes + ")" : " (none)") +
            " + Stripe Connect provider KYC only. Badges alone insufficient. Stripe Identity Sessions OFF. Publish/charges gated.";
        }
        const kycNote = document.getElementById("hostKycNote");
        const kyc = statusJson.host_kyc_readiness || {};
        if (kycNote) {
          kycNote.textContent =
            "Host KYC readiness (existing infra): technical_ready=" +
            String(kyc.technical_kyc_ready === true) +
            " · Connect completed signal=" +
            String(kyc.connect_kyc_completed_signal === true) +
            " · legal_identity_unlocked=" +
            String(kyc.legal_identity_verified_unlocked === true) +
            " · badges≠legal KYC. Use Connect button below.";
        }
        if (connectTechEl) {
          connectTechEl.textContent =
            "details_submitted=" +
            String(connect.details_submitted === true) +
            " · charges_enabled=" +
            String(connect.charges_enabled === true) +
            " · payouts_enabled=" +
            String(connect.payouts_enabled === true) +
            (connect.stripe_synced === true ? " · Stripe live refresh OK" : " · DB snapshot") +
            ". This is a technical provider signal only.";
        }
        if (legalUnlockEl) {
          legalUnlockEl.textContent =
            "legal_identity_unlocked=" +
            String(kyc.legal_identity_verified_unlocked === true) +
            " · publish/pay stay OFF until counsel + Owner written OK. Badges ≠ KYC.";
        }
        const commissionNote = document.getElementById("commissionProposalNote");
        const commission = statusJson.hotels_commission || {};
        if (commissionNote) {
          commissionNote.textContent =
            "Hotels commission (Owner-confirmed): host " +
            String(commission.host_commission_percent != null ? commission.host_commission_percent : 10) +
            "% / guest " +
            String(commission.guest_commission_percent != null ? commission.guest_commission_percent : 0) +
            "% · applied=" +
            String(statusJson.hotels_commission_applied === true) +
            " · future eligible bookings only · live charges OFF.";
        }
        const connectBtn = document.getElementById("startConnectOnboard");
        const connectNote = document.getElementById("connectOnboardNote");
        if (connectBtn && !connectBtn._havkarBound) {
          connectBtn._havkarBound = true;
          if (connect.charges_enabled === true && connect.payouts_enabled === true) {
            connectBtn.disabled = true;
            if (connectNote) {
              connectNote.textContent =
                "Connect already charges_enabled + payouts_enabled. Guest hotel charges still OFF.";
            }
          }
          connectBtn.addEventListener("click", async function () {
            if (connectNote) {
              connectNote.textContent = "Starting Stripe Connect Express…";
            }
            try {
              const onboardRes = await fetch("/api/hotels", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: "Bearer " + sessionToken
                },
                body: JSON.stringify({ action: "hotels_connect_onboard" })
              });
              const onboardJson = await onboardRes.json().catch(function () {
                return null;
              });
              if (
                onboardJson &&
                onboardJson.ok &&
                onboardJson.onboarding_url
              ) {
                window.location.href = onboardJson.onboarding_url;
                return;
              }
              if (connectNote) {
                connectNote.textContent =
                  (onboardJson && (onboardJson.error || onboardJson.code)) ||
                  "Connect onboarding failed. Guest charges stay OFF.";
              }
            } catch (_onboardErr) {
              if (connectNote) {
                connectNote.textContent =
                  "Connect onboarding request failed. Guest charges stay OFF.";
              }
            }
          });
        }
        if (connectNote && (connectReturn === "return" || connectReturn === "refresh")) {
          connectNote.textContent =
            connectReturn === "return"
              ? "Returned from Stripe Connect. Status live-refreshed from Stripe (not webhook-only) — guest hotel charges stay OFF."
              : "Connect refresh — restart onboarding if Stripe asks. Status sync requested. Guest hotel charges stay OFF.";
        }
      } else if (payoutNote) {
        payoutNote.textContent =
          "Owner status unavailable. Guest hotel charges stay OFF.";
      }
    }
  } catch (_statusErr) {
    if (payoutNote) {
      payoutNote.textContent =
        "Owner status check failed. Guest hotel charges stay OFF.";
    }
  }

  async function loadSeasons() {
    const box = document.getElementById("seasonList");
    if (!box) return;
    const result = await db
      .from("accommodation_seasonal_prices")
      .select("starts_on,ends_on,nightly_amount_cents,currency,label")
      .eq("property_id", selectedProperty())
      .order("starts_on", { ascending: true });
    if (result.error) {
      box.textContent =
        result.error.code === "42P01" || /does not exist/i.test(result.error.message || "")
          ? "Seasonal pricing table awaits migration apply."
          : result.error.message;
      return;
    }
    box.textContent = (result.data || [])
      .map(function (row) {
        return (
          (row.label || "Season") +
          ": " +
          row.starts_on +
          "→" +
          row.ends_on +
          " · " +
          row.nightly_amount_cents +
          " " +
          (row.currency || "EUR") +
          "¢ (not charged)"
        );
      })
      .join(" · ") || "No seasonal drafts yet.";
  }

  async function loadRooms() {
    const box = document.getElementById("roomList");
    if (!box) return;
    const result = await db
      .from("accommodation_rooms")
      .select("name,category,quantity,max_adults,max_children")
      .eq("property_id", selectedProperty())
      .order("created_at", { ascending: true });
    if (result.error) {
      box.textContent = result.error.message;
      return;
    }
    box.textContent = (result.data || [])
      .map(function (row) {
        return (
          row.name +
          " · " +
          row.category +
          " · qty " +
          row.quantity +
          " · " +
          row.max_adults +
          "A/" +
          row.max_children +
          "C"
        );
      })
      .join(" · ") || "No rooms yet.";
  }

  document.getElementById("saveDate").addEventListener("click", async function() {
    const state = accommodation.availabilityState(document.getElementById("stayState").value);
    const stayDate = document.getElementById("stayDate").value;

    if (!state || !stayDate) {
      show("Choose an open or blocked date.");
      return;
    }

    const saved = await db
      .from("accommodation_availability")
      .upsert({
        property_id: selectedProperty(),
        stay_date: stayDate,
        state: state
      }, { onConflict: "property_id,stay_date" });

    show(saved.error ? saved.error.message : "Date saved. No stay was booked.");
    await loadDays(db);
  });

  document.getElementById("savePrice").addEventListener("click", async function() {
    const raw = document.getElementById("nightly").value.trim();
    const amount = raw === "" ? null : Number(raw);

    if (raw !== "" && (!Number.isInteger(amount) || amount < 0 || amount > 100000000)) {
      show("Enter the nightly draft in whole cents, or leave it empty.");
      return;
    }

    const saved = await db
      .from("accommodation_price_drafts")
      .upsert({
        property_id: selectedProperty(),
        nightly_amount_cents: amount,
        charge_status: "not_charged"
      }, { onConflict: "property_id" });

    show(saved.error ? saved.error.message : "Draft price saved. It was not charged.");
  });

  document.getElementById("savePhoto").addEventListener("click", async function() {
    const file = document.getElementById("photo").files && document.getElementById("photo").files[0];
    const path = file
      ? accommodation.ownerPhotoPath(user.id, selectedProperty(), file.name)
      : "";

    if (!file || !path) {
      show("Choose a JPEG, PNG, or WebP photo without an identity-document name.");
      return;
    }

    const uploaded = await db.storage.from("accommodation-owner").upload(path, file, {
      upsert: false,
      contentType: file.type
    });

    if (uploaded.error) {
      show(uploaded.error.message);
      return;
    }

    const recorded = await db.from("accommodation_owner_photos").insert({
      property_id: selectedProperty(),
      storage_path: path
    });

    show(recorded.error ? recorded.error.message : "Private photo stored. It is not published.");
  });

  const saveSeasonBtn = document.getElementById("saveSeason");
  if (saveSeasonBtn) {
    saveSeasonBtn.addEventListener("click", async function () {
      const starts = document.getElementById("seasonStart").value;
      const ends = document.getElementById("seasonEnd").value;
      const raw = document.getElementById("seasonNightly").value.trim();
      const amount = Number(raw);
      const label = document.getElementById("seasonLabel").value.trim();
      if (!starts || !ends || !Number.isInteger(amount) || amount < 0) {
        show("Enter a valid seasonal date range and whole-cent nightly draft.");
        return;
      }
      const saved = await db.from("accommodation_seasonal_prices").insert({
        property_id: selectedProperty(),
        starts_on: starts,
        ends_on: ends,
        nightly_amount_cents: amount,
        currency: "EUR",
        label: label || null,
        charge_status: "not_charged"
      });
      show(
        saved.error
          ? saved.error.message
          : "Seasonal draft saved. Not charged. Guest booking remains gated."
      );
      await loadSeasons();
    });
  }

  const saveRoomBtn = document.getElementById("saveRoom");
  if (saveRoomBtn) {
    saveRoomBtn.addEventListener("click", async function () {
      const name = document.getElementById("roomName").value.trim();
      const category = document.getElementById("roomCategory").value;
      const quantity = Number(document.getElementById("roomQty").value || 1);
      const maxAdults = Number(document.getElementById("roomAdults").value || 2);
      const maxChildren = Number(document.getElementById("roomChildren").value || 0);
      if (name.length < 2) {
        show("Enter a room name.");
        return;
      }
      const saved = await db.from("accommodation_rooms").insert({
        property_id: selectedProperty(),
        name: name,
        category: category,
        quantity: quantity,
        max_adults: maxAdults,
        max_children: maxChildren
      });
      show(saved.error ? saved.error.message : "Room saved. Inventory is draft-only until live booking is armed.");
      await loadRooms();
    });
  }

  const exportIcalBtn = document.getElementById("exportIcal");
  if (exportIcalBtn) {
    exportIcalBtn.addEventListener("click", async function () {
      const propertyId = selectedProperty();
      if (!propertyId || !accommodation.buildAvailabilityIcal) {
        show("Choose a property before exporting.");
        return;
      }
      const option = propertySelect.options[propertySelect.selectedIndex];
      const propertyName = option
        ? String(option.textContent || "").split(" · ")[0]
        : "HAVKAR property";
      const result = await db
        .from("accommodation_availability")
        .select("stay_date,state")
        .eq("property_id", propertyId)
        .order("stay_date", { ascending: true });
      if (result.error) {
        show(result.error.message);
        return;
      }
      const ical = accommodation.buildAvailabilityIcal({
        propertyId: propertyId,
        propertyName: propertyName,
        days: result.data || []
      });
      const blob = new Blob([ical], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download =
        "havkar-availability-" + propertyId.slice(0, 8) + ".ics";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      const blocked = (result.data || []).filter(function (row) {
        return row.state === "blocked";
      }).length;
      show(
        "Free iCal export ready (" +
          blocked +
          " blocked day(s)). Import only — not a live booking sync."
      );
    });
  }

  propertySelect.addEventListener("change", function() {
    loadDays(db);
    loadSeasons();
    loadRooms();
  });
  await loadDays(db);
  await loadSeasons();
  await loadRooms();
}

async function loadDays(db) {
  const days = document.getElementById("days");
  const result = await db
    .from("accommodation_availability")
    .select("stay_date,state")
    .eq("property_id", selectedProperty())
    .order("stay_date", { ascending: true });

  if (result.error) {
    days.textContent = result.error.message;
    return;
  }

  days.textContent = (result.data || []).map(function(day) {
    return day.stay_date + " " + day.state;
  }).join(", ");
}

start();
