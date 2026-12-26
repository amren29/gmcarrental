import { timingSafeEqual } from "node:crypto";
import type { Client, Row } from "@libsql/client";
import sharp from "sharp";
import { z } from "zod";
import { staffPassword } from "./database";
import { checkLimit, digest } from "./security";

export type PaymentSettings = {
  revision: number;
  bank: string;
  holder: string;
  account: string;
  qr: Uint8Array | null;
};

export class PaymentSettingsError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const columns = "revision, bank, holder, account, qr";
const maxFile = 3 * 1024 * 1024;
const maxBody = maxFile + 32 * 1024;

function settingsFrom(row: Row): PaymentSettings {
  if (!row || (row.qr !== null && !(row.qr instanceof ArrayBuffer))) {
    throw new Error("Missing or unreadable payment settings");
  }
  return {
    revision: Number(row.revision), bank: String(row.bank), holder: String(row.holder),
    account: String(row.account), qr: row.qr ? new Uint8Array(row.qr) : null,
  };
}

export async function readPaymentSettings(db: Client): Promise<PaymentSettings> {
  const result = await db.execute(`SELECT ${columns} FROM payment_settings WHERE id = 1`);
  return settingsFrom(result.rows[0]);
}

// Only the authenticated editor receives an inline image. There is no public QR URL.
export function editorSettings(settings: PaymentSettings) {
  return { ...settings, qr: settings.qr ? "data:image/png;base64," + Buffer.from(settings.qr).toString("base64") : null };
}

async function readForm(request: Request) {
  const { headers, body } = request;
  const url = new URL(request.url);
  const site = headers.get("sec-fetch-site");
  const expected = url.protocol + "//" + (headers.get("host") || url.host);
  if (headers.get("origin") !== expected || (site && site !== "same-origin")) {
    throw new PaymentSettingsError(403, "Save the payment details from the staff website.");
  }
  const type = headers.get("content-type") ?? "";
  if (!body || !/^multipart\/form-data\s*;/i.test(type)) {
    throw new PaymentSettingsError(415, "Use the payment setup form.");
  }
  const tooLarge = new PaymentSettingsError(413, "Choose a PNG or JPG up to 3 MB.");
  if (Number(headers.get("content-length")) > maxBody) throw tooLarge;

  // A streamed request can omit Content-Length. Enforce the bound before multipart parsing.
  const reader = body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBody) {
      await reader.cancel();
      throw tooLarge;
    }
    chunks.push(new Uint8Array(value));
  }
  try {
    const form = await new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData();
    const keys = Array.from(form.keys());
    if (keys.length !== new Set(keys).size) throw new Error();
    return form;
  } catch {
    throw new PaymentSettingsError(400, "Check your payment details and upload a single QR image.");
  }
}

const label = (max: number) => z.string().max(max).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u).trim();
const schema = z.strictObject({
  revision: z.string().regex(/^(0|[1-9]\d{0,14})$/).transform(Number),
  bank: label(60),
  holder: label(100),
  account: z.string().max(48).trim().transform(value => value.replace(/[ -]/g, "")),
  verified: z.literal("yes"),
  password: z.string().min(1).max(1024),
  qrAction: z.enum(["keep", "remove", "replace"]),
  qr: z.instanceof(File).optional(),
});

async function encodeQR(file: File) {
  const invalid = new PaymentSettingsError(400, "Choose a clear, single PNG or JPG of your merchant QR.");
  if (file.size > maxFile) throw new PaymentSettingsError(413, "Choose a PNG or JPG up to 3 MB.");
  if (!file.size || !["image/png", "image/jpeg"].includes(file.type)) throw invalid;
  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = file.type === "image/png" ? [137,80,78,71,13,10,26,10] : [255,216,255];
  if (!bytes.subarray(0, signature.length).equals(Buffer.from(signature))) throw invalid;
  try {
    const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if ("image/" + meta.format !== file.type || (meta.pages ?? 1) !== 1) throw invalid;
    // Preserve the surrounding quiet zone, strip metadata and flatten transparency onto white.
    const prepared = image.autoOrient().flatten({ background: "#fff" });
    for (const size of [1400, 1024]) {
      const png = await prepared.clone()
        .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
        .png({ compressionLevel: 9 }).toBuffer();
      if (png.byteLength <= 400 * 1024) return png;
    }
  } catch {
    throw invalid;
  }
  throw new PaymentSettingsError(400, "Use a cleaner screenshot showing only the merchant QR and its full border.");
}

export async function savePaymentSettings(db: Client, request: Request): Promise<PaymentSettings> {
  const form = await readForm(request);
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw new PaymentSettingsError(400, "Check the payment details, verification and staff password.");
  const { revision, bank, holder, account, password, qrAction, qr } = parsed.data;
  if ((bank || holder || account) && (!bank || !holder || !/^\d{6,24}$/.test(account))) {
    throw new PaymentSettingsError(400, "Enter a bank, account holder and 6–24 digit account number, or clear all three fields.");
  }
  if ((qrAction === "replace") !== !!qr) {
    throw new PaymentSettingsError(400, "Select one image to replace the merchant QR.");
  }

  if (!await checkLimit(db, request.headers, "login")) {
    throw new PaymentSettingsError(429, "Too many attempts. Wait ten minutes and try again.");
  }
  if (!timingSafeEqual(digest(password), digest(staffPassword()))) {
    throw new PaymentSettingsError(403, "The staff password was incorrect. Please try again.");
  }
  const uploaded = qr ? await encodeQR(qr) : null;
  const result = await db.execute({
    sql: `UPDATE payment_settings SET revision = revision + 1, bank = ?, holder = ?, account = ?,
          qr = CASE WHEN ? = 'keep' THEN qr ELSE ? END
          WHERE id = 1 AND revision = ? RETURNING ${columns}`,
    args: [bank, holder, account, qrAction, uploaded, revision],
  });
  if (!result.rows.length) throw new PaymentSettingsError(409, "Payment details changed. Refresh and review the latest details before saving.");
  return settingsFrom(result.rows[0]);
}
