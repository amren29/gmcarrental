import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { VEHICLES } from "../catalogue";

export async function initialize(db: Client) {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS fleet_cars (
      id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0,
      details TEXT NOT NULL, last_edit TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS fleet_photos (
      id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES fleet_cars(id), data BLOB NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS photo_owner ON fleet_photos(vehicle_id)",
    // Preserve the original vehicle IDs referenced by earlier rentals. Never overwrite staff edits.
    {
      sql: `INSERT OR IGNORE INTO fleet_cars (id, details) VALUES ${VEHICLES.map(() => "(?, ?)").join(", ")}`,
      args: VEHICLES.flatMap(car => [car.id, JSON.stringify(car)]),
    },
    `CREATE TABLE IF NOT EXISTS rental_requests (
      reference TEXT PRIMARY KEY,
      request_id TEXT UNIQUE NOT NULL,
      fingerprint TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      starts TEXT NOT NULL,
      ends TEXT NOT NULL CHECK (ends > starts),
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','confirmed','declined','cancelled')),
      details TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS booked_dates
      ON rental_requests(vehicle_id, starts, ends) WHERE status = 'confirmed'`,
    // A separate, append-only ledger keeps every receipt intact across booking edits.
    `CREATE TABLE IF NOT EXISTS booking_payments (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL REFERENCES rental_requests(reference),
      kind TEXT NOT NULL CHECK(kind IN ('advance','rental','security','refund','release')),
      amount_sen INTEGER NOT NULL CHECK(typeof(amount_sen) = 'integer' AND amount_sen > 0),
      method TEXT NOT NULL,
      paid_on TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS payments_by_booking ON booking_payments(reference, paid_on)`,
    `CREATE TABLE IF NOT EXISTS payment_settings (
      id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL,
      bank TEXT NOT NULL, holder TEXT NOT NULL, account TEXT NOT NULL, qr BLOB
    )`,
    "INSERT OR IGNORE INTO payment_settings(id,revision,bank,holder,account,qr) VALUES (1,0,'','','',NULL)",
    `CREATE TABLE IF NOT EXISTS whatsapp_sends (
      id TEXT PRIMARY KEY, reference TEXT NOT NULL REFERENCES rental_requests(reference),
      fingerprint TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('sending','accepted','unknown','failed')),
      created_at INTEGER NOT NULL, message_id TEXT
    )`,
    "CREATE INDEX IF NOT EXISTS whatsapp_recent ON whatsapp_sends(fingerprint,created_at)",
    `CREATE TABLE IF NOT EXISTS rental_handovers (
      reference TEXT PRIMARY KEY REFERENCES rental_requests(reference),
      out_at TEXT NOT NULL,
      out_km INTEGER NOT NULL CHECK(out_km >= 0),
      out_fuel INTEGER NOT NULL CHECK(out_fuel BETWEEN 0 AND 100),
      out_notes TEXT NOT NULL,
      in_at TEXT,
      in_km INTEGER CHECK(in_km >= out_km),
      in_fuel INTEGER CHECK(in_fuel BETWEEN 0 AND 100),
      in_notes TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS vehicle_blocks (
      id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL,
      starts TEXT NOT NULL, ends TEXT NOT NULL CHECK(ends > starts),
      reason TEXT NOT NULL, created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS blocked_dates ON vehicle_blocks (vehicle_id, starts, ends)`,
    `CREATE TABLE IF NOT EXISTS staff_sessions (
      digest TEXT PRIMARY KEY, expires INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS request_limits (
      bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL
    )`,
  ], "write");
  return db;
}

export function staffPassword() {
  const password = process.env.GM_ADMIN_PASSWORD;
  if (!password || password.trim().length < 16) throw new Error("Staff access is not configured");
  return password;
}

async function connect() {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  let db: Client;
  // Never fall back to ephemeral local storage on a serverless deployment.
  if (url || authToken || process.env.VERCEL) {
    if (!url || !/^(libsql|https):\/\//.test(url) || !authToken) {
      throw new Error("Remote database is not configured");
    }
    db = createClient({ url, authToken });
  } else {
    const file = process.env.GM_LOCAL_DB || "./data/gm.db";
    if (/^[a-z]+:/i.test(file)) throw new Error("GM_LOCAL_DB must be a file path");
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    db = createClient({ url: pathToFileURL(file).href, timeout: 5000 });
  }
  try {
    return await initialize(db);
  } catch (error) {
    db.close();
    throw error;
  }
}

let connection: Promise<Client> | undefined;
export function database() {
  staffPassword();
  connection ??= connect().catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}
