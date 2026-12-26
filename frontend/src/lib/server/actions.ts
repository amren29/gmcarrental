"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { database, staffPassword } from "./database";
import { changeStatus } from "./requests";
import { checkLimit, issueSession, revokeSession, SESSION_LIFETIME } from "./security";
import { requireStaff, sessionCookie } from "./staff";

const path = "/admin";
export async function login(form: FormData) {
  const candidate = form instanceof FormData ? form.get("password") : null;
  if (typeof candidate !== "string") redirect("/admin/login?error=invalid");
  let error = "";
  try {
    const db = await database();
    if (!await checkLimit(db, await headers(), "login")) {
      error = "limit";
    } else {
      const token = await issueSession(db, candidate, staffPassword());
      if (token) {
        (await cookies()).set(sessionCookie, token, {
          httpOnly: true, sameSite: "strict", path, secure: process.env.NODE_ENV === "production",
          maxAge: SESSION_LIFETIME,
        });
      } else {
        error = "invalid";
      }
    }
  } catch {
    error = "offline";
  }
  redirect(error ? `/admin/login?error=${error}` : "/admin/bookings");
}

export async function logout() {
  const store = await cookies();
  const token = store.get(sessionCookie)?.value;
  store.set(sessionCookie, "", { path, maxAge: 0 });
  if (token) {
    try {
      await revokeSession(await database(), token, staffPassword());
    } catch {
      redirect("/admin/login?error=offline");
    }
  }
  redirect("/admin/login");
}

export async function updateStatus(form: FormData) {
  await requireStaff();
  if (!(form instanceof FormData)) redirect("/admin/bookings?notice=stale");
  const reference = String(form.get("reference"));
  const status = String(form.get("status"));
  const filter = String(form.get("filter"));
  const referenceFilter = String(form.get("referenceFilter"));
  const page = String(form.get("page"));
  const search = new URLSearchParams();
  if (["all", "pending", "confirmed", "declined", "cancelled"].includes(filter)) search.set("status", filter);
  if (/^[1-9]\d{0,5}$/.test(page)) search.set("page", page);
  if (/^GM-[A-F0-9]{12}$/.test(referenceFilter)) search.set("reference", referenceFilter);
  try {
    search.set("notice", await changeStatus(await database(), reference, status));
  } catch {
    search.set("notice", "offline");
  }
  redirect(`/admin/bookings?${search}`);
}
