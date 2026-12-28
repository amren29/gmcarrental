import { customerDocument } from "@/lib/server/customer-document";
import { database } from "@/lib/server/database";
import { renderDocument } from "@/lib/server/pdf/render";
import { readJson } from "@/lib/server/public-api";
import { RequestError } from "@/lib/server/requests";
import { checkLimit } from "@/lib/server/security";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const db = await database();
    if (!await checkLimit(db, request.headers, "lookup")) {
      throw new RequestError(429, "Too many attempts. Please try again in ten minutes.");
    }
    const data = await customerDocument(db, body);
    const pdf = await renderDocument(data);
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers, "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${data.booking.reference}-${data.type}.pdf"`,
      },
    });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: "Couldn’t prepare the PDF. Please try again." }, { status: 503, headers });
  }
}
