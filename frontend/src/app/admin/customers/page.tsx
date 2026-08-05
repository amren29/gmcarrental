"use client";
import * as React from "react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Search, Eye, Ban, CheckCircle, MoreHorizontal, Download, Mail, Car, Calendar } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";

const CUSTOMERS = [
  { id:"c1",name:"Ahmad Razif",email:"ahmad@email.com",phone:"+60 12-345 6789",joined:"Jan 2024",bookings:8,spent:4280,status:"active",avatar:"AR" },
  { id:"c2",name:"Sarah Lim",email:"sarah@email.com",phone:"+60 11-234 5678",joined:"Mar 2024",bookings:5,spent:2650,status:"active",avatar:"SL" },
  { id:"c3",name:"Kumar Rajan",email:"kumar@email.com",phone:"+60 17-456 7890",joined:"Feb 2024",bookings:3,spent:1890,status:"active",avatar:"KR" },
  { id:"c4",name:"Nurul Ain",email:"nurul@email.com",phone:"+60 19-567 8901",joined:"Apr 2024",bookings:2,spent:760,status:"active",avatar:"NA" },
  { id:"c5",name:"David Tan",email:"david@email.com",phone:"+60 16-678 9012",joined:"May 2024",bookings:6,spent:3340,status:"active",avatar:"DT" },
  { id:"c6",name:"Siti Hafizah",email:"siti@email.com",phone:"+60 13-789 0123",joined:"Jun 2024",bookings:1,spent:320,status:"suspended",avatar:"SH" },
  { id:"c7",name:"Lee Wei Ming",email:"lee@email.com",phone:"+60 18-890 1234",joined:"Jul 2024",bookings:4,spent:2100,status:"active",avatar:"LW" },
  { id:"c8",name:"Priya Devi",email:"priya@email.com",phone:"+60 14-901 2345",joined:"Aug 2024",bookings:0,spent:0,status:"inactive",avatar:"PD" },
];
const AV_COLORS=["bg-blue-600","bg-purple-600","bg-green-600","bg-orange-500","bg-pink-600","bg-teal-600","bg-red-500","bg-indigo-600"];

export default function CustomersPage() {
  const [search,setSearch]=React.useState("");
  const [sf,setSf]=React.useState("all");
  const [sel,setSel]=React.useState<string|null>(null);
  const filtered=CUSTOMERS.filter(c=>{
    const ms=c.name.toLowerCase().includes(search.toLowerCase())||c.email.toLowerCase().includes(search.toLowerCase());
    return ms&&(sf==="all"||c.status===sf);
  });
  const sc=CUSTOMERS.find(c=>c.id===sel);
  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-black text-white">Customers</h1><p className="text-slate-400 text-sm mt-1">1,847 registered customers</p></div>
        <button className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"><Download size={15}/>Export CSV</button>
      </div>
      <div className="grid grid-cols-4 gap-4 mb-6">
        {[{l:"Total Customers",v:"1,847",s:"all time"},{l:"Active (90d)",v:"1,623",s:"last 90 days"},{l:"New This Month",v:"48",s:"+12% vs last month"},{l:"Avg Spend",v:"RM 2,400",s:"per customer"}].map(({l,v,s})=>(
          <div key={l} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <p className="text-slate-400 text-xs">{l}</p>
            <p className="text-white text-xl font-black mt-1">{v}</p>
            <p className="text-slate-500 text-xs mt-0.5">{s}</p>
          </div>
        ))}
      </div>
      <div className="flex gap-5">
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="flex items-center gap-3 p-4 border-b border-slate-800">
            <div className="flex-1 relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
              <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name or email..." className="w-full pl-9 pr-4 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"/>
            </div>
            <div className="flex gap-1 bg-slate-800 rounded-xl p-1">
              {["all","active","suspended","inactive"].map(s=>(
                <button key={s} onClick={()=>setSf(s)} className={cn("px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors",sf===s?"bg-blue-600 text-white":"text-slate-400 hover:text-white")}>{s}</button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="border-b border-slate-800">
                {["Customer","Contact","Joined","Bookings","Total Spent","Status",""].map(h=>(
                  <th key={h} className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-4 py-3">{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {filtered.map((c,i)=>(
                  <tr key={c.id} onClick={()=>setSel(c.id===sel?null:c.id)} className={cn("border-b border-slate-800/50 hover:bg-slate-800/40 cursor-pointer transition-colors",sel===c.id&&"bg-slate-800/60")}>
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><div className={cn("w-9 h-9 rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0",AV_COLORS[i%AV_COLORS.length])}>{c.avatar}</div><span className="text-white font-medium text-sm">{c.name}</span></div></td>
                    <td className="px-4 py-3"><p className="text-slate-300 text-xs">{c.email}</p><p className="text-slate-500 text-xs">{c.phone}</p></td>
                    <td className="px-4 py-3 text-slate-400 text-sm">{c.joined}</td>
                    <td className="px-4 py-3 text-slate-300 text-sm font-semibold">{c.bookings}</td>
                    <td className="px-4 py-3 text-white text-sm font-semibold">{formatCurrency(c.spent)}</td>
                    <td className="px-4 py-3"><span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full",c.status==="active"?"bg-green-500/15 text-green-400":c.status==="suspended"?"bg-red-500/15 text-red-400":"bg-slate-700 text-slate-400")}>{c.status}</span></td>
                    <td className="px-4 py-3"><button className="p-1.5 hover:bg-slate-700 rounded-lg transition-colors text-slate-400 hover:text-white"><MoreHorizontal size={14}/></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-slate-800 text-xs text-slate-500">Showing {filtered.length} of {CUSTOMERS.length} customers</div>
        </div>
        {sc&&(
          <div className="w-64 flex-shrink-0 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 h-fit">
            <div className="text-center">
              <div className={cn("w-16 h-16 rounded-2xl flex items-center justify-center text-white text-xl font-black mx-auto mb-3",AV_COLORS[CUSTOMERS.indexOf(sc)%AV_COLORS.length])}>{sc.avatar}</div>
              <h3 className="text-white font-bold">{sc.name}</h3>
              <p className="text-slate-400 text-xs mt-0.5">{sc.email}</p>
              <span className={cn("inline-block text-xs font-semibold px-2.5 py-1 rounded-full mt-2",sc.status==="active"?"bg-green-500/15 text-green-400":"bg-red-500/15 text-red-400")}>{sc.status}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-800 rounded-xl p-3"><Car size={13} className="text-slate-400 mb-1"/><p className="text-xs text-slate-500">Bookings</p><p className="text-white text-sm font-bold">{sc.bookings}</p></div>
              <div className="bg-slate-800 rounded-xl p-3"><Calendar size={13} className="text-slate-400 mb-1"/><p className="text-xs text-slate-500">Member Since</p><p className="text-white text-sm font-bold">{sc.joined}</p></div>
            </div>
            <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-3 text-center">
              <p className="text-xs text-slate-400">Total Spent</p>
              <p className="text-blue-400 text-xl font-black">{formatCurrency(sc.spent)}</p>
            </div>
            <div className="flex flex-col gap-2">
              <button className="w-full flex items-center justify-center gap-2 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium transition-colors"><Mail size={14}/>Send Email</button>
              <button className="w-full flex items-center justify-center gap-2 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"><Eye size={14}/>View Bookings</button>
              {sc.status==="active"
                ?<button className="w-full flex items-center justify-center gap-2 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl text-sm transition-colors"><Ban size={14}/>Suspend</button>
                :<button className="w-full flex items-center justify-center gap-2 py-2 bg-green-500/10 hover:bg-green-500/20 text-green-400 rounded-xl text-sm transition-colors"><CheckCircle size={14}/>Reactivate</button>
              }
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
