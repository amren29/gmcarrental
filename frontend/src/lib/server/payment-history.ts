import type { Client, Row } from "@libsql/client";
import type { PaymentChange, PaymentKind, PaymentMethod } from "../payments";
import { referenceSchema, RequestError } from "./requests";
import { sessionUser } from "./security";

// Keep the private history outside paymentSnapshot, which also feeds customer documents.
// Older deletions have no method snapshot. Use the last edit of that same payment only
// when its final date and amount agree with the deletion record.
const history = `
  SELECT 'edit' AS action, e.entry_id, e.kind, e.edited_at AS changed_at, e.edited_by AS actor_id,
    d.actor_name, d.actor_username, r.reason, d.id AS sequence, e.id AS legacy_order,
    e.old_amount_sen, e.old_paid_on, e.old_method, e.new_amount_sen, e.new_paid_on, e.new_method
  FROM booking_payment_edits e
  LEFT JOIN booking_payment_change_details d ON d.reference = e.reference AND d.edit_id = e.id
  LEFT JOIN booking_payment_change_reasons r ON r.reference = e.reference AND r.change_id = d.id
  WHERE e.reference = ?
  UNION ALL
  SELECT 'delete', v.id, v.kind, v.voided_at, v.voided_by,
    d.actor_name, d.actor_username, r.reason, d.id, v.rowid,
    v.amount_sen, v.paid_on, COALESCE(d.deleted_method,
      (SELECT CASE WHEN e.new_amount_sen = v.amount_sen AND e.new_paid_on = v.paid_on THEN e.new_method END
       FROM booking_payment_edits e
       WHERE e.reference = v.reference AND e.entry_id = v.id AND e.edited_at <= v.voided_at
       ORDER BY e.id DESC LIMIT 1)), NULL, NULL, NULL
  FROM booking_payment_voids v
  LEFT JOIN booking_payment_change_details d ON d.reference = v.reference AND d.void_id = v.id
  LEFT JOIN booking_payment_change_reasons r ON r.reference = v.reference AND r.change_id = d.id
  WHERE v.reference = ?
  ORDER BY changed_at DESC, sequence DESC, action ASC, legacy_order DESC`;

function toChange(row: Row): PaymentChange {
  const action = row.action === "edit" ? "edit" : "delete";
  // Legacy records retain the stable actor ID. A current profile could have been renamed.
  const account = row.actor_id === "superadmin" ? "Super Admin" : "Account " + String(row.actor_id);
  return {
    action,
    entryId: String(row.entry_id),
    kind: row.kind as PaymentKind,
    changedAt: String(row.changed_at),
    reason: row.reason === null ? null : String(row.reason),
    actor: {
      name: row.actor_name === null ? account : String(row.actor_name),
      username: row.actor_username === null ? null : String(row.actor_username),
    },
    before: {
      amount: Number(row.old_amount_sen),
      paidOn: String(row.old_paid_on),
      method: row.old_method as PaymentMethod | null,
    },
    after: action === "edit" ? {
      amount: Number(row.new_amount_sen),
      paidOn: String(row.new_paid_on),
      method: row.new_method as PaymentMethod,
    } : null,
  };
}

export async function readPaymentChanges(db: Client, token: string, reference: string): Promise<PaymentChange[]> {
  const actor = await sessionUser(db, token);
  if (!actor) throw new RequestError(401, "Sign in again to view payment changes.");
  if (actor.id !== "superadmin" || actor.role !== "admin") {
    throw new RequestError(403, "Only the Super Admin can view payment changes.");
  }
  const ref = referenceSchema.safeParse(reference);
  if (!ref.success) throw new RequestError(400, "Select a valid booking.");
  const [booking, changes] = await db.batch([
    { sql: "SELECT 1 FROM rental_requests WHERE reference = ?", args: [ref.data] },
    { sql: history, args: [ref.data, ref.data] },
  ], "read");
  if (!booking.rows.length) throw new RequestError(404, "Booking not found.");
  return changes.rows.map(toChange);
}
