import { currentStaff } from "@/lib/server/staff";
import { database } from "@/lib/server/database";
import { getFinanceReport, parseFinanceRange } from "@/lib/server/finance";
import { financePdf } from "@/lib/server/finance-pdf";
import { financeXlsx } from "@/lib/server/finance-xlsx";
import { RequestError } from "@/lib/server/requests";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(request: Request) {
  try {
    const actor = await currentStaff();
    if (!actor) throw new RequestError(401, "Sign in to download a report.");
    if (actor.role !== "admin") throw new RequestError(403, "Only administrators can export reports.");
    const params = new URL(request.url).searchParams;
    const format = params.get("format");
    if ((format !== "xlsx" && format !== "pdf") ||
        Array.from(params.keys()).some(key => params.getAll(key).length !== 1 || !["format", "from", "to", "group"].includes(key))) {
      throw new RequestError(400, "Select a report format and a single date range.");
    }
    const now = new Date();
    const range = parseFinanceRange(Object.fromEntries(params), now);
    const report = await getFinanceReport(await database(), range, now);
    const bytes = format === "xlsx" ? await financeXlsx(report) : await financePdf(report);
    const file = "GM-Car-Rental-Finance-" + range.from + "-to-" + range.to + "-" + range.group + "." + format;
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers, "Content-Disposition": 'attachment; filename="' + file + '"',
        "Content-Type": format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      },
    });
  } catch (error) {
    if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: "Couldn’t export this report. Try again or choose a shorter date range." }, { status: 503, headers });
  }
}
