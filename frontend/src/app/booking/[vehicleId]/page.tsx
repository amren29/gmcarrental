"use client";

import * as React from "react";
import Link from "next/link";
import { use } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Check, User, FileText, Package, CreditCard, Baby, Navigation, Wifi, UserPlus, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { VEHICLES, ADD_ONS } from "@/lib/mock-data";
import { formatCurrency, calcRentalDays } from "@/lib/utils";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, label: "Driver Info", icon: User },
  { id: 2, label: "Documents", icon: FileText },
  { id: 3, label: "Add-ons", icon: Package },
  { id: 4, label: "Review", icon: CreditCard },
];

const ADDON_ICONS: Record<string, React.ReactNode> = {
  baby: <Baby size={20} />,
  navigation: <Navigation size={20} />,
  wifi: <Wifi size={20} />,
  "user-plus": <UserPlus size={20} />,
  shield: <Shield size={20} />,
};

export default function BookingPage({ params }: { params: Promise<{ vehicleId: string }> }) {
  const { vehicleId } = use(params);
  const searchParams = useSearchParams();
  const router = useRouter();

  const vehicle = VEHICLES.find((v) => v.id === vehicleId) || VEHICLES[0];
  const pickupDate = searchParams.get("pickupDate") || "";
  const returnDate = searchParams.get("returnDate") || "";
  const days = pickupDate && returnDate ? calcRentalDays(pickupDate, returnDate) : 1;

  const [step, setStep] = React.useState(1);
  const [selectedAddOns, setSelectedAddOns] = React.useState<string[]>([]);
  const [driver, setDriver] = React.useState({
    fullName: "", email: "", phone: "", address: "",
    licenseNumber: "", licenseExpiry: "", licenseCountry: "Malaysia", dateOfBirth: "",
  });

  const toggleAddOn = (id: string) => {
    setSelectedAddOns((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const addOnsTotal = ADD_ONS
    .filter((a) => selectedAddOns.includes(a.id))
    .reduce((sum, a) => sum + a.pricePerDay * days, 0);

  const subtotal = vehicle.dailyPrice * days;
  const tax = (subtotal + addOnsTotal) * 0.06;
  const total = subtotal + addOnsTotal + tax;

  const handleNext = () => {
    if (step < 4) setStep(step + 1);
    else router.push(`/checkout/${vehicleId}?days=${days}&total=${total.toFixed(0)}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 pt-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {/* Step indicator */}
        <div className="flex items-center justify-center mb-10">
          {STEPS.map(({ id, label, icon: Icon }, i) => (
            <React.Fragment key={id}>
              <div className="flex flex-col items-center gap-1.5">
                <div className={cn(
                  "w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all",
                  step > id ? "bg-blue-600 border-blue-600 text-white" :
                  step === id ? "border-blue-600 text-blue-600 bg-blue-50" :
                  "border-slate-200 text-slate-400 bg-white"
                )}>
                  {step > id ? <Check size={18} /> : <Icon size={18} />}
                </div>
                <span className={cn("text-xs font-medium hidden sm:block", step >= id ? "text-blue-600" : "text-slate-400")}>{label}</span>
              </div>
              {i < STEPS.length - 1 && (
                <div className={cn("flex-1 h-0.5 mx-2", step > id ? "bg-blue-600" : "bg-slate-200")} />
              )}
            </React.Fragment>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left: form */}
          <div className="lg:col-span-2">
            {step === 1 && (
              <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-xl font-bold text-slate-900 mb-6">Driver Information</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input label="Full Name" value={driver.fullName} onChange={(e) => setDriver({ ...driver, fullName: e.target.value })} placeholder="As per IC/Passport" required />
                  <Input label="Email Address" type="email" value={driver.email} onChange={(e) => setDriver({ ...driver, email: e.target.value })} placeholder="you@email.com" required />
                  <Input label="Phone Number" type="tel" value={driver.phone} onChange={(e) => setDriver({ ...driver, phone: e.target.value })} placeholder="+60 12-345 6789" required />
                  <Input label="Date of Birth" type="date" value={driver.dateOfBirth} onChange={(e) => setDriver({ ...driver, dateOfBirth: e.target.value })} required />
                  <div className="sm:col-span-2">
                    <Textarea label="Home Address" value={driver.address} onChange={(e) => setDriver({ ...driver, address: e.target.value })} rows={3} placeholder="Full address including postcode and state" required />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-xl font-bold text-slate-900 mb-6">Driver Documents</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                  <Input label="License Number" value={driver.licenseNumber} onChange={(e) => setDriver({ ...driver, licenseNumber: e.target.value })} placeholder="D1234567" required />
                  <Input label="License Expiry" type="date" value={driver.licenseExpiry} onChange={(e) => setDriver({ ...driver, licenseExpiry: e.target.value })} required />
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">License Country <span className="text-red-500">*</span></label>
                    <select value={driver.licenseCountry} onChange={(e) => setDriver({ ...driver, licenseCountry: e.target.value })}
                      className="w-full h-11 rounded-xl border border-slate-200 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                      {["Malaysia", "Singapore", "Indonesia", "Thailand", "United Kingdom", "United States", "Australia", "Japan"].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {["Driving License (Front & Back)", "IC / Passport"].map((label) => (
                    <div key={label} className="border-2 border-dashed border-slate-200 rounded-2xl p-8 flex flex-col items-center gap-3 hover:border-blue-400 transition-colors cursor-pointer group">
                      <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center group-hover:bg-blue-100 transition-colors">
                        <FileText size={22} className="text-blue-600" />
                      </div>
                      <div className="text-center">
                        <p className="font-semibold text-slate-700 text-sm">{label}</p>
                        <p className="text-xs text-slate-400 mt-1">JPG, PNG or PDF · Max 5MB</p>
                      </div>
                      <Button variant="outline" size="sm">Upload File</Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-xl font-bold text-slate-900 mb-2">Optional Add-ons</h2>
                <p className="text-sm text-slate-500 mb-6">Enhance your rental experience with our premium add-ons</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {ADD_ONS.map((addon) => {
                    const active = selectedAddOns.includes(addon.id);
                    return (
                      <button key={addon.id} onClick={() => toggleAddOn(addon.id)}
                        className={cn(
                          "p-5 rounded-2xl border-2 text-left transition-all duration-200",
                          active ? "border-blue-500 bg-blue-50" : "border-slate-100 bg-slate-50 hover:border-slate-200"
                        )}>
                        <div className="flex items-start justify-between gap-3">
                          <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",
                            active ? "bg-blue-600 text-white" : "bg-white text-slate-500")}>
                            {ADDON_ICONS[addon.icon] || <Package size={20} />}
                          </div>
                          <div className={cn("w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5",
                            active ? "border-blue-600 bg-blue-600" : "border-slate-300")}>
                            {active && <Check size={12} className="text-white" />}
                          </div>
                        </div>
                        <div className="mt-3">
                          <p className="font-semibold text-slate-900 text-sm">{addon.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{addon.description}</p>
                          <p className="text-sm font-bold text-blue-600 mt-2">
                            +{formatCurrency(addon.pricePerDay)}<span className="text-slate-400 font-normal">/day</span>
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-xl font-bold text-slate-900 mb-6">Review Your Booking</h2>
                <div className="flex flex-col gap-5">
                  <ReviewSection title="Vehicle">
                    <div className="flex gap-4">
                      <img src={vehicle.images[0]} alt="" className="w-24 h-16 rounded-xl object-cover flex-shrink-0" />
                      <div>
                        <p className="font-semibold text-slate-900">{vehicle.brand} {vehicle.model} {vehicle.year}</p>
                        <p className="text-sm text-slate-500">{vehicle.category} · {vehicle.transmission}</p>
                        <p className="text-sm font-bold text-blue-600 mt-1">{formatCurrency(vehicle.dailyPrice)}/day</p>
                      </div>
                    </div>
                  </ReviewSection>

                  <ReviewSection title="Driver">
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div><p className="text-slate-500">Name</p><p className="font-medium">{driver.fullName || "—"}</p></div>
                      <div><p className="text-slate-500">Email</p><p className="font-medium">{driver.email || "—"}</p></div>
                      <div><p className="text-slate-500">Phone</p><p className="font-medium">{driver.phone || "—"}</p></div>
                      <div><p className="text-slate-500">License</p><p className="font-medium">{driver.licenseNumber || "—"}</p></div>
                    </div>
                  </ReviewSection>

                  {selectedAddOns.length > 0 && (
                    <ReviewSection title="Add-ons">
                      {ADD_ONS.filter((a) => selectedAddOns.includes(a.id)).map((addon) => (
                        <div key={addon.id} className="flex justify-between text-sm">
                          <span>{addon.name}</span>
                          <span className="font-medium">{formatCurrency(addon.pricePerDay * days)}</span>
                        </div>
                      ))}
                    </ReviewSection>
                  )}

                  <div className="bg-slate-50 rounded-xl p-4">
                    <h3 className="font-semibold text-slate-800 mb-3">Price Summary</h3>
                    <div className="flex flex-col gap-2 text-sm">
                      <div className="flex justify-between"><span className="text-slate-500">Vehicle ({days} days)</span><span className="font-medium">{formatCurrency(subtotal)}</span></div>
                      {addOnsTotal > 0 && <div className="flex justify-between"><span className="text-slate-500">Add-ons</span><span className="font-medium">{formatCurrency(addOnsTotal)}</span></div>}
                      <div className="flex justify-between"><span className="text-slate-500">Tax (6%)</span><span className="font-medium">{formatCurrency(tax)}</span></div>
                      <div className="flex justify-between font-bold text-base pt-2 border-t border-slate-200">
                        <span>Total</span><span className="text-blue-600">{formatCurrency(total)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-between mt-6">
              {step > 1 ? (
                <Button variant="outline" onClick={() => setStep(step - 1)}>Back</Button>
              ) : (
                <Link href={`/vehicles/${vehicleId}`}><Button variant="outline">Back to Vehicle</Button></Link>
              )}
              <Button variant="primary" onClick={handleNext}>
                {step === 4 ? "Proceed to Payment" : "Continue"}
              </Button>
            </div>
          </div>

          {/* Right: summary */}
          <div>
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sticky top-28">
              <h3 className="font-bold text-slate-900 mb-4">Booking Summary</h3>
              <img src={vehicle.images[0]} alt="" className="w-full h-36 object-cover rounded-xl mb-4" />
              <p className="font-bold text-slate-900">{vehicle.brand} {vehicle.model}</p>
              <p className="text-sm text-slate-500 mt-0.5 mb-4">{vehicle.year} · {vehicle.category}</p>
              <div className="flex flex-col gap-2 text-sm border-t border-slate-100 pt-4">
                <div className="flex justify-between"><span className="text-slate-500">Pickup</span><span className="font-medium">{pickupDate || "—"}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Return</span><span className="font-medium">{returnDate || "—"}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Duration</span><span className="font-medium">{days} day{days > 1 ? "s" : ""}</span></div>
              </div>
              <div className="border-t border-slate-100 pt-4 mt-4">
                <div className="flex justify-between font-bold">
                  <span>Total</span>
                  <span className="text-blue-600">{formatCurrency(total)}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">Incl. 6% SST</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReviewSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="pb-5 border-b border-slate-100 last:border-0">
      <h3 className="font-semibold text-slate-700 text-sm mb-3">{title}</h3>
      {children}
    </div>
  );
}
