import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCATIONS, VEHICLES } from "../src/lib/catalogue";
import {
  SANDAKAN_AIRPORT, airportLocation, airportDistanceKm, formatDistance, feeForPoint,
  googleMapsUrl, parseCoordinates, locationPoint,
} from "../src/lib/airport-pickup";
import { defaultTrip, estimate, tripQuery, validateTrip } from "../src/lib/rental";

const places = LOCATIONS.map(place => airportLocation(place, 25));
const trip = defaultTrip();
const north = (km: number) => ({
  ...SANDAKAN_AIRPORT, lat: SANDAKAN_AIRPORT.lat + km * 180 / (Math.PI * 6371.0088), label: "Hotel lobby",
});

test("the free circle includes exactly 5 km and prices the unrounded distance", () => {
  assert.equal(airportDistanceKm(SANDAKAN_AIRPORT), 0);
  assert.equal(feeForPoint(north(4.9999), 25), 0);
  assert.equal(feeForPoint(north(5), 25), 0);
  assert.equal(feeForPoint(north(5.0001), 25), 25);
  assert.match(formatDistance(north(5.0001)), />5 km/);
  assert.equal(feeForPoint(north(7)), undefined);
});

test("a map stop uses the airport hours and rate, not the listed fees or a per-day charge", () => {
  const both = { ...trip, pickupPin: north(7), returnPin: north(7) };
  const quote = estimate(VEHICLES[0], both, [], places);
  assert.equal(quote.pickupFee, 25);
  assert.equal(quote.returnFee, 25);
  assert.equal(quote.total, quote.rental + 50);
  assert.equal(estimate(VEHICLES[0], { ...both, returnPin: north(3) }, [], places).total, quote.rental + 25);
  assert.equal(validateTrip(both, new Date(), false, places), null);
  assert.match(validateTrip(both)!, /5 km/);
  assert.ok(validateTrip({ ...both, pickup: "9" }, new Date(), false, places));
  assert.ok(validateTrip({ ...trip, returnPin: { ...north(1), lat: NaN } }, new Date(), false, places));
  assert.equal(tripQuery(both), tripQuery(trip));
  assert.equal(new URL(googleMapsUrl(both.pickupPin)).searchParams.get("api"), "1");
});

test("listed rates are replaced once only for known coordinates when enabled", () => {
  const old = { ...LOCATIONS[1], pickupFee: 12, returnFee: 7 };
  assert.equal(airportLocation(old).returnFee, 7);
  assert.equal(airportLocation(old, 25).returnFee, 25);
  const moved = { ...old, name: "Different address" };
  assert.equal(locationPoint(moved), undefined);
  assert.equal(airportLocation(moved, 25).pickupFee, 12);
  assert.equal(airportLocation({ ...moved, coordinates: north(1) }, 25).pickupFee, 0);
});

test("paste a Google Maps coordinate pair, rejecting invalid or unrelated text", () => {
  assert.deepEqual(parseCoordinates("5.84, 118.115"), { lat: 5.84, lng: 118.115 });
  for (const invalid of ["", "0,0", "5.89,", "https://maps.app.goo.gl/example", "118, 5.82", "5.91, 118.19, 45"]) {
    assert.equal(parseCoordinates(invalid), undefined);
  }
});
