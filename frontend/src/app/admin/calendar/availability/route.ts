import { calendarAction } from "@/lib/server/calendar-api";

export async function GET(request: Request) {
  return calendarAction(request, "availability");
}
