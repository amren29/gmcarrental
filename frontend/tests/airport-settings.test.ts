import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { AIRPORT_ID } from "../src/lib/airport-pickup";
import { DEFAULT_SETTINGS } from "../src/lib/site-settings";
import { initialize } from "../src/lib/server/database";
import { activeSettings, getSettings, saveSettings, SettingsError } from "../src/lib/server/locations";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

function rate(airportPickupFee: string, revision = 0) {
  return form({ kind: "airport", revision: String(revision), airportPickupFee });
}

function hotel(coordinates: string, revision = 0, id = "") {
  return form({
    kind: "location", id, revision: String(revision), name: "Test hotel", type: "hotel",
    address: "Hotel entrance", city: "Sandakan", open: "00:00", close: "00:00",
    pickupFee: "12", returnFee: "8", active: "yes", coordinates,
  });
}

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  await db.execute("INSERT INTO staff_users(id, name, username, role, password_hash) VALUES ('u1', 'Test', 'test', 'admin', '')");
  return {
    db, save: (data: FormData) => saveSettings(db, { id: "u1", revision: 0 }, data),
    read: () => getSettings(db),
  };
}

test("airport fee replaces both charges only at mapped stops and can be disabled", async t => {
  const { save, read } = await fixture(t);
  const added = await save(hotel("5.84, 118.12"));
  const id = added.locations.at(-1)!.id;
  assert.equal(activeSettings(added).locations.at(-1)?.pickupFee, 12);
  await save(rate("26", 1));
  const settings = await read();
  assert.equal(settings.airportPickupFee, 26);
  const publicStop = activeSettings(settings).locations.at(-1)!;
  assert.equal(publicStop.pickupFee, 26);
  assert.equal(publicStop.returnFee, 26);
  assert.equal(settings.locations.at(-1)?.returnFee, 8);
  assert.equal(settings.locations.at(-1)?.pickupFee, 12);
  assert.deepEqual(publicStop.coordinates, { lat: 5.84, lng: 118.12 });
  const near = activeSettings(await save(hotel("5.9, 118.06", 2, id))).locations.at(-1)!;
  assert.deepEqual([near.pickupFee, near.returnFee], [0, 0]);
  const manual = activeSettings(await save(hotel("", 3, id))).locations.at(-1)!;
  assert.deepEqual([manual.pickupFee, manual.returnFee], [12, 8]);
  await save(hotel("5.84, 118.12", 4, id));
  await save(rate("", 5));
  const disabled = await read();
  assert.equal(disabled.airportPickupFee, undefined);
  const stop = activeSettings(disabled).locations.at(-1)!;
  assert.deepEqual([stop.pickupFee, stop.returnFee], [12, 8]);
});

test("the airport stays free and edited coordinates override approximate catalogue points", async t => {
  const { save } = await fixture(t);
  const priced = activeSettings(await save(rate("29")));
  const base = priced.locations.find(place => place.id === AIRPORT_ID)!;
  assert.deepEqual([base.pickupFee, base.returnFee], [0, 0]);
  const mall = priced.locations.find(place => place.name === "Harbour Mall Sandakan")!;
  assert.deepEqual([mall.pickupFee, mall.returnFee], [29, 29]);
  const correction = hotel("5.900, 118.06", 1, mall.id);
  correction.set("name", mall.name);
  correction.set("address", mall.address);
  const updated = activeSettings(await save(correction)).locations.find(place => place.id === mall.id)!;
  assert.deepEqual([updated.pickupFee, updated.returnFee], [0, 0]);
});

test("airport settings reject invalid rates, malformed coordinates and changes to the airport point", async t => {
  const { save, read } = await fixture(t);
  const repeated = rate("20");
  repeated.append("airportPickupFee", "2");
  for (const invalid of [
    rate("-1"), rate("0"), rate("3.50"), rate("100000"), rate("abc"), repeated,
    hotel("", 0, AIRPORT_ID), hotel("Bad coordinates"), hotel("210, 500"), hotel("5.9, 118.05", 0, AIRPORT_ID),
  ]) await assert.rejects(save(invalid), SettingsError);
  assert.deepEqual(await read(), DEFAULT_SETTINGS);
});

test("airport rates share settings revision and administrator permissions", async t => {
  const { db, save, read } = await fixture(t);
  const current = await save(rate("30"));
  await assert.rejects(save(rate("40")), /changed/);
  await db.execute("UPDATE staff_users SET role = 'staff' WHERE id = 'u1'");
  await assert.rejects(save(rate("40", 1)), /permissions/);
  assert.deepEqual(await read(), current);
});
