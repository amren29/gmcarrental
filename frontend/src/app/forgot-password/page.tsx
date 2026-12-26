"use client";

import * as React from "react";
import Link from "next/link";
import { Car, Mail, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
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
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <Link href="/" className="flex items-center gap-2.5 mb-10">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
            <Car size={22} className="text-white" />
          </div>
          <span className="font-bold text-slate-900">GM Car Rental</span>
        </Link>

        {!sent ? (
          <>
            <h1 className="text-2xl font-black text-slate-900 mb-1">Reset Password</h1>
            <p className="text-slate-500 mb-8">Enter your email and we’ll send a reset link.</p>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <Input label="Email Address" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@email.com" leftIcon={<Mail size={15} />} required />
              <Button type="submit" variant="primary" size="lg" fullWidth loading={loading}>Send Reset Link</Button>
            </form>
          </>
        ) : (
          <div className="text-center">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Mail size={28} className="text-green-600" />
            </div>
            <h1 className="text-xl font-black text-slate-900 mb-2">Check Your Email</h1>
            <p className="text-slate-500 mb-6">We’ve sent a password reset link to <strong>{email}</strong></p>
          </div>
        )}

        <Link href="/login" className="flex items-center justify-center gap-2 text-sm text-slate-500 hover:text-slate-800 transition-colors mt-6">
          <ArrowLeft size={14} /> Back to Sign In
        </Link>
      </div>
    </div>
  );
}
