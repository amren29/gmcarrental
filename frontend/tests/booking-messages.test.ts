import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { messageOptions, paymentDraft, prepareMessage, prepareQR, sendMessage } from "../src/lib/server/booking-messages";
import { transferText } from "../src/lib/payment-request";
import { initialize } from "../src/lib/server/database";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { documentData } from "../src/lib/server/pdf/data";
import { addManualBooking } from "../src/lib/server/requests";
import { CloudError } from "../src/lib/server/whatsapp-cloud";

type Sender = NonNullable<Parameters<typeof sendMessage>[2]>;
type Outgoing = Parameters<Sender>[0];

// Node runs each test file in isolation. All sends below go through the injected fake.
function clearSettings() {
  for (const key of ["TOKEN", "PHONE_ID", "API_VERSION", "LANGUAGE", "TEMPLATE_REQUEST", "TEMPLATE_INVOICE", "TEMPLATE_RECEIPT", "TEMPLATE_QR"]) {
    delete process.env["GM_WHATSAPP_" + key];
  }
}
beforeEach(clearSettings);
afterEach(clearSettings);

async function fixture(t: TestContext, connected = true) {
  if (connected) {
    process.env.GM_WHATSAPP_TOKEN = "stub-only-token";
    process.env.GM_WHATSAPP_PHONE_ID = "123456789";
  }
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  await db.execute("UPDATE payment_settings SET revision=1,bank='Example Bank',holder='Test Merchant',account='0012345678' WHERE id=1");
  const { reference } = await addManualBooking(db, {
    requestId: randomUUID(), name: "Test Renter", phone: "012-000 4444", email: "private@example.test",
    notes: "Private booking memo", vehicleId: "v1", revision: 0, trip: defaultTrip(), source: "Phone", addOnIds: [],
  });
  const options = await messageOptions(db, reference);
  const request = { reference, kind: "request", amount: "40.50", version: options.version };
  const delivery = { ...request, requestId: randomUUID(), consent: true, sessionConfirmed: true };
  const outgoing: Outgoing[] = [];
  const accept: Sender = async message => {
    outgoing.push(message);
    return { messageId: "wamid.test" };
  };
  async function states() {
    const result = await db.execute("SELECT state, message_id FROM whatsapp_sends ORDER BY rowid");
    return result.rows.map(row => [row.state, row.message_id]);
  }
  return { db, reference, options, request, delivery, outgoing, accept, states };
}

test("a WhatsApp payment draft uses the booking phone, trip and bank without a PDF or a ledger entry", async t => {
  const { db, options, reference, states } = await fixture(t, false);
  const input = { reference, version: options.version, amount: "40.50" };
  const before = await readPayments(db, reference);
  const { number, text } = await paymentDraft(db, input);
  assert.equal(number, "60120004444");
  for (const part of [reference, options.booking.vehicleName, options.pickupLocation, options.returnLocation,
    "Pick-up", "Return", "booking deposit of RM 40.50", "Example Bank", "Test Merchant", "0012345678"]) {
    assert.ok(text.includes(part), part);
  }
  assert.doesNotMatch(text, /Private booking memo|private@example|stub-only-token|attached|\/admin\//i);
  await assert.rejects(paymentDraft(db, { ...input, media: "qr" }), { status: 409 });
  await assert.rejects(paymentDraft(db, { ...input, media: "file" }), { status: 400 });
  const full = await paymentDraft(db, { ...input, amount: (options.booking.summary.balance / 100).toFixed(2) });
  assert.match(full.text, /Rental balance after payment · RM 0.00/);
  assert.deepEqual(await readPayments(db, reference), before);
  assert.deepEqual(await states(), []);
});

test("payment drafts reject missing bank details, unsupported numbers, stale changes and extra inputs", async t => {
  const { db, reference, options } = await fixture(t, false);
  const input = { reference, version: options.version, amount: "1.00" };
  for (const invalid of [{ number: "60120002222" }, { version: "" }, { amount: "NaN" }, { amount: "0" }]) {
    await assert.rejects(paymentDraft(db, { ...input, ...invalid }), { status: 400 });
  }
  await db.execute({ sql: "UPDATE rental_requests SET details=json_set(details,'$.phone','1234') WHERE reference=?", args: [reference] });
  await assert.rejects(paymentDraft(db, input), { status: 409 });
  const updated = await messageOptions(db, reference);
  await assert.rejects(paymentDraft(db, { ...input, version: updated.version }), { status: 422 });
  await db.execute({ sql: "UPDATE rental_requests SET details=json_set(details,'$.phone','0120004444') WHERE reference=?", args: [reference] });
  await db.execute("UPDATE payment_settings SET bank='',holder='',account='',revision=revision+1 WHERE id=1");
  await assert.rejects(paymentDraft(db, input), { status: 409 });
  const empty = await messageOptions(db, reference);
  await assert.rejects(paymentDraft(db, { ...input, version: empty.version }), { status: 409 });
});

test("off mode permits a manual PDF but cannot send or reserve an attempt", async t => {
  const { db, options, request, delivery, outgoing, accept, states } = await fixture(t, false);
  assert.deepEqual(options.modes, { request: "off", invoice: "off", receipt: "off", qr: "off" });
  const { filename, pdf } = await prepareMessage(db, request);
  assert.equal(filename, request.reference + "-request.pdf");
  assert.match((await PDFDocument.load(pdf)).getTitle()!, /Payment request/);
  await assert.rejects(sendMessage(db, delivery, accept), { status: 409 });
  assert.deepEqual(outgoing, []);
  assert.deepEqual(await states(), []);
});

async function saveTestImage(db: Awaited<ReturnType<typeof initialize>>, bank: boolean) {
  const png = await sharp({ create: { width: 400, height: 400, channels: 3, background: "#205137" } }).png().toBuffer();
  await db.execute({
    sql: "UPDATE payment_settings SET revision=revision+1, qr=?" + (bank ? "" : ", bank='', holder='', account=''") + " WHERE id=1",
    args: [png],
  });
}

test("QR-only requests prepare a private PNG with a standalone caption and leave bookings and payments unchanged", async t => {
  const { db, reference, request, states } = await fixture(t, false);
  const before = await readPayments(db, reference);
  await assert.rejects(prepareQR(db, request), { status: 409 });
  await saveTestImage(db, false);
  await assert.rejects(prepareQR(db, request), { status: 409 });
  const options = await messageOptions(db, reference);
  const input = { ...request, version: options.version };
  const { image, filename } = await prepareQR(db, input);
  assert.equal(filename, reference + "-payment.png");
  assert.equal((await sharp(image).metadata()).format, "png");
  assert.equal(transferText(options, 4050), null);
  const text = transferText(options, 4050, "qr")!;
  assert.ok(text.includes(reference));
  assert.match(text, /QR/);
  assert.match(text, /RM 40\.50/);
  assert.doesNotMatch(text, /Account number|Private booking memo|private@example|PDF/i);
  const draft = { reference, version: options.version, amount: input.amount, media: "qr" };
  assert.deepEqual(await paymentDraft(db, draft), { number: "60120004444", text });
  await assert.rejects(paymentDraft(db, { ...draft, number: "60120002222" }), { status: 400 });
  await assert.rejects(paymentDraft(db, { ...draft, amount: "0" }), { status: 400 });
  for (const changes of [{ amount: "0" }, { amount: "999999" }, { kind: "receipt" }, { qr: "not-allowed" }]) {
    await assert.rejects(prepareQR(db, { ...input, ...changes }), { status: 400 });
  }
  await db.execute("UPDATE payment_settings SET qr=NULL,revision=revision+1 WHERE id=1");
  await assert.rejects(paymentDraft(db, draft), { status: 409 });
  await assert.rejects(prepareQR(db, input), { status: 409 });
  assert.deepEqual(await readPayments(db, reference), before);
  assert.deepEqual(await states(), []);
});

test("direct image delivery uses the saved QR, the same consent checks and the same duplicate guard as PDF", async t => {
  const { db, reference, delivery, outgoing, accept } = await fixture(t);
  await saveTestImage(db, true);
  const options = await messageOptions(db, reference);
  const input = { ...delivery, version: options.version, media: "qr" };
  for (const changes of [{ kind: "receipt" }, { consent: false }, { sessionConfirmed: false }]) {
    await assert.rejects(sendMessage(db, { ...input, ...changes }, accept), { status: 400 });
  }
  assert.equal(outgoing.length, 0);
  await sendMessage(db, input, accept);
  assert.equal(outgoing.length, 1);
  const { pdf, image, ...sent } = outgoing[0];
  assert.equal(pdf.length, 0);
  assert.ok(image && (await sharp(image).metadata()).format === "png");
  assert.equal(sent.filename, reference + "-payment.png");
  assert.equal(sent.number, "60120004444");
  assert.match(sent.caption, /QR/);
  assert.match(sent.caption, /0012345678/);
  assert.match(sent.caption, /RM 40\.50/);
  assert.doesNotMatch(sent.caption, /PDF|Private booking memo|private@example/i);
  await assert.rejects(sendMessage(db, { ...delivery, version: options.version, requestId: randomUUID() }, accept), { status: 409 });
});

test("consent and a confirmed 24-hour session are required before free-form sending", async t => {
  const { db, options, delivery, outgoing, accept, states } = await fixture(t);
  assert.equal(options.modes.request, "session");
  for (const invalid of [{ consent: false }, { consent: undefined }, { sessionConfirmed: false }, { sessionConfirmed: undefined }]) {
    await assert.rejects(sendMessage(db, { ...delivery, ...invalid }, accept), { status: 400 });
  }
  assert.deepEqual(outgoing, []);
  assert.deepEqual(await states(), []);
});

test("changing merchant instructions invalidates the PDF and send approval", async t => {
  const { db, options, request, delivery, outgoing, accept, states } = await fixture(t);
  await db.execute("UPDATE payment_settings SET account='0098765432',revision=revision+1 WHERE id=1");
  const current = await messageOptions(db, request.reference);
  assert.notEqual(current.version, options.version);
  assert.equal(current.transfer?.account, "0098765432");
  await assert.rejects(prepareMessage(db, request), { status: 409 });
  await assert.rejects(sendMessage(db, delivery, accept), { status: 409 });
  assert.deepEqual(outgoing, []);
  assert.deepEqual(await states(), []);
});

test("simultaneous equal requests and later retries send one payment request", async t => {
  const { db, options, delivery, outgoing, accept, states } = await fixture(t);
  const outcomes = await Promise.allSettled([
    sendMessage(db, delivery, accept),
    sendMessage(db, { ...delivery, amount: "40.5", requestId: randomUUID() }, accept),
  ]);
  assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
  const blocked = outcomes.find(result => result.status === "rejected");
  assert.equal(blocked?.reason.status, 409);
  await assert.rejects(sendMessage(db, delivery, accept), { status: 409 });
  assert.equal(outgoing.length, 1);
  const { pdf, ...sent } = outgoing[0];
  assert.equal(sent.number, "60120004444");
  assert.equal(sent.kind, "request");
  assert.equal(sent.reference, delivery.reference);
  assert.equal(sent.filename, delivery.reference + "-request.pdf");
  assert.match(sent.caption, /RM\s*40\.50/);
  assert.match(sent.caption, /Bank · Example Bank\nAccount holder · Test Merchant\nAccount number · 0012345678/);
  assert.ok(sent.caption.includes(delivery.reference));
  assert.doesNotMatch(JSON.stringify([sent, options]), /Private booking memo|private@example|stub-only-token/);
  assert.match((await PDFDocument.load(pdf)).getTitle()!, /REQ-/);
  assert.deepEqual(await states(), [["accepted", "wamid.test"]]);
});

test("a receipt template still needs consent and does not expose private payment or booking notes", async t => {
  process.env.GM_WHATSAPP_TEMPLATE_RECEIPT = "payment_receipt";
  const { db, reference, outgoing, accept } = await fixture(t);
  const payment = await readPayments(db, reference);
  await recordPayment(db, {
    reference, version: payment.version, requestId: randomUUID(), amount: "40.50", kind: "advance",
    method: "Cash", paidOn: malaysiaToday(), note: "Private payment memo",
  });
  const options = await messageOptions(db, reference);
  assert.equal(options.modes.receipt, "template");
  const receipt = { reference, kind: "receipt", version: options.version, requestId: randomUUID() };
  await assert.rejects(sendMessage(db, receipt, accept), { status: 400 });
  assert.deepEqual(await sendMessage(db, { ...receipt, consent: true }, accept), { accepted: true });
  assert.equal(outgoing.length, 1);
  const { pdf, ...sent } = outgoing[0];
  assert.equal(sent.kind, "receipt");
  assert.match(sent.caption, /receipt/i);
  assert.doesNotMatch(sent.caption, /Example Bank|Test Merchant|0012345678/);
  assert.match((await PDFDocument.load(pdf)).getTitle()!, /RCT-/);
  const document = await documentData(db, reference, "receipt");
  assert.doesNotMatch(JSON.stringify([document, options, sent]), /Private (booking|payment) memo|private@example|stub-only-token/);
});

test("an uncertain delivery blocks a second attempt even with a fresh ID", async t => {
  const { db, delivery, outgoing, accept, states } = await fixture(t);
  const timeout: Sender = async message => {
    outgoing.push(message);
    throw new CloudError("private provider detail", true);
  };
  await assert.rejects(sendMessage(db, delivery, timeout), { status: 502, message: /unknown/i });
  await assert.rejects(sendMessage(db, { ...delivery, requestId: randomUUID() }, accept), { status: 409 });
  assert.equal(outgoing.length, 1);
  assert.deepEqual(await states(), [["unknown", null]]);
});

test("a rejected delivery permits an explicit new attempt without reusing its ID", async t => {
  const { db, delivery, outgoing, accept, states } = await fixture(t);
  const reject: Sender = async () => { throw new CloudError("private provider detail"); };
  await assert.rejects(sendMessage(db, delivery, reject), { status: 502, message: /did not accept/i });
  assert.deepEqual(await states(), [["failed", null]]);
  await assert.rejects(sendMessage(db, delivery, accept), { status: 409 });
  await sendMessage(db, { ...delivery, requestId: randomUUID() }, accept);
  assert.equal(outgoing.length, 1);
  assert.deepEqual(await states(), [["failed", null], ["accepted", "wamid.test"]]);
});
