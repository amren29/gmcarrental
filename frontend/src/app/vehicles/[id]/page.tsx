"use client";

import * as React from "react";
import Link from "next/link";
import { use } from "react";
import {
  ArrowLeft, Star, Users, Briefcase, Fuel, Settings2, Wind, CheckCircle2,
  Zap, MapPin, ChevronLeft, ChevronRight, Share2, Heart, Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StarRating } from "@/components/ui/star-rating";
import { VEHICLES, REVIEWS, LOCATIONS } from "@/lib/mock-data";
import { formatCurrency, calcRentalDays } from "@/lib/utils";
import { cn } from "@/lib/utils";

const SPEC_LABELS: Record<string, string> = {
  mini: "Mini", economy: "Economy", sedan: "Sedan", suv: "SUV",
  mpv: "MPV", luxury: "Luxury", van: "Van",
};

export default function VehicleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const vehicle = VEHICLES.find((v) => v.id === id) || VEHICLES[0];
  const reviews = REVIEWS.filter((r) => r.vehicleId === id);
  const [activeImg, setActiveImg] = React.useState(0);
  const [saved, setSaved] = React.useState(false);
  const [pickupDate, setPickupDate] = React.useState("");
  const [returnDate, setReturnDate] = React.useState("");
  const [pickupLocation, setPickupLocation] = React.useState("");

  const today = new Date().toISOString().split("T")[0];
  const days = pickupDate && returnDate ? calcRentalDays(pickupDate, returnDate) : 1;
  const totalPrice = vehicle.dailyPrice * days;
  const deposit = vehicle.deposit;

  return (
    <div className="min-h-screen bg-slate-50 pt-16">
      {/* Breadcrumb */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Link href="/" className="hover:text-slate-800 transition-colors">Home</Link>
          <span>/</span>
          <Link href="/vehicles" className="hover:text-slate-800 transition-colors">Vehicles</Link>
          <span>/</span>
          <span className="text-slate-800 font-medium">{vehicle.brand} {vehicle.model}</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left: details */}
          <div className="lg:col-span-2">
            {/* Image gallery */}
            <div className="bg-white rounded-2xl overflow-hidden border border-slate-100 mb-6">
              <div className="relative aspect-[16/9] bg-slate-100">
                <img
                  src={vehicle.images[activeImg]}
                  alt={`${vehicle.brand} ${vehicle.model}`}
                  className="w-full h-full object-cover"
                />
                {vehicle.images.length > 1 && (
                  <>
                    <button onClick={() => setActiveImg((i) => (i - 1 + vehicle.images.length) % vehicle.images.length)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 rounded-xl shadow flex items-center justify-center hover:bg-white transition-colors">
                      <ChevronLeft size={20} />
                    </button>
                    <button onClick={() => setActiveImg((i) => (i + 1) % vehicle.images.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 rounded-xl shadow flex items-center justify-center hover:bg-white transition-colors">
                      <ChevronRight size={20} />
                    </button>
                  </>
                )}
                <div className="absolute bottom-3 right-3 bg-black/50 text-white text-xs px-2.5 py-1 rounded-lg">
                  {activeImg + 1} / {vehicle.images.length}
                </div>
              </div>
              {vehicle.images.length > 1 && (
                <div className="flex gap-2 p-4">
                  {vehicle.images.map((img, i) => (
                    <button key={i} onClick={() => setActiveImg(i)}
                      className={cn("flex-shrink-0 w-20 h-14 rounded-xl overflow-hidden border-2 transition-colors",
                        activeImg === i ? "border-blue-500" : "border-transparent opacity-60 hover:opacity-100")}>
                      <img src={img} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Info */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 mb-6">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Badge variant="info">{SPEC_LABELS[vehicle.category]}</Badge>
                    {vehicle.instantConfirmation && <Badge variant="success"><Zap size={10} /> Instant</Badge>}
                  </div>
                  <h1 className="text-2xl font-black text-slate-900">{vehicle.brand} {vehicle.model} {vehicle.year}</h1>
                  <p className="text-slate-500 mt-1">{vehicle.supplier}</p>
                  <div className="flex items-center gap-3 mt-2">
                    <StarRating rating={vehicle.rating} showValue />
                    <span className="text-sm text-slate-400">({vehicle.reviewCount} reviews)</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => setSaved(!saved)}
                    className={cn("p-2.5 rounded-xl border transition-colors", saved ? "bg-red-50 border-red-200 text-red-500" : "border-slate-200 text-slate-400 hover:bg-slate-50")}>
                    <Heart size={18} className={saved ? "fill-red-500" : ""} />
                  </button>
                  <button className="p-2.5 rounded-xl border border-slate-200 text-slate-400 hover:bg-slate-50 transition-colors">
                    <Share2 size={18} />
                  </button>
                </div>
              </div>

              {/* Specs grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-xl">
                {[
                  { icon: Users, label: "Seats", value: vehicle.seats },
                  { icon: Briefcase, label: "Luggage", value: vehicle.luggage },
                  { icon: Settings2, label: "Transmission", value: vehicle.transmission === "automatic" ? "Auto" : "Manual" },
                  { icon: Fuel, label: "Fuel", value: vehicle.fuelType.charAt(0).toUpperCase() + vehicle.fuelType.slice(1) },
                ].map(({ icon: Icon, label, value }) => (
                  <div key={label} className="flex flex-col items-center gap-1.5 text-center">
                    <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center border border-slate-200">
                      <Icon size={18} className="text-blue-600" />
                    </div>
                    <span className="text-xs text-slate-500">{label}</span>
                    <span className="text-sm font-semibold text-slate-800">{value}</span>
                  </div>
                ))}
              </div>

              {/* Badges */}
              <div className="flex flex-wrap gap-2 mt-4">
                {vehicle.freeCancellation && <Badge variant="success" size="md"><CheckCircle2 size={12} /> Free Cancellation</Badge>}
                {vehicle.unlimitedMileage && <Badge variant="info" size="md"><Wind size={12} /> Unlimited Mileage</Badge>}
                {vehicle.airConditioning && <Badge variant="default" size="md">Air Conditioning</Badge>}
              </div>
            </div>

            {/* Description */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 mb-6">
              <h2 className="text-lg font-bold text-slate-900 mb-3">About This Vehicle</h2>
              <p className="text-slate-600 leading-relaxed text-sm">{vehicle.description}</p>
            </div>

            {/* Features */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 mb-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Included Features</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {vehicle.features.map((feature) => (
                  <div key={feature} className="flex items-center gap-2.5 text-sm text-slate-600">
                    <CheckCircle2 size={16} className="text-green-500 flex-shrink-0" />
                    {feature}
                  </div>
                ))}
              </div>
            </div>

            {/* Pickup Locations */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 mb-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Available Pickup Locations</h2>
              <div className="flex flex-col gap-3">
                {LOCATIONS.filter((l) => vehicle.pickupLocations.includes(l.id)).map((loc) => (
                  <div key={loc.id} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50">
                    <MapPin size={16} className="text-blue-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="font-semibold text-slate-800 text-sm">{loc.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{loc.address} · {loc.operatingHours}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Reviews */}
            {reviews.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-lg font-bold text-slate-900 mb-4">
                  Customer Reviews ({reviews.length})
                </h2>
                <div className="flex flex-col gap-5">
                  {reviews.map((r) => (
                    <div key={r.id} className="pb-5 border-b border-slate-100 last:border-0 last:pb-0">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
                          <span className="text-blue-700 font-bold text-sm">{r.customerName.charAt(0)}</span>
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div>
                              <p className="font-semibold text-slate-900 text-sm">{r.customerName}</p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <StarRating rating={r.rating} size={12} />
                                {r.verified && <span className="text-xs text-green-600 font-medium flex items-center gap-1"><CheckCircle2 size={10} /> Verified</span>}
                              </div>
                            </div>
                            <span className="text-xs text-slate-400">{r.date}</span>
                          </div>
                          <p className="text-sm text-slate-600 mt-2 leading-relaxed">"{r.comment}"</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: sticky booking panel */}
          <div className="lg:col-span-1">
            <div className="sticky top-32">
              <div className="bg-white rounded-2xl border border-slate-100 shadow-lg p-6">
                <div className="flex items-baseline justify-between mb-6">
                  <div>
                    <span className="text-3xl font-black text-blue-600">{formatCurrency(vehicle.dailyPrice)}</span>
                    <span className="text-slate-400 text-sm ml-1">/day</span>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Deposit</p>
                    <p className="font-semibold text-slate-700">{formatCurrency(deposit)}</p>
                  </div>
                </div>

                <div className="flex flex-col gap-3 mb-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5 block">Pickup Date</label>
                    <div className="relative">
                      <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input type="date" min={today} value={pickupDate}
                        onChange={(e) => setPickupDate(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5 block">Return Date</label>
                    <div className="relative">
                      <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input type="date" min={pickupDate || today} value={returnDate}
                        onChange={(e) => setReturnDate(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5 block">Pickup Location</label>
                    <select value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer bg-white">
                      <option value="">Select location</option>
                      {LOCATIONS.filter((l) => vehicle.pickupLocations.includes(l.id)).map((l) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Price breakdown */}
                <div className="bg-slate-50 rounded-xl p-4 mb-4 flex flex-col gap-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">{formatCurrency(vehicle.dailyPrice)} × {days} day{days > 1 ? "s" : ""}</span>
                    <span className="font-medium text-slate-800">{formatCurrency(totalPrice)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Service tax (6%)</span>
                    <span className="font-medium text-slate-800">{formatCurrency(totalPrice * 0.06)}</span>
                  </div>
                  <div className="flex justify-between text-sm pt-2 border-t border-slate-200">
                    <span className="font-semibold text-slate-800">Total</span>
                    <span className="font-bold text-blue-600">{formatCurrency(totalPrice * 1.06)}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">Deposit of {formatCurrency(deposit)} collected at pickup</p>
                </div>

                <Link href={`/booking/${vehicle.id}?pickupDate=${pickupDate}&returnDate=${returnDate}&location=${pickupLocation}&days=${days}`}>
                  <Button variant="primary" size="lg" fullWidth disabled={!pickupDate || !returnDate || !pickupLocation}>
                    Reserve Now
                  </Button>
                </Link>

                <p className="text-center text-xs text-slate-400 mt-3">
                  {vehicle.freeCancellation ? "✓ Free cancellation available" : "No upfront payment required"}
                </p>
              </div>

              {/* Supplier info */}
              <div className="mt-4 bg-white rounded-2xl border border-slate-100 p-5">
                <h3 className="font-semibold text-slate-800 text-sm mb-3">Supplier</h3>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
                    <span className="text-white font-black text-sm">GM</span>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">{vehicle.supplier}</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      <Star size={12} className="fill-amber-400 text-amber-400" />
                      <span className="text-xs text-slate-500">{vehicle.rating} · {vehicle.reviewCount} reviews</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
