"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { AIRPORT_ID, samePickupPin } from "@/lib/airport-pickup";
import type { DraftTrip } from "@/lib/rental";

// The route carries a random identifier for this tab's current choice. Neither
// coordinates nor meeting point text is stored in browser storage or URLs.
type MapDraft = Pick<DraftTrip, "pinKey" | "pickupPin" | "returnPin">;
const PinContext = createContext<{
  draft: MapDraft;
  save: (next: MapDraft) => void;
} | null>(null);

export function MapDraftProvider({ children }: { children: ReactNode }) {
  const [draft, save] = useState<MapDraft>({});
  return <PinContext.Provider value={{ draft, save }}>{children}</PinContext.Provider>;
}

export function useMapDraft() {
  const context = useContext(PinContext);
  if (!context) throw new Error("Map selection needs the rental flow");
  const { draft, save } = context;
  function remember(trip: DraftTrip): DraftTrip {
    const { pickupPin, returnPin } = trip;
    const flags = (pickupPin || !trip.pickup ? "p" : "") + (returnPin || !trip.return ? "r" : "");
    const same = draft.pinKey?.startsWith(flags + "-") &&
      samePickupPin(draft.pickupPin, pickupPin) && samePickupPin(draft.returnPin, returnPin);
    const pinKey = flags ? same ? draft.pinKey : flags + "-" + crypto.randomUUID() : undefined;
    if (draft.pinKey !== pinKey) save({ pickupPin, returnPin, pinKey });
    return { ...trip, pinKey };
  }
  function restore(trip: DraftTrip): DraftTrip {
    if (!trip.pinKey) return trip;
    const flags = trip.pinKey.split("-")[0];
    const pickup = trip.pickup === AIRPORT_ID && flags.includes("p");
    const dropOff = trip.return === AIRPORT_ID && flags.includes("r");
    const valid = draft.pinKey === trip.pinKey;
    const pickupPin = pickup && valid ? draft.pickupPin : undefined;
    const returnPin = dropOff && valid ? draft.returnPin : undefined;
    return {
      ...trip, pickupPin, returnPin,
      pickup: pickup && !pickupPin ? "" : trip.pickup,
      return: dropOff && !returnPin ? "" : trip.return,
    };
  }
  return { remember, restore, clear: () => save({}) };
}

export const reselectMessage = "Your pins are private to this tab. Pin your stops again or choose listed locations.";
