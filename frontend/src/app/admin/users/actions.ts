"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { database } from "@/lib/server/database";
import { checkLimit } from "@/lib/server/security";
import { requireAdmin, requireStaff, sessionCookie } from "@/lib/server/staff";
import { changePassword, manageUser } from "@/lib/server/users";

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" && form.getAll(key).length === 1 ? value : "";
}

function notice(message: string): never {
  redirect("/admin/users?notice=" + encodeURIComponent(message));
}

async function updateAccount(form: FormData, action: "create" | "edit" | "active" | "reset") {
  const admin = await requireAdmin();
  if (!(form instanceof FormData)) notice("invalid");
  const password = field(form, "password");
  if (["create", "reset"].includes(action) && password !== field(form, "confirmPassword")) notice("mismatch");
  const revision = field(form, "revision");
  const role = field(form, "role");
  const active = field(form, "active");
  let message: string;
  try {
    message = await manageUser(await database(), admin, action, {
      id: field(form, "id"),
      revision: /^\d{1,12}$/.test(revision) ? Number(revision) : -1,
      name: field(form, "name"),
      username: field(form, "username"),
      role: role === "admin" || role === "staff" ? role : undefined,
      password,
      active: active === "1" ? true : active === "0" ? false : undefined,
    });
  } catch {
    message = "offline";
  }
  notice(message);
}

export async function createUser(form: FormData) { return updateAccount(form, "create"); }
export async function editUser(form: FormData) { return updateAccount(form, "edit"); }
export async function resetUserPassword(form: FormData) { return updateAccount(form, "reset"); }
export async function setUserActive(form: FormData) { return updateAccount(form, "active"); }

export async function changeOwnPassword(form: FormData) {
  const user = await requireStaff();
  if (!(form instanceof FormData)) notice("invalid");
  const password = field(form, "password");
  if (password !== field(form, "confirmPassword")) notice("mismatch");
  let message: string;
  try {
    const db = await database();
    message = await checkLimit(db, await headers(), "password", user.id)
      ? await changePassword(db, user, field(form, "currentPassword"), password)
      : "limit";
  } catch {
    message = "offline";
  }
  if (message !== "changed") notice(message);
  (await cookies()).set(sessionCookie, "", { path: "/admin", maxAge: 0 });
  redirect("/admin/login?changed=1");
}
