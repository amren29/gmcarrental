"use client";

import { useSyncExternalStore } from "react";

const key = "gm-saved-cars";
const event = "gm:saved";
const serverSnapshot = () => "";
let fallback: string | undefined;

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(event, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(event, update);
  };
}

function read() {
  try { return fallback ?? localStorage.getItem(key) ?? ""; }
  catch { return fallback ?? ""; }
}

export function useSaved() {
  const saved = useSyncExternalStore(subscribe, read, serverSnapshot)
    .split(",").filter(id => /^(?:v[0-9]+|c[a-f0-9]{12})$/.test(id));
  function toggle(id: string) {
    const next = (saved.includes(id) ? saved.filter(v => v !== id) : [...saved, id]).join(",");
    try { localStorage.setItem(key, next); fallback = undefined; }
    catch { fallback = next; }
    window.dispatchEvent(new Event(event));
  }
  return { saved, toggle };
}
