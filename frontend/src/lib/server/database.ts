import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type Client } from "@libsql/client";

export async function initialize(db: Client) {
  await db.batch([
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
