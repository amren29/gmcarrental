"use client";
import * as React from "react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Search, Download, CreditCard, Smartphone, Building, CheckCircle, XCircle, Clock, RefreshCw } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";

const PAYMENTS = [
  { id:"pay1",ref:"GM-ABC12345",customer:"Ahmad Razif",method:"Visa •••• 4242",type:"card",amount:636,date:"15 Jan 2025",status:"paid" },
  { id:"pay2",ref:"GM-DEF23456",customer:"Sarah Lim",method:"Maybank FPX",type:"fpx",amount:420,date:"14 Jan 2025",status:"paid" },
  { id:"pay3",ref:"GM-GHI34567",customer:"Kumar Rajan",method:"DuitNow QR",type:"qr",amount:890,date:"13 Jan 2025",status:"pending" },
  { id:"pay4",ref:"GM-JKL45678",customer:"Nurul Ain",method:"ToyyibPay",type:"toyyib",amount:315,date:"12 Jan 2025",status:"paid" },
  { id:"pay5",ref:"GM-MNO56789",customer:"David Tan",method:"Visa •••• 1111",type:"card",amount:1260,date:"11 Jan 2025",status:"refunded" },
  { id:"pay6",ref:"GM-PQR67890",customer:"Lee Wei Ming",method:"CIMB FPX",type:"fpx",amount:540,date:"10 Jan 2025",status:"paid" },
  { id:"pay7",ref:"GM-STU78901",customer:"Priya Devi",method:"Mastercard •••• 9999",type:"card",amount:780,date:"9 Jan 2025",status:"failed" },
  { id:"pay8",ref:"GM-VWX89012",customer:"Siti Hafizah",method:"TNG eWallet",type:"qr",amount:210,date:"8 Jan 2025",status:"paid" },
];

const METHOD_ICON: Record<string,React.ElementType> = { card:CreditCard, fpx:Building, qr:Smartphone, toyyib:Smartphone };
const STATUS_CONFIG: Record<string,{label:string,cls:string,icon:React.ElementType}> = {
  paid:{label:"Paid",cls:"bg-green-500/15 text-green-400",icon:CheckCircle},
  pending:{label:"Pending",cls:"bg-yellow-500/15 text-yellow-400",icon:Clock},
  refunded:{label:"Refunded",cls:"bg-blue-500/15 text-blue-400",icon:RefreshCw},
  failed:{label:"Failed",cls:"bg-red-500/15 text-red-400",icon:XCircle},
};

export default function PaymentsPage() {
  const [search,setSearch]=React.useState("");
  const [sf,setSf]=React.useState("all");

  const total=PAYMENTS.filter(p=>p.status==="paid").reduce((s,p)=>s+p.amount,0);
  const filtered=PAYMENTS.filter(p=>{
    const ms=p.ref.toLowerCase().includes(search.toLowerCase())||p.customer.toLowerCase().includes(search.toLowerCase());
    return ms&&(sf==="all"||p.status===sf);
  });

  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-black text-white">Payments</h1><p className="text-slate-400 text-sm mt-1">Transaction history and payment tracking</p></div>
        <button className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"><Download size={15}/>Export</button>
      </div>

      <div className="grid grid-cols-4 gap-4 mb-6">
        {[
          {l:"Total Collected",v:formatCurrency(total),s:"this month",cls:"text-green-400"},
          {l:"Pending",v:formatCurrency(PAYMENTS.filter(p=>p.status==="pending").reduce((s,p)=>s+p.amount,0)),s:`${PAYMENTS.filter(p=>p.status==="pending").length} transactions`,cls:"text-yellow-400"},
          {l:"Refunded",v:formatCurrency(PAYMENTS.filter(p=>p.status==="refunded").reduce((s,p)=>s+p.amount,0)),s:`${PAYMENTS.filter(p=>p.status==="refunded").length} transactions`,cls:"text-blue-400"},
          {l:"Failed",v:String(PAYMENTS.filter(p=>p.status==="failed").length),s:"transactions",cls:"text-red-400"},
        ].map(({l,v,s,cls})=>(
          <div key={l} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <p className="text-slate-400 text-xs">{l}</p>
            <p className={cn("text-xl font-black mt-1",cls)}>{v}</p>
            <p className="text-slate-500 text-xs mt-0.5">{s}</p>
          </div>
        ))}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="flex items-center gap-3 p-4 border-b border-slate-800">
          <div className="flex-1 relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by booking ref or customer..." className="w-full pl-9 pr-4 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"/>
          </div>
          <div className="flex gap-1 bg-slate-800 rounded-xl p-1">
            {["all","paid","pending","refunded","failed"].map(s=>(
              <button key={s} onClick={()=>setSf(s)} className={cn("px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors",sf===s?"bg-blue-600 text-white":"text-slate-400 hover:text-white")}>{s}</button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-slate-800">
              {["Booking Ref","Customer","Method","Amount","Date","Status",""].map(h=>(
                <th key={h} className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-4 py-3">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {filtered.map(p=>{
                const Icon=METHOD_ICON[p.type]||CreditCard;
                const st=STATUS_CONFIG[p.status];
                const StIcon=st.icon;
                return (
                  <tr key={p.id} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3 text-blue-400 font-mono text-sm font-semibold">{p.ref}</td>
                    <td className="px-4 py-3 text-white text-sm">{p.customer}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 text-slate-300 text-sm"><Icon size={14} className="text-slate-500"/>{p.method}</div>
                    </td>
                    <td className="px-4 py-3 text-white font-semibold text-sm">{formatCurrency(p.amount)}</td>
                    <td className="px-4 py-3 text-slate-400 text-sm">{p.date}</td>
                    <td className="px-4 py-3">
                      <span className={cn("flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full w-fit",st.cls)}>
                        <StIcon size={11}/>{st.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {p.status==="paid"&&<button className="text-xs text-slate-400 hover:text-red-400 transition-colors">Refund</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-800 text-xs text-slate-500">Showing {filtered.length} transactions</div>
      </div>
    </AdminLayout>
  );
}
