"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Car, LayoutDashboard, Calendar, Users, MapPin, DollarSign, CreditCard,
  Star, BarChart3, Settings, Menu, X, ChevronRight, Bell, LogOut, Sun, Moon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_GROUPS = [
  {
    label: "Main",
    items: [
      { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/bookings", label: "Bookings", icon: Calendar, badge: "8" },
      { href: "/admin/vehicles", label: "Vehicles", icon: Car },
      { href: "/admin/customers", label: "Customers", icon: Users },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/admin/locations", label: "Locations", icon: MapPin },
      { href: "/admin/pricing", label: "Pricing", icon: DollarSign },
      { href: "/admin/payments", label: "Payments", icon: CreditCard },
      { href: "/admin/reviews", label: "Reviews", icon: Star },
    ],
  },
  {
    label: "Analytics",
    items: [
      { href: "/admin/reports", label: "Reports", icon: BarChart3 },
      { href: "/admin/settings", label: "Settings", icon: Settings },
    ],
  },
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  // Lazy init: read localStorage immediately on client so there's no flash
  const [dark, setDark] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("admin-theme") !== "light";
  });

  const toggleTheme = () => {
    setDark(d => {
      const next = !d;
      localStorage.setItem("admin-theme", next ? "dark" : "light");
      return next;
    });
  };

  return (
    <div suppressHydrationWarning className={`admin-wrap flex h-screen overflow-hidden${dark ? "" : " admin-light"}`}>
      {/* Sidebar */}
      <aside className={cn(
        "flex flex-col w-64 bg-slate-900 border-r border-slate-800 flex-shrink-0 transition-transform duration-300",
        "fixed inset-y-0 left-0 z-50 lg:static lg:translate-x-0",
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        {/* Logo */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <Link href="/admin/dashboard" className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center">
              <Car size={18} className="text-white" />
            </div>
            <div>
              <p className="font-bold text-white text-sm">GM Admin</p>
              <p className="text-xs text-slate-400">Management Panel</p>
            </div>
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X size={20} />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4 px-3">
          {NAV_GROUPS.map(({ label, items }) => (
            <div key={label} className="mb-6">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 mb-2">{label}</p>
              {items.map(({ href, label: itemLabel, icon: Icon, badge }) => {
                const active = pathname === href;
                return (
                  <Link key={href} href={href}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium mb-1 transition-colors",
                      active ? "bg-blue-600 !text-white !font-semibold" : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white"
                    )}>
                    <Icon size={16} />
                    <span className="flex-1">{itemLabel}</span>
                    {badge && (
                      <span className={cn("text-xs font-bold px-1.5 py-0.5 rounded-full", active ? "bg-blue-500 text-white" : "bg-red-500 text-white")}>
                        {badge}
                      </span>
                    )}
                    {!badge && <ChevronRight size={14} className="opacity-30" />}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom */}
        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-slate-800 cursor-pointer transition-colors">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0">
              <span className="text-white font-black text-xs">SA</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-sm font-semibold truncate">Super Admin</p>
              <p className="text-slate-400 text-xs truncate">admin@gmcarrental.com</p>
            </div>
            <Link href="/" className="text-slate-500 hover:text-red-400 transition-colors">
              <LogOut size={16} />
            </Link>
          </div>
        </div>
      </aside>

      {/* Overlay */}
      {sidebarOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Topbar */}
        <header className="flex items-center justify-between px-6 py-4 bg-slate-900 border-b border-slate-800 flex-shrink-0">
          <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-slate-400 hover:text-white">
            <Menu size={20} />
          </button>
          <div className="flex-1 lg:flex-none" />
          <div className="flex items-center gap-3">
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
              title={dark ? "Switch to Light" : "Switch to Dark"}
            >
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button className="relative p-2 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
              <Bell size={18} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full" />
            </button>
            <Link href="/" className="text-xs text-slate-400 hover:text-white transition-colors border border-slate-700 rounded-lg px-3 py-1.5">
              View Site
            </Link>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto bg-slate-950 p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
