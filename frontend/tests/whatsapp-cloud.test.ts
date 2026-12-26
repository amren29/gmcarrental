import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { CloudError, cloudMode, sendCloudDocument } from "../src/lib/server/whatsapp-cloud";

const input = {
  kind: "invoice" as const,
  reference: "GM-ABCD12345678",
  number: "60120009999",
  filename: "GM-ABCD12345678-invoice.pdf",
  caption: "Your invoice for booking GM-ABCD12345678.",
  pdf: new TextEncoder().encode("%PDF-1.7\nTest document\n%%EOF"),
};

// The Node test runner isolates this file. Never use inherited credentials or a real transport.
function clearSettings() {
  for (const name of ["TOKEN", "PHONE_ID", "API_VERSION", "LANGUAGE", "TEMPLATE_REQUEST", "TEMPLATE_INVOICE", "TEMPLATE_RECEIPT"]) {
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
