"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { database } from "@/lib/server/database";
import { deleteEnquiry, setEnquiryStatus, type EnquiryStatus } from "@/lib/server/enquiries";
import { requireStaff } from "@/lib/server/staff";

export async function updateEnquiry(reference: string, action: EnquiryStatus | "delete", confirmation = "") {
  const staff = await requireStaff();
  const h = await headers();
  const origin = URL.parse(h.get("origin") ?? "");
  const site = h.get("sec-fetch-site");
  if (!origin || origin.host !== h.get("host") || (site && site !== "same-origin")) {
    return "Update enquiries from the staff dashboard.";
  }
  if (typeof reference !== "string" || !/^EN-[A-F0-9]{12}$/.test(reference) ||
      (action !== "open" && action !== "resolved" && action !== "delete")) {
    return "Refresh the list and choose an enquiry.";
  }
  if (action === "delete" && (staff.id !== "superadmin" || staff.role !== "admin" || confirmation !== "DELETE")) {
    return "Only the Super Admin can confirm deletion.";
  }
  const db = await database();
  const saved = action === "delete"
    ? await deleteEnquiry(db, staff, reference)
    : await setEnquiryStatus(db, staff, reference, action);
  if (!saved) return "The enquiry or your permissions changed. Refresh the list before trying again.";
  revalidatePath("/admin/enquiries");
  return null;
}
