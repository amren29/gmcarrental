"use server";

import { redirect } from "next/navigation";
import { addBlock, releaseBlock } from "./blocks";
import { database } from "./database";
import { requireStaff } from "./staff";

export async function updateBlock(form: FormData) {
  await requireStaff();
  if (!(form instanceof FormData)) redirect("/admin/vehicles?notice=invalid");
  let notice = "invalid";
  try {
    if (form.get("action") === "block") {
      notice = await addBlock(await database(), {
        vehicleId: form.get("vehicleId"), starts: form.get("starts"),
        ends: form.get("ends"), reason: form.get("reason"),
      });
    } else if (form.get("action") === "release") {
      notice = await releaseBlock(await database(), form.get("id"));
    }
  } catch {
    notice = "offline";
  }
  redirect("/admin/vehicles?notice=" + notice);
}
