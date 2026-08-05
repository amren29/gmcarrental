"use client";
import * as React from "react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { MapPin, Plus, Pencil, Trash2, Clock, Phone, Building2, Plane, Train, Hotel } from "lucide-react";
import { cn } from "@/lib/utils";

const LOCS = [
  { id:"l1",name:"Kuala Lumpur International Airport (KLIA)",type:"airport",city:"Sepang",address:"64000 KLIA, Sepang, Selangor",hours:"24 hours",phone:"+60 3-8776 2000",active:true,vehicles:12 },
  { id:"l2",name:"KL Sentral",type:"station",city:"Kuala Lumpur",address:"Jalan Stesen Sentral, KL",hours:"7:00 AM – 10:00 PM",phone:"+60 3-2274 5000",active:true,vehicles:8 },
  { id:"l3",name:"Pavilion Kuala Lumpur",type:"city",city:"Kuala Lumpur",address:"168, Jalan Bukit Bintang, KL",hours:"9:00 AM – 9:00 PM",phone:"+60 3-2118 8833",active:true,vehicles:6 },
  { id:"l4",name:"Penang International Airport",type:"airport",city:"Penang",address:"Bayan Lepas, 11900 Penang",hours:"24 hours",phone:"+60 4-250 5555",active:true,vehicles:7 },
  { id:"l5",name:"Johor Bahru City Centre",type:"city",city:"Johor Bahru",address:"Jalan Wong Ah Fook, JB",hours:"8:00 AM – 8:00 PM",phone:"+60 7-221 6000",active:false,vehicles:0 },
  { id:"l6",name:"Kota Kinabalu Airport",type:"airport",city:"Kota Kinabalu",address:"88740 Kota Kinabalu, Sabah",hours:"24 hours",phone:"+60 88-238 555",active:true,vehicles:5 },
];

const TYPE_ICON: Record<string,React.ElementType> = { airport:Plane, station:Train, city:Building2, hotel:Hotel };
const TYPE_COLOR: Record<string,string> = { airport:"text-blue-400 bg-blue-500/15", station:"text-purple-400 bg-purple-500/15", city:"text-green-400 bg-green-500/15", hotel:"text-orange-400 bg-orange-500/15" };

function Modal({ loc, onClose }: { loc?: typeof LOCS[0]|null; onClose:()=>void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-lg">
        <h2 className="text-lg font-bold text-white mb-5">{loc?"Edit Location":"Add New Location"}</h2>
        <div className="grid grid-cols-2 gap-4">
          {[
            {l:"Location Name",ph:"e.g. KLIA Terminal 1",col:2},
            {l:"Type",ph:"",col:1,select:["airport","station","city","hotel"]},
            {l:"City",ph:"e.g. Kuala Lumpur",col:1},
            {l:"Address",ph:"Full address",col:2},
            {l:"Operating Hours",ph:"e.g. 24 hours",col:1},
            {l:"Phone",ph:"+60 3-xxxx xxxx",col:1},
          ].map(({l,ph,col,select})=>(
            <div key={l} className={col===2?"col-span-2":""}>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">{l}</label>
              {select
                ?<select className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500">
                  {select.map(o=><option key={o} value={o} className="capitalize">{o}</option>)}
                </select>
                :<input defaultValue={loc&&l==="Location Name"?loc.name:""} placeholder={ph} className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"/>
              }
            </div>
          ))}
        </div>
        <div className="flex gap-3 mt-6">
          <button onClick={onClose} className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors">Cancel</button>
          <button onClick={onClose} className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors">{loc?"Save Changes":"Add Location"}</button>
        </div>
      </div>
    </div>
  );
}

export default function LocationsPage() {
  const [modal,setModal]=React.useState<"add"|"edit"|null>(null);
  const [editing,setEditing]=React.useState<typeof LOCS[0]|null>(null);

  return (
    <AdminLayout>
      {(modal)&&<Modal loc={modal==="edit"?editing:null} onClose={()=>{setModal(null);setEditing(null);}}/>}
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-black text-white">Locations</h1><p className="text-slate-400 text-sm mt-1">{LOCS.length} pickup & return points</p></div>
        <button onClick={()=>setModal("add")} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors">
          <Plus size={15}/>Add Location
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {LOCS.map(loc=>{
          const Icon=TYPE_ICON[loc.type]||MapPin;
          return (
            <div key={loc.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",TYPE_COLOR[loc.type])}>
                    <Icon size={18}/>
                  </div>
                  <div>
                    <p className="text-white font-semibold text-sm leading-tight">{loc.name}</p>
                    <p className="text-slate-500 text-xs mt-0.5">{loc.city}</p>
                  </div>
                </div>
                <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full",loc.active?"bg-green-500/15 text-green-400":"bg-slate-700 text-slate-400")}>
                  {loc.active?"Active":"Inactive"}
                </span>
              </div>
              <div className="space-y-2 mb-4">
                <div className="flex items-start gap-2 text-xs text-slate-400"><MapPin size={12} className="mt-0.5 flex-shrink-0 text-slate-500"/>{loc.address}</div>
                <div className="flex items-center gap-2 text-xs text-slate-400"><Clock size={12} className="text-slate-500"/>{loc.hours}</div>
                <div className="flex items-center gap-2 text-xs text-slate-400"><Phone size={12} className="text-slate-500"/>{loc.phone}</div>
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                <span className="text-xs text-slate-500">{loc.vehicles} vehicles assigned</span>
                <div className="flex gap-2">
                  <button onClick={()=>{setEditing(loc);setModal("edit");}} className="p-1.5 hover:bg-slate-800 rounded-lg transition-colors text-slate-400 hover:text-white">
                    <Pencil size={14}/>
                  </button>
                  <button className="p-1.5 hover:bg-red-500/10 rounded-lg transition-colors text-slate-400 hover:text-red-400">
                    <Trash2 size={14}/>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </AdminLayout>
  );
}
