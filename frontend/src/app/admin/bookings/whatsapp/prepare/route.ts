import { messageApi } from "@/lib/server/message-api";

export async function POST(request: Request) {
  return messageApi(request, "prepare");
}
