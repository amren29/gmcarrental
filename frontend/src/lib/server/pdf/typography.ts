// Fontkit's Indic shaping engine uses the generator runtime.
import "regenerator-runtime/runtime";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type PDFDocument, type PDFPage, rgb } from "pdf-lib";
import { additionalFonts, glyphRuns } from "./font-runs";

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
    // Keep composite glyphs intact. Subsetting can leave Hangul blank in PDF readers.
    const font = await pdf.embedFont(await readFile(path), { subset: false });
    return { font, chars: new Set(font.getCharacterSet()) };
  }
  const [regular, bold] = await Promise.all([load("regular"), load("bold")]);
  const extra = additionalFonts(names.join(" ").normalize("NFC"));
  const fonts = [regular, ...await Promise.all(extra.map(load))];
  const boldFonts = [bold, ...fonts];
  let fallbackUsed = false;

  function runs(value: string, size: number, heavy: boolean) {
    const spans = glyphRuns(value, heavy ? boldFonts : fonts, (face, code) => face.chars.has(code));
    return spans.map(({ face: { font }, value, fallback }) => {
      // Bound the width of each code label so a long unfamiliar name fits
      // within the existing customer, location, and transfer panels.
      const scale = fallback ? Math.min(size, 21 / font.widthOfTextAtSize(value, 1)) : size;
      return { font, value, size: scale, width: font.widthOfTextAtSize(value, scale), fallback };
    });
  }

  function measure(value: string, size: number, heavy: boolean) {
    return runs(value, size, heavy).reduce((sum, span) => sum + span.width, 0);
  }

  function text(page: PDFPage, value: string, x: number, y: number, size = 10, heavy = false, color = ink, right = false) {
    const spans = runs(value, size, heavy);
    if (right) x -= spans.reduce((sum, span) => sum + span.width, 0);
    for (const span of spans) {
      fallbackUsed ||= span.fallback;
      page.drawText(span.value, { x, y: height - y, size: span.size, color, font: span.font });
      x += span.width;
    }
  }

  function characterNote(page: PDFPage, x: number, y: number) {
    if (fallbackUsed) text(page, "Characters outside the available fonts appear as Unicode codes in brackets.", x, y, 8, false, muted);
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
  return { text, wrap, characterNote };
}

export type TypeTools = Awaited<ReturnType<typeof typography>>;
