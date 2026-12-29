import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { hashFormat, hashPassword } from "./security";
import { VEHICLES } from "../catalogue";
import { cancellationCutoff } from "./cancellation-policy";
import { paymentColumns, pickupBalances } from "./payment-sql";
import { DEFAULT_SETTINGS } from "../site-settings";

// Enforce the cutoff at the write, including requests from older deployments.
// The ledger already accounts for the old refund, so only test the increase.
function refundGuard(action: "insert" | "update") {
  const previous = action === "insert" ? "0" : "OLD.amount_sen";
  return `CREATE TRIGGER IF NOT EXISTS protect_rental_refund_${action} BEFORE ${action} ON booking_payments
    WHEN NEW.kind = 'refund' AND NEW.amount_sen > ${previous} AND EXISTS (
      SELECT 1 FROM (
        SELECT 100 * json_extract(r.details, '$.quote.total') AS rent, ${paymentColumns}
        FROM rental_requests r
        WHERE r.reference = NEW.reference AND r.status = 'confirmed' AND r.starts <= ${cancellationCutoff}
          AND NOT EXISTS (SELECT 1 FROM rental_handovers WHERE reference = r.reference)
      ) WHERE NEW.amount_sen - ${previous} > paid - rent
    )
    BEGIN SELECT RAISE(IGNORE); END`;
}

export async function initialize(db: Client, initialHash = "") {
  // An existing fleet can be intentionally empty after handover cleanup.
  const fleet = await db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fleet_cars'");
  await db.batch([
    `CREATE TABLE IF NOT EXISTS fleet_cars (
      id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0,
      details TEXT NOT NULL, last_edit TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS fleet_photos (
      id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL REFERENCES fleet_cars(id), data BLOB NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS photo_owner ON fleet_photos(vehicle_id)",
    ...(fleet.rows.length ? [] : [{
      sql: `INSERT OR IGNORE INTO fleet_cars (id, details) VALUES ${VEHICLES.map(() => "(?, ?)").join(", ")}`,
      args: VEHICLES.flatMap(car => [car.id, JSON.stringify(car)]),
    }]),
    // Older previews sharing this DB still insert v1–v8 at startup. Ignore those
    // seeds, including concurrent first connections. Staff create c-prefixed IDs.
    `CREATE TRIGGER IF NOT EXISTS skip_legacy_fleet_seed BEFORE INSERT ON fleet_cars
      WHEN NEW.id GLOB 'v[1-8]' AND NEW.revision = 0 AND NEW.last_edit IS NULL
      BEGIN SELECT RAISE(IGNORE); END`,
    `CREATE TABLE IF NOT EXISTS enquiries (
      reference TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL, contact TEXT NOT NULL, message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS enquiries_by_status ON enquiries(status, created_at DESC, reference DESC)",
    // The recipient is separate from public customer-service settings.
    `CREATE TABLE IF NOT EXISTS enquiry_alert_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1), revision INTEGER NOT NULL DEFAULT 0,
      number TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0, 1)),
      changed_by TEXT, changed_at TEXT, CHECK(enabled = 0 OR number <> '')
    )`,
    "INSERT OR IGNORE INTO enquiry_alert_settings(id) VALUES (1)",
    `CREATE TABLE IF NOT EXISTS enquiry_alerts (
      reference TEXT PRIMARY KEY REFERENCES enquiries(reference) ON DELETE CASCADE,
      settings_revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','sending','skipped','uncertain','failed','accepted')),
      attempted_at INTEGER, provider_id TEXT
    )`,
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
    // Older deployments may share the database and still offer late cancellation.
    `CREATE TRIGGER IF NOT EXISTS protect_confirmed_cancellation BEFORE UPDATE OF status ON rental_requests
      WHEN OLD.status = 'confirmed' AND NEW.status = 'cancelled' AND OLD.starts <= ${cancellationCutoff}
      BEGIN SELECT RAISE(IGNORE); END`,
    // Booking edits leave the active payment ledger intact.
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
    "CREATE INDEX IF NOT EXISTS payments_by_date ON booking_payments(paid_on, reference)",
    `CREATE TABLE IF NOT EXISTS booking_payment_slips (
      id TEXT PRIMARY KEY, reference TEXT NOT NULL REFERENCES rental_requests(reference) ON DELETE CASCADE,
      data BLOB NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS payment_slips_by_booking ON booking_payment_slips(reference, created_at)",
    // Keep a minimal correction trail, without staff notes or customer contact details.
    `CREATE TABLE IF NOT EXISTS booking_payment_voids (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL REFERENCES rental_requests(reference) ON DELETE CASCADE,
      kind TEXT NOT NULL, amount_sen INTEGER NOT NULL, paid_on TEXT NOT NULL,
      voided_at TEXT NOT NULL, voided_by TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS voids_by_booking ON booking_payment_voids(reference)`,
    // Edits keep the same payment ID. Preserve both values even if the entry is later deleted.
    `CREATE TABLE IF NOT EXISTS booking_payment_edits (
      id INTEGER PRIMARY KEY, reference TEXT NOT NULL REFERENCES rental_requests(reference) ON DELETE CASCADE,
      entry_id TEXT NOT NULL, kind TEXT NOT NULL,
      old_amount_sen INTEGER NOT NULL, old_paid_on TEXT NOT NULL, old_method TEXT NOT NULL,
      new_amount_sen INTEGER NOT NULL, new_paid_on TEXT NOT NULL, new_method TEXT NOT NULL,
      edited_at TEXT NOT NULL, edited_by TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS edits_by_booking ON booking_payment_edits(reference)`,
    `CREATE TABLE IF NOT EXISTS site_settings (
      id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, details TEXT NOT NULL
    )`,
    {
      sql: "INSERT OR IGNORE INTO site_settings(id,revision,details) VALUES (1,0,?)",
      args: [JSON.stringify(DEFAULT_SETTINGS)],
    },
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
    "CREATE INDEX IF NOT EXISTS whatsapp_booking ON whatsapp_sends(reference)",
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
    refundGuard("insert"),
    refundGuard("update"),
    // An override is created and consumed in the same transaction as the pickup.
    // Keep the rule at the database boundary for older deployments sharing this DB.
    `CREATE TABLE IF NOT EXISTS pickup_payment_overrides (
      reference TEXT PRIMARY KEY REFERENCES rental_requests(reference) ON DELETE CASCADE,
      actor_id TEXT NOT NULL CHECK(actor_id = 'superadmin'), actor_name TEXT NOT NULL, actor_username TEXT NOT NULL,
      reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 300),
      balance INTEGER NOT NULL CHECK(balance >= 0), deposit_due INTEGER NOT NULL CHECK(deposit_due >= 0),
      CHECK(balance > 0 OR deposit_due > 0)
    )`,
    `CREATE TRIGGER IF NOT EXISTS require_pickup_payment BEFORE INSERT ON rental_handovers
      WHEN NOT EXISTS (SELECT 1 FROM (${pickupBalances})
                       WHERE reference = NEW.reference AND balance = 0 AND deposit_due = 0)
       AND NOT EXISTS (SELECT 1 FROM pickup_payment_overrides WHERE reference = NEW.reference)
      BEGIN SELECT RAISE(IGNORE); END`,
    `CREATE TRIGGER IF NOT EXISTS remove_pickup_override AFTER DELETE ON rental_handovers
      BEGIN DELETE FROM pickup_payment_overrides WHERE reference = OLD.reference; END`,
    `CREATE TABLE IF NOT EXISTS vehicle_blocks (
      id TEXT PRIMARY KEY, vehicle_id TEXT NOT NULL,
      starts TEXT NOT NULL, ends TEXT NOT NULL CHECK(ends > starts),
      reason TEXT NOT NULL, created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS blocked_dates ON vehicle_blocks (vehicle_id, starts, ends)`,
    `CREATE TABLE IF NOT EXISTS staff_sessions (
      digest TEXT PRIMARY KEY, expires INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS staff_users (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','staff')), password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), revision INTEGER NOT NULL DEFAULT 0,
      CHECK(id <> 'superadmin' OR (active = 1 AND role = 'admin'))
    )`,
    // Snapshot attribution alongside each correction, including writes from
    // older previews. Renaming a staff account must not rewrite its history.
    `CREATE TABLE IF NOT EXISTS booking_payment_change_details (
      id INTEGER PRIMARY KEY, reference TEXT NOT NULL REFERENCES rental_requests(reference) ON DELETE CASCADE,
      edit_id INTEGER UNIQUE REFERENCES booking_payment_edits(id) ON DELETE CASCADE,
      void_id TEXT UNIQUE REFERENCES booking_payment_voids(id) ON DELETE CASCADE,
      actor_name TEXT NOT NULL, actor_username TEXT NOT NULL, deleted_method TEXT,
      CHECK ((edit_id IS NULL) <> (void_id IS NULL))
    )`,
    `CREATE TABLE IF NOT EXISTS booking_payment_change_reasons (
      reference TEXT NOT NULL REFERENCES rental_requests(reference) ON DELETE CASCADE,
      change_id INTEGER PRIMARY KEY REFERENCES booking_payment_change_details(id) ON DELETE CASCADE,
      reason TEXT NOT NULL
    )`,
    "CREATE INDEX IF NOT EXISTS reasons_by_booking ON booking_payment_change_reasons(reference)",
    "CREATE INDEX IF NOT EXISTS payment_changes_by_booking ON booking_payment_change_details(reference)",
    `CREATE TRIGGER IF NOT EXISTS capture_payment_edit AFTER INSERT ON booking_payment_edits
      BEGIN
        INSERT INTO booking_payment_change_details(reference, edit_id, actor_name, actor_username)
          SELECT NEW.reference, NEW.id, name, username FROM staff_users WHERE id = NEW.edited_by;
      END`,
    // The deletion record is written before removing the active payment in the same transaction.
    `CREATE TRIGGER IF NOT EXISTS capture_payment_deletion AFTER INSERT ON booking_payment_voids
      BEGIN
        INSERT INTO booking_payment_change_details(reference, void_id, actor_name, actor_username, deleted_method)
          SELECT NEW.reference, NEW.id, name, username,
            (SELECT method FROM booking_payments WHERE reference = NEW.reference AND id = NEW.id)
          FROM staff_users WHERE id = NEW.voided_by;
      END`,
    `CREATE TABLE IF NOT EXISTS staff_user_sessions (
      digest TEXT PRIMARY KEY, expires INTEGER NOT NULL, user_id TEXT NOT NULL REFERENCES staff_users(id)
    )`,
    "CREATE INDEX IF NOT EXISTS staff_session_owner ON staff_user_sessions(user_id)",
    `CREATE TRIGGER IF NOT EXISTS revoke_staff_sessions AFTER UPDATE ON staff_users
      WHEN NEW.active <> OLD.active OR NEW.role <> OLD.role OR NEW.password_hash <> OLD.password_hash
      BEGIN DELETE FROM staff_user_sessions WHERE user_id = OLD.id; END`,
    // Provision only an empty database. Restarts and redeployments cannot reset credentials.
    ...(hashFormat.test(initialHash) ? [{
      sql: `INSERT INTO staff_users(id, username, name, role, password_hash)
            SELECT 'superadmin', 'superadmin', 'Super Admin', 'admin', ?
            WHERE NOT EXISTS(SELECT 1 FROM staff_users)`,
      args: [initialHash],
    }] : []),
    // Retire the old login on other deployments still pointing at this database.
    "DELETE FROM staff_sessions WHERE EXISTS (SELECT 1 FROM staff_users)",
    `CREATE TRIGGER IF NOT EXISTS stop_shared_login BEFORE INSERT ON staff_sessions
      WHEN EXISTS (SELECT 1 FROM staff_users)
      BEGIN SELECT RAISE(ABORT, 'Shared login retired'); END`,
    `CREATE TABLE IF NOT EXISTS request_limits (
      bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL
    )`,
  ], "write");
  return db;
}

export function isSampleCatalogue() {
  return !process.env.GM_LOCAL_DB && !process.env.GM_LOCAL_ADMIN_PASSWORD && !process.env.GM_INITIAL_ADMIN_HASH &&
    !process.env.VERCEL && !process.env.TURSO_DATABASE_URL && !process.env.TURSO_AUTH_TOKEN && !existsSync("./data/gm.db");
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
    const localPassword = !url && !process.env.VERCEL && process.env.GM_LOCAL_ADMIN_PASSWORD;
    const seed = localPassword && localPassword.trim().length >= 12 && localPassword.length <= 128
      ? await hashPassword(localPassword) : process.env.GM_INITIAL_ADMIN_HASH?.trim();
    await initialize(db, seed);
    const users = await db.execute("SELECT 1 FROM staff_users WHERE active = 1 AND role = 'admin' LIMIT 1");
    if (!users.rows.length) throw new Error("Initial administrator is not configured");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

let connection: Promise<Client> | undefined;
export function database() {
  connection ??= connect().catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}
