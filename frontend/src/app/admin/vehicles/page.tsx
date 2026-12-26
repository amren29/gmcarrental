"use client";
import * as React from "react";
import { Plus, Search, Edit2, Trash2, Eye, Upload } from "lucide-react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input, Select, Textarea } from "@/components/ui/input";
import { VEHICLES } from "@/lib/mock-data";
import { formatCurrency } from "@/lib/utils";

export default function AdminVehiclesPage() {
  const [search, setSearch] = React.useState("");
  const [addOpen, setAddOpen] = React.useState(false);
  const [deleteId, setDeleteId] = React.useState<string | null>(null);

  const filtered = VEHICLES.filter((v) =>
    `${v.brand} ${v.model} ${v.category}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AdminLayout>
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-black text-white">Vehicles</h1>
            <p className="text-slate-400 mt-1">Manage your fleet of {VEHICLES.length} vehicles</p>
          </div>
          <Button variant="primary" leftIcon={<Plus size={16} />} onClick={() => setAddOpen(true)}>Add Vehicle</Button>
        </div>

        {/* Search */}
        <div className="bg-slate-900 rounded-2xl border border-slate-800 p-4 mb-6">
          <div className="relative max-w-sm">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search vehicles..."
              className="w-full pl-9 pr-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
        </div>

        {/* Table */}
        <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-800">
                  {["Vehicle", "Category", "Transmission", "Daily Price", "Status", "Rating", "Actions"].map((h) => (
                    <th key={h} className="px-5 py-4 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((v) => (
                  <tr key={v.id} className="border-b border-slate-800 hover:bg-slate-800/50 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-9 rounded-lg overflow-hidden shrink-0 bg-white"><VehiclePhoto vehicle={v} /></div>
                        <div>
                          <p className="font-semibold text-white text-sm">{v.brand} {v.model}</p>
                          <p className="text-xs text-slate-400">{v.year} · {v.supplier}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <Badge variant="info">{v.category}</Badge>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-300 capitalize">{v.transmission}</td>
                    <td className="px-5 py-4 text-sm font-bold text-white">{formatCurrency(v.dailyPrice)}</td>
                    <td className="px-5 py-4">
                      <Badge variant={v.status === "available" ? "success" : "warning"}>{v.status}</Badge>
                    </td>
                    <td className="px-5 py-4 text-sm text-yellow-400 font-semibold">⭐ {v.rating}</td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <button className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"><Eye size={15} /></button>
                        <button className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-blue-400 transition-colors"><Edit2 size={15} /></button>
                        <button onClick={() => setDeleteId(v.id)} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-red-400 transition-colors"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add vehicle modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add New Vehicle" size="lg">
        <div className="grid grid-cols-2 gap-4">
          <Input label="Brand" placeholder="e.g. Toyota" required />
          <Input label="Model" placeholder="e.g. Vios" required />
          <Input label="Year" type="number" placeholder="2023" required />
          <Select label="Category" options={[
            { value: "mini", label: "Mini" }, { value: "economy", label: "Economy" },
            { value: "sedan", label: "Sedan" }, { value: "suv", label: "SUV" },
            { value: "mpv", label: "MPV" }, { value: "luxury", label: "Luxury" }, { value: "van", label: "Van" },
          ]} required />
          <Select label="Transmission" options={[{ value: "automatic", label: "Automatic" }, { value: "manual", label: "Manual" }]} required />
          <Select label="Fuel Type" options={[
            { value: "petrol", label: "Petrol" }, { value: "diesel", label: "Diesel" },
            { value: "hybrid", label: "Hybrid" }, { value: "electric", label: "Electric" },
          ]} required />
          <Input label="Seats" type="number" placeholder="5" required />
          <Input label="Doors" type="number" placeholder="4" required />
          <Input label="Luggage Capacity" type="number" placeholder="2" required />
          <Input label="Daily Price (RM)" type="number" placeholder="120" required />
          <Input label="Weekly Price (RM)" type="number" placeholder="700" required />
          <Input label="Monthly Price (RM)" type="number" placeholder="2400" required />
          <Input label="Deposit (RM)" type="number" placeholder="300" required />
          <div className="col-span-2">
            <Textarea label="Description" rows={3} placeholder="Vehicle description..." required />
          </div>
          <div className="col-span-2 border-2 border-dashed border-slate-200 rounded-xl p-6 flex flex-col items-center gap-2 cursor-pointer hover:border-blue-400 transition-colors">
            <Upload size={24} className="text-slate-400" />
            <p className="text-sm font-medium text-slate-700">Upload Vehicle Images</p>
            <p className="text-xs text-slate-400">JPG, PNG · Max 10MB each · Up to 10 images</p>
          </div>
        </div>
        <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-slate-100">
          <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
          <Button variant="primary" leftIcon={<Plus size={16} />}>Add Vehicle</Button>
        </div>
      </Modal>

      {/* Delete confirm */}
      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Delete Vehicle" size="sm">
        <p className="text-slate-600 mb-6">Are you sure you want to delete this vehicle? This action cannot be undone.</p>
        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => setDeleteId(null)}>Delete Vehicle</Button>
        </div>
      </Modal>
    </AdminLayout>
  );
}
