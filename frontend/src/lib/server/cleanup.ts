import type { Client, InStatement, Row, Transaction } from "@libsql/client";
import { z } from "zod";
import { selectionIssue, type CleanupItem, type CleanupKind, type CleanupSnapshot } from "../cleanup";
import { paymentRevision } from "./payment-sql";
import { effectiveStatus } from "./requests";
import { digest, sessionUser } from "./security";

const selection = z.strictObject({
  keys: z.array(z.string().min(1).max(96)).min(1).max(2000),
  version: z.string().regex(/^[a-f0-9]{64}$/),
  confirmation: z.literal("DELETE"),
});

const recordKey = z.string().max(96).regex(/^(booking|block|car|user):[A-Za-z0-9_-]+$/)
  .refine(key => key !== "user:superadmin");
const singleSelection = z.strictObject({
  key: recordKey,
  version: selection.shape.version,
  confirmation: selection.shape.confirmation,
});

// Use the same read for display and for the final check under a write lock.
// No contact details, credentials, bank data, QR images or photo bytes leave the server.
const queries = {
  booking: `SELECT r.reference, r.vehicle_id, r.starts, r.ends, r.updated_at, ${effectiveStatus} AS status,
    json_extract(r.details,'$.name') AS name, json_extract(r.details,'$.vehicleName') AS vehicle,
    h.out_at, h.in_at,
    (SELECT COUNT(*) FROM booking_payments WHERE reference = r.reference) AS payments,
    ${paymentRevision} AS payment_revision,
    (SELECT COUNT(*) FROM booking_payment_slips WHERE reference = r.reference) AS slips,
    (SELECT GROUP_CONCAT(id) FROM (SELECT id FROM booking_payment_slips WHERE reference=r.reference ORDER BY id)) AS slip_ids,
    (SELECT COUNT(*) FROM whatsapp_sends WHERE reference = r.reference) AS messages,
    (SELECT MAX(created_at) FROM whatsapp_sends WHERE reference = r.reference AND state='sending') AS sending
   FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference=r.reference`,
  block: `SELECT id, vehicle_id, starts, ends, reason FROM vehicle_blocks`,
  car: `SELECT c.id, c.revision, json_extract(c.details,'$.brand') AS brand,
    json_extract(c.details,'$.model') AS model, json_extract(c.details,'$.status') AS status,
    (SELECT COUNT(*) FROM fleet_photos WHERE vehicle_id=c.id) AS photos`,
  user: `SELECT id, revision, name, username, role, active FROM staff_users WHERE id <> 'superadmin'`,
};

const allQueries = [
  queries.booking + " ORDER BY r.created_at DESC, r.reference",
  queries.block + " ORDER BY starts DESC, id",
  `WITH links AS (
    SELECT vehicle_id FROM rental_requests UNION ALL SELECT vehicle_id FROM vehicle_blocks
   ), totals AS (SELECT vehicle_id, COUNT(*) AS n FROM links GROUP BY vehicle_id)
   ${queries.car}, COALESCE(t.n,0) AS links
   FROM fleet_cars c LEFT JOIN totals t ON t.vehicle_id=c.id ORDER BY c.id`,
  queries.user + " ORDER BY username, id",
];

const singleQueries = {
  booking: queries.booking + " WHERE r.reference = ?",
  block: queries.block + " WHERE id = ?",
  car: `${queries.car},
    (SELECT COUNT(*) FROM rental_requests WHERE vehicle_id=c.id) +
    (SELECT COUNT(*) FROM vehicle_blocks WHERE vehicle_id=c.id) AS links
   FROM fleet_cars c WHERE c.id = ?`,
  user: queries.user + " AND id = ?",
};

export async function readCleanup(db: Client | Transaction, token: string): Promise<CleanupSnapshot | null> {
  const owner = await sessionUser(db, token);
  if (owner?.id !== "superadmin" || owner.role !== "admin") return null;
  const results = "transaction" in db ? await db.batch(allQueries, "read") : await db.batch(allQueries);
  const [booking, block, car, user] = results.map(result => result.rows);
  return snapshot(token, owner.revision, { booking, block, car, user });
}

export async function readSingleCleanup(
  db: Client | Transaction, token: string, key: unknown,
): Promise<CleanupSnapshot | null> {
  const owner = await sessionUser(db, token);
  if (owner?.id !== "superadmin" || owner.role !== "admin") return null;
  const target = recordKey.safeParse(key);
  if (!target.success) return { items: [], version: "" };
  const [kind, id] = target.data.split(":") as [CleanupKind, string];
  const result = await db.execute({ sql: singleQueries[kind], args: [id] });
  if (!result.rows.length) return { items: [], version: "" };
  const rows: Record<CleanupKind, Row[]> = { booking: [], block: [], car: [], user: [] };
  rows[kind] = result.rows;
  return snapshot(token, owner.revision, rows, target.data);
}

function snapshot(token: string, revision: number, rows: Record<CleanupKind, Row[]>, key?: string): CleanupSnapshot {
  const { booking: bookings, block: blocks, car: cars, user: users } = rows;
  const items: CleanupItem[] = [];
  for (const r of bookings) {
    items.push({
      kind: "booking", key: "booking:" + r.reference, id: String(r.reference),
      title: `${r.name} · ${r.reference}`,
      detail: `${r.vehicle} (${r.vehicle_id}) · ${r.status} · ${String(r.starts).replace("T", " ")} to ${String(r.ends).replace("T", " ")}` +
        (r.slips ? ` · ${r.slips} payment slip${Number(r.slips) === 1 ? "" : "s"}` : ""),
      vehicle: String(r.vehicle_id), payments: Number(r.payments), handover: r.out_at !== null,
      messages: Number(r.messages), sending: Number(r.sending) > Date.now() - 120_000,
    });
  }
  for (const r of blocks) {
    items.push({
      kind: "block", key: "block:" + r.id, id: String(r.id), vehicle: String(r.vehicle_id),
      title: `${r.vehicle_id} · ${r.reason}`, detail: `${String(r.starts).replace("T", " ")} to ${String(r.ends).replace("T", " ")}`,
    });
  }
  for (const r of cars) {
    items.push({
      kind: "car", key: "car:" + r.id, id: String(r.id), links: Number(r.links), photos: Number(r.photos),
      title: `${r.brand} ${r.model} · ${r.id}`,
      detail: (r.status === "available" ? "Listed" : "Hidden") + (r.links ? ` · ${r.links} linked bookings or blocks` : ""),
    });
  }
  for (const r of users) {
    items.push({
      kind: "user", key: "user:" + r.id, id: String(r.id),
      title: `${r.name} · @${r.username}`,
      detail: (r.role === "admin" ? "Admin" : "Staff") + (r.active ? " · Active" : " · Disabled"),
    });
  }
  // Bind the review to this session and the revisions, links and payment counts
  // actually displayed. The same confirmation cannot clear a later batch.
  const scope = key ? [key] : [];
  const version = digest(JSON.stringify([token, revision, ...scope, bookings, blocks, cars, users])).toString("hex");
  return { items, version };
}

function deleteStatements(selected: CleanupItem[]) {
  const ids = (kind: CleanupItem["kind"]) => selected.filter(item => item.kind === kind).map(item => item.id);
  const statements: InStatement[] = [];
  function group(values: string[], sql: string[]) {
    if (values.length) {
      const args = [JSON.stringify(values)];
      for (const query of sql) statements.push({ sql: query + " IN (SELECT value FROM json_each(?))", args });
    }
  }
  // Whole-booking cleanup also removes the private correction history.
  group(ids("booking"), [
    "DELETE FROM booking_payment_slips WHERE reference",
    "DELETE FROM booking_payment_change_reasons WHERE reference",
    "DELETE FROM booking_payment_change_details WHERE reference",
    "DELETE FROM booking_payment_edits WHERE reference",
    "DELETE FROM booking_payment_voids WHERE reference",
    "DELETE FROM booking_payments WHERE reference",
    "DELETE FROM rental_handovers WHERE reference",
    "DELETE FROM whatsapp_sends WHERE reference",
    "DELETE FROM rental_requests WHERE reference",
  ]);
  group(ids("block"), ["DELETE FROM vehicle_blocks WHERE id"]);
  group(ids("car"), ["DELETE FROM fleet_photos WHERE vehicle_id", "DELETE FROM fleet_cars WHERE id"]);
  group(ids("user"), [
    "DELETE FROM staff_user_sessions WHERE user_id <> 'superadmin' AND user_id",
    "DELETE FROM staff_users WHERE id <> 'superadmin' AND id",
  ]);
  return statements;
}

export async function deleteRecords(db: Client, token: string, input: unknown) {
  const parsed = selection.safeParse(input);
  if (!parsed.success) return "invalid";
  const keys = new Set(parsed.data.keys);
  if (keys.size !== parsed.data.keys.length || keys.has("user:superadmin")) return "invalid";
  return deleteReviewed(db, token, parsed.data.version, keys);
}

export async function deleteSingleRecord(db: Client, token: string, input: unknown) {
  const parsed = singleSelection.safeParse(input);
  if (!parsed.success) return "invalid";
  const { key, version } = parsed.data;
  return deleteReviewed(db, token, version, new Set([key]), key);
}

async function deleteReviewed(db: Client, token: string, version: string, keys: Set<string>, singleKey?: string) {
  const tx = await db.transaction("write");
  try {
    const live = singleKey ? await readSingleCleanup(tx, token, singleKey) : await readCleanup(tx, token);
    if (!live) return "denied";
    if (live.version !== version) return "stale";
    const selected = live.items.filter(item => keys.has(item.key));
    if (selected.length !== keys.size) return "invalid";
    const issue = selectionIssue(selected);
    if (issue) return issue;
    await tx.batch(deleteStatements(selected));
    await tx.commit();
    return "deleted";
  } finally {
    tx.close();
  }
}
