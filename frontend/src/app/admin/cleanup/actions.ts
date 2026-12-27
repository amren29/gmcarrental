"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteRecords } from "@/lib/server/cleanup";
import { database } from "@/lib/server/database";
import { requireStaff, sessionCookie } from "@/lib/server/staff";

export async function removeSelected(form: FormData) {
  const actor = await requireStaff();
  if (actor.id !== "superadmin" || actor.role !== "admin") redirect("/admin/bookings");
  const h = await headers();
  const origin = URL.parse(h.get("origin") ?? "");
  const site = h.get("sec-fetch-site");
  if (!origin || origin.host !== h.get("host") || (site && site !== "same-origin") ||
      !(form instanceof FormData) || form.getAll("confirmation").length !== 1 ||
      form.getAll("version").length !== 1) {
    redirect("/admin/cleanup?notice=invalid");
  }
  const token = (await cookies()).get(sessionCookie)?.value ?? "";
  let outcome: string;
  try {
    outcome = await deleteRecords(await database(), token, {
      version: form.get("version"), keys: form.getAll("key"), confirmation: form.get("confirmation"),
    });
  } catch {
    outcome = "offline";
  }
  if (outcome === "denied") redirect("/admin/login");
  if (outcome === "deleted") revalidatePath("/", "layout");
  redirect("/admin/cleanup?notice=" + outcome);
}
