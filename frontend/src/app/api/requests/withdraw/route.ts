import { handleRequest } from "@/lib/server/public-api";

export async function POST(request: Request) {
  return handleRequest(request, "withdraw");
}
