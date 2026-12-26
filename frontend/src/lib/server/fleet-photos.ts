import { randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import sharp from "sharp";

export class FleetError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const prefix = "/api/fleet-photos/";
const photoId = /^[a-f0-9]{32}$/;
const invalid = "Choose a valid JPG, PNG or WebP photo. Try a smaller photo if it won’t upload.";

// Only store a fresh, bounded WebP raster. No original filenames or camera metadata are persisted.
async function encode(file: File) {
  if (file.size < 1 || file.size > 700 * 1024 || !["image/jpeg", "image/webp", "image/png"].includes(file.type)) {
    throw new FleetError(400, invalid);
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const isRaster = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
    bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ||
    (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP");
  if (!isRaster) throw new FleetError(400, invalid);
  try {
    const picture = sharp(bytes, { limitInputPixels: 4_000_000, failOn: "warning" });
    const meta = await picture.metadata();
    if ("image/" + meta.format !== file.type || (meta.pages ?? 1) > 1) throw Error();
    for (const [width, quality] of [[1440, 85], [1080, 78], [800, 68]]) {
      const data = await picture.clone().autoOrient()
        .resize({ width, height: width, fit: "inside", withoutEnlargement: true })
        .webp({ quality }).toBuffer();
      if (data.length <= 320 * 1024) return data;
    }
  } catch {
    throw new FleetError(400, invalid);
  }
  throw new FleetError(400, invalid);
}

export async function prepareImages(order: string[], files: File[], previous: string[]) {
  const error = new FleetError(400, "Check the photos, remove duplicates and try again.");
  if (files.length > 4 || new Set(order).size !== order.length) throw error;
  const additions: { id: string; data: Buffer }[] = [];
  const images: string[] = [];
  for (const src of order) {
    if (previous.includes(src)) {
      images.push(src);
    } else {
      const match = /^upload:([0-3])$/.exec(src);
      if (!match || !files[Number(match[1])]) throw error;
      const id = randomBytes(16).toString("hex");
      additions.push({ id, data: await encode(files[Number(match[1])]) });
      images.push(prefix + id);
    }
  }
  if (additions.length !== files.length) throw error;
  const removed = previous.filter(src => src.startsWith(prefix) && !images.includes(src))
    .map(src => src.slice(prefix.length));
  return { images, additions, removed };
}

export async function fleetPhoto(db: Client, id: string, staff: boolean) {
  if (!photoId.test(id)) return null;
  const result = await db.execute({
    sql: `SELECT p.data FROM fleet_photos p JOIN fleet_cars c ON c.id = p.vehicle_id
          WHERE p.id = ? AND (? = 1 OR json_extract(c.details, '$.status') = 'available')`,
    args: [id, staff ? 1 : 0],
  });
  const data = result.rows[0]?.data;
  return data instanceof ArrayBuffer ? new Uint8Array(data) : null;
}

export async function servePhoto(db: Client, id: string, staff: boolean) {
  const bytes = await fleetPhoto(db, id, staff);
  if (!bytes) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(bytes, { headers: {
    "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff",
    "Cache-Control": staff ? "private, no-store" : "private, max-age=60, must-revalidate",
  } });
}
