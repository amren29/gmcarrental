import { cookies } from "next/headers";
import { database } from "@/lib/server/database";
import { deletePayment, editPayment } from "@/lib/server/payments";
import { readJson } from "@/lib/server/public-api";
import { RequestError } from "@/lib/server/requests";
import { currentStaff, sessionCookie } from "@/lib/server/staff";

const headers = { "Cache-Control": "private, no-store" };

export async function handleCorrection(request: Request, action: "edit" | "delete") {
  try {
    const actor = await currentStaff();
    if (!actor) throw new RequestError(401, "Sign in again to review the payment history.");
    if (actor.id !== "superadmin" || actor.role !== "admin") {
      throw new RequestError(403, "Only the Super Admin can correct a payment.");
    }
    if (!request.headers.get("origin")) throw new RequestError(403, "Use the payment history to correct an entry.");
    const body = await readJson(request);
    const token = (await cookies()).get(sessionCookie)?.value ?? "";
    const correct = action === "edit" ? editPayment : deletePayment;
    const detail = await correct(await database(), token, body);
    return Response.json({ detail }, { headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json(
      { error: "Couldn’t verify the correction. Refresh the payment history before trying again." },
      { status: 503, headers },
    );
  }
}
