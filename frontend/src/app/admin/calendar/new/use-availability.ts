import { useEffect, useState } from "react";
import { useSettings } from "@/components/site-settings";
import { tripQuery, validateTrip, type Trip } from "@/lib/rental";

type Result = { key: string; unavailable: string[]; error?: string };

export function useAvailability(trip: Trip, now: number) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { locations, revision } = useSettings();
  const invalid = validateTrip(trip, new Date(now), false, locations);
  const query = tripQuery(trip);
  const key = query + "#" + revision + "#" + attempt;

  useEffect(() => {
    if (invalid) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/admin/calendar/availability?" + query, { cache: "no-store", signal });
        if (signal.aborted) return;
        if (response.redirected || response.status === 401) {
          setResult({ key, unavailable: [], error: "Your session expired. Sign in again, then check availability." });
          return;
        }
        const data = await response.json();
        if (signal.aborted) return;
        if (response.ok && Array.isArray(data?.unavailable) && data.unavailable.every((id: unknown) => typeof id === "string")) {
          setResult({ key, unavailable: data.unavailable });
        } else {
          setResult({ key, unavailable: [], error: typeof data?.error === "string" ? data.error : "Couldn’t check availability." });
        }
      } catch {
        if (!signal.aborted) setResult({ key, unavailable: [], error: "Couldn’t check availability. Please try again." });
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [invalid, query, key]);

  // Don’t show a previous trip’s inventory while the new request is in flight.
  const current = result?.key === key ? result : null;
  return {
    error: invalid ?? current?.error,
    ready: !invalid && !!current && !current.error,
    unavailable: current?.unavailable ?? [],
    refresh: () => setAttempt(previous => previous + 1),
  };
}
