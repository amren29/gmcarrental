import { balanceReminder } from "@/lib/server/balance-reminder";
import { database } from "@/lib/server/database";
import { RequestError } from "@/lib/server/requests";
import { signedIn } from "@/lib/server/staff";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const openChat = params.has("version");
  try {
    if (!await signedIn()) throw new RequestError(401, "Sign in again to check the rental balance.");
    if (params.getAll("reference").length !== 1 || params.size !== (openChat ? 2 : 1)) {
      throw new RequestError(400, "Select one booking to review the reminder.");
    }
    const draft = await balanceReminder(await database(), params.get("reference")!, params.get("version") ?? undefined);
    if (!openChat) return Response.json(draft, { headers });
    return new Response(null, {
      status: 302,
      headers: { ...headers, Location: "https://wa.me/" + draft.number + "?text=" + encodeURIComponent(draft.text) },
    });
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 503;
    if (!openChat) {
      return Response.json({ error: error instanceof RequestError ? error.message : "Couldn’t check the balance. Try again." },
        { status, headers });
    }
    // Never echo query parameters or a previous draft when an old link is opened.
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Balance reminder · GM Car Rental</title>
      <main style="max-width:30rem;margin:12vh auto;padding:1.25rem;color:#102e26;font:1rem/1.6 system-ui">
        <h1 style="font-size:1.5rem">WhatsApp didn’t open</h1>
        <p>We couldn’t confirm the latest payment details. Return to Payments and review the balance again.</p>
        <a href="/admin/payments">Back to Payments</a>
      </main></html>`, { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  }
}
