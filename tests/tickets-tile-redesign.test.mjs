import assert from "node:assert/strict";
import fs from "node:fs";

const tickets = fs.readFileSync("tickets.html", "utf8");
const home = fs.readFileSync("havkar-tickets-home.js", "utf8");
const flights = fs.readFileSync("api/flights.js", "utf8");
const pois = fs.readFileSync("lib/map-nearby-pois.mjs", "utf8");
const delivery = fs.readFileSync("delivery.html", "utf8");

const typesIdx = tickets.indexOf('id="ticketsPrimaryModes"');
const formIdx = tickets.indexOf('id="ticketsSearchHome"');
const mapIdx = tickets.indexOf('id="travelMapPanel"');
const accountIdx = tickets.indexOf('id="ticketsAccountHome"');
assert.ok(typesIdx > 0 && formIdx > typesIdx && mapIdx > formIdx && accountIdx > mapIdx);
const currencyIdx = tickets.indexOf('aria-label="Travel display currency"');
assert.ok(currencyIdx > accountIdx);

assert.match(tickets, /data-ticket-type="flight"/);
assert.match(tickets, /data-ticket-type="train"/);
assert.match(tickets, /data-ticket-type="bus"/);
assert.match(tickets, /data-ticket-type="ferry"/);
assert.match(tickets, />Plane</);
assert.match(tickets, />Train</);
assert.match(tickets, />Bus</);
assert.match(tickets, />Ship</);
assert.doesNotMatch(tickets, /data-ticket-type="taxi"/);
assert.doesNotMatch(tickets, /data-ticket-type="transfer"/);
assert.doesNotMatch(tickets, /id="taxi-transfer"/);
assert.doesNotMatch(tickets, /welcomepickups/);
assert.doesNotMatch(tickets, /Welcome Pickups/);

assert.match(tickets, /id="ticketsOriginCountry"/);
assert.match(tickets, /id="ticketsDestCity"/);
assert.match(tickets, /id="ticketsTripRound"/);
assert.match(tickets, /id="ticketsChildren"/);
assert.match(tickets, /id="ticketsInfants"/);
assert.match(tickets, /id="ticketsAgeFields"/);
assert.match(tickets, /id="ticketsFilterPrice"/);
assert.match(tickets, /id="ticketsFilterDepart"/);
assert.match(tickets, /id="ticketsFilterDuration"/);
assert.match(tickets, /id="ticketsFilterStops"/);
assert.match(tickets, /My tickets/);
assert.match(tickets, /Refund request/);
assert.match(tickets, /Buying guide/);
assert.match(tickets, /havkar-tickets-home\.js/);
assert.match(tickets, /travelMapPanel/);
assert.match(tickets, /Travel tickets cover plane, train, bus and ship, plus the live map\./);
assert.match(tickets, /Taxi and passenger transfer belong to Delivery\./);
assert.match(tickets, /133 currencies \+ XLM/);

assert.match(home, /suggest_places/);
assert.match(home, /never invents fares|does not invent/);
assert.match(home, /Welcome Pickups is not an active Tickets supplier/);
assert.match(home, /setStatusLines/);
assert.match(home, /does not invent passenger ages/);
assert.match(home, /flightGoogleBtn/);
assert.match(tickets, /No invented rail, bus, or sea route/);
assert.match(tickets, /__havkarTicketsFlightLine/);
assert.doesNotMatch(tickets, /mode === 'ferry' \? 'driving'/);
assert.doesNotMatch(home, /return 8/);
assert.doesNotMatch(home, /duffel\.blocker/);
assert.match(flights, /places\/suggestions/);
assert.match(pois, /TICKETS_PLACE_CATEGORIES/);
assert.match(pois, /id: "airport"/);
assert.match(delivery, /panel-taxi-airport/);

console.log("TICKETS_TILE_REDESIGN_TEST_OK");
