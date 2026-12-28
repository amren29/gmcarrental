"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteRecords, deleteSingleRecord, readSingleCleanup } from "@/lib/server/cleanup";
import { database } from "@/lib/server/database";
import { requireStaff, sessionCookie } from "@/lib/server/staff";

async function ownerToken() {
  const actor = await requireStaff();
  if (actor.id !== "superadmin" || actor.role !== "admin") redirect("/admin/bookings");
  const h = await headers();
  const origin = URL.parse(h.get("origin") ?? "");
  const site = h.get("sec-fetch-site");
  if (!origin || origin.host !== h.get("host") || (site && site !== "same-origin")) return null;
  return (await cookies()).get(sessionCookie)?.value ?? null;
}

export async function reviewRecord(key: string) {
  const token = await ownerToken();
  if (!token) return null;
  const data = await readSingleCleanup(await database(), token, key);
  if (!data) redirect("/admin/login");
  return data;
}

export async function removeRecord(input: { key: string; version: string; confirmation: string }) {
  const token = await ownerToken();
  if (!token) return "invalid";
  const outcome = await deleteSingleRecord(await database(), token, input);
  if (outcome === "denied") redirect("/admin/login");
  if (outcome === "deleted") revalidatePath("/", "layout");
  return outcome;
}

export async function removeSelected(form: FormData) {
  const token = await ownerToken();
  if (!token || !(form instanceof FormData) || form.getAll("confirmation").length !== 1 ||
      form.getAll("version").length !== 1) {
    redirect("/admin/cleanup?notice=invalid");
  }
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
