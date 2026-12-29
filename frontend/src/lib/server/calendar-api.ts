import { readTrip, validateTrip } from "../rental";
import { getUnavailableVehicleIds } from "./availability";
import { previewEdit, readEdit, saveEdit } from "./booking-edit";
import { database } from "./database";
import { activeSettings, getSettings } from "./locations";
import { readJson } from "./public-api";
import { addManualBooking, RequestError } from "./requests";
import { currentStaff } from "./staff";

const headers = { "Cache-Control": "private, no-store" };

export async function calendarAction(request: Request, action: "save" | "availability" | "edit") {
  try {
    const actor = await currentStaff();
    if (!actor) {
      throw new RequestError(401, "Sign in again in a new tab and retry.");
    }
    const canReduce = actor.id === "superadmin" && actor.role === "admin";
    if (action === "edit" && request.method === "GET") {
      const reference = new URL(request.url).searchParams.get("reference");
      return Response.json({ ...await readEdit(await database(), reference ?? ""), canReduce }, { headers });
    }
    if (action === "save" || action === "edit") {
      // The editor is same-origin only. readJson checks the origin, MIME type and payload size.
      if (!request.headers.get("origin")) throw new RequestError(403, "Use the staff booking form.");
      const input = await readJson(request);
      if (action === "edit") {
        const { action: operation, ...changes } = input ?? {};
        if (operation !== "preview" && operation !== "save") {
          throw new RequestError(400, "Choose whether to preview or save your changes.");
        }
        const edit = operation === "preview" ? previewEdit : saveEdit;
        return Response.json(await edit(await database(), changes, canReduce), { headers });
      }
      const result = await addManualBooking(await database(), input, canReduce);
      if (result.status !== "confirmed") throw new RequestError(409, "This booking was already processed. Check the inbox.");
      return Response.json(result, { status: 201, headers });
    }
    const params = new URL(request.url).searchParams;
    const required = ["pickup", "return", "pickupDate", "pickupTime", "returnDate", "returnTime"];
    if (required.some(key => params.getAll(key).length !== 1)) {
      throw new RequestError(400, "Enter pickup and return details.");
    }
    const db = await database();
    const { locations } = activeSettings(await getSettings(db));
    const now = new Date();
    const trip = readTrip(params, now, locations);
    const problem = validateTrip(trip, now, false, locations);
    if (problem) throw new RequestError(400, problem);
    const unavailable = await getUnavailableVehicleIds(trip, db);
    return Response.json({ unavailable }, { headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    const message = action !== "availability"
      ? "Couldn’t verify this booking. Check the inbox before trying again."
      : "Couldn’t verify availability. Please retry.";
    return Response.json({ error: message }, { status: 503, headers });
  }
}
