import { after } from "next/server";
import { handleEnquiry } from "@/lib/server/enquiries";
import { dispatchAlert } from "@/lib/server/enquiry-alerts";

export async function POST(request: Request) {
  return handleEnquiry(request, undefined, (db, reference) => {
    after(async () => {
      try {
        await dispatchAlert(db, reference);
      } catch {
        // Do not expose database errors, provider credentials or contact information.
        console.error("Could not process a WhatsApp enquiry alert.");
      }
    });
  });
}
