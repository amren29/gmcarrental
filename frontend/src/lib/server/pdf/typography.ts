// Fontkit's Indic shaping engine uses the generator runtime.
import "regenerator-runtime/runtime";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import { RequestError } from "../requests";

export const ink = rgb(16 / 255, 46 / 255, 38 / 255);
export const muted = rgb(76 / 255, 101 / 255, 92 / 255);
export const white = rgb(1, 1, 1);
export const lime = rgb(211 / 255, 250 / 255, 98 / 255);
export const pale = rgb(241 / 255, 246 / 255, 241 / 255);
export const line = rgb(215 / 255, 226 / 255, 219 / 255);
export const width = 595;
export const height = 842;

export async function typography(pdf: PDFDocument, names: string[]) {
  pdf.registerFontkit(fontkit);
  async function load(filename: string) {
    const path = join(process.cwd(), "src/lib/server/pdf/fonts", filename + ".ttf");
    // Preserve composite glyphs. Only load additional scripts when used by this booking.
    const font = await pdf.embedFont(await readFile(path), { subset: false });
    return { font, chars: new Set(font.getCharacterSet()) };
  }
  const [regular, bold] = await Promise.all([load("regular"), load("bold")]);
  const fonts = [regular];
  const sample = names.join("").normalize("NFC");
  if (/[\u0100-\u024f\u0300-\u036f\u1e00-\u1eff]/u.test(sample)) fonts.push(await load("extended"));
  if (/[\u0b80-\u0bff]/u.test(sample)) fonts.push(await load("tamil"));
  if (/[\u3000-\u9fff\uff00-\uffef]/u.test(sample)) fonts.push(await load("chinese"));

  function runs(value: string, heavy: boolean) {
    const spans: { font: PDFFont; value: string }[] = [];
    for (const c of value.normalize("NFC")) {
      const code = c.codePointAt(0)!;
      const chosen = heavy && bold.chars.has(code) ? bold : fonts.find(f => f.chars.has(code));
      if (!chosen) throw new RequestError(422, "The PDF cannot print one of the characters. Please check the customer, vehicle and payment details.");
      const last = spans[spans.length - 1];
      if (last?.font === chosen.font) last.value += c;
      else spans.push({ font: chosen.font, value: c });
    }
    return spans;
  }

  function measure(value: string, size: number, heavy: boolean) {
    return runs(value, heavy).reduce((sum, span) => sum + span.font.widthOfTextAtSize(span.value, size), 0);
  }

  function text(page: PDFPage, value: string, x: number, y: number, size = 10, heavy = false, color = ink, right = false) {
    if (right) x -= measure(value, size, heavy);
    for (const span of runs(value, heavy)) {
      page.drawText(span.value, { x, y: height - y, size, color, font: span.font });
      x += span.font.widthOfTextAtSize(span.value, size);
    }
  }

  function wrap(value: string, max: number, size: number, heavy = false) {
    const rows: string[] = [];
    let row = "";
    for (const word of value.normalize("NFC").trim().split(/\s+/u)) {
      const next = row ? row + " " + word : word;
      if (measure(next, size, heavy) <= max) {
        row = next;
        continue;
      }
      if (row) rows.push(row);
      row = "";
      for (const c of word) {
        if (measure(row + c, size, heavy) > max) {
          rows.push(row);
          row = "";
        }
        row += c;
      }
    }
    if (row) rows.push(row);
    return rows;
  }
  return { text, wrap };
}

export type TypeTools = Awaited<ReturnType<typeof typography>>;
