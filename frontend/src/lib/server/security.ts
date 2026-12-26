import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Client } from "@libsql/client";

export const SESSION_LIFETIME = 8 * 60 * 60;
const maxAttempts = { login: 8, request: 20, lookup: 30 } as const;

export function digest(input: string) {
  return createHash("sha256").update(input).digest();
}

export async function checkLimit(
  db: Client,
  headers: Pick<Headers, "get">,
  scope: keyof typeof maxAttempts,
) {
  // Self-hosted installs use one bucket unless a trusted edge provides the address.
  const ip = process.env.VERCEL ? headers.get("x-vercel-forwarded-for") : null;
  const bucket = scope + "-" + digest(ip ?? "local").toString("hex");
  const now = Date.now();
  const [, , count] = await db.batch([
    { sql: "DELETE FROM request_limits WHERE expires <= ?", args: [now] },
    {
      sql: `INSERT INTO request_limits (bucket, hits, expires) VALUES (?, 1, ?)
            ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1`,
      args: [bucket, now + 10 * 60 * 1000],
    },
    { sql: "SELECT hits FROM request_limits WHERE bucket = ?", args: [bucket] },
  ], "write");
  return Number(count.rows[0].hits) <= maxAttempts[scope];
}

// Rotating the staff password immediately invalidates all previous sessions.
function sessionDigest(token: string, password: string) {
  return createHmac("sha256", password).update(token).digest("hex");
}

export async function issueSession(db: Client, candidate: string, password: string) {
  if (!timingSafeEqual(digest(candidate), digest(password))) return null;
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  await db.batch([
    { sql: "DELETE FROM staff_sessions WHERE expires <= ?", args: [now] },
    {
      sql: "INSERT INTO staff_sessions (digest, expires) VALUES (?, ?)",
      args: [sessionDigest(token, password), now + SESSION_LIFETIME * 1000],
    },
  ], "write");
  return token;
}

export async function validSession(db: Client, token: string, password: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const { rows } = await db.execute({
    sql: "SELECT 1 FROM staff_sessions WHERE digest = ? AND expires > ?",
    args: [sessionDigest(token, password), Date.now()],
  });
  return rows.length === 1;
}

export async function revokeSession(db: Client, token: string, password: string) {
  await db.execute({
    sql: "DELETE FROM staff_sessions WHERE digest = ?",
    args: [sessionDigest(token, password)],
  });
}
