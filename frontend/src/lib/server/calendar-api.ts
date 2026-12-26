import { readTrip, validateTrip } from "../rental";
import { getUnavailableVehicleIds } from "./availability";
import { database } from "./database";
import { readJson } from "./public-api";
import { addManualBooking, RequestError } from "./requests";
import { signedIn } from "./staff";

const headers = { "Cache-Control": "private, no-store" };

export async function calendarAction(request: Request, action: "save" | "availability") {
  try {
    if (!await signedIn()) {
      throw new RequestError(401, "Sign in again in a new tab and retry.");
    }
    if (action === "save") {
      // The editor is same-origin only. readJson checks the origin, MIME type and payload size.
      if (!request.headers.get("origin")) throw new RequestError(403, "Use the staff booking form.");
      const input = await readJson(request);
      const result = await addManualBooking(await database(), input);
      if (result.status !== "confirmed") throw new RequestError(409, "This booking was already processed. Check the inbox.");
      return Response.json(result, { status: 201, headers });
    }
    const params = new URL(request.url).searchParams;
    const required = ["pickup", "return", "pickupDate", "pickupTime", "returnDate", "returnTime"];
    if (required.some(key => params.getAll(key).length !== 1)) {
      throw new RequestError(400, "Enter pickup and return details.");
    }
    const trip = readTrip(params);
    const problem = validateTrip(trip);
    if (problem) throw new RequestError(400, problem);
    const unavailable = await getUnavailableVehicleIds(trip);
    return Response.json({ unavailable }, { headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    const message = action === "save"
      ? "Couldn’t verify this booking. Check the inbox before trying again."
      : "Couldn’t verify availability. Please retry.";
    return Response.json({ error: message }, { status: 503, headers });
  }
}
