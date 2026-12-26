"use client";

import * as React from "react";
import Link from "next/link";
import {
  LayoutDashboard, Car, Calendar, FileText, User, Bell, Key, LogOut, ChevronRight,
  Clock, CheckCircle2, Download,
} from "lucide-react";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { MOCK_BOOKINGS } from "@/lib/mock-data";
import { formatCurrency, formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

const NAV = [
  { id: "overview", label: "Dashboard", icon: LayoutDashboard },
  { id: "bookings", label: "My Bookings", icon: Calendar },
  { id: "invoices", label: "Invoices", icon: FileText },
  { id: "profile", label: "Profile", icon: User },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "password", label: "Password", icon: Key },
];

const STATUS_STYLES: Record<string, { variant: "success" | "warning" | "danger" | "info" | "default"; label: string }> = {
  pending: { variant: "warning", label: "Pending" },
  confirmed: { variant: "success", label: "Confirmed" },
  active: { variant: "info", label: "Active" },
  completed: { variant: "default", label: "Completed" },
  cancelled: { variant: "danger", label: "Cancelled" },
  rejected: { variant: "danger", label: "Rejected" },
};

export default function DashboardPage() {
  const [activeTab, setActiveTab] = React.useState("overview");

  return (
    <div className="min-h-screen bg-slate-50 pt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex gap-8">
          {/* Sidebar */}
          <aside className="hidden lg:flex flex-col w-60 flex-shrink-0">
            <div className="bg-white rounded-2xl border border-slate-100 p-4 mb-4">
              <div className="flex items-center gap-3 p-2 mb-4">
                <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center flex-shrink-0">
                  <span className="text-white font-black">AR</span>
                </div>
                <div>
                  <p className="font-bold text-slate-900 text-sm">Ahmad Razif</p>
                  <p className="text-xs text-slate-400">ahmad@email.com</p>
                </div>
              </div>
              <nav className="flex flex-col gap-1">
                {NAV.map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setActiveTab(id)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left",
                      activeTab === id ? "bg-blue-50 text-blue-600" : "text-slate-600 hover:bg-slate-50"
                    )}>
                    <Icon size={16} /> {label}
                  </button>
                ))}
              </nav>
            </div>
            <button className="flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-colors w-full text-left bg-white border border-slate-100">
              <LogOut size={16} /> Sign Out
            </button>
          </aside>

          {/* Content */}
          <div className="flex-1 min-w-0">
            {activeTab === "overview" && (
              <div>
                <h1 className="text-2xl font-black text-slate-900 mb-6">My Dashboard</h1>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
                  {[
                    { icon: Car, label: "Total Bookings", value: "12", color: "blue" },
                    { icon: CheckCircle2, label: "Completed", value: "9", color: "green" },
                    { icon: Clock, label: "Upcoming", value: "2", color: "orange" },
                  ].map(({ icon: Icon, label, value, color }) => (
                    <Card key={label} className="flex items-center gap-4">
                      <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center", {
                        "bg-blue-50 text-blue-600": color === "blue",
                        "bg-green-50 text-green-600": color === "green",
                        "bg-orange-50 text-orange-600": color === "orange",
                      })}>
                        <Icon size={22} />
                      </div>
                      <div>
                        <p className="text-2xl font-black text-slate-900">{value}</p>
                        <p className="text-sm text-slate-500">{label}</p>
                      </div>
                    </Card>
                  ))}
                </div>

                <h2 className="text-lg font-bold text-slate-900 mb-4">Recent Bookings</h2>
                <div className="flex flex-col gap-4">
                  {MOCK_BOOKINGS.map((booking) => {
                    const statusInfo = STATUS_STYLES[booking.status];
                    return (
                      <Card key={booking.id} className="flex flex-col sm:flex-row sm:items-center gap-4">
                        <div className="w-full sm:w-24 h-20 rounded-xl overflow-hidden shrink-0"><VehiclePhoto vehicle={booking.vehicle} /></div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div>
                              <p className="font-bold text-slate-900">{booking.vehicle.brand} {booking.vehicle.model}</p>
                              <p className="text-sm text-slate-500 mt-0.5">Ref: {booking.bookingRef}</p>
                            </div>
                            <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                          </div>
                          <div className="flex flex-wrap gap-4 mt-2 text-sm text-slate-500">
                            <span className="flex items-center gap-1"><Calendar size={13} /> {formatDate(booking.pickupDate)}</span>
                            <span className="flex items-center gap-1"><Clock size={13} /> {booking.days} days</span>
                            <span className="font-semibold text-slate-800">{formatCurrency(booking.total)}</span>
                          </div>
                        </div>
                        <div className="flex gap-2 sm:flex-col">
                          <Button variant="outline" size="sm" leftIcon={<Download size={14} />}>Invoice</Button>
                          <Link href={`/vehicles/${booking.vehicle.id}`}>
                            <Button variant="ghost" size="sm" rightIcon={<ChevronRight size={14} />}>View</Button>
                          </Link>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === "bookings" && (
              <div>
                <h1 className="text-2xl font-black text-slate-900 mb-6">My Bookings</h1>
                <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
                  {["All", "Upcoming", "Active", "Completed", "Cancelled"].map((tab) => (
                    <button key={tab} className="flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium bg-white border border-slate-200 text-slate-600 hover:border-blue-300 transition-colors">
                      {tab}
                    </button>
                  ))}
                </div>
                <div className="text-center py-12 bg-white rounded-2xl border border-slate-100">
                  <Car size={40} className="text-slate-300 mx-auto mb-3" />
                  <p className="font-semibold text-slate-600">No bookings in this category</p>
                  <Link href="/vehicles" className="mt-4 inline-block">
                    <Button variant="primary">Browse Vehicles</Button>
                  </Link>
                </div>
              </div>
            )}

            {activeTab === "profile" && (
              <div>
                <h1 className="text-2xl font-black text-slate-900 mb-6">My Profile</h1>
                <Card className="mb-6">
                  <div className="flex items-center gap-4 mb-6">
                    <div className="w-20 h-20 bg-blue-600 rounded-2xl flex items-center justify-center flex-shrink-0">
                      <span className="text-white font-black text-2xl">AR</span>
                    </div>
                    <div>
                      <p className="font-bold text-slate-900 text-xl">Ahmad Razif</p>
                      <p className="text-slate-500">Member since January 2024</p>
                    </div>
                    <Button variant="outline" size="sm" className="ml-auto">Change Photo</Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      { label: "Full Name", value: "Ahmad Razif bin Abdullah" },
                      { label: "Email", value: "ahmad@email.com" },
                      { label: "Phone", value: "+60 12-345 6789" },
                      { label: "IC Number", value: "90XXXX-12-XXXX" },
                    ].map(({ label, value }) => (
                      <div key={label}>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{label}</p>
                        <p className="text-slate-800 font-medium">{value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-6 flex justify-end">
                    <Button variant="primary">Save Changes</Button>
                  </div>
                </Card>
              </div>
            )}

            {activeTab === "password" && (
              <div>
                <h1 className="text-2xl font-black text-slate-900 mb-6">Change Password</h1>
                <Card className="max-w-md">
                  <div className="flex flex-col gap-4">
                    {["Current Password", "New Password", "Confirm New Password"].map((label) => (
                      <div key={label}>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">{label}</label>
                        <input type="password" className="w-full h-11 rounded-xl border border-slate-200 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      </div>
                    ))}
                    <Button variant="primary">Update Password</Button>
                  </div>
                </Card>
              </div>
            )}

            {(activeTab === "invoices" || activeTab === "notifications") && (
              <div>
                <h1 className="text-2xl font-black text-slate-900 mb-6">
                  {activeTab === "invoices" ? "Invoices" : "Notifications"}
                </h1>
                <div className="text-center py-16 bg-white rounded-2xl border border-slate-100">
                  {activeTab === "invoices" ? <FileText size={40} className="text-slate-300 mx-auto mb-3" /> : <Bell size={40} className="text-slate-300 mx-auto mb-3" />}
                  <p className="text-slate-500">No {activeTab} yet</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
