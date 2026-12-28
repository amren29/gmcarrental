"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type RequestDraft = {
  name: string;
  phone: string;
  email: string;
  notes: string;
  destination: string;
  purpose: string;
  outsideSandakan?: boolean;
};

const DraftContext = createContext<{
  draft: RequestDraft | null;
  save: (draft: RequestDraft | null) => void;
} | null>(null);

// This provider unmounts when the visitor leaves the fleet and request pages.
export function RequestDraftProvider({ children }: { children: ReactNode }) {
  const [draft, save] = useState<RequestDraft | null>(null);
  return <DraftContext.Provider value={{ draft, save }}>{children}</DraftContext.Provider>;
}

export function useRequestDraft() {
  const store = useContext(DraftContext);
  if (!store) throw new Error("Request form needs a draft provider");
  const { draft, save } = store;
  const [initial, setInitial] = useState(draft);

  // Consume the draft once. Only another explicit edit can pass it on again.
  useEffect(() => {
    if (initial) save(null);
  }, [initial, save]);

  return { initial, save, clear() { setInitial(null); save(null); } };
}
