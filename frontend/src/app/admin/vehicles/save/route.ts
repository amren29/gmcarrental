import { cookies } from "next/headers";
import { database, staffPassword } from "@/lib/server/database";
import { saveCar } from "@/lib/server/fleet";
import { FleetError } from "@/lib/server/fleet-photos";
import { validSession } from "@/lib/server/security";
import { sessionCookie } from "@/lib/server/staff";

const maxSize = 3 * 1024 * 1024;

async function readForm(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data;") || !request.body) {
    throw new FleetError(415, "Use the car editor to upload photos.");
  }
  const tooLarge = new FleetError(413, "Choose smaller photos and try again.");
  if (Number(request.headers.get("content-length")) > maxSize) throw tooLarge;
  // Bound streamed requests too, before passing them to the multipart parser.
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxSize) {
      await reader.cancel();
      throw tooLarge;
    }
    chunks.push(new Uint8Array(value));
  }

  try {
    const form = await new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData();
    const payload = form.get("payload");
    const photos = form.getAll("photos");
    if (typeof payload !== "string" || payload.length > 12000 || form.getAll("payload").length !== 1 ||
        !photos.every(file => file instanceof File)) throw Error();
    return { input: JSON.parse(payload), photos };
  } catch {
    throw new FleetError(400, "Check your car details and photo files.");
  }
}

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const origin = URL.parse(request.headers.get("origin") ?? "");
    const site = request.headers.get("sec-fetch-site");
    if (!origin || origin.host !== (request.headers.get("host") ?? new URL(request.url).host) ||
        (site && site !== "same-origin")) {
      throw new FleetError(403, "Save your changes from the staff website.");
    }
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!token || !await validSession(await database(), token, staffPassword())) {
      throw new FleetError(401, "Your session expired. Sign in again in a new tab, then retry this save.");
    }
    const { input, photos } = await readForm(request);
    const id = await saveCar(await database(), input, photos);
    return Response.json({ id }, { headers });
  } catch (error) {
    if (error instanceof FleetError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: "We couldn’t verify the save. Check Fleet before trying again." },
      { status: 503, headers });
  }
}
