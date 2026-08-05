"use client";
import * as React from "react";
import { Search, Eye, CheckCircle, XCircle, Filter } from "lucide-react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { MOCK_BOOKINGS, VEHICLES } from "@/lib/mock-data";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { Booking } from "@/types";

// Expand mock data for display
const ALL_BOOKINGS: Booking[] = [
  ...MOCK_BOOKINGS,
  { ...MOCK_BOOKINGS[0], id: "b2", bookingRef: "GM-XYZ5678", status: "pending", paymentStatus: "pending", vehicle: VEHICLES[1] },
  { ...MOCK_BOOKINGS[0], id: "b3", bookingRef: "GM-DEF9012", status: "completed", paymentStatus: "paid", vehicle: VEHICLES[2] },
  { ...MOCK_BOOKINGS[0], id: "b4", bookingRef: "GM-GHI3456", status: "cancelled", paymentStatus: "refunded", vehicle: VEHICLES[3] },
];

const STATUS_BADGE: Record<string, "success" | "warning" | "danger" | "info" | "default"> = {
  pending: "warning", confirmed: "success", active: "info", completed: "default", cancelled: "danger", rejected: "danger",
};

export default function AdminBookingsPage() {
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [selected, setSelected] = React.useState<Booking | null>(null);

  const filtered = ALL_BOOKINGS.filter((b) =>
    (statusFilter === "all" || b.status === statusFilter) &&
    (`${b.bookingRef} ${b.driver.fullName} ${b.vehicle.brand}`.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <AdminLayout>
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-black text-white">Bookings</h1>
            <p className="text-slate-400 mt-1">{ALL_BOOKINGS.length} total bookings</p>
          </div>
        </div>

        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-4 mb-6 flex flex-wrap gap-4 items-center">
          <div className="relative flex-1 min-w-48">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by ref, name, vehicle..."
              className="w-full pl-9 pr-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div className="flex gap-2 flex-wrap">
            {["all", "pending", "confirmed", "active", "completed", "cancelled"].map((s) => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors capitalize ${statusFilter === s ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:text-white border border-slate-700"}`}>
                {s === "all" ? "All" : s}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-800">
                  {["Booking Ref", "Customer", "Vehicle", "Dates", "Total", "Status", "Payment", "Actions"].map((h) => (
                    <th key={h} className="px-5 py-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b.id} className="border-b border-slate-800 hover:bg-slate-800/50 transition-colors">
                    <td className="px-5 py-4 text-sm font-mono font-bold text-blue-400">{b.bookingRef}</td>
                    <td className="px-5 py-4">
                      <p className="text-sm font-semibold text-white">{b.driver.fullName}</p>
                      <p className="text-xs text-slate-400">{b.driver.email}</p>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <img src={b.vehicle.images[0]} alt="" className="w-12 h-8 rounded-lg object-cover" />
                        <div>
                          <p className="text-sm text-white font-medium">{b.vehicle.brand} {b.vehicle.model}</p>
                          <p className="text-xs text-slate-400">{b.days} days</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-300">
                      <p>{formatDate(b.pickupDate)}</p>
                      <p className="text-slate-500">→ {formatDate(b.returnDate)}</p>
                    </td>
                    <td className="px-5 py-4 text-sm font-bold text-white">{formatCurrency(b.total)}</td>
                    <td className="px-5 py-4"><Badge variant={STATUS_BADGE[b.status]} size="sm">{b.status}</Badge></td>
                    <td className="px-5 py-4"><Badge variant={b.paymentStatus === "paid" ? "success" : b.paymentStatus === "refunded" ? "info" : "warning"} size="sm">{b.paymentStatus}</Badge></td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setSelected(b)} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"><Eye size={15} /></button>
                        {b.status === "pending" && (
                          <>
                            <button className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-green-400 transition-colors"><CheckCircle size={15} /></button>
                            <button className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-red-400 transition-colors"><XCircle size={15} /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Booking detail modal */}
      {selected && (
        <Modal open={!!selected} onClose={() => setSelected(null)} title={`Booking ${selected.bookingRef}`} size="lg">
          <div className="flex flex-col gap-5">
            <div className="flex gap-4">
              <img src={selected.vehicle.images[0]} alt="" className="w-28 h-20 rounded-xl object-cover" />
              <div>
                <p className="font-bold text-slate-900 text-lg">{selected.vehicle.brand} {selected.vehicle.model} {selected.vehicle.year}</p>
                <p className="text-slate-500 text-sm mt-1">{selected.vehicle.category} · {selected.vehicle.transmission}</p>
                <div className="flex gap-2 mt-2">
                  <Badge variant={STATUS_BADGE[selected.status]}>{selected.status}</Badge>
                  <Badge variant={selected.paymentStatus === "paid" ? "success" : "warning"}>{selected.paymentStatus}</Badge>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              {[
                { label: "Customer", value: selected.driver.fullName },
                { label: "Email", value: selected.driver.email },
                { label: "Phone", value: selected.driver.phone },
                { label: "License", value: selected.driver.licenseNumber },
                { label: "Pickup", value: `${formatDate(selected.pickupDate)} ${selected.pickupTime}` },
                { label: "Return", value: `${formatDate(selected.returnDate)} ${selected.returnTime}` },
                { label: "Duration", value: `${selected.days} days` },
                { label: "Total", value: formatCurrency(selected.total) },
              ].map(({ label, value }) => (
                <div key={label}><p className="text-slate-500 text-xs mb-0.5">{label}</p><p className="font-semibold text-slate-800">{value}</p></div>
              ))}
            </div>
            {selected.status === "pending" && (
              <div className="flex gap-3 pt-4 border-t">
                <Button variant="primary" leftIcon={<CheckCircle size={16} />} fullWidth>Approve Booking</Button>
                <Button variant="danger" leftIcon={<XCircle size={16} />} fullWidth>Reject Booking</Button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </AdminLayout>
  );
}
