import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { database, staffPassword } from "./database";
import { validSession } from "./security";

export const sessionCookie = "gm_staff";

export async function requireStaff() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) redirect("/admin/login");
  let valid: boolean;
  try {
    valid = await validSession(await database(), token, staffPassword());
  } catch {
    redirect("/admin/login?error=offline");
  }
  if (!valid) redirect("/admin/login");
}
