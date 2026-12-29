import { randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import { validBookingPhone } from "../booking-phone";
import { database } from "./database";
import { alertStatus, queueAlert, type AlertStatus } from "./enquiry-alerts";
import { readJson } from "./public-api";
import { RequestError } from "./requests";
import { checkLimit, type Identity } from "./security";

export type EnquiryStatus = "open" | "resolved";
export type Enquiry = { reference: string; name: string; contact: string; message: string; createdAt: string; alertStatus?: AlertStatus };
type Actor = Pick<Identity, "id" | "revision">;

const referencePattern = /^EN-[A-F0-9]{12}$/;
const plain = /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u;
const email = z.email();
const schema = z.strictObject({
  requestId: z.uuid().toLowerCase(),
  name: z.string().trim().min(2).max(80).regex(plain),
  contact: z.string().trim().max(254).refine(value => validBookingPhone(value) || email.safeParse(value).success),
  message: z.string().trim().min(5).max(1500).transform(value => value.replace(/\r\n?/g, "\n"))
    .refine(value => plain.test(value.replace(/\n/g, ""))),
});

async function addEnquiry(db: Client, body: unknown) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new RequestError(400, "Enter your name, a valid phone number or email, and a message of 5 to 1,500 characters.");
  }
  const { requestId, name, contact, message } = parsed.data;
  const reference = "EN-" + randomBytes(6).toString("hex").toUpperCase();
  // Recover a lost confirmation only when the entire original message matches.
  const [, , result] = await db.batch([
    {
      sql: "INSERT INTO enquiries(reference, request_id, name, contact, message, created_at) VALUES (?,?,?,?,?,?) " +
        "ON CONFLICT(request_id) DO NOTHING",
      args: [reference, requestId, name, contact, message, new Date().toISOString()],
    },
    queueAlert(reference),
    {
      sql: `SELECT e.reference, a.status AS alert FROM enquiries e LEFT JOIN enquiry_alerts a USING(reference)
        WHERE request_id = ? AND name = ? AND contact = ? AND message = ?`,
      args: [requestId, name, contact, message],
    },
  ], "write");
  if (!result.rows[0]) {
    throw new RequestError(409, "This message was already sent. Start a new enquiry to send different details.");
  }
  return { reference: String(result.rows[0].reference), pending: result.rows[0].alert === "pending" };
}

export async function handleEnquiry(request: Request, client?: Client, schedule?: (db: Client, reference: string) => void) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const body = await readJson(request);
    const db = client ?? await database();
    if (!await checkLimit(db, request.headers, "enquiry")) {
      throw new RequestError(429, "Too many attempts. Please try again in ten minutes.");
    }
    const { reference, pending } = await addEnquiry(db, body);
    if (pending && schedule) {
      // A saved enquiry must be acknowledged even if the runtime cannot schedule an alert.
      try { schedule(db, reference); } catch { console.error("Could not schedule the enquiry alert."); }
    }
    return Response.json({ reference }, { status: 201, headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: "We couldn’t confirm your message. Please try again later." }, { status: 503, headers });
  }
}

export async function listEnquiries(db: Client, filter: EnquiryStatus, requestedPage: number) {
  const size = 20;
  const { rows: [counts] } = await db.execute({
    sql: "SELECT count(*) FILTER (WHERE status = 'open') AS opened, count(*) FILTER (WHERE status = ?) AS total FROM enquiries",
    args: [filter],
  });
  const total = Number(counts.total);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(pages, requestedPage)) : 1;
  const { rows } = await db.execute({
    sql: `SELECT e.reference, name, contact, message, e.created_at, a.status AS alert,
        COALESCE(a.attempted_at, a.created_at) AS alert_since
      FROM enquiries e LEFT JOIN enquiry_alerts a USING(reference) WHERE e.status = ?
      ORDER BY e.created_at DESC, e.reference DESC LIMIT ? OFFSET ?`,
    args: [filter, size, (page - 1) * size],
  });
  const items: Enquiry[] = rows.map(row => ({
    reference: String(row.reference), name: String(row.name), contact: String(row.contact),
    message: String(row.message), createdAt: String(row.created_at),
    ...(row.alert != null && { alertStatus: alertStatus(row.alert, Number(row.alert_since)) }),
  }));
  return { items, total, openCount: Number(counts.opened), page, pages };
}

export async function setEnquiryStatus(db: Client, actor: Actor, reference: string, status: EnquiryStatus) {
  if (!referencePattern.test(reference) || (status !== "open" && status !== "resolved")) return false;
  const result = await db.execute({
    sql: "UPDATE enquiries SET status = ? WHERE reference = ? AND status <> ? " +
      "AND EXISTS (SELECT 1 FROM staff_users WHERE id = ? AND revision = ? AND active = 1)",
    args: [status, reference, status, actor.id, actor.revision],
  });
  return result.rowsAffected === 1;
}

export async function deleteEnquiry(db: Client, actor: Actor, reference: string) {
  if (!referencePattern.test(reference) || actor.id !== "superadmin") return false;
  const result = await db.execute({
    sql: "DELETE FROM enquiries WHERE reference = ? AND EXISTS (" +
      "SELECT 1 FROM staff_users WHERE id = 'superadmin' AND revision = ? AND active = 1 AND role = 'admin')",
    args: [reference, actor.revision],
  });
  return result.rowsAffected === 1;
}
