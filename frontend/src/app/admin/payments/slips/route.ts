import { cookies } from "next/headers";
import { database } from "@/lib/server/database";
import { deleteSlip, listSlips, readSlip, uploadSlip } from "@/lib/server/payment-slips";
import { RequestError } from "@/lib/server/requests";
import { sessionCookie } from "@/lib/server/staff";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

async function handle(request: Request) {
  try {
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token) throw new RequestError(401, "Sign in to manage payment slips.");
    const db = await database();
    if (request.method === "POST") return Response.json(await uploadSlip(db, token, request), { status: 201, headers });
    if (request.method === "DELETE") return Response.json(await deleteSlip(db, token, request), { headers });
    const params = new URL(request.url).searchParams;
    if (params.getAll("reference").length !== 1 || params.getAll("id").length > 1) {
      throw new RequestError(400, "Choose a booking and one slip.");
    }
    const reference = params.get("reference")!;
    const id = params.get("id");
    if (id === null) return Response.json(await listSlips(db, token, reference), { headers });
    const data = await readSlip(db, token, reference, id);
    return new Response(data, { headers: {
      ...headers,
      "Content-Type": "image/webp",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Content-Disposition": 'inline; filename="Payment-slip-' + id + '.webp"',
    } });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: "Couldn’t check payment slips. Refresh the list before retrying." }, { status: 503, headers });
  }
}

export { handle as GET, handle as POST, handle as DELETE };
