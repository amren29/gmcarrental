"use client";
import * as React from "react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Star, CheckCircle, EyeOff, Reply, Trash2, Search } from "lucide-react";
import { cn } from "@/lib/utils";

const REVIEWS = [
  { id:"rv1",customer:"Ahmad Razif",vehicle:"Toyota Vios 2023",rating:5,comment:"Excellent service! The car was in perfect condition and pickup was seamless. Will definitely rent again.",date:"15 Dec 2024",status:"approved",helpful:12 },
  { id:"rv2",customer:"Sarah Lim",vehicle:"Honda City 2023",rating:4,comment:"Great experience overall. Car was clean and well-maintained. Staff were very helpful.",date:"10 Dec 2024",status:"approved",helpful:8 },
  { id:"rv3",customer:"Kumar Rajan",vehicle:"Perodua Myvi 2024",rating:3,comment:"Average experience. Car was okay but the pickup process was a bit slow.",date:"8 Dec 2024",status:"pending",helpful:2 },
  { id:"rv4",customer:"David Tan",vehicle:"Toyota Fortuner 2023",rating:5,comment:"Absolutely loved the Fortuner! Perfect for our family road trip to Cameron Highlands.",date:"5 Dec 2024",status:"approved",helpful:15 },
  { id:"rv5",customer:"Nurul Ain",vehicle:"Honda Jazz 2022",rating:2,comment:"Car had a weird smell and the AC was not working properly. Disappointed.",date:"1 Dec 2024",status:"pending",helpful:0 },
  { id:"rv6",customer:"Lee Wei Ming",vehicle:"BMW 3 Series 2023",rating:5,comment:"Premium experience from start to finish. The BMW was immaculate. Worth every ringgit!",date:"28 Nov 2024",status:"approved",helpful:20 },
];

function Stars({ rating }: { rating: number }) {
  return <div className="flex gap-0.5">{[1,2,3,4,5].map(i=><Star key={i} size={12} className={i<=rating?"text-yellow-400 fill-yellow-400":"text-slate-600"}/>)}</div>;
}

export default function ReviewsPage() {
  const [sf,setSf]=React.useState("all");
  const [search,setSearch]=React.useState("");

  const filtered=REVIEWS.filter(r=>{
    const ms=r.customer.toLowerCase().includes(search.toLowerCase())||r.vehicle.toLowerCase().includes(search.toLowerCase());
    return ms&&(sf==="all"||r.status===sf);
  });

  const avg=(REVIEWS.reduce((s,r)=>s+r.rating,0)/REVIEWS.length).toFixed(1);

  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-black text-white">Reviews</h1><p className="text-slate-400 text-sm mt-1">Moderate and respond to customer reviews</p></div>
      </div>

      <div className="grid grid-cols-4 gap-4 mb-6">
        {[
          {l:"Average Rating",v:avg+"★",s:`${REVIEWS.length} total reviews`},
          {l:"Approved",v:String(REVIEWS.filter(r=>r.status==="approved").length),s:"published"},
          {l:"Pending",v:String(REVIEWS.filter(r=>r.status==="pending").length),s:"need review"},
          {l:"5-Star",v:String(REVIEWS.filter(r=>r.rating===5).length),s:`${Math.round(REVIEWS.filter(r=>r.rating===5).length/REVIEWS.length*100)}% of all`},
        ].map(({l,v,s})=>(
          <div key={l} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <p className="text-slate-400 text-xs">{l}</p>
            <p className="text-white text-xl font-black mt-1">{v}</p>
            <p className="text-slate-500 text-xs mt-0.5">{s}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by customer or vehicle..." className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"/>
        </div>
        <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
          {["all","approved","pending"].map(s=>(
            <button key={s} onClick={()=>setSf(s)} className={cn("px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors",sf===s?"bg-blue-600 text-white":"text-slate-400 hover:text-white")}>{s}</button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {filtered.map(r=>(
          <div key={r.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-8 h-8 bg-blue-600 rounded-xl flex items-center justify-center text-white text-xs font-black flex-shrink-0">
                    {r.customer.split(" ").map(w=>w[0]).join("").slice(0,2)}
                  </div>
                  <div>
                    <p className="text-white font-semibold text-sm">{r.customer}</p>
                    <p className="text-slate-500 text-xs">{r.vehicle} · {r.date}</p>
                  </div>
                  <Stars rating={r.rating}/>
                  <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full ml-auto",r.status==="approved"?"bg-green-500/15 text-green-400":"bg-yellow-500/15 text-yellow-400")}>{r.status}</span>
                </div>
                <p className="text-slate-300 text-sm leading-relaxed">{r.comment}</p>
                <p className="text-slate-500 text-xs mt-2">{r.helpful} found this helpful</p>
              </div>
              <div className="flex gap-1 flex-shrink-0">
                {r.status==="pending"&&(
                  <button title="Approve" className="p-2 hover:bg-green-500/10 rounded-xl text-slate-400 hover:text-green-400 transition-colors"><CheckCircle size={15}/></button>
                )}
                <button title="Reply" className="p-2 hover:bg-blue-500/10 rounded-xl text-slate-400 hover:text-blue-400 transition-colors"><Reply size={15}/></button>
                <button title="Hide" className="p-2 hover:bg-slate-800 rounded-xl text-slate-400 hover:text-slate-200 transition-colors"><EyeOff size={15}/></button>
                <button title="Delete" className="p-2 hover:bg-red-500/10 rounded-xl text-slate-400 hover:text-red-400 transition-colors"><Trash2 size={15}/></button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}
