import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { DEFAULT_SETTINGS } from "../src/lib/site-settings";
import { isOpen } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { activeSettings, getSettings, saveSettings, SettingsError } from "../src/lib/server/locations";

const admin = { id: "u1", revision: 0 };

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

function location(changes: Record<string, string> = {}) {
  return form({
    kind: "location", id: "", revision: "0", type: "hotel", name: "Sample hotel", address: "Main entrance",
    city: "Sandakan", open: "09:30", close: "19:00", pickupFee: "12", returnFee: "7", active: "yes", ...changes,
  });
}

function contacts(changes: Record<string, string> = {}) {
  return form({
    kind: "contacts", revision: "0", phone: "089 123 456", whatsapp: "012-3456789",
    email: "team@example.test", ...changes,
  });
}

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  await db.execute("INSERT INTO staff_users(id, name, username, role, password_hash) VALUES ('u1', 'Test', 'test', 'admin', '')");
  return { db, save: (form: FormData) => saveSettings(db, admin, form), read: () => getSettings(db) };
}

test("location settings survive restarts, keep IDs and use rental hours for half-hour slots", async t => {
  const { db, read, save } = await fixture(t);
  assert.deepEqual(await read(), DEFAULT_SETTINGS);
  const added = await save(location());
  const last = added.locations.at(-1)!;
  assert.match(last.id, /^[a-zA-Z0-9]{1,32}$/);
  assert.deepEqual([last.pickupFee, last.returnFee, last.operatingHours], [12, 7, "9:30 AM - 7:00 PM"]);
  assert.equal(isOpen(last, "09:00"), false);
  assert.equal(isOpen(last, "09:30"), true);
  assert.equal(isOpen(last, "19:00"), true);
  assert.equal(isOpen(last, "19:30"), false);
  await initialize(db);
  assert.deepEqual(await read(), added);
  const renamed = await save(location({ revision: "1", id: last.id, name: "New name", open: "00:00", close: "00:00", active: "no" }));
  assert.equal(renamed.locations.length, added.locations.length);
  assert.equal(renamed.locations.at(-1)?.id, last.id);
  assert.equal(renamed.locations.at(-1)?.operatingHours, "24 hours");
  assert.equal(activeSettings(renamed).locations.length, DEFAULT_SETTINGS.locations.length);
  const enabled = await save(location({ revision: "2", id: last.id, name: "New name" }));
  assert.equal(activeSettings(enabled).locations.at(-1)?.name, "New name");
});

test("public contacts accept local and international numbers, can be cleared, leave locations intact", async t => {
  const { read, save } = await fixture(t);
  await save(contacts());
  assert.deepEqual(await read(), { ...DEFAULT_SETTINGS, revision: 1, phone: "+6089123456",
    whatsapp: "+60123456789", email: "team@example.test" });
  await save(contacts({ revision: "1", phone: "", whatsapp: "", email: "" }));
  assert.deepEqual(await read(), { ...DEFAULT_SETTINGS, revision: 2 });
});

test("rejects malformed contacts, unknown locations, unsupported times, duplicate fields and invalid fees", async t => {
  const { save, read } = await fixture(t);
  const duplicate = location();
  duplicate.append("pickupFee", "99");
  for (const invalid of [
    contacts({ phone: "tel:bad" }), contacts({ whatsapp: "+60000" }), contacts({ email: "a@example.test\nBcc:x" }),
    location({ name: "  " }), location({ address: "X\nY" }), location({ open: "07:15" }),
    location({ pickupFee: "-1" }), location({ returnFee: "3.8" }), location({ active: "maybe" }),
    location({ open: "12:30", close: "12:00" }), location({ unexpected: "true" }), duplicate,
    location({ id: "unknown" }), location({ name: DEFAULT_SETTINGS.locations[0].name.toUpperCase() }),
  ]) await assert.rejects(save(invalid), SettingsError);
  assert.deepEqual(await read(), DEFAULT_SETTINGS);
});

test("an admin cannot disable the last location, and staff cannot update settings", async t => {
  const { db, save, read } = await fixture(t);
  const locations = DEFAULT_SETTINGS.locations;
  for (const [index, place] of locations.entries()) {
    const update = save(location({ id: place.id, revision: String(index), name: place.name, type: place.type, active: "no" }));
    if (index === locations.length - 1) await assert.rejects(update, /at least one/);
    else await update;
  }
  const current = await read();
  assert.equal(activeSettings(current).locations.length, 1);
  await db.execute("UPDATE staff_users SET role = 'staff' WHERE id = 'u1'");
  await assert.rejects(save(contacts({ revision: String(current.revision) })), /permissions/);
  assert.deepEqual(await read(), current);
});

test("concurrent edits and out-of-date accounts cannot overwrite newer changes", async t => {
  const { db, save, read } = await fixture(t);
  const writes = await Promise.allSettled([save(location()), save(contacts())]);
  assert.equal(writes.filter(r => r.status === "fulfilled").length, 1);
  const winner = await read();
  assert.equal(winner.revision, 1);
  await db.execute("UPDATE staff_users SET revision = 1 WHERE id = 'u1'");
  await assert.rejects(save(contacts({ revision: "1" })), /permissions/);
  assert.deepEqual(await read(), winner);
});
