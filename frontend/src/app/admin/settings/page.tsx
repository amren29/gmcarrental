"use client";
import * as React from "react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Save, Globe, Mail, Bell, Shield, Car, CreditCard, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {id:"general",label:"General",icon:Globe},
  {id:"email",label:"Email",icon:Mail},
  {id:"notifications",label:"Notifications",icon:Bell},
  {id:"security",label:"Security",icon:Shield},
  {id:"fleet",label:"Fleet",icon:Car},
  {id:"payment",label:"Payment",icon:CreditCard},
];

function Field({label,help,children}:{label:string;help?:string;children:React.ReactNode}){
  return(
    <div className="flex items-start justify-between py-4 border-b border-slate-800 last:border-0">
      <div className="flex-1 max-w-xs">
        <p className="text-white text-sm font-semibold">{label}</p>
        {help&&<p className="text-slate-500 text-xs mt-0.5">{help}</p>}
      </div>
      <div className="flex-1 max-w-sm">{children}</div>
    </div>
  );
}

function Toggle({on,onChange}:{on:boolean;onChange:()=>void}){
  return(
    <button onClick={onChange} className={cn("relative inline-flex h-5 w-9 items-center rounded-full transition-colors",on?"bg-blue-600":"bg-slate-700")}>
      <span className={cn("inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform",on?"translate-x-5":"translate-x-1")}/>
    </button>
  );
}

export default function SettingsPage() {
  const [tab,setTab]=React.useState("general");
  const [showPw,setShowPw]=React.useState(false);
  const [notifs,setNotifs]=React.useState({email:true,sms:false,newBooking:true,cancellation:true,payment:true,review:false});
  const [saved,setSaved]=React.useState(false);

  const handleSave=()=>{setSaved(true);setTimeout(()=>setSaved(false),2000);};

  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <div><h1 className="text-2xl font-black text-white">Settings</h1><p className="text-slate-400 text-sm mt-1">Manage platform configuration</p></div>
        <button onClick={handleSave} className={cn("flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors",saved?"bg-green-600 text-white":"bg-blue-600 hover:bg-blue-700 text-white")}>
          <Save size={15}/>{saved?"Saved!":"Save Changes"}
        </button>
      </div>

      <div className="flex gap-5">
        {/* Sidebar tabs */}
        <div className="w-48 flex-shrink-0 bg-slate-900 border border-slate-800 rounded-2xl p-2 h-fit">
          {TABS.map(({id,label,icon:Icon})=>(
            <button key={id} onClick={()=>setTab(id)} className={cn("w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors mb-0.5",tab===id?"bg-blue-600 text-white":"text-slate-400 hover:text-white hover:bg-slate-800")}>
              <Icon size={15}/>{label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-2xl px-6 py-2">
          {tab==="general"&&<>
            <h2 className="text-lg font-bold text-white py-4 border-b border-slate-800 mb-0">General Settings</h2>
            <Field label="Business Name" help="Displayed on invoices and emails"><input defaultValue="GM Car Rental" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Website URL"><input defaultValue="https://gmcarrental.com" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Support Email"><input defaultValue="hello@gmcarrental.com" type="email" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Support Phone"><input defaultValue="+60 12-345 6789" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Currency"><select className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"><option>MYR – Malaysian Ringgit</option><option>USD – US Dollar</option><option>SGD – Singapore Dollar</option></select></Field>
            <Field label="Timezone"><select className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"><option>Asia/Kuala_Lumpur (UTC+8)</option><option>UTC</option></select></Field>
            <Field label="Tax Rate (SST)" help="Applied to all bookings"><input defaultValue="6" type="number" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
          </>}

          {tab==="notifications"&&<>
            <h2 className="text-lg font-bold text-white py-4 border-b border-slate-800 mb-0">Notification Settings</h2>
            <Field label="Email Notifications" help="Receive admin alerts via email"><Toggle on={notifs.email} onChange={()=>setNotifs(n=>({...n,email:!n.email}))}/></Field>
            <Field label="SMS Notifications" help="Receive admin alerts via SMS"><Toggle on={notifs.sms} onChange={()=>setNotifs(n=>({...n,sms:!n.sms}))}/></Field>
            <Field label="New Booking Alert" help="Notify when a new booking is placed"><Toggle on={notifs.newBooking} onChange={()=>setNotifs(n=>({...n,newBooking:!n.newBooking}))}/></Field>
            <Field label="Cancellation Alert" help="Notify when a booking is cancelled"><Toggle on={notifs.cancellation} onChange={()=>setNotifs(n=>({...n,cancellation:!n.cancellation}))}/></Field>
            <Field label="Payment Alert" help="Notify on successful payments"><Toggle on={notifs.payment} onChange={()=>setNotifs(n=>({...n,payment:!n.payment}))}/></Field>
            <Field label="New Review Alert" help="Notify when a customer posts a review"><Toggle on={notifs.review} onChange={()=>setNotifs(n=>({...n,review:!n.review}))}/></Field>
          </>}

          {tab==="security"&&<>
            <h2 className="text-lg font-bold text-white py-4 border-b border-slate-800 mb-0">Security Settings</h2>
            <Field label="Current Password"><div className="relative"><input type={showPw?"text":"password"} placeholder="••••••••" className="w-full px-3 py-2 pr-10 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/><button onClick={()=>setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">{showPw?<EyeOff size={14}/>:<Eye size={14}/>}</button></div></Field>
            <Field label="New Password"><input type="password" placeholder="Min. 8 characters" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Confirm Password"><input type="password" placeholder="Repeat new password" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Two-Factor Auth" help="Add extra security to your account"><Toggle on={false} onChange={()=>{}}/></Field>
            <Field label="Session Timeout" help="Auto-logout after inactivity"><select className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"><option>30 minutes</option><option>1 hour</option><option>4 hours</option><option>Never</option></select></Field>
          </>}

          {tab==="payment"&&<>
            <h2 className="text-lg font-bold text-white py-4 border-b border-slate-800 mb-0">Payment Settings</h2>
            <Field label="Stripe Secret Key" help="Your Stripe secret key"><input type="password" defaultValue="sk_live_••••••••••••••••" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Stripe Publishable Key"><input defaultValue="pk_live_••••••••••••••••" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="ToyyibPay Secret Key"><input type="password" placeholder="Enter ToyyibPay key" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="ToyyibPay Category Code"><input placeholder="Enter category code" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Enable FPX" help="Allow online banking payments"><Toggle on={true} onChange={()=>{}}/></Field>
            <Field label="Enable DuitNow QR" help="Allow DuitNow QR payments"><Toggle on={true} onChange={()=>{}}/></Field>
          </>}

          {tab==="fleet"&&<>
            <h2 className="text-lg font-bold text-white py-4 border-b border-slate-800 mb-0">Fleet Settings</h2>
            <Field label="Min Rental Age" help="Minimum age to rent a vehicle"><input type="number" defaultValue="21" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Luxury Min Age" help="Minimum age for luxury vehicles"><input type="number" defaultValue="23" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Free Cancellation Window" help="Hours before pickup for free cancellation"><input type="number" defaultValue="48" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Grace Period (late return)" help="Minutes before late fee kicks in"><input type="number" defaultValue="60" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="Auto-confirm Bookings" help="Instantly confirm without manual review"><Toggle on={false} onChange={()=>{}}/></Field>
          </>}

          {tab==="email"&&<>
            <h2 className="text-lg font-bold text-white py-4 border-b border-slate-800 mb-0">Email Settings</h2>
            <Field label="SMTP Host"><input defaultValue="smtp.resend.com" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="SMTP Port"><input defaultValue="587" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="SMTP Username"><input defaultValue="resend" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="SMTP Password"><input type="password" placeholder="••••••••••••" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="From Address"><input defaultValue="hello@gmcarrental.com" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
            <Field label="From Name"><input defaultValue="GM Car Rental" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"/></Field>
          </>}
        </div>
      </div>
    </AdminLayout>
  );
}
