import { z } from "zod";
import { paymentDraft } from "@/lib/server/booking-messages";
import { database } from "@/lib/server/database";
import { readPayments } from "@/lib/server/payments";
import { listRequests, referenceSchema, RequestError } from "@/lib/server/requests";
import { signedIn } from "@/lib/server/staff";
import { tripChangeMessage, whatsAppMessage, whatsAppNumber } from "@/lib/whatsapp";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
};

function problem(status: number, message: string) {
  // Only static strings belong on the error page, never query data or booking details.
  const link = status === 401 ? '<a href="/admin/login">Sign in</a>' : '<a href="/admin/bookings">Back to bookings</a>';
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>WhatsApp draft · GM Car Rental</title>
    <main style="max-width:30rem;margin:12vh auto;padding:1.25rem;color:#102e26;font:1rem/1.6 system-ui">
      <h1 style="font-size:1.5rem">Couldn’t open WhatsApp</h1><p>${message}</p>${link}
    </main></html>`, { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}

function openChat(number: string, text: string) {
  return new Response(null, {
    status: 302,
    headers: { ...headers, Location: "https://wa.me/" + number + "?text=" + encodeURIComponent(text) },
  });
}

export async function GET(request: Request) {
  try {
    if (!await signedIn()) return problem(401, "Sign in to your staff account, then open the booking again.");
    const params = new URL(request.url).searchParams;
    const reference = referenceSchema.safeParse(params.get("reference"));
    const document = params.get("document");
    if (!reference.success || params.getAll("reference").length !== 1 || params.getAll("document").length > 1) {
      return problem(400, "Open the booking and choose the message again.");
    }
    const change = params.get("change");
    if (change !== null && (params.size !== 2 || !z.uuid().safeParse(change).success)) {
      return problem(400, "Open the booking and choose the latest update.");
    }
    if (document === "request") {
      const media = params.get("media");
      if ((media !== null && media !== "qr") || params.size !== (media ? 5 : 4) ||
          params.getAll("amount").length !== 1 || params.getAll("version").length !== 1) {
        return problem(400, "Open the booking and enter the payment amount again.");
      }
      const draft = await paymentDraft(await database(), {
        reference: reference.data, amount: params.get("amount"), version: params.get("version"), media: media ?? undefined,
      });
      return openChat(draft.number, draft.text);
    }
    if ((document !== null && document !== "invoice" && document !== "receipt") || params.has("amount") || params.has("version") || params.has("media")) {
      return problem(400, "Open the booking and choose the message again.");
    }

    const { items } = await listRequests("all", 1, undefined, reference.data);
    const item = items[0];
    if (!item) return problem(404, "We couldn’t find this booking. Check the reference and try again.");
    const hasPayments = document !== null && !!item.payment &&
      (await readPayments(await database(), reference.data)).entries.length > 0;
    // Resolve both recipient and current confirmed details at click time.
    const text = change !== null ? tripChangeMessage(item, change) : whatsAppMessage(item, document, hasPayments);
    if (!text) {
      if (change !== null) return problem(409, "This update is out of date. Reopen the booking to check the latest decision.");
      if (document === "receipt") return problem(409, "A receipt is available after a payment has been recorded.");
      return problem(409, document ? "This booking doesn’t have an invoice." :
        "This booking can’t be confirmed. Check its latest status and return time.");
    }
    const number = whatsAppNumber(item.phone);
    if (!number) return problem(422, "Check the customer’s WhatsApp number and country code before contacting them.");
    return openChat(number, text);
  } catch (error) {
    if (error instanceof RequestError) {
      if (error.status === 422) return problem(422, "Check the customer’s WhatsApp number and country code.");
      if (error.status === 404) return problem(404, "Booking not found. Check the reference.");
      if (error.status === 400) return problem(400, "Enter a valid amount within the remaining rental balance.");
      if (error.status === 409) return problem(409, "Reopen the booking and check the latest balance and payment details. Discard any previously copied QR image.");
    }
    return problem(503, "We couldn’t check the latest booking. Please try again shortly.");
  }
}
