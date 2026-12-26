import type { CalendarEvent } from "@/lib/server/calendar";

export const kinds = {
  confirmed: { label: "Confirmed", tone: "bg-[#e5efff] text-[#1f4e8f]", bar: "bg-[#4479c6]" },
  active: { label: "Out", tone: "bg-[#123e32] text-white", bar: "bg-[#84cc9d]" },
  overdue: { label: "Overdue", tone: "bg-[#ffe1e0] text-[#972721]", bar: "bg-[#e15e54]" },
  blocked: { label: "Blocked", tone: "bg-[#ffedce] text-[#814600]", bar: "bg-[#c48428]" },
  pending: { label: "Pending", tone: "bg-[#f1e9ff] text-[#613c96]", bar: "bg-[#916ace]" },
  returned: { label: "Returned", tone: "bg-[#edf1ee] text-[#52695f]", bar: "bg-[#94a399]" },
};

export function bookingLink(id: string, date: string) {
  return "/admin/calendar/new?" + new URLSearchParams({ vehicleId: id, date });
}

export function dailyState(events: CalendarEvent[], date: string, until: string, now: string, hidden: boolean) {
  const start = date + "T00:00";
  const end = until + "T00:00";
  const entries = events.filter(item => item.starts < end && (!item.ends || item.ends > start));
  const pending = entries.filter(item => item.kind === "pending").length;
  const past = end <= now;
  const held = entries.filter(item => item.kind !== "pending" && item.kind !== "returned");
  const relevant = past ? held : held.filter(item => !item.ends || item.ends > now);
  const main = relevant.find(item => item.kind === "overdue") ?? relevant.at(0);
  const status = main?.kind ?? (hidden ? "hidden" : past ? "past" : "free");

  // Merge the reserved intervals in chronological order. An exact return and
  // pick-up at the same minute leave no gap between the two rentals.
  let cursor = now > start ? now : start;
  const openings: string[] = [];
  if (!hidden && !past) {
    for (const item of relevant) {
      if (item.starts > cursor) openings.push(cursor.slice(11) + "–" + item.starts.slice(11));
      if (!item.ends || item.ends >= end) {
        cursor = end;
        break;
      }
      if (item.ends > cursor) cursor = item.ends;
    }
    if (cursor < end) openings.push(cursor.slice(11) + "–24:00");
  }

  const first = main && main.starts > start ? main.starts.slice(11) : "";
  const last = main && main.ends && main.ends < end ? main.ends.slice(11) : "";
  const time = first && last ? first + "–" + last : first ? "From " + first : last ? "Until " + last : "";
  return { date, entries, main, relevant, status, pending, openings, time };
}

export type DailyState = ReturnType<typeof dailyState>;
