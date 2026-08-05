"use client";

import * as React from "react";
import Link from "next/link";
import {
  TrendingUp, Car, Calendar, Users, DollarSign, CheckCircle2,
  XCircle, Clock, AlertCircle, ArrowRight, Eye,
} from "lucide-react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Card, StatCard } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DASHBOARD_STATS, MOCK_BOOKINGS, REVENUE_DATA, BOOKING_TREND_DATA, VEHICLES } from "@/lib/mock-data";
import { formatCurrency, formatDate } from "@/lib/utils";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Area, AreaChart } from "recharts";

export default function AdminDashboardPage() {
  return (
    <AdminLayout>
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-black text-white">Dashboard</h1>
            <p className="text-slate-400 mt-1">Welcome back, Super Admin. Here's what's happening today.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5">
              {new Date().toLocaleDateString("en-MY", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </span>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { title: "Today's Revenue", value: formatCurrency(DASHBOARD_STATS.todayRevenue), icon: <DollarSign size={22} />, trend: "up" as const, trendValue: "12%", color: "green" as const },
            { title: "Active Bookings", value: DASHBOARD_STATS.activeBookings, icon: <Car size={22} />, trend: "up" as const, trendValue: "5%", color: "blue" as const },
            { title: "Pending Review", value: DASHBOARD_STATS.pendingBookings, icon: <Clock size={22} />, color: "orange" as const },
            { title: "Total Customers", value: DASHBOARD_STATS.totalCustomers.toLocaleString(), icon: <Users size={22} />, trend: "up" as const, trendValue: "8%", color: "purple" as const },
          ].map((stat) => (
            <div key={stat.title} className="bg-slate-900 rounded-2xl border border-slate-800 p-5">
              <div className="flex items-start justify-between mb-4">
                <div className={`p-2.5 rounded-xl ${stat.color === "green" ? "bg-green-500/10 text-green-400" : stat.color === "blue" ? "bg-blue-500/10 text-blue-400" : stat.color === "orange" ? "bg-orange-500/10 text-orange-400" : "bg-purple-500/10 text-purple-400"}`}>
                  {stat.icon}
                </div>
                {stat.trend && (
                  <span className="text-xs font-semibold text-green-400 bg-green-500/10 px-2 py-0.5 rounded-full">
                    ↑ {stat.trendValue}
                  </span>
                )}
              </div>
              <p className="text-2xl font-black text-white">{stat.value}</p>
              <p className="text-sm text-slate-400 mt-1">{stat.title}</p>
            </div>
          ))}
        </div>

        {/* More stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: "Monthly Revenue", value: formatCurrency(DASHBOARD_STATS.monthlyRevenue), icon: <TrendingUp size={16} />, color: "text-green-400" },
            { label: "Completed", value: DASHBOARD_STATS.completedBookings, icon: <CheckCircle2 size={16} />, color: "text-blue-400" },
            { label: "Cancelled", value: DASHBOARD_STATS.cancelledBookings, icon: <XCircle size={16} />, color: "text-red-400" },
            { label: "Total Fleet", value: DASHBOARD_STATS.totalVehicles, icon: <Car size={16} />, color: "text-slate-400" },
          ].map(({ label, value, icon, color }) => (
            <div key={label} className="bg-slate-900 rounded-xl border border-slate-800 p-4">
              <div className={`flex items-center gap-1.5 mb-2 ${color}`}>{icon}<span className="text-xs font-medium">{label}</span></div>
              <p className="text-xl font-black text-white">{value}</p>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6">
            <h3 className="font-bold text-white mb-6">Revenue (6 months)</h3>
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={REVENUE_DATA}>
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="month" stroke="#475569" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis stroke="#475569" tick={{ fontSize: 12, fill: "#475569" }} tickFormatter={(v) => `RM${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={(v: any) => [formatCurrency(Number(v)), "Revenue"]} contentStyle={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: 12, color: "#f1f5f9" }} />
                <Area type="monotone" dataKey="revenue" stroke="#2563EB" fill="url(#revenueGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6">
            <h3 className="font-bold text-white mb-6">Booking Trend (6 months)</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={BOOKING_TREND_DATA}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="month" stroke="#475569" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis stroke="#475569" tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip formatter={(v: any) => [v, "Bookings"]} contentStyle={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: 12, color: "#f1f5f9" }} />
                <Bar dataKey="bookings" fill="#F97316" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent bookings + fleet */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-bold text-white">Recent Bookings</h3>
              <Link href="/admin/bookings"><Button variant="ghost" size="sm" className="text-slate-400 hover:text-white">View All <ArrowRight size={14} /></Button></Link>
            </div>
            <div className="flex flex-col gap-3">
              {MOCK_BOOKINGS.concat(MOCK_BOOKINGS).slice(0, 4).map((b, i) => (
                <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/50 hover:bg-slate-800 transition-colors">
                  <img src={b.vehicle.images[0]} alt="" className="w-12 h-8 rounded-lg object-cover flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{b.vehicle.brand} {b.vehicle.model}</p>
                    <p className="text-xs text-slate-400 truncate">{b.driver.fullName} · {b.bookingRef}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-white">{formatCurrency(b.total)}</p>
                    <Badge variant="success" size="sm">{b.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-bold text-white">Fleet Overview</h3>
              <Link href="/admin/vehicles"><Button variant="ghost" size="sm" className="text-slate-400 hover:text-white">Manage <ArrowRight size={14} /></Button></Link>
            </div>
            <div className="flex flex-col gap-3">
              {VEHICLES.slice(0, 4).map((v) => (
                <div key={v.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/50 hover:bg-slate-800 transition-colors">
                  <img src={v.images[0]} alt="" className="w-12 h-8 rounded-lg object-cover flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{v.brand} {v.model}</p>
                    <p className="text-xs text-slate-400">{v.category} · {v.year}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-white">{formatCurrency(v.dailyPrice)}<span className="text-xs text-slate-400 font-normal">/day</span></p>
                    <Badge variant={v.status === "available" ? "success" : "warning"} size="sm">{v.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
