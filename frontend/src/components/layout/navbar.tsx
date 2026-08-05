"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Car, Menu, X, ChevronDown, User, Bell, LogOut, LayoutDashboard, Phone, HelpCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const NAV_LINKS = [
  { label: "Vehicles", href: "/vehicles" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "FAQ", href: "/faq" },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  const [userMenuOpen, setUserMenuOpen] = React.useState(false);

  // Mock auth state — replace with real auth
  const isLoggedIn = false;
  const user = { name: "Ahmad Razif", email: "ahmad@email.com" };

  React.useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const isHero = pathname === "/";

  return (
    <>
      <header
        className={cn(
          "fixed top-0 left-0 right-0 z-40 transition-all duration-300",
          scrolled || !isHero
            ? "bg-white border-b border-slate-200 shadow-sm"
            : "bg-transparent"
        )}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link href="/" className="flex items-center group">
              <div className="flex flex-col leading-none">
                <span
                  className={cn(
                    "font-black text-lg tracking-tight transition-colors",
                    scrolled || !isHero ? "text-slate-900" : "text-white"
                  )}
                >
                  GM<span className={cn("transition-colors", scrolled || !isHero ? "text-blue-600" : "text-blue-300")}> Car Rental</span>
                </span>
              </div>
            </Link>

            {/* Desktop nav */}
            <nav className="hidden md:flex items-center gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    "px-3.5 py-2 rounded-lg text-sm font-medium transition-colors",
                    pathname === link.href
                      ? "bg-blue-50 text-blue-600"
                      : scrolled || !isHero
                      ? "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                      : "text-white/90 hover:text-white hover:bg-white/10"
                  )}
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            {/* Right side */}
            <div className="flex items-center gap-2">
              {isLoggedIn ? (
                <>
                  <button className="relative p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition-colors">
                    <Bell size={18} />
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full" />
                  </button>
                  <div className="relative">
                    <button
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                      className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl hover:bg-slate-100 transition-colors"
                    >
                      <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center">
                        <span className="text-white text-xs font-bold">AR</span>
                      </div>
                      <span className="text-sm font-medium text-slate-700 hidden sm:block">
                        {user.name.split(" ")[0]}
                      </span>
                      <ChevronDown size={14} className="text-slate-400" />
                    </button>
                    {userMenuOpen && (
                      <div className="absolute right-0 top-full mt-2 w-52 bg-white rounded-2xl shadow-xl border border-slate-100 py-1.5 z-50">
                        <div className="px-4 py-3 border-b border-slate-100">
                          <p className="font-medium text-sm text-slate-900">{user.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{user.email}</p>
                        </div>
                        <Link href="/dashboard" className="flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors">
                          <LayoutDashboard size={15} /> My Dashboard
                        </Link>
                        <button className="flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors w-full text-left">
                          <LogOut size={15} /> Logout
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <Link href="/login">
                    <Button
                      variant={scrolled || !isHero ? "outline" : "ghost"}
                      size="sm"
                      className={!scrolled && isHero ? "text-white border-white/30 hover:bg-white/10" : ""}
                    >
                      Sign In
                    </Button>
                  </Link>
                  <Link href="/register">
                    <Button variant="primary" size="sm">
                      Sign Up
                    </Button>
                  </Link>
                </>
              )}

              {/* Mobile menu toggle */}
              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                className={cn(
                  "md:hidden p-2 rounded-xl transition-colors",
                  scrolled || !isHero
                    ? "hover:bg-slate-100 text-slate-600"
                    : "hover:bg-white/10 text-white"
                )}
              >
                {mobileOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="fixed inset-x-0 top-16 z-30 bg-white border-b border-slate-200 shadow-lg md:hidden">
          <nav className="flex flex-col p-4 gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex items-center px-4 py-3 rounded-xl text-sm font-medium transition-colors",
                  pathname === link.href
                    ? "bg-blue-50 text-blue-600"
                    : "text-slate-700 hover:bg-slate-50"
                )}
              >
                {link.label}
              </Link>
            ))}
            <div className="pt-2 border-t border-slate-100 mt-2 flex flex-col gap-2">
              <Link href="/login">
                <Button variant="outline" size="md" fullWidth>Sign In</Button>
              </Link>
              <Link href="/register">
                <Button variant="primary" size="md" fullWidth>Create Account</Button>
              </Link>
            </div>
          </nav>
        </div>
      )}

      {/* Click outside to close user menu */}
      {userMenuOpen && (
        <div className="fixed inset-0 z-30" onClick={() => setUserMenuOpen(false)} />
      )}
    </>
  );
}
