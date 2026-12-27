import { messageOptions, prepareMessage, prepareQR, sendMessage } from "./booking-messages";
import { database } from "./database";
import { readJson } from "./public-api";
import { RequestError } from "./requests";
import { currentStaff } from "./staff";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function messageApi(request: Request, action: "options" | "prepare" | "qr" | "send") {
  try {
    const user = await currentStaff();
    if (!user) throw new RequestError(401, "Sign in again to share booking documents.");
    const db = await database();
    const url = new URL(request.url);
    if (action === "options") {
      const refs = url.searchParams.getAll("reference");
      if (refs.length !== 1) throw new RequestError(400, "Choose a single booking.");
      const options = await messageOptions(db, refs[0]);
      return Response.json({ ...options, canManageSetup: user.role === "admin" }, { headers });
    }
    const expected = url.protocol + "//" + (request.headers.get("host") || url.host);
    if (request.headers.get("origin") !== expected) throw new RequestError(403, "Use the staff website to share documents.");
    const body = await readJson(request);
    if (action === "send") return Response.json(await sendMessage(db, body), { headers });
    if (action === "qr") {
      const { image, filename } = await prepareQR(db, body);
      return new Response(new Uint8Array(image), {
        headers: { ...headers, "Content-Type": "image/png", "Content-Disposition": 'inline; filename="' + filename + '"' },
      });
    }
    const { pdf, filename } = await prepareMessage(db, body);
    return new Response(new Uint8Array(pdf), {
      headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="' + filename + '"' },
    });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    const message = action === "send" ? "Couldn’t confirm the send. Check the chat before trying again." :
      "We couldn’t prepare this document. Try again shortly.";
    return Response.json({ error: message }, { status: 503, headers });
  }
}
