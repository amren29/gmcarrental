import Image from "next/image";
import { cn } from "@/lib/utils";
import type { Vehicle } from "@/types";

interface VehiclePhotoProps {
  vehicle: Vehicle;
  className?: string;
  eager?: boolean;
}

export function VehiclePhoto({ vehicle, className, eager }: VehiclePhotoProps) {
  const name = `${vehicle.brand} ${vehicle.model}`;
  return (
    <Image
      src={vehicle.images[0]}
      alt={`${name} illustration`}
      loading={eager ? "eager" : "lazy"}
      width={600}
      height={300}
      className={cn("block h-full w-full object-contain mix-blend-multiply", className)}
    />
  );
}
