import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { CloudError, cloudMode, enquiryCloudReady, sendCloudDocument, sendEnquiryAlert } from "../src/lib/server/whatsapp-cloud";

const input = {
  kind: "invoice" as const,
  reference: "GM-ABCD12345678",
  number: "60120009999",
  filename: "GM-ABCD12345678-invoice.pdf",
  caption: "Your invoice for booking GM-ABCD12345678.",
  pdf: new TextEncoder().encode("%PDF-1.7\nTest document\n%%EOF"),
};

const qr = {
  ...input, kind: "request" as const, filename: "GM-ABCD12345678-qr.png",
  caption: "Please use this QR to pay RM 40.50.", pdf: new Uint8Array(),
  // A single RGB pixel exercises PNG transport without a real payment code.
  image: new Uint8Array(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWMQ0FMDAAC2AGUWRULPAAAAAElFTkSuQmCC",
    "base64",
  )),
};

// The Node test runner isolates this file. Never use inherited credentials or a real transport.
function clearSettings() {
  for (const name of ["TOKEN", "PHONE_ID", "API_VERSION", "LANGUAGE", "TEMPLATE_REQUEST", "TEMPLATE_INVOICE", "TEMPLATE_RECEIPT", "TEMPLATE_QR", "TEMPLATE_ENQUIRY"]) {
    delete process.env["GM_WHATSAPP_" + name];
  }
}
beforeEach(clearSettings);
afterEach(clearSettings);

function configure() {
  process.env.GM_WHATSAPP_TOKEN = "stub-only-token";
  process.env.GM_WHATSAPP_PHONE_ID = "123456789";
}

function fakeGraph() {
  const calls: { url: string; init: RequestInit }[] = [];
  const transport = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return url.endsWith("/media")
      ? Response.json({ id: "987654" })
      : Response.json({ messages: [{ id: "wamid.example+123=" }] });
  };
  return { calls, transport };
}

function safeError(uncertain: boolean) {
  return (error: unknown) => {
    assert.ok(error instanceof CloudError);
    assert.equal(error.uncertain, uncertain);
    assert.doesNotMatch(String(error) + JSON.stringify(error), /stub-only-token|secret provider detail|60120009999/);
    return true;
  };
}

test("missing or malformed settings disable sending before a PDF can be uploaded", async () => {
  const { calls, transport } = fakeGraph();
  assert.equal(cloudMode("request"), "off");
  await assert.rejects(sendCloudDocument(input, transport), safeError(false));
  process.env.GM_WHATSAPP_TOKEN = "stub-only-token";
  assert.equal(cloudMode("invoice"), "off");
  for (const [key, invalid] of [
    ["TOKEN", "invalid\nheader"], ["PHONE_ID", "123/../456"], ["API_VERSION", "https://other.invalid"],
    ["TEMPLATE_INVOICE", "Invoice Name"],
  ]) {
    configure();
    process.env["GM_WHATSAPP_" + key] = invalid;
    assert.equal(cloudMode("invoice"), "off");
    await assert.rejects(sendCloudDocument(input, transport), safeError(false));
    clearSettings();
  }
  assert.equal(calls.length, 0);
});

test("session delivery uploads the PDF privately then sends its media ID, filename and caption", async () => {
  configure();
  assert.equal(cloudMode("invoice"), "session");
  const { calls, transport } = fakeGraph();
  assert.deepEqual(await sendCloudDocument(input, transport), { messageId: "wamid.example+123=" });
  assert.deepEqual(calls.map(call => call.url), [
    "https://graph.facebook.com/v27.0/123456789/media",
    "https://graph.facebook.com/v27.0/123456789/messages",
  ]);
  for (const { init } of calls) {
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer stub-only-token");
  }
  const [{ init: upload }, { init: send }] = calls;
  assert.equal(new Headers(upload.headers).has("content-type"), false);
  assert.ok(upload.body instanceof FormData);
  assert.equal(upload.body.get("messaging_product"), "whatsapp");
  assert.equal(upload.body.get("type"), "application/pdf");
  const file = upload.body.get("file");
  assert.ok(file && typeof file !== "string");
  assert.equal(file.type, "application/pdf");
  assert.equal(file.name, input.filename);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), input.pdf);
  assert.equal(new Headers(send.headers).get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(send.body)), {
    messaging_product: "whatsapp", recipient_type: "individual", to: input.number, type: "document",
    document: { id: "987654", filename: input.filename, caption: input.caption },
  });
});

test("each utility template uses a document header and just the reference in its body", async () => {
  configure();
  process.env.GM_WHATSAPP_API_VERSION = "v26.0";
  process.env.GM_WHATSAPP_TEMPLATE_REQUEST = "payment_request";
  assert.equal(cloudMode("request"), "template");
  assert.equal(cloudMode("invoice"), "session");
  assert.equal(cloudMode("receipt"), "session");
  process.env.GM_WHATSAPP_TEMPLATE_INVOICE = "rental_invoice";
  process.env.GM_WHATSAPP_TEMPLATE_RECEIPT = "rental_receipt";
  for (const [kind, name] of [["request", "payment_request"], ["invoice", "rental_invoice"], ["receipt", "rental_receipt"]] as const) {
    if (kind !== "request") process.env.GM_WHATSAPP_LANGUAGE = "en_US";
    assert.equal(cloudMode(kind), "template");
    const { calls, transport } = fakeGraph();
    await sendCloudDocument({ ...input, kind }, transport);
    assert.equal(calls[1].url, "https://graph.facebook.com/v26.0/123456789/messages");
    assert.deepEqual(JSON.parse(String(calls[1].init.body)), {
      messaging_product: "whatsapp", recipient_type: "individual", to: input.number, type: "template",
      template: {
        name, language: { code: kind === "request" ? "en" : "en_US" },
        components: [
          { type: "header", parameters: [{ type: "document", document: { id: "987654", filename: input.filename } }] },
          { type: "body", parameters: [{ type: "text", text: input.reference }] },
        ],
      },
    });
  }
  process.env.GM_WHATSAPP_LANGUAGE = "en_US/invalid";
  assert.equal(cloudMode("request"), "off");
});

test("a QR request uploads PNG bytes and uses an image caption even with a PDF template configured", async () => {
  configure();
  process.env.GM_WHATSAPP_TEMPLATE_REQUEST = "request_pdf";
  assert.equal(cloudMode("request"), "template");
  assert.equal(cloudMode("qr"), "session");
  const { calls, transport } = fakeGraph();
  assert.deepEqual(await sendCloudDocument(qr, transport), { messageId: "wamid.example+123=" });
  assert.equal(calls.length, 2);
  const form = calls[0].init.body;
  assert.ok(form instanceof FormData);
  assert.equal(form.get("type"), "image/png");
  const file = form.get("file");
  assert.ok(file && typeof file !== "string");
  assert.equal(file.type, "image/png");
  assert.equal(file.name, qr.filename);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), qr.image);
  assert.deepEqual(JSON.parse(String(calls[1].init.body)), {
    messaging_product: "whatsapp", recipient_type: "individual", to: qr.number,
    type: "image", image: { id: "987654", caption: qr.caption },
  });
});

test("the QR template uses only an image header and booking reference and never applies to a PDF", async () => {
  configure();
  process.env.GM_WHATSAPP_TEMPLATE_QR = "payment_qr";
  process.env.GM_WHATSAPP_LANGUAGE = "ms";
  assert.equal(cloudMode("qr"), "template");
  assert.equal(cloudMode("request"), "session");
  const { calls, transport } = fakeGraph();
  await sendCloudDocument(qr, transport);
  assert.deepEqual(JSON.parse(String(calls[1].init.body)), {
    messaging_product: "whatsapp", recipient_type: "individual", to: qr.number, type: "template",
    template: {
      name: "payment_qr", language: { code: "ms" },
      components: [
        { type: "header", parameters: [{ type: "image", image: { id: "987654" } }] },
        { type: "body", parameters: [{ type: "text", text: qr.reference }] },
      ],
    },
  });
  await sendCloudDocument({ ...input, kind: "request" }, transport);
  assert.equal(JSON.parse(String(calls[3].init.body)).type, "document");
});

test("invalid or oversized QR media and ambiguous templates are rejected before upload", async () => {
  const { calls, transport } = fakeGraph();
  assert.equal(cloudMode("qr"), "off");
  configure();
  const oversized = new Uint8Array(5_000_001);
  oversized.set(qr.image);
  const indexed = qr.image.slice();
  indexed[25] = 3;
  for (const invalid of [
    { kind: "invoice" }, { kind: "receipt" }, { filename: "payment.pdf" }, { pdf: input.pdf },
    { image: indexed }, { image: oversized }, { image: new Uint8Array() }, { image: input.pdf }, { image: qr.image.slice(0, 16) },
  ] as const) {
    await assert.rejects(sendCloudDocument({ ...qr, ...invalid }, transport), safeError(false));
  }
  process.env.GM_WHATSAPP_TEMPLATE_REQUEST = "payment_request";
  for (const name of ["invalid name", "payment_request"]) {
    process.env.GM_WHATSAPP_TEMPLATE_QR = name;
    assert.equal(cloudMode("qr"), "off");
    assert.equal(cloudMode("request"), "template");
    await assert.rejects(sendCloudDocument(qr, transport), safeError(false));
  }
  assert.equal(calls.length, 0);
});

test("malformed recipients, public links and unsafe files never reach the network", async () => {
  configure();
  const { calls, transport } = fakeGraph();
  for (const invalid of [
    { number: "+60 12 000 9999" }, { number: "00000" }, { filename: "../other.pdf" },
    { caption: "https://other.invalid/file" }, { pdf: new Uint8Array() },
  ]) {
    await assert.rejects(sendCloudDocument({ ...input, ...invalid }, transport), safeError(false));
  }
  assert.equal(calls.length, 0);
});

test("upload failures stop before messaging and do not expose provider errors", async () => {
  configure();
  for (const reply of [
    () => { throw new Error("secret provider detail"); },
    () => Response.json({ error: "secret provider detail" }, { status: 503 }),
    () => new Response("not JSON"),
    () => Response.json({ id: "" }),
  ]) {
    let calls = 0;
    await assert.rejects(sendCloudDocument(input, async () => {
      calls++;
      return reply();
    }), safeError(false));
    assert.equal(calls, 1);
  }
});

test("explicit rejection is distinct from an unknown send outcome and neither triggers a retry", async () => {
  configure();
  for (const [uncertain, reply] of [
    [false, () => Response.json({ error: "secret provider detail" }, { status: 400 })],
    [false, () => new Response(null, { status: 429 })],
    [true, () => new Response(null, { status: 408 })],
    [true, () => new Response(null, { status: 503 })],
    [true, () => { throw new DOMException("secret provider detail", "TimeoutError"); }],
    [true, () => new Response("not JSON")],
    [true, () => Response.json({ messages: [] })],
  ] as const) {
    let calls = 0;
    await assert.rejects(sendCloudDocument(input, async () => {
      calls++;
      return calls === 1 ? Response.json({ id: "987654" }) : reply();
    }), safeError(uncertain));
    assert.equal(calls, 2);
  }
});

const enquiry = { number: input.number, reference: "EN-ABCDEF123456" };

test("enquiry alerts require a dedicated template even if customer session messaging is available", async () => {
  const { calls, transport } = fakeGraph();
  for (const [key, invalid] of [
    ["TOKEN", ""], ["PHONE_ID", ""], ["API_VERSION", "invalid"], ["LANGUAGE", "bad/locale"],
    ["TEMPLATE_ENQUIRY", ""], ["TEMPLATE_ENQUIRY", "invalid name"],
    ...["QR", "REQUEST", "INVOICE", "RECEIPT"].map(kind => ["TEMPLATE_" + kind, "admin_enquiry"]),
  ]) {
    clearSettings();
    configure();
    process.env.GM_WHATSAPP_TEMPLATE_ENQUIRY = "admin_enquiry";
    process.env["GM_WHATSAPP_" + key] = invalid;
    assert.equal(enquiryCloudReady(), false);
    await assert.rejects(sendEnquiryAlert(enquiry, transport), safeError(false));
  }
  assert.equal(calls.length, 0);
});

test("an enquiry sends only the reference in one template body and never uploads a file", async () => {
  configure();
  process.env.GM_WHATSAPP_TEMPLATE_ENQUIRY = "admin_enquiry";
  process.env.GM_WHATSAPP_LANGUAGE = "ms";
  process.env.GM_WHATSAPP_API_VERSION = "v26.0";
  assert.equal(enquiryCloudReady(), true);
  const { calls, transport } = fakeGraph();
  const extra = { ...enquiry, name: "Private", contact: "renter@example.test", message: "Private details" };
  assert.deepEqual(await sendEnquiryAlert(extra, transport), { messageId: "wamid.example+123=" });
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url, "https://graph.facebook.com/v26.0/123456789/messages");
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.equal(init.cache, "no-store");
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(new Headers(init.headers).get("authorization"), "Bearer stub-only-token");
  assert.equal(new Headers(init.headers).get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(init.body)), {
    messaging_product: "whatsapp", recipient_type: "individual", to: enquiry.number, type: "template",
    template: {
      name: "admin_enquiry", language: { code: "ms" },
      components: [{ type: "body", parameters: [{ type: "text", text: enquiry.reference }] }],
    },
  });
});

test("enquiry alerts reject malformed references and unnormalised or invalid recipients before sending", async () => {
  configure();
  process.env.GM_WHATSAPP_TEMPLATE_ENQUIRY = "admin_enquiry";
  const { calls, transport } = fakeGraph();
  for (const number of ["", "111111111", "601111", "60312345678", "0120009999", "+60120009999", "6012 000 9999"]) {
    await assert.rejects(sendEnquiryAlert({ ...enquiry, number }, transport), safeError(false));
  }
  for (const reference of ["EN-abcdef123456", "EN-ABCDEF12345", "EN-ABCDEF1234567", input.reference]) {
    await assert.rejects(sendEnquiryAlert({ ...enquiry, reference }, transport), safeError(false));
  }
  assert.equal(calls.length, 0);
});

test("enquiry provider failures are redacted and ambiguous outcomes never retry", async () => {
  configure();
  process.env.GM_WHATSAPP_TEMPLATE_ENQUIRY = "admin_enquiry";
  for (const [uncertain, reply] of [
    [false, () => Response.json({ error: "secret provider detail" }, { status: 400 })],
    [false, () => new Response(null, { status: 429 })],
    [true, () => new Response(null, { status: 408 })],
    [true, () => new Response(null, { status: 503 })],
    [true, () => { throw new DOMException("secret provider detail", "TimeoutError"); }],
    [true, () => new Response("not JSON")],
    [true, () => Response.json({ messages: [] })],
  ] as const) {
    let count = 0;
    await assert.rejects(sendEnquiryAlert(enquiry, async () => {
      count++;
      return reply();
    }), safeError(uncertain));
    assert.equal(count, 1);
  }
});
