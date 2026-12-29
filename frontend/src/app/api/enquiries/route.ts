import { handleEnquiry } from "@/lib/server/enquiries";

export async function POST(request: Request) {
  return handleEnquiry(request);
}
