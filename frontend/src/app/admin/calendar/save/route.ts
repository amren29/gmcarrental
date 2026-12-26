import { calendarAction } from "@/lib/server/calendar-api";

export async function POST(request: Request) {
  return calendarAction(request, "save");
}
