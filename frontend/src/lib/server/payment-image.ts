import "regenerator-runtime/runtime";
import fontkit, { type Font } from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { dayLabel, timeLabel } from "../format-trip";
import { formatSen } from "../payments";
import type { CustomerDocument } from "./pdf/data";
import { RequestError } from "./requests";

const width = 1080;
const ink = "#102e26";
const lime = "#d3fa62";
const muted = "#48665c";
const center = width / 2;
const margin = 60;
const right = width - margin;

async function lettering(sample: string) {
  const load = async (name: string) =>
    fontkit.create(await readFile(join(process.cwd(), "src/lib/server/pdf/fonts", name + ".ttf")));
  const [regular, bold] = await Promise.all([load("regular"), load("bold")]);
  const fonts = [regular];
  if (/[\u0100-\u024f\u0300-\u036f\u1e00-\u1eff]/u.test(sample)) fonts.push(await load("extended"));
  if (/[\u0b80-\u0bff]/u.test(sample)) fonts.push(await load("tamil"));
  if (/[\u3000-\u9fff\uff00-\uffef]/u.test(sample)) fonts.push(await load("chinese"));

  // Shape with the same local fonts as the PDFs. The SVG only contains trusted
  // glyph paths and coordinates, never merchant text or external font URLs.
  function shape(value: string, heavy: boolean) {
    const parts: { font: Font; value: string }[] = [];
    for (const c of value.normalize("NFC")) {
      const code = c.codePointAt(0)!;
      const font = heavy && bold.hasGlyphForCodePoint(code) ? bold : fonts.find(f => f.hasGlyphForCodePoint(code));
      if (!font) throw new RequestError(422, "Check the characters in the vehicle and bank details before preparing the image.");
      const last = parts.at(-1);
      if (last?.font === font) last.value += c;
      else parts.push({ font, value: c });
    }
    const runs = parts.map(({ font, value }) => ({ run: font.layout(value), units: font.unitsPerEm }));
    const length = runs.reduce((sum, { run, units }) => sum + run.advanceWidth / units, 0);
    return { runs, length };
  }

  function text(value: string, x: number, y: number, size: number, color = ink, heavy = true, max = right - margin) {
    const { runs, length } = shape(value, heavy);
    size = Math.min(size, max / length);
    if (x === center) x -= length * size / 2;
    else if (x === right) x -= length * size;
    let svg = "";
    for (const { run, units } of runs) {
      const scale = size / units;
      svg += `<g fill="${color}" transform="translate(${x} ${y}) scale(${scale} ${-scale})">`;
      let advance = 0;
      run.glyphs.forEach((glyph, i) => {
        const { xOffset, yOffset, xAdvance } = run.positions[i];
        const d = glyph.path.toSVG();
        if (d) svg += `<path transform="translate(${advance + xOffset} ${yOffset})" d="${d}"/>`;
        advance += xAdvance;
      });
      x += advance * scale;
      svg += "</g>";
    }
    return svg;
  }

  function lines(value: string, size: number, max: number) {
    const rows: string[] = [];
    let row = "";
    for (const word of value.trim().split(/\s+/u)) {
      const next = row ? row + " " + word : word;
      if (shape(next, true).length * size <= max) {
        row = next;
        continue;
      }
      if (row) rows.push(row);
      row = "";
      for (const { segment } of new Intl.Segmenter().segment(word)) {
        if (row && shape(row + segment, true).length * size > max) {
          rows.push(row);
          row = "";
        }
        row += segment;
      }
    }
    if (row) rows.push(row);
    return rows;
  }
  return { text, lines };
}

async function merchantImage(bytes: Uint8Array) {
  try {
    if (!Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error();
    const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if (meta.format !== "png" || (meta.pages ?? 1) !== 1) throw new Error();
    // Keep the complete merchant artwork, including its original border and logo.
    return await image.resize({ width: 810, height: 840, fit: "inside", kernel: "nearest" })
      .png().toBuffer({ resolveWithObject: true });
  } catch {
    throw new RequestError(422, "Check the saved merchant QR image in Payment setup.");
  }
}

export async function renderPaymentImage(data: Extract<CustomerDocument, { type: "request" }>): Promise<Uint8Array> {
  const { amount, purpose, qr, bank, account, holder } = data.instructions;
  const { vehicleName, trip, reference, summary } = data.booking;
  if (!qr) throw new RequestError(409, "Add a merchant QR in Payment setup first.");
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > summary.balance) {
    throw new RequestError(400, "Check the requested rental amount.");
  }
  const [image, { text, lines }] = await Promise.all([
    merchantImage(qr), lettering([vehicleName, bank, holder].join(" ").normalize("NFC")),
  ]);
  const top = 378;
  let y = top + image.info.height + 59;
  const rows = [
    ["Payment reference", reference],
    ...(account ? [["Bank", bank], ["Account holder", holder], ["Account number", account]] : []),
    ["Balance after transfer", formatSen(summary.balance - amount)],
  ];
  const panelTop = y;
  let details = "";
  for (const [label, value] of rows) {
    const size = label === "Payment reference" ? 42 : 36;
    const values = label === "Bank" || label === "Account holder" ? lines(value, size, 590) : [value];
    if (y > panelTop) details += `<path stroke="#d3e2d9" stroke-width="2" d="M60 ${y}h960"/>`;
    y += 55;
    details += text(label, margin, y, 32, muted, false, 340);
    for (const [i, row] of values.entries()) {
      if (i) y += 50;
      details += text(row, right, y, size, ink, true, 590);
    }
    y += 30;
  }
  const panelEnd = y;
  for (const line of lines(vehicleName, 37, 950)) {
    y += 55;
    details += text(line, center, y, 37);
  }
  const start = dayLabel(trip.pickupDate) + " · " + timeLabel(trip.pickupTime);
  const end = dayLabel(trip.returnDate) + " · " + timeLabel(trip.returnTime);
  details += text(start + "   –   " + end + "   (Sabah)", center, y + 50, 32, muted, false);
  const height = Math.max(y + 196, 1370);
  const background = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="white"/>
    <rect width="100%" height="318" fill="${ink}"/>
    <path fill="${lime}" transform="translate(60 45) scale(1.65)" d="M35 0H17C11 0 6 4 4.5 10L2.75 17C1.25 23 4 27 10 27H28L32 11H18L16.75 16H23.75L22.5 21H12.5C10 21 8.9 19.4 9.5 17L11.25 10C11.85 7.6 13.75 6 16.25 6H33.5Z M31 27L38 0H46L50.7 13L62 0H70L63 27H56L60.2 11L47.5 25L42 11L38 27Z"/>
    ${text("Car Rental", 188, 86, 40, "white")}
    ${text("Payment request", right, 85, 36, "white")}
    <path stroke="#446259" stroke-width="2" d="M60 126h960"/>
    ${text(purpose === "advance" ? "Booking deposit" : "Rental balance", center, 188, 39, "white", false)}
    ${text(formatSen(amount), center, 281, 91, lime)}
    <rect width="100%" y="318" height="7" fill="${lime}"/>
    <rect width="100%" y="${panelTop}" height="${panelEnd - panelTop}" fill="#eff6f1"/>
    ${details}
    <rect width="100%" y="${height - 98}" height="98" fill="${ink}"/>
    ${text("Please send proof of transfer with your booking reference.", center, height - 38, 32, "white")}
  </svg>`;
  const png = await sharp(Buffer.from(background))
    .composite([{ input: image.data, top, left: Math.round((width - image.info.width) / 2) }])
    .removeAlpha().png({ palette: false, compressionLevel: 9 }).toBuffer();
  if (png.length > 4_000_000) throw new RequestError(422, "Choose a smaller QR image in Payment setup.");
  return png;
}
