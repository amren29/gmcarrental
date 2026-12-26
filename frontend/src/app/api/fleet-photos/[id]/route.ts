import { database } from "@/lib/server/database";
import { servePhoto } from "@/lib/server/fleet-photos";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return servePhoto(await database(), (await params).id, false);
}
