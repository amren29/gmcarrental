import { ArrowUpRight } from "lucide-react";
import { formatDistance, googleMapsUrl, type PickupPin } from "@/lib/airport-pickup";

export function PickupLink({ pin, label }: { pin?: PickupPin; label: string }) {
  if (!pin) return null;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-3 text-xs font-medium leading-5 text-[#52695f]">
      <span>{formatDistance(pin)} from Sandakan Airport</span>
      <a className="no-print inline-flex min-h-8 items-center gap-1 font-bold text-[#20634c] underline underline-offset-2 hover:text-[#102e26]"
        href={googleMapsUrl(pin)} title={label + " · Opens in a new tab"} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
        Open in Google Maps<span className="sr-only"> · {label}</span><ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </span>
  );
}
