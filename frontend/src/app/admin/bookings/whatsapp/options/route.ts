import { messageApi } from "@/lib/server/message-api";

export async function GET(request: Request) {
  return messageApi(request, "options");
}
