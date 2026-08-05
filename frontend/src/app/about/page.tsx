import { Car, Award, Users, MapPin, Shield } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "About Us" };

export default function AboutPage() {
  return (
    <div className="pt-16 min-h-screen">
      <div className="bg-gradient-to-r from-blue-600 to-blue-800 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-5xl font-black text-white mb-4">About GM Car Rental</h1>
          <p className="text-blue-100 text-xl max-w-2xl mx-auto">Malaysia's most trusted car rental platform since 2015. Built on trust, driven by excellence.</p>
        </div>
      </div>

      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="text-3xl font-bold text-slate-900 mb-4">Our Story</h2>
              <div className="space-y-4 text-slate-600 leading-relaxed">
                <p>Founded in 2015, GM Car Rental started with a simple mission: make car rental in Malaysia easy, affordable, and reliable for everyone.</p>
                <p>What began as a small fleet of 10 vehicles in Kuala Lumpur has grown into Malaysia's leading car rental platform, with over 200 premium vehicles across 20+ locations nationwide.</p>
                <p>Today, we serve over 50,000 satisfied customers annually — from business travelers to family vacationers, students to retirees — providing the perfect vehicle for every journey.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {[
                { icon: Users, value: "50,000+", label: "Happy Customers" },
                { icon: Car, value: "200+", label: "Premium Vehicles" },
                { icon: MapPin, value: "20+", label: "Locations" },
                { icon: Award, value: "#1", label: "Rated in Malaysia" },
              ].map(({ icon: Icon, value, label }) => (
                <div key={label} className="bg-blue-50 rounded-2xl p-6 text-center">
                  <Icon size={28} className="text-blue-600 mx-auto mb-2" />
                  <p className="text-2xl font-black text-slate-900">{value}</p>
                  <p className="text-sm text-slate-500 mt-1">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-bold text-slate-900 mb-3">Our Values</h2>
          <p className="text-slate-500 mb-10 max-w-xl mx-auto">The principles that guide everything we do</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {[
              { icon: Shield, title: "Trust & Transparency", desc: "No hidden fees. No surprises. What you see is what you pay." },
              { icon: Award, title: "Quality First", desc: "Every vehicle is meticulously maintained and inspected before every rental." },
              { icon: Users, title: "Customer Obsession", desc: "Your satisfaction is our only metric of success. We go above and beyond." },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="bg-white rounded-2xl border border-slate-100 p-8">
                <div className="w-14 h-14 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Icon size={26} className="text-blue-600" />
                </div>
                <h3 className="font-bold text-slate-900 text-lg mb-2">{title}</h3>
                <p className="text-slate-500 text-sm leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 bg-blue-600">
        <div className="max-w-3xl mx-auto px-4 text-center">
          <h2 className="text-3xl font-black text-white mb-4">Ready to Hit the Road?</h2>
          <p className="text-blue-100 text-lg mb-8">Browse our fleet of premium vehicles and book your perfect ride today.</p>
          <Link href="/vehicles"><Button variant="accent" size="xl">Browse Vehicles</Button></Link>
        </div>
      </section>
    </div>
  );
}
