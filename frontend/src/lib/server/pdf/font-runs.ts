// Keep payment images and PDFs on the same character coverage. Select the
// optional fonts only for the text that appears in this particular document.
export function additionalFonts(sample: string) {
  const names: string[] = [];
  if (/[\u0100-\u024f\u0300-\u036f\u1e00-\u1eff]/u.test(sample)) names.push("extended");
  if (/[\u0b80-\u0bff]/u.test(sample)) names.push("tamil");
  if (/[\u3000-\u9fff\uff00-\uffef]/u.test(sample)) names.push("chinese");
  if (/\p{Script=Hangul}/u.test(sample)) names.push("NanumGothic-Regular");
  return names;
}

export function glyphRuns<T>(value: string, faces: T[], supports: (face: T, code: number) => boolean) {
  const spans: { face: T; value: string; fallback: boolean }[] = [];
  for (const c of value.normalize("NFC")) {
    const code = c.codePointAt(0)!;
    const face = faces.find(f => supports(f, code));
    if (!face) {
      // Preserve the exact code point, including supplementary characters.
      // Never silently strip an unfamiliar part of a customer's or payee's name.
      const hex = code.toString(16).toUpperCase().padStart(4, "0");
      spans.push({ face: faces[0], value: "[U+" + hex + "]", fallback: true });
      continue;
    }
    const last = spans.at(-1);
    if (last && !last.fallback && last.face === face) last.value += c;
    else spans.push({ face, value: c, fallback: false });
  }
  return spans;
}
