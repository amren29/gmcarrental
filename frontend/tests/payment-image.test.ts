import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { summarizePayments } from "../src/lib/payments";
import { renderPaymentImage } from "../src/lib/server/payment-image";
import type { CustomerDocument } from "../src/lib/server/pdf/data";

type PaymentRequest = Extract<CustomerDocument, { type: "request" }>;

async function sample(): Promise<PaymentRequest> {
  // A non-scannable merchant placeholder with contrasting outer edges and interior.
  const qr = await sharp({ create: { width: 380, height: 260, channels: 3, background: "#1757ee" } })
    .extend({ top: 10, bottom: 10, left: 10, right: 10, background: "#ee2244" }).png().toBuffer();
  return {
    type: "request", number: "REQ-123456789ABC", issuedOn: "2028-04-01",
    booking: {
      reference: "GM-123456789ABC", name: "Private customer", status: "confirmed", vehicleName: "Toyota Vios",
      trip: { pickup: "5", return: "5", pickupDate: "2028-04-12", pickupTime: "10:00", returnDate: "2028-04-14", returnTime: "12:30" },
      summary: summarizePayments("confirmed", { total: 360, deposit: 300 }, 5000, 0),
    },
    pickupLocation: "Sandakan", returnLocation: "Sandakan", pickupFee: 0, returnFee: 0, outsideFee: 0, days: 3, rental: 36000, extraCharge: 0, extras: [], entries: [],
    instructions: { amount: 8525, purpose: "advance", bank: "Bank & Trust", account: "000000000000", holder: "Test Merchant", qr },
  };
}

test("the portrait PNG preserves the full merchant border, aspect ratio and white margins", async () => {
  const png = await renderPaymentImage(await sample());
  assert.ok(png.byteLength < 4_000_000);
  const meta = await sharp(png).metadata();
  assert.equal(meta.format, "png");
  assert.equal(meta.depth, "uchar");
  assert.equal(meta.isPalette, false);
  assert.ok(meta.channels === 3 || meta.channels === 4);
  const { data, info: { width, height } } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.ok(height > width && width >= 900);
  const pixel = (x: number, y: number) => data.readUIntBE((y * width + x) * 3, 3);
  const middle = Math.floor(width / 2);
  const red = 0xee2244;
  const rows = Array.from({ length: height }, (_, y) => y).filter(y => pixel(middle, y) === red);
  assert.ok(rows.length > 1);
  const top = rows[0], bottom = rows.at(-1)!;
  const cols = Array.from({ length: width }, (_, x) => x).filter(x => pixel(x, top) === red);
  const left = cols[0], right = cols.at(-1)!;
  assert.ok(cols.length >= 700 && Math.abs(left + right + 1 - width) <= 1);
  assert.ok(Math.abs(cols.length * 0.7 - (bottom - top + 1)) <= 1);
  for (const y of [top, bottom]) {
    assert.equal(pixel(left, y), red);
    assert.equal(pixel(right, y), red);
    assert.equal(pixel(left - 25, y), 0xffffff);
    assert.equal(pixel(right + 25, y), 0xffffff);
  }
  assert.equal(pixel(middle, top - 25), 0xffffff);
  assert.equal(pixel(middle, bottom + 25), 0xffffff);
  assert.equal(pixel(middle, Math.floor((top + bottom) / 2)), 0x1757ee);
});

test("only payment and trip details affect the image, never the renter or private staff notes", async () => {
  const request = await sample();
  const png = await renderPaymentImage(request);
  const privateData = { ...request.booking, name: "Different customer", phone: "+60 12 000 0000", notes: "Internal" };
  const other = await renderPaymentImage({ ...request, booking: privateData });
  assert.ok(Buffer.from(png).equals(other));
  const noBank = { ...request.instructions, holder: "", account: "", bank: "", amount: 31000, purpose: "balance" as const };
  const full = await renderPaymentImage({ ...request, instructions: noBank });
  assert.ok((await sharp(full).metadata()).height < (await sharp(png).metadata()).height);
});

test("merchant text with XML characters, Chinese and long names is drawn as glyphs", async () => {
  const request = await sample();
  request.instructions.holder = "示例公司 <Test> & Partners ".repeat(4);
  request.instructions.bank = "A".repeat(60);
  const png = await renderPaymentImage(request);
  assert.equal((await sharp(png).metadata()).format, "png");
});

test("requests with a missing or invalid PNG or an invalid rental amount are rejected", async () => {
  const request = await sample();
  const render = (changes: Partial<PaymentRequest["instructions"]>) =>
    renderPaymentImage({ ...request, instructions: { ...request.instructions, ...changes } });
  await assert.rejects(render({ qr: null }), { status: 409 });
  await assert.rejects(render({ qr: Buffer.from("<svg/>") }), { status: 422 });
  for (const amount of [0, -1, 0.5, 31001]) await assert.rejects(render({ amount }), { status: 400 });
});
