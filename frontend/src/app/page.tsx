"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Shield, Clock, MapPin, Star, ChevronRight, CheckCircle2,
  MessageSquare, Headphones, Zap, Users, ThumbsUp, Award,
  ChevronDown, Plus, Minus,
} from "lucide-react";
import { SearchForm } from "@/components/booking/search-form";
import { VehicleCard } from "@/components/vehicles/vehicle-card";
import { Button } from "@/components/ui/button";
import { StarRating } from "@/components/ui/star-rating";
import { VEHICLES, REVIEWS } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

const FAQS = [
  { q: "What documents do I need to rent a car?", a: "A valid driving license, IC/Passport, and a credit/debit card for the deposit. International licenses are accepted." },
  { q: "Can I rent a car without a credit card?", a: "Yes! We accept FPX, DuitNow, TNG eWallet, and debit cards as deposit methods for eligible vehicles." },
  { q: "Is there a minimum rental period?", a: "Our minimum rental period is 1 day (24 hours). Longer rentals enjoy better daily rates." },
  { q: "What happens if I return the car late?", a: "Late returns within 1 hour are free. Beyond that, a half-day rate applies. Contact us in advance." },
  { q: "Is fuel included in the rental price?", a: "Vehicles are provided with a full tank. Please return with a full tank, or a fuel surcharge will apply." },
  { q: "Can I add additional drivers?", a: "Yes, additional drivers can be added for RM30/day. All drivers must present their valid license at pickup." },
];

const FEATURES = [
  { icon: Shield, title: "Full Insurance Coverage", desc: "Optional zero-excess comprehensive insurance for total peace of mind.", color: "blue" },
  { icon: Clock, title: "24/7 Roadside Assistance", desc: "Round-the-clock support wherever you are in Malaysia.", color: "green" },
  { icon: MapPin, title: "Nationwide Locations", desc: "20+ pickup points across Malaysia including all major airports.", color: "orange" },
  { icon: Zap, title: "Instant Confirmation", desc: "Book in 3 minutes. Most vehicles are instantly confirmed.", color: "purple" },
  { icon: CheckCircle2, title: "Free Cancellation", desc: "Cancel up to 48 hours before pickup for a full refund.", color: "teal" },
  { icon: Headphones, title: "Dedicated Support", desc: "Real humans, not bots. WhatsApp, call, or email us anytime.", color: "red" },
];

const CATEGORIES = [
  { key: "economy", label: "Economy", emoji: "🚗", from: 85 },
  { key: "sedan", label: "Sedan", emoji: "🚙", from: 120 },
  { key: "suv", label: "SUV", emoji: "🚕", from: 160 },
  { key: "mpv", label: "MPV", emoji: "🚐", from: 220 },
  { key: "luxury", label: "Luxury", emoji: "🏎️", from: 480 },
  { key: "van", label: "Van / 4WD", emoji: "🚌", from: 280 },
];

const colorMap: Record<string, string> = {
  blue: "border border-blue-200 text-blue-600",
  green: "border border-green-200 text-green-600",
  orange: "border border-orange-200 text-orange-500",
  purple: "border border-purple-200 text-purple-600",
  teal: "border border-teal-200 text-teal-600",
  red: "border border-red-200 text-red-500",
};

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="border border-slate-100 rounded-2xl overflow-hidden bg-white">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left hover:bg-slate-50 transition-colors"
      >
        <span className="font-semibold text-slate-900 text-sm">{q}</span>
        <span className="flex-shrink-0 w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600">
          {open ? <Minus size={14} /> : <Plus size={14} />}
        </span>
      </button>
      {open && (
        <div className="px-6 pb-5">
          <p className="text-sm text-slate-600 leading-relaxed">{a}</p>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  const featuredVehicles = VEHICLES.slice(0, 4);

  return (
    <>
      {/* HERO */}
      <section className="relative min-h-[90vh] flex flex-col items-center justify-center pt-16 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900" />
        <div
          className="absolute inset-0 opacity-20"
          style={{ backgroundImage: "url('https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=1600&q=80')", backgroundSize: "cover", backgroundPosition: "center" }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-900/60 via-transparent to-slate-900/80" />

        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="text-center mb-10">
            <div className="inline-flex items-center gap-2 bg-blue-600/20 border border-blue-500/30 rounded-full px-4 py-1.5 text-blue-300 text-sm font-medium mb-6">
              <Star size={14} className="text-blue-400" />
              Malaysia's #1 Rated Car Rental Platform
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-white mb-6 leading-tight">
              Drive Your{" "}
              <span className="gradient-text">Perfect Journey</span>
              <br />Across Malaysia
            </h1>
            <p className="text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Premium vehicles, transparent pricing, and effortless booking. From city sedans to luxury SUVs — your adventure starts here.
            </p>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.2 }}>
            <SearchForm variant="hero" />
          </motion.div>

          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7, delay: 0.4 }} className="flex flex-wrap items-center justify-center gap-6 mt-10">
            {[
              { icon: "⭐", label: "4.9/5 Rating", sub: "5,000+ reviews" },
              { icon: "🚗", label: "200+ Vehicles", sub: "all categories" },
              { icon: "📍", label: "20+ Locations", sub: "incl. all airports" },
              { icon: "🔒", label: "Secure Booking", sub: "SSL encrypted" },
            ].map(({ icon, label, sub }) => (
              <div key={label} className="flex items-center gap-2.5 text-white">
                <span className="text-xl">{icon}</span>
                <div>
                  <p className="text-sm font-semibold">{label}</p>
                  <p className="text-xs text-white/60">{sub}</p>
                </div>
              </div>
            ))}
          </motion.div>
        </div>
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 animate-bounce">
          <ChevronDown size={24} className="text-white/50" />
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10">
            <h2 className="text-3xl font-bold text-slate-900">Browse by Category</h2>
            <p className="text-slate-500 mt-2">Find the perfect vehicle for every occasion</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {CATEGORIES.map(({ key, label, from }) => (
              <Link key={key} href={`/vehicles?category=${key}`}
                className="group flex flex-col items-center gap-2 p-5 rounded-2xl border border-slate-100 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 transition-all duration-200 hover:-translate-y-1">
                <span className="font-semibold text-slate-800 text-sm">{label}</span>
                <span className="text-xs text-blue-600 font-medium">From RM{from}/day</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* POPULAR VEHICLES */}
      <section className="py-16 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-10">
            <div>
              <h2 className="text-3xl font-bold text-slate-900">Popular Vehicles</h2>
              <p className="text-slate-500 mt-1">Most booked vehicles this month</p>
            </div>
            <Link href="/vehicles">
              <Button variant="outline" rightIcon={<ChevronRight size={16} />}>View All</Button>
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {featuredVehicles.map((v, i) => (
              <VehicleCard key={v.id} vehicle={v} index={i} />
            ))}
          </div>
        </div>
      </section>

      {/* WHY CHOOSE US */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-slate-900">Why Choose GM Car Rental?</h2>
            <p className="text-slate-500 mt-2 max-w-xl mx-auto">We're not just a car rental company — we're your trusted travel partner.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map(({ icon: Icon, title, desc, color }) => (
              <motion.div key={title} whileHover={{ y: -4 }} className="flex gap-4 p-6 rounded-2xl bg-slate-50 border border-slate-100">
                <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0", colorMap[color])}>
                  <Icon size={22} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 mb-1.5">{title}</h3>
                  <p className="text-sm text-slate-500 leading-relaxed">{desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* PROMO */}
      <section className="py-16 bg-gradient-to-r from-blue-600 to-blue-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-8">
            <div className="text-white">
              <div className="inline-flex items-center gap-2 bg-white/20 rounded-full px-3 py-1 text-sm font-medium mb-4">
                <Zap size={14} className="text-yellow-400" /> Limited Time Offer
              </div>
              <h2 className="text-3xl lg:text-4xl font-black mb-3">Book 7+ Days & Save 20%</h2>
              <p className="text-blue-100 text-lg max-w-lg">
                Use code <strong className="text-white bg-white/20 px-2 py-0.5 rounded">SAVE20</strong> at checkout.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link href="/vehicles"><Button variant="accent" size="xl">Book Now & Save</Button></Link>
              <Link href="/about"><Button size="xl" className="border-white/30 text-white hover:bg-white/10 bg-white/10" variant="outline">Learn More</Button></Link>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-slate-900">How It Works</h2>
            <p className="text-slate-500 mt-2">Get behind the wheel in just 3 simple steps</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
            {[
              { step: "01", emoji: "🔍", title: "Search & Compare", desc: "Enter your location and dates. Browse vehicles by price, features, and ratings." },
              { step: "02", emoji: "📋", title: "Book Instantly", desc: "Select your vehicle, choose add-ons, fill in your details, and complete payment securely." },
              { step: "03", emoji: "🚗", title: "Pick Up & Drive", desc: "Receive your confirmation email. Show up at the pickup point and drive away!" },
            ].map(({ step, emoji, title, desc }) => (
              <div key={step} className="relative text-center">
                <div className="w-16 h-16 border-2 border-blue-200 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-5">{emoji}</div>
                <div className="absolute top-0 right-0 sm:right-8 w-7 h-7 border-2 border-slate-900 bg-white rounded-full flex items-center justify-center text-slate-900 text-xs font-black">{step}</div>
                <h3 className="font-bold text-slate-900 text-lg mb-2">{title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* REVIEWS */}
      <section className="py-16 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-slate-900">What Our Customers Say</h2>
            <p className="text-slate-500 mt-2">Over 5,000 verified reviews and counting</p>
            <div className="flex items-center justify-center gap-3 mt-4">
              <StarRating rating={4.9} size={20} />
              <span className="text-2xl font-black text-slate-900">4.9</span>
              <span className="text-slate-500">from 5,000+ reviews</span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {REVIEWS.slice(0, 3).map((review, i) => (
              <motion.div key={review.id} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.1 }} className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl border border-slate-200 flex items-center justify-center flex-shrink-0">
                    <span className="text-slate-600 font-bold text-sm">{review.customerName.charAt(0)}</span>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">{review.customerName}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <StarRating rating={review.rating} size={12} />
                      {review.verified && <span className="text-xs text-green-600 font-medium flex items-center gap-1"><CheckCircle2 size={10} /> Verified</span>}
                    </div>
                  </div>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">"{review.comment}"</p>
                <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-50">
                  <span className="text-xs text-slate-400">{review.date}</span>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400"><ThumbsUp size={11} /> {review.helpful} helpful</div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-16 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10">
            <h2 className="text-3xl font-bold text-slate-900">Frequently Asked Questions</h2>
            <p className="text-slate-500 mt-2">Everything you need to know before renting</p>
          </div>
          <div className="flex flex-col gap-3">
            {FAQS.map(({ q, a }) => <FaqItem key={q} q={q} a={a} />)}
          </div>
          <div className="text-center mt-8">
            <p className="text-slate-500 mb-4">Still have questions?</p>
            <Link href="/contact">
              <Button variant="outline" leftIcon={<MessageSquare size={16} />}>Contact Our Support Team</Button>
            </Link>
          </div>
        </div>
      </section>

      {/* STATS */}
      <section className="py-16 bg-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 text-center">
            {[
              { icon: Users, value: "50,000+", label: "Happy Customers" },
              { icon: Award, value: "200+", label: "Premium Vehicles" },
              { icon: MapPin, value: "20+", label: "Pickup Locations" },
              { icon: Star, value: "4.9/5", label: "Average Rating" },
            ].map(({ icon: Icon, value, label }) => (
              <div key={label}>
                <Icon size={28} className="text-blue-400 mx-auto mb-3" />
                <p className="text-3xl font-black text-white mb-1">{value}</p>
                <p className="text-slate-400 text-sm">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
