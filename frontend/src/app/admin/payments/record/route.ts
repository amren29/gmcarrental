import { database } from "@/lib/server/database";
import { recordPayment } from "@/lib/server/payments";
import { readJson } from "@/lib/server/public-api";
import { RequestError } from "@/lib/server/requests";
import { signedIn } from "@/lib/server/staff";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    if (!await signedIn()) throw new RequestError(401, "Sign in again before recording a payment.");
    if (!request.headers.get("origin")) throw new RequestError(403, "Use the staff payment form.");
    const body = await readJson(request);
    const detail = await recordPayment(await database(), body);
    return Response.json({ detail }, { headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json(
      { error: "Couldn’t verify the entry. Reload the payment history before trying again." },
      { status: 503, headers },
    );
  }
}
