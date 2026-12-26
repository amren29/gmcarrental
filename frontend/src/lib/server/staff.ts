import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { database, staffPassword } from "./database";
import { validSession } from "./security";

export const sessionCookie = "gm_staff";

export async function signedIn() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return false;
  return validSession(await database(), token, staffPassword());
}

export async function requireStaff() {
  let valid: boolean;
  try {
    valid = await signedIn();
  } catch {
    redirect("/admin/login?error=offline");
  }
  if (!valid) redirect("/admin/login");
}
