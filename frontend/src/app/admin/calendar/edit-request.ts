import { useEffect, useState } from "react";
import type { EditPreview } from "@/lib/booking-edit";

const endpoint = "/admin/calendar/edit";

export async function editRequest<T>(options: { reference: string } | { body: string }, signal?: AbortSignal): Promise<T> {
  const read = "reference" in options;
  const url = read ? endpoint + "?reference=" + encodeURIComponent(options.reference) : endpoint;
  const response = await fetch(url, {
    cache: "no-store", signal, ...(!read && {
      method: "POST", headers: { "Content-Type": "application/json" }, body: options.body,
    }),
  });
  if (response.status === 401 || response.redirected) throw new Error("Your session expired. Sign in again to continue.");
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : "Couldn’t check this booking. Try again.");
  return data;
}

export function failure(error: unknown, fallback: string) {
  return error instanceof Error && error.name === "Error" ? error.message : fallback;
}

type Check = { key: string; preview?: EditPreview; error?: string };

export function useEditPreview(payload: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [check, setCheck] = useState<Check>();
  const key = attempt + ":" + payload;

  useEffect(() => {
    if (!payload) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const preview = await editRequest<EditPreview>({ body: payload }, signal);
        if (!signal.aborted) setCheck({ key, preview });
      } catch (error) {
        if (!signal.aborted) setCheck({ key, error: failure(error, "Couldn’t check the dates. Please try again.") });
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, payload]);

  // Never let a response for an earlier selection enable saving another car or trip.
  const current = check?.key === key ? check : undefined;
  return { preview: current?.preview, error: current?.error, retry: () => setAttempt(n => n + 1) };
}
