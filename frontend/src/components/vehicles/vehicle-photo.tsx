"use client";

import { useState } from "react";
import Image from "next/image";
import { CarFront } from "lucide-react";
import { photoSource } from "@/lib/fleet-fields";
import { cn } from "@/lib/utils";
import type { Vehicle } from "@/types";

interface VehiclePhotoProps {
  vehicle: Vehicle;
  className?: string;
  eager?: boolean;
  index?: number;
  thumbnail?: boolean;
}

export function VehiclePhoto({ vehicle, className, eager, index = 0, thumbnail }: VehiclePhotoProps) {
  const name = vehicle.brand + " " + vehicle.model;
  const path = vehicle.images[index];
  const src = path ? photoSource(path, vehicle.status) : "";
  const [failed, setFailed] = useState("");
  if (!src || failed === src) {
    return (
      <span role="img" aria-label={name + ", photo unavailable"}
        className={cn("grid aspect-[2] h-full w-full place-items-center rounded-xl bg-[#edf1ee] text-[#697e72]", className)}>
        <CarFront aria-hidden="true" className="h-2/5 max-h-20 w-auto" strokeWidth={1.2} />
      </span>
    );
  }
  const illustration = src.startsWith("/fleet/");
  return (
    <Image key={src}
      src={src} unoptimized={!illustration}
      alt={thumbnail ? "" : illustration ? name + " illustration" : name + ", photo " + (index + 1) + " of " + vehicle.images.length}
      loading={eager ? "eager" : "lazy"}
      width={600} height={300}
      onError={() => setFailed(src)}
      className={cn("block h-full w-full object-contain", illustration ? "mix-blend-multiply" : "rounded-xl", className)}
    />
  );
}
