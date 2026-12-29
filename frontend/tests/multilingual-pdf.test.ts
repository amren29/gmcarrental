import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import fontkit from "@pdf-lib/fontkit";
import { randomUUID } from "node:crypto";
import { createClient } from "@libsql/client";
import { PDFDocument, PDFRawStream } from "pdf-lib";
import sharp from "sharp";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { getFinanceReport } from "../src/lib/server/finance";
import { initialize } from "../src/lib/server/database";
import { financePdf } from "../src/lib/server/finance-pdf";
import { addRequest, changeStatus } from "../src/lib/server/requests";
import { renderPaymentImage } from "../src/lib/server/payment-image";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { documentData } from "../src/lib/server/pdf/data";
import { renderDocument } from "../src/lib/server/pdf/render";
import { additionalFonts, glyphRuns } from "../src/lib/server/pdf/font-runs";
import { customerFields } from "./request-fields";

test("Korean uses real glyphs, while a missing supplementary symbol has an explicit code", async () => {
  const name = "김민준🪷한글";
  const files = additionalFonts(name);
  assert.deepEqual(files, ["NanumGothic-Regular"]);
  const font = fontkit.create(await readFile("src/lib/server/pdf/fonts/" + files[0] + ".ttf"));
  const spans = glyphRuns(name, [font], (face, code) => face.hasGlyphForCodePoint(code));
  assert.deepEqual(spans.map(({ value, fallback }) => [value, fallback]),
    [["김민준", false], ["[U+1FAB7]", true], ["한글", false]]);
  assert.deepEqual(additionalFonts("Aina Lim"), []);
});

for (const name of ["김민준 한글", "Aina 🪷"]) {
  test("accepted name renders in all customer PDFs and report even outside the collection period · " + name, async t => {
    const db = await initialize(createClient({ url: "file::memory:" }));
    t.after(() => db.close());
    const { reference } = await addRequest(db, {
      requestId: randomUUID(), name, vehicleId: "v1", revision: 0,
      phone: "0120000000", trip: defaultTrip(), ...customerFields,
    });
    assert.equal(await changeStatus(db, reference, "confirmed"), "updated");
    const { version } = await readPayments(db, reference);
    await recordPayment(db, {
      reference, version, requestId: randomUUID(), kind: "advance", amount: "30",
      method: "Cash", paidOn: malaysiaToday(), note: "",
    });
    const invoice = await documentData(db, reference, "invoice");
    const receipt = await documentData(db, reference, "receipt");
    assert.equal(invoice.booking.name, name);
    const request = {
      ...invoice, type: "request" as const, number: "REQ-" + reference.slice(3),
      instructions: {
        bank: "Sample bank", holder: "Test only", account: "00000", qr: null,
        amount: 1000, purpose: "advance" as const,
      },
    };
    for (const data of [invoice, receipt, request]) {
      const bytes = await renderDocument(data);
      const doc = await PDFDocument.load(bytes);
      assert.equal(doc.getPageCount(), 1);
      assert.ok(doc.getTitle()?.includes(data.number));
      assert.ok(bytes.length < 1_000_000, "A short name should fit within the document size budget");
      if (data.type === "invoice" && name.includes("한글")) {
        // Subsetting Nanum loses composite glyphs even though the PDF text is extractable.
        const original = await readFile("src/lib/server/pdf/fonts/NanumGothic-Regular.ttf");
        assert.ok(doc.context.enumerateIndirectObjects().some(([, obj]) =>
          obj instanceof PDFRawStream && obj.getContents().length > 100_000 &&
          inflateSync(obj.getContents()).equals(original)), "The complete Hangul font must be embedded");
      }
    }
    // Only merchant and vehicle data appear on the WhatsApp payment image.
    const qr = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } }).png().toBuffer();
    const png = await renderPaymentImage({ ...request, instructions: { ...request.instructions, holder: name, qr } });
    assert.equal((await sharp(png).metadata()).format, "png");
    for (const date of [malaysiaToday(), "2020-01-01"]) {
      const report = await getFinanceReport(db, { from: date, to: date, group: "day" });
      assert.equal(report.outstanding[0].customer, name);
      const doc = await PDFDocument.load(await financePdf(report));
      assert.ok(doc.getPageCount() > 0);
    }
  });
}
