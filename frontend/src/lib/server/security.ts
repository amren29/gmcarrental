import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Client, Transaction } from "@libsql/client";

export const SESSION_LIFETIME = 8 * 60 * 60;
const maxAttempts = { signins: 60, login: 8, password: 8, request: 20, enquiry: 10, lookup: 30, edit: 15 } as const;

export function digest(input: string) {
  return createHash("sha256").update(input).digest();
}

export async function checkLimit(
  db: Client,
  headers: Pick<Headers, "get">,
  scope: keyof typeof maxAttempts,
  user = "",
) {
  // Self-hosted installs use one bucket unless a trusted edge provides the address.
  const ip = process.env.VERCEL ? headers.get("x-vercel-forwarded-for") : null;
  const bucket = bucketName(scope, ip, user);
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

function bucketName(scope: string, ip: string | null, user: string) {
  return scope + "-" + digest((ip ?? "local") + (user ? ":" + user : "")).toString("hex");
}

export async function clearLoginLimit(db: Client, headers: Pick<Headers, "get">, username: string) {
  const ip = process.env.VERCEL ? headers.get("x-vercel-forwarded-for") : null;
  await db.execute({ sql: "DELETE FROM request_limits WHERE bucket = ?", args: [bucketName("login", ip, username)] });
}

export type Identity = {
  id: string;
  name: string;
  username: string;
  role: "staff" | "admin";
  revision: number;
};

export const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,39}$/;
export const hashFormat = /^scrypt1:[0-9a-f]{32}:[0-9a-f]{64}$/;

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return "scrypt1:" + salt.toString("hex") + ":" + key.toString("hex");
}

export async function verifyPassword(password: string, hash: string) {
  if (!password || password.length > 128) return false;
  // Run the same expensive check for unknown usernames.
  const valid = hashFormat.test(hash);
  const [, salt, key] = hash.split(":");
  const actual = await derive(password, valid ? Buffer.from(salt, "hex") : randomBytes(16));
  return valid && timingSafeEqual(actual, Buffer.from(key, "hex"));
}

export async function issueSession(db: Client, username: string, candidate: string) {
  username = username.trim().toLowerCase();
  if (!usernamePattern.test(username)) return null;
  const { rows: [account] } = await db.execute({
    sql: "SELECT id, revision, password_hash, active FROM staff_users WHERE username = ?", args: [username],
  });
  if (!await verifyPassword(candidate, String(account?.password_hash ?? "")) || !account?.active) return null;
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  // The password or active status may have changed while scrypt was running.
  const [, result] = await db.batch([
    { sql: "DELETE FROM staff_user_sessions WHERE expires <= ?", args: [now] },
    {
      sql: `INSERT INTO staff_user_sessions (digest, expires, user_id)
            SELECT ?, ?, id FROM staff_users WHERE id = ? AND active = 1 AND revision = ?`,
      args: [digest(token).toString("hex"), now + SESSION_LIFETIME * 1000, account.id, account.revision],
    },
  ], "write");
  return result.rowsAffected === 1 ? token : null;
}

export async function sessionUser(db: Client | Transaction, token: string): Promise<Identity | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const { rows: [user] } = await db.execute({
    sql: `SELECT u.id, u.name, u.username, u.role, u.revision FROM staff_user_sessions s
          JOIN staff_users u ON s.user_id = u.id
          WHERE s.digest = ? AND s.expires > ? AND u.active = 1`,
    args: [digest(token).toString("hex"), Date.now()],
  });
  if (!user || (user.role !== "admin" && user.role !== "staff")) return null;
  return { id: String(user.id), name: String(user.name), username: String(user.username),
    role: user.role, revision: Number(user.revision) };
}

export async function revokeSession(db: Client, token: string) {
  await db.execute({
    sql: "DELETE FROM staff_user_sessions WHERE digest = ?",
    args: [digest(token).toString("hex")],
  });
}
