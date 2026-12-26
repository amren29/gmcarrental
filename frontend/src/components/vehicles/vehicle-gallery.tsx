"use client";

import { useState } from "react";
import type { Vehicle } from "@/types";
import { VehiclePhoto } from "./vehicle-photo";

export function VehicleGallery({ vehicle }: { vehicle: Vehicle }) {
  const [selected, setSelected] = useState(0);
  const images = vehicle.images.slice(0, 4);
  const current = images[selected];
  const illustration = current?.startsWith("/fleet/");

  return (
    <figure aria-label={vehicle.brand + " " + vehicle.model + " gallery"}>
      <div className="detail-image overflow-hidden"
        style={current && !illustration ? { padding: 0, aspectRatio: "16 / 10" } : undefined}>
        <VehiclePhoto vehicle={vehicle} index={selected} eager />
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex gap-2 sm:gap-3" role="group" aria-label="Choose a photo">
          {images.map((src, i) => (
            <button type="button" key={src} aria-pressed={i === selected} aria-label={"Show photo " + (i + 1)}
              className="aspect-[1.45] min-w-0 flex-1 max-w-24 rounded-xl border-2 border-transparent p-0.5 bg-[#f4f6f4] hover:border-[#93ac9d] aria-pressed:border-[#102e26]"
              onClick={() => setSelected(i)}>
              <VehiclePhoto vehicle={vehicle} index={i} thumbnail
                className={src.startsWith("/fleet/") ? "p-1" : "object-cover rounded-lg"} />
            </button>
          ))}
        </div>
      )}
      <figcaption aria-live="polite" className="mt-2 text-xs text-[var(--muted)]">
        {!current ? "Photo unavailable" : illustration ? "Illustration of the model. Colour and trim may vary." :
          images.length > 1 ? "Photo " + (selected + 1) + " of " + images.length : vehicle.brand + " " + vehicle.model}
      </figcaption>
    </figure>
  );
}
