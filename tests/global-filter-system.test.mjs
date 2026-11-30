import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  filterEvents,
  buildActiveChips,
  haversineKm,
  isFreePrice,
  clearFilterState,
  multiSelectMatch
} = require("../lib/havkar-global-filters.cjs");

const eventsHtml = fs.readFileSync("events.html", "utf8");
const buySellHtml = fs.readFileSync("buy-sell.html", "utf8");
const jobsHtml = fs.readFileSync("jobs.html", "utf8");
const servicesHtml = fs.readFileSync("services.html", "utf8");
const accommodationHtml = fs.readFileSync("accommodation.html", "utf8");
const adsHtml = fs.readFileSync("ads.html", "utf8");
const indexHtml = fs.readFileSync("index.html", "utf8");
const filterJs = fs.readFileSync("havkar-global-filters.js", "utf8");
const filterCss = fs.readFileSync("havkar-global-filters.css", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261130123000_events_country_city_filter.sql",
  "utf8"
);

test("Home tile count untouched", () => {
  const tiles = indexHtml.match(/class="menu-item"/g) || [];
  assert.ok(tiles.length >= 12, "home keeps 12+ tiles");
});

test("Shared filter assets ship light/white green UI + FA helpers", () => {
  assert.match(filterCss, /--hk-filter-green:\s*#1b5e20/);
  assert.match(filterCss, /\.hk-filter-chip/);
  assert.match(filterCss, /\.hk-filter-clear-all/);
  assert.match(filterCss, /html\[dir="rtl"\]/);
  assert.match(filterJs, /HAVKAR_GLOBAL_FILTERS/);
  assert.match(filterJs, /buildActiveChips/);
  assert.match(filterJs, /filterEvents/);
  assert.match(filterJs, /tFa/);
  assert.match(filterJs, /Clear all/);
  assert.match(filterJs, /فیلتر/);
});

test("Events filter modal exposes Owner-mandated dimensions", () => {
  assert.match(eventsHtml, /havkar-global-filters\.css/);
  assert.match(eventsHtml, /havkar-global-filters\.js/);
  assert.match(eventsHtml, /id="filterCountry"/);
  assert.match(eventsHtml, /id="filterCity"/);
  assert.match(eventsHtml, /id="filterDistance"/);
  assert.match(eventsHtml, /id="filterDateFrom"/);
  assert.match(eventsHtml, /id="filterDateTo"/);
  assert.match(eventsHtml, /id="filterCategoryMulti"/);
  assert.match(eventsHtml, /id="filterPriceMin"/);
  assert.match(eventsHtml, /id="filterPriceMax"/);
  assert.match(eventsHtml, /id="filterCurrency"/);
  assert.match(eventsHtml, /id="filterFormat"/);
  assert.match(eventsHtml, /id="filterCapacityMin"/);
  assert.match(eventsHtml, /id="filterSort"/);
  assert.match(eventsHtml, /id="eventsActiveFilterChips"/);
  assert.match(eventsHtml, /hk-filter-modal/);
  assert.match(eventsHtml, /selectedFilterCategories/);
  assert.match(eventsHtml, /HAVKAR_GLOBAL_FILTERS\.filterEvents|GF\.filterEvents/);
  assert.match(eventsHtml, /country_code/);
  assert.match(eventsHtml, /isPersian/);
  assert.match(eventsHtml, /فیلتر رویدادها/);
  // Preserve legacy free/paid + category controls
  assert.match(eventsHtml, /id="filterPrice"/);
  assert.match(eventsHtml, /id="filterCategory"/);
  assert.match(eventsHtml, /filterCategory[\s\S]*concert[\s\S]*festival/);
});

test("Events country/city migration is additive", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS country_code/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS city/);
  assert.match(migration, /events_country_code_iso2/);
});

test("filterEvents matches real fields — country/city/date/category/price/format/capacity", () => {
  const sample = [
    {
      id: 1,
      title: "Rome Concert",
      category: "concert",
      location: "Rome, Italy",
      country_code: "IT",
      city: "Rome",
      date: "2026-12-10",
      time: "20:00",
      price: "25",
      is_online: false,
      attendees: 200,
      venue_lat: 41.9,
      venue_lng: 12.5,
      interested: 3
    },
    {
      id: 2,
      title: "Online Meetup",
      category: "online",
      location: "Online",
      country_code: "",
      city: "",
      date: "2026-12-11",
      time: "18:00",
      price: "0",
      is_online: true,
      attendees: 50,
      venue_lat: null,
      venue_lng: null,
      interested: 10
    },
    {
      id: 3,
      title: "Milan Food",
      category: "food",
      location: "Milan, Italy",
      country_code: "IT",
      city: "Milan",
      date: "2026-12-20",
      time: "12:00",
      price: "40",
      is_online: false,
      attendees: 80,
      venue_lat: 45.46,
      venue_lng: 9.19,
      interested: 1
    }
  ];

  assert.equal(isFreePrice("0"), true);
  assert.equal(isFreePrice("25"), false);
  assert.equal(multiSelectMatch("concert", ["concert", "food"]), true);
  assert.equal(multiSelectMatch("sports", ["concert", "food"]), false);

  const freeOnline = filterEvents(sample, {
    freePaid: "free",
    format: "online"
  });
  assert.equal(freeOnline.length, 1);
  assert.equal(freeOnline[0].id, 2);

  const italyConcert = filterEvents(sample, {
    country: "IT",
    categories: ["concert"]
  });
  assert.equal(italyConcert.length, 1);
  assert.equal(italyConcert[0].id, 1);

  const cityMilan = filterEvents(sample, { city: "Milan" });
  assert.equal(cityMilan.length, 1);
  assert.equal(cityMilan[0].id, 3);

  const dated = filterEvents(sample, {
    dateFrom: "2026-12-11",
    dateTo: "2026-12-20"
  });
  assert.equal(dated.length, 2);

  const priced = filterEvents(sample, {
    freePaid: "paid",
    priceMin: 30,
    currency: "EUR"
  });
  assert.equal(priced.length, 1);
  assert.equal(priced[0].id, 3);

  const capacity = filterEvents(sample, { capacityMin: 100 });
  assert.equal(capacity.length, 1);
  assert.equal(capacity[0].id, 1);

  const nearRome = filterEvents(
    sample,
    { distanceKm: 50, sort: "distance" },
    { userLat: 41.9, userLng: 12.48 }
  );
  assert.ok(nearRome.length >= 1);
  assert.equal(nearRome[0].id, 1);

  const km = haversineKm(41.9, 12.5, 41.9, 12.48);
  assert.ok(km != null && km < 5);

  const chips = buildActiveChips({
    country: "IT",
    city: "Rome",
    categories: ["concert", "food"],
    freePaid: "paid",
    format: "in_person",
    sort: "popular"
  });
  assert.ok(chips.length >= 5);
  assert.ok(chips.some((c) => c.group === "category" && c.value === "concert"));
  assert.ok(chips.some((c) => c.group === "category" && c.value === "food"));

  const cleared = clearFilterState({ defaultSort: "soonest" });
  assert.equal(cleared.country, "");
  assert.deepEqual(cleared.categories, []);
  assert.equal(cleared.freePaid, "all");
});

test("Buy & Sell / Jobs / Services keep working filters and gain chips + clear-all", () => {
  assert.match(buySellHtml, /clearListingFilters/);
  assert.match(buySellHtml, /buysellActiveFilterChips/);
  assert.match(buySellHtml, /havkar-global-filters/);
  assert.match(buySellHtml, /countryFilter/);
  assert.match(buySellHtml, /currencyFilter/);

  assert.match(jobsHtml, /clearJobsFilters/);
  assert.match(jobsHtml, /jobsActiveFilterChips/);
  assert.match(jobsHtml, /filterCountry/);
  assert.match(jobsHtml, /havkar-global-filters/);

  assert.match(servicesHtml, /clearServicesFilters/);
  assert.match(servicesHtml, /servicesActiveFilterChips/);
  assert.match(servicesHtml, /distanceFilter/);
  assert.match(servicesHtml, /havkar-global-filters/);
});

test("FINAL VERIFIED tiles only get real filter UX defects fixed (chips/clear-all)", () => {
  assert.match(accommodationHtml, /clearAccommodationFilters/);
  assert.match(accommodationHtml, /accommodationActiveFilterChips/);
  assert.match(accommodationHtml, /amenity-chips/);
  assert.match(accommodationHtml, /havkar-global-filters/);

  assert.match(adsHtml, /clearAdsFilters/);
  assert.match(adsHtml, /adsActiveFilterChips/);
  assert.match(adsHtml, /havkar-global-filters/);
  // Ads category filters preserved
  assert.match(adsHtml, /data-category="restaurant"/);
});

test("Finance/payment paths not rewritten by filter work", () => {
  assert.doesNotMatch(eventsHtml, /havkar_ticket_commission_percent\s*=\s*[^5]/);
  assert.match(eventsHtml, /organizer 5%/i);
  const finance = fs.readFileSync("finance.html", "utf8");
  assert.ok(finance.length > 100);
});
