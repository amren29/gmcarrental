import { cookies } from "next/headers";
import { database } from "@/lib/server/database";
import { readPaymentChanges } from "@/lib/server/payment-history";
import { RequestError } from "@/lib/server/requests";
import { sessionCookie } from "@/lib/server/staff";

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(request: Request) {
  try {
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) throw new RequestError(401, "Sign in again to view payment changes.");
    const references = new URL(request.url).searchParams.getAll("reference");
    if (references.length !== 1) throw new RequestError(400, "Select one booking.");
    const changes = await readPaymentChanges(await database(), token, references[0]);
    return Response.json({ changes }, { headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: "Couldn’t load payment changes. Try again." }, { status: 503, headers });
  }
}
