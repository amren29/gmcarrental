import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import { hashPassword, usernamePattern, verifyPassword, type Identity } from "./security";

const identity = z.object({
  username: z.string().trim().toLowerCase().regex(usernamePattern),
  name: z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]+$/u),
  role: z.enum(["admin", "staff"]),
});
const target = z.object({
  id: z.union([z.literal("superadmin"), z.uuid()]),
  revision: z.number().int().nonnegative(),
});
const password = z.string().min(12).max(128).refine(value => value.trim().length >= 12);
type Mutation = "create" | "edit" | "reset" | "active";
type UserInput = Partial<Identity> & { password?: string; active?: boolean };
export type Account = Identity & { active: boolean };

export async function listUsers(db: Client): Promise<Account[]> {
  const { rows } = await db.execute(`SELECT id, username, name, role, active, revision FROM staff_users
    ORDER BY id = 'superadmin' DESC, active DESC, role, username`);
  return rows.map(row => ({
    id: String(row.id), username: String(row.username), name: String(row.name),
    role: row.role === "admin" ? "admin" : "staff", active: row.active === 1, revision: Number(row.revision),
  }));
}

export async function changePassword(db: Client, actor: Identity, current: string, next: string) {
  if (!password.safeParse(next).success || current === next) return "weak";
  const { rows: [user] } = await db.execute({
    sql: "SELECT password_hash FROM staff_users WHERE id = ? AND active = 1 AND revision = ?",
    args: [actor.id, actor.revision],
  });
  if (!user || !await verifyPassword(current, String(user.password_hash))) return "wrong";
  const result = await db.execute({
    sql: `UPDATE staff_users SET password_hash = ?, revision = revision + 1
          WHERE id = ? AND active = 1 AND revision = ?`,
    args: [await hashPassword(next), actor.id, actor.revision],
  });
  return result.rowsAffected === 1 ? "changed" : "stale";
}

// Recheck the actor at write time as well as in the server action. Only the
// original Super Admin can appoint or manage another administrator.
const adminGuard = `EXISTS (SELECT 1 FROM staff_users a WHERE a.id = ?
  AND a.active = 1 AND a.role = 'admin' AND a.revision = ?)`;

export async function manageUser(db: Client, actor: Identity, action: Mutation, input: UserInput) {
  if (actor.role !== "admin") return "denied";
  const owner = actor.id === "superadmin";
  const self = action !== "create" && input.id === actor.id;
  if (self && (action !== "edit" || input.role !== undefined)) return "denied";
  if (!self && (input.id === "superadmin" || (!owner && input.role === "admin"))) return "denied";
  const guardArgs = [actor.id, actor.revision];
  const details = identity.safeParse({ ...input, role: self ? actor.role : input.role });
  if ((action === "create" || action === "reset") && !password.safeParse(input.password).success) return "weak";
  if (action === "create") {
    if (!details.success) return "invalid";
    const { name, username, role } = details.data;
    if (username === "superadmin") return "taken";
    const result = await db.execute({
      sql: `INSERT INTO staff_users(id,name,username,role,password_hash)
            SELECT ?, ?, ?, ?, ? WHERE ${adminGuard} ON CONFLICT(username) DO NOTHING`,
      args: [randomUUID(), name, username, role, await hashPassword(input.password!), ...guardArgs],
    });
    if (result.rowsAffected === 1) return "created";
    const duplicate = await db.execute({ sql: "SELECT 1 FROM staff_users WHERE username = ?", args: [username] });
    return duplicate.rows.length ? "taken" : "stale";
  }
  const check = target.safeParse(input);
  if (!check.success) return "invalid";
  const { id, revision } = check.data;
  const { rows: [user] } = await db.execute({
    sql: "SELECT role, revision FROM staff_users WHERE id = ?", args: [id],
  });
  if (!user || user.revision !== revision) return "stale";
  if (!owner && !self && user.role !== "staff") return "denied";
  const where = `id = ? AND revision = ? AND ${adminGuard}`;
  const args = [id, revision, ...guardArgs];
  if (action === "edit") {
    if (!details.success) return "invalid";
    const { name, username, role } = details.data;
    if (username === "superadmin" && id !== "superadmin") return "taken";
    const result = await db.execute({
      sql: `UPDATE staff_users SET name = ?, username = ?, role = ?, revision = revision + 1
            WHERE ${where} AND NOT EXISTS (SELECT 1 FROM staff_users WHERE username = ? AND id <> ?)`,
      args: [name, username, role, ...args, username, id],
    });
    if (result.rowsAffected === 1) return "updated";
    const duplicate = await db.execute({ sql: "SELECT 1 FROM staff_users WHERE username = ? AND id <> ?", args: [username, id] });
    return duplicate.rows.length ? "taken" : "stale";
  }
  if (action === "reset") {
    const result = await db.execute({
      sql: `UPDATE staff_users SET password_hash = ?, revision = revision + 1 WHERE ${where}`,
      args: [await hashPassword(input.password!), ...args],
    });
    return result.rowsAffected === 1 ? "reset" : "stale";
  }
  if (action !== "active" || typeof input.active !== "boolean") return "invalid";
  const result = await db.execute({
    sql: `UPDATE staff_users SET active = ?, revision = revision + 1 WHERE ${where} AND active <> ?`,
    args: [Number(input.active), ...args, Number(input.active)],
  });
  return result.rowsAffected === 1 ? input.active ? "enabled" : "disabled" : "stale";
}
