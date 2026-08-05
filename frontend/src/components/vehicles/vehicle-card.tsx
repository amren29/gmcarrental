"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Users, Briefcase, Fuel, Settings2, CheckCircle2, Zap, Wind,
} from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import type { Vehicle } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StarRating } from "@/components/ui/star-rating";

interface VehicleCardProps {
  vehicle: Vehicle;
  days?: number;
  index?: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  mini: "Mini",
  economy: "Economy",
  sedan: "Sedan",
  suv: "SUV",
  mpv: "MPV",
  luxury: "Luxury",
  van: "Van",
};

export function VehicleCard({ vehicle, days = 1, index = 0 }: VehicleCardProps) {
  const [imgError, setImgError] = React.useState(false);
  const totalPrice = vehicle.dailyPrice * days;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05 }}
      className="bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 overflow-hidden group"
    >
      {/* Image */}
      <div className="relative h-36 overflow-hidden bg-slate-100">
        {!imgError ? (
          <img
            src={vehicle.images[0]}
            alt={`${vehicle.brand} ${vehicle.model}`}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-slate-100">
            <span className="text-slate-400 text-4xl">🚗</span>
          </div>
        )}
        {/* Category badge */}
        <div className="absolute top-3 left-3">
          <span className="bg-white/90 backdrop-blur-sm text-slate-700 text-xs font-semibold px-2.5 py-1 rounded-lg border border-white/50 shadow-sm">
            {CATEGORY_LABELS[vehicle.category]}
          </span>
        </div>
        {/* Instant confirmation */}
        {vehicle.instantConfirmation && (
          <div className="absolute top-3 right-3">
            <span className="bg-green-500 text-white text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-sm">
              <Zap size={11} className="fill-white" /> Instant
            </span>
          </div>
        )}
      </div>

      <div className="p-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 mb-2">
          <div>
            <h3 className="font-bold text-slate-900 text-sm leading-tight">
              {vehicle.brand} {vehicle.model}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{vehicle.year} · {vehicle.supplier}</p>
          </div>
          <div className="text-right flex-shrink-0">
            <p className="text-sm font-bold text-blue-600 whitespace-nowrap">
              {formatCurrency(vehicle.dailyPrice)}/day
            </p>
          </div>
        </div>

        {/* Rating */}
        <div className="flex items-center gap-1.5 mb-2">
          <StarRating rating={vehicle.rating} size={11} />
          <span className="text-xs font-semibold text-slate-700">{vehicle.rating.toFixed(1)}</span>
          <span className="text-xs text-slate-400">({vehicle.reviewCount})</span>
        </div>

        {/* Specs */}
        <div className="grid grid-cols-2 gap-1 mb-2">
          {[
            { icon: Users, label: `${vehicle.seats} Seats` },
            { icon: Briefcase, label: `${vehicle.luggage} Luggage` },
            { icon: Settings2, label: vehicle.transmission === "automatic" ? "Auto" : "Manual" },
            { icon: Fuel, label: vehicle.fuelType.charAt(0).toUpperCase() + vehicle.fuelType.slice(1) },
          ].map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-1.5 text-xs text-slate-600">
              <Icon size={11} className="text-slate-400 flex-shrink-0" />
              <span>{label}</span>
            </div>
          ))}
        </div>

        {/* Badges */}
        <div className="flex flex-wrap gap-1 mb-2">
          {vehicle.freeCancellation && (
            <Badge variant="success">
              <CheckCircle2 size={9} /> Free Cancel
            </Badge>
          )}
          {vehicle.unlimitedMileage && (
            <Badge variant="info">
              <Wind size={9} /> Unlimited KM
            </Badge>
          )}
          {vehicle.airConditioning && (
            <Badge variant="default">A/C</Badge>
          )}
        </div>

        {/* Footer */}
        <div className="pt-2 border-t border-slate-100">
          {days > 1 && (
            <p className="text-xs text-slate-500 mb-1.5">
              Total {days}d:{" "}
              <span className="font-semibold text-slate-800">{formatCurrency(totalPrice)}</span>
            </p>
          )}
          <Link href={`/vehicles/${vehicle.id}`} className="block w-full">
            <Button size="sm" variant="primary" className="w-full">
              View Details
            </Button>
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

export function VehicleCardSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="skeleton aspect-[16/9]" />
      <div className="p-5 flex flex-col gap-3">
        <div className="flex justify-between">
          <div className="flex flex-col gap-2">
            <div className="skeleton h-5 w-36 rounded" />
            <div className="skeleton h-3 w-24 rounded" />
          </div>
          <div className="skeleton h-7 w-20 rounded" />
        </div>
        <div className="skeleton h-4 w-28 rounded" />
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-4 w-20 rounded" />
          ))}
        </div>
        <div className="flex gap-2">
          <div className="skeleton h-5 w-20 rounded" />
          <div className="skeleton h-5 w-24 rounded" />
        </div>
        <div className="skeleton h-9 w-28 rounded-xl ml-auto" />
      </div>
    </div>
  );
}
