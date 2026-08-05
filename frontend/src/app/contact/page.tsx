"use client";
import * as React from "react";
import { Phone, Mail, MapPin, Clock, MessageSquare, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Select } from "@/components/ui/input";

export default function ContactPage() {
  const [sent, setSent] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await new Promise((r) => setTimeout(r, 1500));
    setSent(true);
    setLoading(false);
  };

  return (
    <div className="pt-16 min-h-screen bg-slate-50">
      <div className="bg-gradient-to-r from-blue-600 to-blue-800 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-4xl font-black text-white mb-3">Contact Us</h1>
          <p className="text-blue-100 text-lg max-w-xl mx-auto">We're here to help. Reach out to our friendly team anytime.</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          <div>
            <h2 className="text-xl font-bold text-slate-900 mb-6">Get in Touch</h2>
            <div className="flex flex-col gap-6">
              {[
                { icon: Phone, label: "Phone", value: "+60 12-345 6789", sub: "Mon–Sun, 8am–10pm" },
                { icon: Mail, label: "Email", value: "hello@gmcarrental.com", sub: "Response within 2 hours" },
                { icon: MapPin, label: "Address", value: "Level 12, Menara Airmas, Jalan P. Ramlee, 50250 KL", sub: "" },
                { icon: MessageSquare, label: "WhatsApp", value: "+60 12-345 6789", sub: "Chat with us instantly" },
              ].map(({ icon: Icon, label, value, sub }) => (
                <div key={label} className="flex gap-4">
                  <div className="w-11 h-11 bg-blue-50 rounded-xl flex items-center justify-center flex-shrink-0">
                    <Icon size={18} className="text-blue-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 text-sm">{label}</p>
                    <p className="text-slate-800 font-medium">{value}</p>
                    {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2">
            {!sent ? (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8">
                <h2 className="text-xl font-bold text-slate-900 mb-6">Send Us a Message</h2>
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input label="Your Name" placeholder="Ahmad Razif" required />
                    <Input label="Email Address" type="email" placeholder="you@email.com" required />
                  </div>
                  <Input label="Phone Number" type="tel" placeholder="+60 12-345 6789" />
                  <Select label="Subject" options={[
                    { value: "booking", label: "Booking Enquiry" },
                    { value: "support", label: "Technical Support" },
                    { value: "complaint", label: "Complaint" },
                    { value: "feedback", label: "Feedback" },
                    { value: "other", label: "Other" },
                  ]} placeholder="Select a subject" required />
                  <Textarea label="Message" rows={5} placeholder="Tell us how we can help..." required />
                  <Button type="submit" variant="primary" size="lg" loading={loading} rightIcon={<Send size={16} />}>
                    Send Message
                  </Button>
                </form>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-12 text-center">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <MessageSquare size={28} className="text-green-600" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-2">Message Sent!</h3>
                <p className="text-slate-500">We've received your message and will get back to you within 2 hours.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
