import { customerFields } from "./request-fields";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import sharp from "sharp";
import { VEHICLES } from "../src/lib/catalogue";
import type { FleetInput } from "../src/lib/fleet-fields";
import { defaultTrip } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { addBlock } from "../src/lib/server/blocks";
import { tripRange } from "../src/lib/server/availability";
import { addRequest, listRequests } from "../src/lib/server/requests";
import { getCar, listFleet, saveCar } from "../src/lib/server/fleet";
import { fleetPhoto } from "../src/lib/server/fleet-photos";

const draft: FleetInput & { createKey: string } = {
  createKey: randomUUID(),
  id: "", revision: 0, brand: "Test", model: "Hatchback", year: 2023, category: "mini",
  seats: 5, doors: 5, luggage: 2, fuelType: "petrol", transmission: "automatic",
  airConditioning: true, unlimitedMileage: true, mileage: "unlimited", dailyPrice: 100,
  weeklyPrice: 600, monthlyPrice: 1950, deposit: 200, status: "available",
  description: "", features: ["Bluetooth"], images: [], pickupLocations: ["5", "9"],
};

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  return initialize(db);
}

test("seed cars remain editable, and concurrent edits and repeated initialization preserve the winning rates", async t => {
  const db = await fixture(t);
  const initial = await listFleet(db);
  assert.equal(initial.length, VEHICLES.length);
  const changes = [144, 162].map(dailyPrice => saveCar(db, { ...draft, id: "v3", dailyPrice }, []));
  const results = await Promise.allSettled(changes);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  await initialize(db);
  const car = await getCar(db, "v3");
  assert.ok(car && [144,162].includes(car.dailyPrice));
  assert.equal(car.revision, 1);
  assert.equal((await listFleet(db)).length, initial.length);
});

test("staff changes affect new quotes and blocks, not earlier requests; hidden cars cannot be requested", async t => {
  const db = await fixture(t);
  const id = await saveCar(db, draft, []);
  await assert.rejects(saveCar(db, draft, []), /already been saved/);
  assert.equal((await listFleet(db)).length, VEHICLES.length + 1);
  const request = { vehicleId: id, revision: 1, trip: defaultTrip(), requestId: randomUUID(),
    name: "Sample driver", phone: "0000000000", ...customerFields };
  const receipt = await addRequest(db, request);
  const update = { ...draft, id, revision: 1, dailyPrice: 140 };
  await saveCar(db, update, []);
  assert.deepEqual(await addRequest(db, request), receipt);
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID() }), /This listing changed/);
  await addRequest(db, { ...request, requestId: randomUUID(), revision: 2 });
  const { items } = await listRequests("all", 1, db);
  assert.deepEqual(items.map(i => i.quote.total).sort(), [300, 420]);
  const [starts, ends] = tripRange(request.trip);
  assert.equal(await addBlock(db, { vehicleId: id, starts, ends, reason: "Service" }), "blocked");
  await saveCar(db, { ...update, revision: 2, status: "inactive" }, []);
  assert.equal((await listFleet(db, true)).some(x => x.id === id), false);
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID(), revision: 3 }), { status: 400 });
});

test("bad rates, locations, upload types and image paths are rejected without writing a car", async t => {
  const db = await fixture(t);
  for (const change of [{ dailyPrice: -1 }, { weeklyPrice: 0 }, { deposit: 0.25 }, { images: ["https://example.test/a.jpg"] },
    { images: ["upload:0"] }, { images: ["/fleet/toyota-vios.jpg"] }, { pickupLocations: ["x"] }, { images: ["file:///tmp/test"] }]) {
    await assert.rejects(saveCar(db, { ...draft, ...change }, []), { status: 400 });
  }
  await assert.rejects(saveCar(db, { ...draft, images: ["upload:0"] }, [
    new File(["<svg/>"], "fake.jpg", { type: "image/jpeg" }),
  ]), { status: 400 });
  assert.equal((await listFleet(db)).length, VEHICLES.length);
});

test("only the owning car can keep a photo, hiding restricts access, and removal clears its bytes", async t => {
  const db = await fixture(t);
  const jpg = await sharp({ create: { width: 60, height: 30, channels: 3, background: "white" } }).jpeg().toBuffer();
  const file = new File([new Uint8Array(jpg)], "car.jpg", { type: "image/jpeg" });
  const id = await saveCar(db, { ...draft, images: ["upload:0"] }, [file]);
  const car = (await getCar(db, id))!;
  const key = car.images[0].split("/").pop()!;
  const image = await fleetPhoto(db, key, false);
  assert.ok(image);
  assert.equal((await sharp(image).metadata()).format, "webp");
  await assert.rejects(saveCar(db, { ...draft, images: car.images }, []), { status: 400 });
  await saveCar(db, { ...draft, images: car.images, id, revision: 1, status: "inactive" }, []);
  assert.equal(await fleetPhoto(db, key, false), null);
  assert.ok(await fleetPhoto(db, key, true));
  await saveCar(db, { ...draft, id, revision: 2 }, []);
  assert.equal(await fleetPhoto(db, key, true), null);
});
