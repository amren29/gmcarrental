import { editCustomerTrip } from "./customer-trip";
import { database } from "./database";
import { addRequest, trackRequest, RequestError, withdrawRequest } from "./requests";
import { checkLimit } from "./security";

const maxBytes = 12_000;
const tooLarge = () => new RequestError(413, "Please shorten your request.");

export async function readJson(request: Request) {
  const { headers, body } = request;
  const origin = headers.get("origin");
  const site = headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") ||
      (origin && URL.parse(origin)?.host !== (headers.get("host") ?? new URL(request.url).host))) {
    throw new RequestError(403, "Please use the rental website to submit this form.");
  }
  if (headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "Expected a JSON request.");
  }
  if (Number(headers.get("content-length")) > maxBytes) throw tooLarge();
  if (!body) throw new RequestError(400, "The request was empty.");

  // A chunked request may not send Content-Length.
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let raw = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    raw += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(raw + decoder.decode());
  } catch {
    throw new RequestError(400, "The request was unreadable.");
  }
}

export async function handleRequest(request: Request, scope: "request" | "lookup" | "withdraw" | "edit") {
  const headers = { "Cache-Control": "no-store" };
  try {
    const body = await readJson(request);
    const db = await database();
    if (!await checkLimit(db, request.headers, scope === "withdraw" ? "lookup" : scope)) {
      throw new RequestError(429, "Too many attempts. Please try again in ten minutes.");
    }
    const operation = { request: addRequest, lookup: trackRequest, withdraw: withdrawRequest, edit: editCustomerTrip }[scope];
    const result = await operation(db, body);
    return Response.json(result, { status: scope === "request" ? 201 : 200, headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json(
      { error: "Rental requests are temporarily unavailable. Please try again later." },
      { status: 503, headers },
    );
  }
}
