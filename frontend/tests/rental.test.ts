import assert from "node:assert/strict";
import { test } from "node:test";
import { ADD_ONS, LOCATIONS, VEHICLES } from "../src/lib/catalogue";
import {
  defaultTrip, estimate, extendReturnDate, malaysiaToday, readTrip, rentalDays, movePickup, withDuration,
  supportsTrip, tripQuery, validateTrip, type Trip,
} from "../src/lib/rental";

const now = new Date("2027-12-31T16:00:00Z"); // Midnight in Sabah
const trip: Trip = {
  pickup: "5", return: "5",
  pickupDate: "2028-01-02", pickupTime: "10:00",
  returnDate: "2028-01-05", returnTime: "10:00",
};
const car = { ...VEHICLES[0], dailyPrice: 120, weeklyPrice: 700, monthlyPrice: 2400, deposit: 300 };

test("moving a trip never compounds partial days or erases a valid drop-off", () => {
  const later = { ...trip, returnTime: "10:30" };
  assert.equal(movePickup(later, "2028-01-03").returnDate, later.returnDate);
  const moved = movePickup(movePickup(later, "2028-01-10"), "2028-01-20");
  assert.equal(moved.returnDate, "2028-01-23");
  assert.equal(rentalDays(moved), 4);
  assert.equal(movePickup(trip, trip.returnDate).returnDate, "2028-01-08");
  assert.equal(movePickup({ ...later, returnDate: trip.pickupDate }, "2028-02-01").returnDate, "2028-02-01");
});

test("the advertised weekly and monthly rates match booking estimates and keep pickup time", () => {
  for (const vehicle of VEHICLES) {
    for (const [days, rate] of [[7, vehicle.weeklyPrice], [30, vehicle.monthlyPrice]]) {
      const range = withDuration({ ...trip, pickupTime: "11:30" }, days);
      assert.equal(range.returnTime, "11:30");
      assert.equal(rentalDays(range), days);
      assert.equal(estimate(vehicle, range).rental, rate);
    }
  }
  assert.equal(withDuration({ ...trip, pickupDate: "" }, 7).returnDate, "");
});

test("Sabah defaults roll over at midnight local time, including New Year", () => {
  assert.equal(malaysiaToday(new Date(now.valueOf() - 1)), "2027-12-31");
  assert.equal(malaysiaToday(now), "2028-01-01");
  assert.deepEqual(defaultTrip(now), trip);
  assert.deepEqual(readTrip(new URLSearchParams(), now), trip);
  assert.equal(validateTrip(trip, now), null);
});

test("trip links include just the itinerary and preserve different drop-offs", () => {
  const oneWay = { ...trip, return: "9", returnTime: "16:30" };
  const query = tripQuery({ ...oneWay, ...{ total: 1, phone: "private" } });
  assert.ok(!query.startsWith("?"));
  assert.doesNotMatch(query, /total|phone/);
  assert.deepEqual(readTrip(new URLSearchParams(query), now), oneWay);
  assert.equal(validateTrip(oneWay, now), null);
});

test("active names resolve to IDs, retired names are rejected and missing return fields follow pickup", () => {
  const params = new URLSearchParams({ pickup: LOCATIONS.find(l => l.id === "9")!.name, pickupDate: "2028-02-27" });
  assert.deepEqual(readTrip(params, now), {
    ...trip, pickup: "9", return: "9", pickupDate: "2028-02-27", returnDate: "2028-03-01",
  });
  params.set("pickup", "Sandakan Airport (SDK)");
  assert.equal(readTrip(params, now).pickup, "5");
  params.set("pickup", "Kota Kinabalu International Airport");
  assert.ok(validateTrip(readTrip(params, now), now));
});

test("explicitly bad or empty fields stay invalid rather than switching to defaults", () => {
  for (const query of ["pickup=", "return=999", "pickupDate=abc", "pickupTime=", "returnDate=2029-02-29", "returnTime=24:00"]) {
    assert.ok(validateTrip(readTrip(new URLSearchParams(query), now), now), query);
  }
  for (const pickupDate of ["2028-02-30", "2028-1-02", "2028-13-10", "2028-01-01T13:00:00Z"]) {
    assert.ok(validateTrip({ ...trip, pickupDate, returnDate: "2029-01-01" }, now));
  }
  for (const pickupTime of ["9:30", "10:60", "10:00:00"]) {
    assert.ok(validateTrip({ ...trip, pickupTime }, now));
  }
});

test("same-day pickup must be in the future and drop-off must follow pickup", () => {
  const localMorning = new Date("2028-01-02T01:59:00Z");
  const sameDay = { ...trip, returnDate: trip.pickupDate, returnTime: "10:01" };
  assert.equal(validateTrip(sameDay, localMorning), null);
  assert.ok(validateTrip(sameDay, new Date("2028-01-02T02:01:00Z")));
  assert.ok(validateTrip({ ...trip, pickupDate: "2027-12-31" }, now));
  assert.ok(validateTrip({ ...sameDay, returnTime: "10:00" }, now));
  assert.ok(validateTrip({ ...sameDay, returnTime: "09:30" }, now));
  assert.ok(validateTrip({ ...sameDay, returnDate: "2028-01-01" }, now));
});

test("both pickup and drop-off must be within their respective operating hours", () => {
  const oneWay = { ...trip, pickupTime: "06:00", return: "10", returnTime: "18:00" };
  assert.equal(validateTrip(oneWay, now), null);
  assert.match(validateTrip({ ...oneWay, pickupTime: "05:59" }, now)!, /airport/i);
  assert.match(validateTrip({ ...oneWay, returnTime: "18:01" }, now)!, /Bandar Indah/i);
  assert.ok(validateTrip({ ...trip, returnTime: "23:01" }, now));
  assert.equal(validateTrip({ ...trip, returnTime: "23:00" }, now), null);
});

test("an available vehicle must serve both ends of the itinerary", () => {
  const airportOnly = { ...car, pickupLocations: ["5"] };
  assert.ok(supportsTrip(airportOnly, trip));
  assert.ok(!supportsTrip(airportOnly, { ...trip, pickup: "9" }));
  assert.ok(!supportsTrip(airportOnly, { ...trip, return: "9" }));
  assert.ok(!supportsTrip({ ...car, status: "maintenance" }, trip));
});

test("each started 24-hour period counts, even on the same day", () => {
  assert.equal(rentalDays({ ...trip, returnDate: trip.pickupDate, returnTime: "10:01" }), 1);
  assert.equal(rentalDays({ ...trip, returnDate: "2028-01-03" }), 1);
  assert.equal(rentalDays({ ...trip, returnDate: "2028-01-03", returnTime: "10:01" }), 2);
  assert.equal(rentalDays({ ...trip, returnDate: trip.pickupDate }), 0);
  assert.equal(rentalDays({ ...trip, pickupDate: "" }), 0);
});

test("one-way fees apply once at the selected endpoints and add to the daily destination charge", () => {
  const locations = LOCATIONS.map(loc => ({
    ...loc, pickupFee: loc.id === "5" ? 15 : 50, returnFee: loc.id === "9" ? 20 : 60,
  }));
  const oneWay = { ...trip, return: "9" };
  const quote = estimate(car, oneWay, [], locations, true);
  assert.equal(quote.pickupFee, 15);
  assert.equal(quote.returnFee, 20);
  assert.equal(quote.outsideFee, 150);
  assert.equal(quote.total, 360 + 15 + 20 + 150);
  assert.equal(estimate(car, oneWay, [], locations).total, 360 + 15 + 20);
  assert.equal(estimate(car, trip, [], locations).total, 360 + 15 + 60);
});

test("a single estimate separates the deposit and applies each selected add-on once per day", () => {
  const [first, second] = ADD_ONS;
  const extras = (first.pricePerDay + second.pricePerDay) * 3;
  assert.deepEqual(estimate(car, trip, [first.id, second.id, second.id, "unknown"]), {
    days: 3, rental: 360, extras, total: 360 + extras, deposit: 300,
  });
});

test("use complete weeks, 30-day months and daily remainders at the best combined rate", () => {
  assert.equal(estimate(car, { ...trip, returnDate: "2028-01-09" }).rental, 700);
  assert.equal(estimate(car, { ...trip, returnDate: "2028-01-10" }).rental, 820);
  assert.equal(estimate(car, { ...trip, returnDate: "2028-02-01" }).rental, 2400);
  assert.equal(estimate(car, { ...trip, returnDate: "2028-02-09" }).rental, 3220);
  const weeklyDeal = { ...car, weeklyPrice: 500, monthlyPrice: 2200 };
  assert.equal(estimate(weeklyDeal, { ...trip, returnDate: "2028-02-06" }).rental, 2500);
});

test("a pickup location link defaults both stops to open hours without silently changing explicit times", () => {
  const stops = [{ ...LOCATIONS[0], operatingHours: "6:00 AM - 11:00 PM" },
    { ...LOCATIONS[1], id: "late", operatingHours: "12:00 PM - 6:00 PM" }];
  const atNoon = readTrip(new URLSearchParams("pickup=late"), now, stops);
  assert.equal(atNoon.pickupTime, "12:00");
  assert.equal(atNoon.returnTime, "12:00");
  assert.equal(validateTrip(atNoon, now, false, stops), null);
  const mixed = readTrip(new URLSearchParams("return=late"), now, stops);
  assert.equal(mixed.pickupTime, "10:00");
  assert.equal(mixed.returnTime, "12:00");
  const explicit = readTrip(new URLSearchParams("pickup=late&pickupTime=09:00"), now, stops);
  assert.equal(explicit.pickupTime, "09:00");
  assert.ok(validateTrip(explicit, now, false, stops));
});

test("an overdue extension counts from the entered return date, even across year and leap day boundaries", () => {
  assert.equal(extendReturnDate("2027-12-31", 1), "2028-01-01");
  assert.equal(extendReturnDate("2028-02-27", 3), "2028-03-01");
  assert.equal(extendReturnDate("", 1), "");
  assert.equal(extendReturnDate("9999-12-31", 1), "");
});
