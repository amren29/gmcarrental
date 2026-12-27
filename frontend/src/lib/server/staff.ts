import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { database } from "./database";
import { sessionUser } from "./security";

export const sessionCookie = "gm_staff_user";

export const currentStaff = cache(async () => {
  const token = (await cookies()).get(sessionCookie)?.value;
  return token ? sessionUser(await database(), token) : null;
});

export async function signedIn() {
  return !!await currentStaff();
}

export async function requireStaff() {
  const staff = await currentStaff().catch(() => redirect("/admin/login?error=offline"));
  if (!staff) redirect("/admin/login");
  return staff;
}

export async function requireAdmin() {
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect("/admin/payments");
  return staff;
}
