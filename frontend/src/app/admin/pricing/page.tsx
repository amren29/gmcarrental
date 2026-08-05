"use client";
import * as React from "react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Plus, Pencil, Trash2, Tag, Percent, DollarSign, Calendar } from "lucide-react";
import { cn } from "@/lib/utils";

const RULES = [
  { id:"p1",name:"Weekend Surge",type:"weekend",discount:null,extra:20,category:"all",dates:"Sat – Sun",active:true,description:"20% surcharge on weekends" },
  { id:"p2",name:"Long Term Discount (7+ days)",type:"weekly",discount:15,extra:null,category:"all",dates:"7+ days",active:true,description:"15% off for weekly rentals" },
  { id:"p3",name:"Monthly Deal (30+ days)",type:"monthly",discount:25,extra:null,category:"all",dates:"30+ days",active:true,description:"25% off monthly rentals" },
  { id:"p4",name:"Hari Raya Special",type:"holiday",discount:null,extra:30,category:"all",dates:"1–10 Apr 2025",active:true,description:"Holiday surcharge" },
  { id:"p5",name:"Luxury Fleet Premium",type:"category",discount:null,extra:15,category:"luxury",dates:"Always",active:true,description:"Premium category uplift" },
  { id:"p6",name:"New Year Sale",type:"seasonal",discount:10,extra:null,category:"economy",dates:"1–7 Jan 2026",active:false,description:"Seasonal discount" },
];

const COUPONS = [
  { code:"WELCOME20",type:"percent",value:20,used:142,max:500,expires:"31 Dec 2025",active:true },
  { code:"SAVE50",type:"fixed",value:50,used:89,max:200,expires:"30 Jun 2025",active:true },
  { code:"FLEET15",type:"percent",value:15,used:23,max:100,expires:"31 Mar 2025",active:false },
  { code:"RAYA2025",type:"percent",value:12,used:67,max:300,expires:"30 Apr 2025",active:true },
];

export default function PricingPage() {
  const [tab,setTab]=React.useState<"rules"|"coupons">("rules");
  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-black text-white">Pricing</h1><p className="text-slate-400 text-sm mt-1">Manage pricing rules and discount coupons</p></div>
        <button className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors">
          <Plus size={15}/>{tab==="rules"?"Add Rule":"Add Coupon"}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit mb-6">
        {(["rules","coupons"] as const).map(t=>(
          <button key={t} onClick={()=>setTab(t)} className={cn("px-5 py-2 rounded-lg text-sm font-semibold capitalize transition-colors",tab===t?"bg-blue-600 text-white":"text-slate-400 hover:text-white")}>{t}</button>
        ))}
      </div>

      {tab==="rules"&&(
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <table className="w-full">
            <thead><tr className="border-b border-slate-800">
              {["Rule Name","Type","Applies To","Dates","Effect","Status",""].map(h=>(
                <th key={h} className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-4 py-3">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {RULES.map(r=>(
                <tr key={r.id} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                  <td className="px-4 py-3">
                    <p className="text-white font-semibold text-sm">{r.name}</p>
                    <p className="text-slate-500 text-xs">{r.description}</p>
                  </td>
                  <td className="px-4 py-3"><span className="text-xs font-medium capitalize px-2 py-1 rounded-lg bg-slate-800 text-slate-300">{r.type}</span></td>
                  <td className="px-4 py-3 text-slate-400 text-sm capitalize">{r.category}</td>
                  <td className="px-4 py-3 text-slate-400 text-sm">{r.dates}</td>
                  <td className="px-4 py-3">
                    {r.discount!=null
                      ?<span className="flex items-center gap-1 text-green-400 text-sm font-semibold"><Percent size={13}/>{r.discount}% off</span>
                      :<span className="flex items-center gap-1 text-orange-400 text-sm font-semibold"><DollarSign size={13}/>+{r.extra}%</span>
                    }
                  </td>
                  <td className="px-4 py-3"><span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full",r.active?"bg-green-500/15 text-green-400":"bg-slate-700 text-slate-400")}>{r.active?"Active":"Inactive"}</span></td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <button className="p-1.5 hover:bg-slate-700 rounded-lg text-slate-400 hover:text-white transition-colors"><Pencil size={13}/></button>
                      <button className="p-1.5 hover:bg-red-500/10 rounded-lg text-slate-400 hover:text-red-400 transition-colors"><Trash2 size={13}/></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab==="coupons"&&(
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {COUPONS.map(c=>(
            <div key={c.code} className={cn("bg-slate-900 border rounded-2xl p-5",c.active?"border-slate-800":"border-slate-800 opacity-60")}>
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 bg-blue-500/15 rounded-xl flex items-center justify-center"><Tag size={16} className="text-blue-400"/></div>
                  <div>
                    <p className="text-white font-black tracking-wider">{c.code}</p>
                    <p className="text-xs text-slate-500 capitalize">{c.type} discount</p>
                  </div>
                </div>
                <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full",c.active?"bg-green-500/15 text-green-400":"bg-slate-700 text-slate-400")}>{c.active?"Active":"Expired"}</span>
              </div>
              <div className="text-center py-4 bg-slate-800 rounded-xl mb-4">
                <p className="text-3xl font-black text-white">{c.type==="percent"?`${c.value}%`:`RM ${c.value}`}</p>
                <p className="text-xs text-slate-400 mt-1">{c.type==="percent"?"off total":"fixed discount"}</p>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-400"><span>Used</span><span className="text-white font-semibold">{c.used} / {c.max}</span></div>
                <div className="w-full bg-slate-800 rounded-full h-1.5"><div className="h-1.5 bg-blue-600 rounded-full" style={{width:`${Math.min(100,(c.used/c.max)*100)}%`}}/></div>
                <div className="flex justify-between text-slate-400"><span>Expires</span><span className="text-white font-semibold">{c.expires}</span></div>
              </div>
              <div className="flex gap-2 mt-4">
                <button className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs transition-colors">Edit</button>
                <button className="flex-1 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl text-xs transition-colors">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminLayout>
  );
}
