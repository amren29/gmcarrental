"use client";
import * as React from "react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Download, TrendingUp, TrendingDown, Car, Users, DollarSign, Calendar } from "lucide-react";
import { AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { formatCurrency } from "@/lib/utils";

const REVENUE_DATA = [
  {month:"Jul",revenue:52000,bookings:98},{month:"Aug",revenue:61000,bookings:112},{month:"Sep",revenue:58000,bookings:105},
  {month:"Oct",revenue:74000,bookings:134},{month:"Nov",revenue:71000,bookings:128},{month:"Dec",revenue:89000,bookings:160},
];
const CATEGORY_DATA = [
  {name:"Economy",value:35,color:"#3b82f6"},{name:"SUV",value:25,color:"#8b5cf6"},
  {name:"Sedan",value:20,color:"#10b981"},{name:"Luxury",value:12,color:"#f59e0b"},{name:"MPV",value:8,color:"#ef4444"},
];
const TOP_VEHICLES = [
  {name:"Toyota Vios 2023",bookings:48,revenue:15360,util:85},
  {name:"Honda CR-V 2023",bookings:42,revenue:18900,util:78},
  {name:"Perodua Myvi 2024",bookings:39,revenue:10530,util:72},
  {name:"Toyota Fortuner 2023",bookings:31,revenue:17050,util:65},
  {name:"BMW 3 Series 2023",bookings:22,revenue:17600,util:58},
];

export default function ReportsPage() {
  const [period,setPeriod]=React.useState("6m");
  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-black text-white">Reports & Analytics</h1><p className="text-slate-400 text-sm mt-1">Business performance overview</p></div>
        <div className="flex items-center gap-3">
          <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
            {["1m","3m","6m","1y"].map(p=>(
              <button key={p} onClick={()=>setPeriod(p)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${period===p?"bg-blue-600 text-white":"text-slate-400 hover:text-white"}`}>{p}</button>
            ))}
          </div>
          <button className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm transition-colors"><Download size={15}/>Export PDF</button>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {[
          {icon:DollarSign,label:"Total Revenue",value:"RM 405,000",change:"+18%",up:true,color:"text-green-400"},
          {icon:Calendar,label:"Total Bookings",value:"737",change:"+12%",up:true,color:"text-blue-400"},
          {icon:Car,label:"Fleet Utilization",value:"74%",change:"+5%",up:true,color:"text-purple-400"},
          {icon:Users,label:"New Customers",value:"284",change:"-3%",up:false,color:"text-orange-400"},
        ].map(({icon:Icon,label,value,change,up,color})=>(
          <div key={label} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="w-9 h-9 bg-slate-800 rounded-xl flex items-center justify-center"><Icon size={16} className={color}/></div>
              <span className={`flex items-center gap-1 text-xs font-semibold ${up?"text-green-400":"text-red-400"}`}>
                {up?<TrendingUp size={12}/>:<TrendingDown size={12}/>}{change}
              </span>
            </div>
            <p className="text-2xl font-black text-white">{value}</p>
            <p className="text-xs text-slate-400 mt-1">{label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-5 mb-5">
        {/* Revenue Chart */}
        <div className="col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <h3 className="text-white font-bold mb-4">Revenue Trend</h3>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={REVENUE_DATA}>
              <defs>
                <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b"/>
              <XAxis dataKey="month" tick={{fill:"#64748b",fontSize:11}}/>
              <YAxis tick={{fill:"#64748b",fontSize:11}} tickFormatter={v=>`RM${v/1000}k`}/>
              <Tooltip contentStyle={{background:"#1e293b",border:"1px solid #334155",borderRadius:12}} formatter={(v:any)=>[formatCurrency(Number(v)),"Revenue"]}/>
              <Area type="monotone" dataKey="revenue" stroke="#3b82f6" strokeWidth={2} fill="url(#rev)"/>
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Category Pie */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <h3 className="text-white font-bold mb-4">Bookings by Category</h3>
          <ResponsiveContainer width="100%" height={160}>
            <PieChart>
              <Pie data={CATEGORY_DATA} cx="50%" cy="50%" innerRadius={45} outerRadius={70} dataKey="value" strokeWidth={0}>
                {CATEGORY_DATA.map((entry,i)=><Cell key={i} fill={entry.color}/>)}
              </Pie>
              <Tooltip contentStyle={{background:"#1e293b",border:"1px solid #334155",borderRadius:12}} formatter={(v:any)=>[`${v}%`,"Share"]}/>
            </PieChart>
          </ResponsiveContainer>
          <div className="flex flex-col gap-1.5 mt-2">
            {CATEGORY_DATA.map(d=>(
              <div key={d.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{background:d.color}}/><span className="text-slate-400">{d.name}</span></div>
                <span className="text-white font-semibold">{d.value}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Vehicles */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800"><h3 className="text-white font-bold">Top Performing Vehicles</h3></div>
        <table className="w-full">
          <thead><tr className="border-b border-slate-800">
            {["Vehicle","Bookings","Revenue","Utilization Rate"].map(h=>(
              <th key={h} className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wider px-5 py-3">{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {TOP_VEHICLES.map((v,i)=>(
              <tr key={v.name} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                <td className="px-5 py-3"><div className="flex items-center gap-3"><span className="text-slate-600 font-black text-sm w-5">{i+1}</span><span className="text-white text-sm font-medium">{v.name}</span></div></td>
                <td className="px-5 py-3 text-slate-300 text-sm font-semibold">{v.bookings}</td>
                <td className="px-5 py-3 text-white text-sm font-semibold">{formatCurrency(v.revenue)}</td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 bg-slate-800 rounded-full h-1.5"><div className="h-1.5 bg-blue-500 rounded-full" style={{width:`${v.util}%`}}/></div>
                    <span className="text-sm text-white font-semibold w-10 text-right">{v.util}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
}
