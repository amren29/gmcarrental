const day = 86_400_000;
const shortMonth = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const fullMonth = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

// Dates are Sabah calendar days. Use UTC arithmetic to keep these labels independent of the host timezone.
function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function weekLabel(first: Date, last: Date) {
  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const sameMonth = sameYear && first.getUTCMonth() === last.getUTCMonth();
  const end = `${last.getUTCDate()} ${shortMonth.format(last)} ${last.getUTCFullYear()}`;
  if (sameMonth) return `${first.getUTCDate()}–${end}`;
  const year = sameYear ? "" : " " + first.getUTCFullYear();
  return `${first.getUTCDate()} ${shortMonth.format(first)}${year} – ${end}`;
}

export function calendarPeriod(date: unknown, view: unknown, today: string) {
  const periodView: "week" | "month" = view === "month" ? "month" : "week";
  const month = periodView === "month";
  const max = month ? "9999-11-30" : "9999-12-24";
  const selected = validDate(date) && date <= max ? date : today;
  const first = new Date((month ? selected.slice(0, 8) + "01" : selected) + "T00:00:00Z");
  const adjacent = (step: number) => {
    const result = new Date(first);
    if (month) result.setUTCMonth(first.getUTCMonth() + step);
    else result.setUTCDate(first.getUTCDate() + 7 * step);
    return result;
  };
  const previous = adjacent(-1);
  const next = adjacent(1);
  const until = next.toISOString().slice(0, 10);
  const length = (next.getTime() - first.getTime()) / day;
  const dates = Array.from({ length }, (_, i) => new Date(first.getTime() + i * day).toISOString().slice(0, 10));
  const last = new Date(next.getTime() - day);
  return {
    date: selected,
    view: periodView,
    dates,
    until,
    label: month ? fullMonth.format(first) : weekLabel(first, last),
    previous: previous.getUTCFullYear() < 1 ? selected : previous.toISOString().slice(0, 10),
    next: until > max ? selected : until,
  };
}

export type Period = ReturnType<typeof calendarPeriod>;
