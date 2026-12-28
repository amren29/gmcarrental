import { randomUUID } from "node:crypto";
import type { Client, Transaction } from "@libsql/client";
import sharp from "sharp";
import { z } from "zod";
import { readJson } from "./public-api";
import { referenceSchema, RequestError } from "./requests";
import { sessionUser } from "./security";

const fileLimit = 3 * 1024 * 1024;
const bodyLimit = fileLimit + 32 * 1024;
const slipLimit = 5;
const target = z.strictObject({ reference: referenceSchema, id: z.uuid() });
const upload = z.strictObject({
  reference: referenceSchema,
  note: z.string().max(80).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u).trim().default(""),
  file: z.instanceof(File),
});

async function authenticate(db: Client | Transaction, token: string) {
  const actor = await sessionUser(db, token);
  if (!actor) throw new RequestError(401, "Sign in again to manage payment slips.");
  return actor;
}

function sameOrigin(request: Request) {
  const url = new URL(request.url);
  const expected = url.protocol + "//" + (request.headers.get("host") || url.host);
  const site = request.headers.get("sec-fetch-site");
  if (request.headers.get("origin") !== expected || (site && site !== "same-origin")) {
    throw new RequestError(403, "Use the booking’s payment slips panel.");
  }
}

async function readUpload(request: Request) {
  sameOrigin(request);
  const type = request.headers.get("content-type") ?? "";
  if (!request.body || !/^multipart\/form-data\s*;/i.test(type)) {
    throw new RequestError(415, "Choose a slip image using the upload form.");
  }
  const tooLarge = new RequestError(413, "Choose a slip image up to 3 MB.");
  if (Number(request.headers.get("content-length")) > bodyLimit) throw tooLarge;
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > bodyLimit) {
      await reader.cancel();
      throw tooLarge;
    }
    chunks.push(new Uint8Array(value));
  }
  try {
    const form = await new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData();
    const keys = Array.from(form.keys());
    if (keys.length !== new Set(keys).size) throw Error();
    const values = upload.parse(Object.fromEntries(form));
    if (values.file.size > fileLimit) throw tooLarge;
    return values;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, "Check the booking, transfer reference and slip image.");
  }
}

async function normalize(file: File) {
  const invalid = new RequestError(400, "Choose a clear, single JPG, PNG or WebP slip image.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const raster = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
    bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ||
    (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP");
  if (!raster || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw invalid;
  try {
    const source = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
    const info = await source.metadata();
    if ("image/" + info.format !== file.type || (info.pages ?? 1) !== 1) throw invalid;
    // Save only a new WebP raster. Camera metadata and original filenames never leave the upload handler.
    for (const [size, quality] of [[1800, 90], [1400, 82], [1100, 77]]) {
      const data = await source.clone().autoOrient().flatten({ background: "#fff" })
        .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer();
      if (data.length <= 480 * 1024) return data;
    }
  } catch {
    throw invalid;
  }
  throw new RequestError(400, "Crop the image to the payment slip and try again.");
}

async function list(db: Client | Transaction, reference: string, canDelete: boolean) {
  // Active and returned bookings still have a confirmed request with a separate handover.
  const { rows } = await db.execute({
    sql: `SELECT r.status, s.id, s.note, s.created_at, u.name
          FROM rental_requests r LEFT JOIN booking_payment_slips s ON s.reference = r.reference
          LEFT JOIN staff_users u ON u.id = s.created_by
          WHERE r.reference = ? ORDER BY s.created_at DESC, s.id DESC`,
    args: [reference],
  });
  if (!rows.length) throw new RequestError(404, "Booking not found.");
  if (!["confirmed", "cancelled"].includes(String(rows[0].status))) {
    throw new RequestError(409, "Confirm the booking before uploading payment slips.");
  }
  return {
    reference, canDelete, limit: slipLimit,
    slips: rows.filter(row => row.id !== null).map(row => ({
      id: String(row.id), note: String(row.note), createdAt: String(row.created_at),
      by: row.name ? String(row.name) : "Former staff",
    })),
  };
}

export type PaymentSlipList = Awaited<ReturnType<typeof list>>;

export async function listSlips(db: Client, token: string, reference: string) {
  const actor = await authenticate(db, token);
  const ref = referenceSchema.safeParse(reference);
  if (!ref.success) throw new RequestError(400, "Choose a valid booking.");
  return list(db, ref.data, actor.id === "superadmin" && actor.role === "admin");
}

export async function readSlip(db: Client, token: string, reference: string, id: string) {
  await authenticate(db, token);
  const parsed = target.safeParse({ reference, id });
  if (!parsed.success) throw new RequestError(400, "Choose a valid payment slip.");
  const result = await db.execute({
    sql: `SELECT s.data FROM booking_payment_slips s JOIN rental_requests r ON r.reference = s.reference
          WHERE s.reference = ? AND s.id = ? AND r.status IN ('confirmed','cancelled')`,
    args: [parsed.data.reference, id],
  });
  const bytes = result.rows[0]?.data;
  if (!(bytes instanceof ArrayBuffer)) throw new RequestError(404, "Payment slip not found.");
  return new Uint8Array(bytes);
}

type Change = { action: "upload"; reference: string; note: string; data: Buffer } |
  { action: "delete"; reference: string; id: string };

async function changeSlips(db: Client, token: string, change: Change) {
  const tx = await db.transaction("write");
  const { reference } = change;
  try {
    const actor = await authenticate(tx, token);
    const owner = actor.id === "superadmin" && actor.role === "admin";
    if (change.action === "delete") {
      if (!owner) throw new RequestError(403, "Only the Super Admin can delete a payment slip.");
      const result = await tx.execute({
        sql: "DELETE FROM booking_payment_slips WHERE reference = ? AND id = ?",
        args: [reference, change.id],
      });
      if (result.rowsAffected !== 1) throw new RequestError(404, "Payment slip not found.");
    } else {
      // Check capacity and duplicates under the write lock, including simultaneous uploads.
      const current = await list(tx, reference, owner);
      if (current.slips.length >= slipLimit) throw new RequestError(409, "This booking already has five slips.");
      const result = await tx.execute({
        sql: `INSERT INTO booking_payment_slips (id, reference, data, note, created_at, created_by)
              SELECT * FROM (SELECT ? AS id, ? AS reference, ? AS data, ? AS note, ? AS created_at, ? AS created_by) c
              WHERE NOT EXISTS (SELECT 1 FROM booking_payment_slips s WHERE s.reference = c.reference AND s.data = c.data)`,
        args: [randomUUID(), reference, change.data, change.note, new Date().toISOString(), actor.id],
      });
      if (result.rowsAffected !== 1) throw new RequestError(409, "This slip is already attached to the booking.");
    }
    const updated = await list(tx, reference, owner);
    await tx.commit();
    return updated;
  } finally {
    tx.close();
  }
}

export async function uploadSlip(db: Client, token: string, request: Request) {
  await authenticate(db, token);
  const { reference, file, note } = await readUpload(request);
  return changeSlips(db, token, { action: "upload", reference, note, data: await normalize(file) });
}

export async function deleteSlip(db: Client, token: string, request: Request) {
  sameOrigin(request);
  const parsed = target.safeParse(await readJson(request));
  if (!parsed.success) throw new RequestError(400, "Choose a payment slip from this booking.");
  return changeSlips(db, token, { action: "delete", ...parsed.data });
}
