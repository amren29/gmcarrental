"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { database } from "@/lib/server/database";
import { saveSettings, SettingsError } from "@/lib/server/locations";
import { requireAdmin } from "@/lib/server/staff";

export async function updateSettings(form: FormData) {
  const admin = await requireAdmin();
  const h = await headers();
  const origin = URL.parse(h.get("origin") ?? "");
  const site = h.get("sec-fetch-site");
  if (!origin || origin.host !== h.get("host") || (site && site !== "same-origin")) {
    return "Save changes from the admin website.";
  }
  try {
    await saveSettings(await database(), admin, form);
  } catch (error) {
    return error instanceof SettingsError ? error.message : "Couldn’t save your changes. Refresh and try again.";
  }
  revalidatePath("/", "layout");
  return null;
}
