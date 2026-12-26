import { database } from "@/lib/server/database";
import { servePhoto } from "@/lib/server/fleet-photos";
import { requireStaff } from "@/lib/server/staff";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  return servePhoto(await database(), (await params).id, true);
}
