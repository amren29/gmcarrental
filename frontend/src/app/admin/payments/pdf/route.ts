import { database } from "@/lib/server/database";
import { documentData } from "@/lib/server/pdf/data";
import { renderDocument } from "@/lib/server/pdf/render";
import { RequestError } from "@/lib/server/requests";
import { signedIn } from "@/lib/server/staff";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function GET(request: Request) {
  try {
    if (!await signedIn()) throw new RequestError(401, "Sign in again to download customer documents.");
    const params = new URL(request.url).searchParams;
    const type = params.get("type");
    if ((type !== "invoice" && type !== "receipt") || params.getAll("type").length !== 1 ||
        params.getAll("reference").length !== 1 || params.getAll("version").length > 1) {
      throw new RequestError(400, "Select a booking and document type.");
    }
    const data = await documentData(await database(), params.get("reference")!, type, params.get("version") ?? undefined);
    const pdf = await renderDocument(data);
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers, "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${data.booking.reference}-${type}.pdf"`,
      },
    });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: "Couldn’t generate the PDF. Please try again." }, { status: 503, headers });
  }
}
