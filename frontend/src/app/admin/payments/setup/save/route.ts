import { database } from "@/lib/server/database";
import { editorSettings, PaymentSettingsError, savePaymentSettings } from "@/lib/server/payment-settings";
import { signedIn } from "@/lib/server/staff";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request) {
  try {
    if (!await signedIn()) throw new PaymentSettingsError(401, "Your session expired. Sign in again to change payment details.");
    const settings = await savePaymentSettings(await database(), request);
    return Response.json({ settings: editorSettings(settings) }, { headers });
  } catch (error) {
    if (error instanceof PaymentSettingsError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: "Couldn’t verify the change. Refresh to check the saved payment details." }, { status: 503, headers });
  }
}
