import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import sharp from "sharp";
import { initialize } from "../src/lib/server/database";
import { editorSettings, readPaymentSettings, savePaymentSettings } from "../src/lib/server/payment-settings";

const origin = "https://payments.example.test";
const path = origin + "/admin/payments/setup/save";
const merchant = { bank: "Example Bank", holder: "Test Merchant", account: "00 1234-5678" };

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  await db.execute("INSERT INTO staff_users(id, name, username, role, password_hash) VALUES ('u1', 'Test', 'test', 'admin', '')");

  function form(changes: Record<string, string | File> = {}) {
    const fields = new FormData();
    for (const [key, value] of Object.entries({
      revision: "0", bank: "", holder: "", account: "", qrAction: "keep", ...changes,
    })) fields.set(key, value);
    return fields;
  }
  const post = (body: BodyInit, headers: HeadersInit = { origin }) =>
    savePaymentSettings(db, new Request(path, { method: "POST", headers, body }), { id: "u1", revision: 0 });
  return { db, post, form, read: () => readPaymentSettings(db) };
}

// A coloured raster fixture tests image transport without making a payment code.
async function image(format: "png" | "jpeg" = "png") {
  const source = sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#102e26" } });
  const bytes = await source.withMetadata().toFormat(format).toBuffer();
  return new File([new Uint8Array(bytes)], "test." + format, { type: "image/" + format });
}

test("settings start empty and preserve account digits on save and reinitialization", async t => {
  const { db, form, post, read } = await fixture(t);
  const empty = { revision: 0, bank: "", holder: "", account: "", qr: null };
  assert.deepEqual(await read(), empty);
  const saved = await post(form(merchant));
  assert.deepEqual(saved, { ...merchant, revision: 1, account: "0012345678", qr: null });
  await initialize(db);
  assert.deepEqual(await read(), saved);
  assert.deepEqual(await post(form({ revision: "1", qrAction: "remove" })), { ...empty, revision: 2 });
});

test("bank-only, QR-only and combined instructions can be replaced or removed without cropping or retaining metadata", async t => {
  const { form, post, read } = await fixture(t);
  const uploaded = await post(form({ qrAction: "replace", qr: await image("jpeg") }));
  assert.equal(uploaded.account, "");
  assert.ok(uploaded.qr && uploaded.qr.byteLength <= 400 * 1024);
  const meta = await sharp(uploaded.qr).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.exif], ["png", 1400, 1050, undefined]);
  assert.ok(editorSettings(uploaded).qr?.startsWith("data:image/png;base64,"));
  const combined = await post(form({ ...merchant, revision: "1" }));
  assert.deepEqual(combined.qr, uploaded.qr);
  assert.equal(combined.account, "0012345678");
  const replacement = await post(form({ ...merchant, revision: "2", qrAction: "replace", qr: await image() }));
  assert.ok(replacement.qr);
  assert.deepEqual(await read(), replacement);
  const removed = await post(form({ ...merchant, revision: "3", qrAction: "remove" }));
  assert.equal(removed.qr, null);
  assert.equal(removed.holder, merchant.holder);
});

test("payment setup saves directly without a verification flag, password or login attempts", async t => {
  const { db, form, post, read } = await fixture(t);
  assert.equal(form(merchant).has("verified"), false);
  await assert.rejects(post(form({ ...merchant, password: "obsolete-field" })), { status: 400 });
  assert.equal((await read()).revision, 0);
  const saved = await post(form(merchant));
  assert.equal(saved.revision, 1);
  assert.equal((await db.execute("SELECT bucket FROM request_limits")).rows.length, 0);
});

test("rejects foreign origins, wrong scheme, missing origin, malformed and oversized multipart streams", async t => {
  const { form, post, read } = await fixture(t);
  for (const headers of [{}, { origin: "https://other.example.test" }, { origin: "http://payments.example.test" },
    { origin, "sec-fetch-site": "cross-site" }] as HeadersInit[]) {
    await assert.rejects(post(form(merchant), headers), { status: 403 });
  }
  await assert.rejects(post("wrong format"), { status: 415 });
  await assert.rejects(post("bad", { origin, "content-type": "multipart/form-data; boundary=test" }), { status: 400 });
  await assert.rejects(post(form(), { origin, "content-length": "4000000" }), { status: 413 });
  const big = new File([new Uint8Array(4_000_000)], "large.png", { type: "image/png" });
  await assert.rejects(post(form({ qrAction: "replace", qr: big })), { status: 413 });
  assert.equal((await read()).revision, 0);
});

test("requires complete, unambiguous merchant fields and a genuine supported raster", async t => {
  const { form, post, read } = await fixture(t);
  const duplicated = form(merchant);
  duplicated.append("account", "112233");
  await assert.rejects(post(duplicated), { status: 400 });
  for (const fields of [
    { verified: "no" }, { bank: "" }, { holder: "  " }, { account: "12345" },
    { account: "1234.567" }, { bank: "Test\nBank" }, { account: "0".repeat(25) },
    { revision: "-1" }, { unexpected: "extra" }, { qrAction: "replace" },
  ] as Record<string, string>[]) {
    await assert.rejects(post(form({ ...merchant, ...fields })), { status: 400 });
  }
  const disguised = new File(["<svg/>"], "photo.png", { type: "image/png" });
  const invalid = new File([new Uint8Array([255, 216, 255, 0])], "broken.jpg", { type: "image/jpeg" });
  for (const qr of [disguised, invalid]) {
    await assert.rejects(post(form({ qrAction: "replace", qr })), { status: 400 });
  }
  await assert.rejects(post(form({ qrAction: "keep", qr: await image() })), { status: 400 });
  assert.equal((await read()).revision, 0);
});

test("two staff members saving the same revision cannot overwrite each other", async t => {
  const { form, post, read } = await fixture(t);
  const changes = ["001122", "003344"].map(account => post(form({ ...merchant, account })));
  const outcomes = await Promise.allSettled(changes);
  assert.equal(outcomes.filter(row => row.status === "fulfilled").length, 1);
  const conflict = outcomes.find(row => row.status === "rejected");
  assert.equal(conflict?.reason.status, 409);
  const current = await read();
  assert.equal(current.revision, 1);
  assert.ok(["001122", "003344"].includes(current.account));
  await assert.rejects(post(form({ qrAction: "remove" })), { status: 409 });
  assert.deepEqual(await read(), current);
});

test("a demoted administrator cannot save bank details from an older form", async t => {
  const { db, post, form, read } = await fixture(t);
  await db.execute("UPDATE staff_users SET role = 'staff', revision = 1 WHERE id = 'u1'");
  await assert.rejects(post(form(merchant)), { status: 409 });
  assert.equal((await read()).revision, 0);
});
