"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  ArrowUpRight, ChartNoAxesCombined, CalendarDays, CalendarClock, CarFront, CreditCard, Globe, Inbox, LayoutDashboard,
  LogOut, Mail, MapPin, Menu, PanelLeftClose, PanelLeftOpen, Search, UsersRound, UserRound, X,
} from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { logout } from "@/lib/server/actions";

const sections = [
  { label: "Daily work", items: [
    { id: "dashboard", title: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
    { id: "bookings", title: "Bookings", href: "/admin/bookings", icon: Inbox },
    { id: "enquiries", title: "Messages", href: "/admin/enquiries", icon: Mail },
    { id: "calendar", title: "Booking calendar", href: "/admin/calendar", icon: CalendarDays },
    { id: "schedule", title: "Pickups & returns", href: "/admin/dashboard/schedule", icon: CalendarClock },
    { id: "payments", title: "Payments", href: "/admin/payments", icon: CreditCard },
  ] },
  { label: "Manage", items: [
    { id: "reports", title: "Reports", href: "/admin/reports", icon: ChartNoAxesCombined },
    { id: "fleet", title: "Cars", href: "/admin/vehicles", icon: CarFront },
    { id: "locations", title: "Locations", href: "/admin/locations", icon: MapPin },
    { id: "users", title: "Staff accounts", href: "/admin/users", icon: UsersRound },
  ] },
] as const;

export type View = typeof sections[number]["items"][number]["id"];
type Profile = { active: View; name: string; username: string; role: "Super Admin" | "Admin" | "Staff" };

const preference = "gm-compact-sidebar";
function subscribe(notify: () => void) {
  window.addEventListener(preference, notify);
  return () => window.removeEventListener(preference, notify);
}
let collapsed = false;
function isCompact() {
  try { return sessionStorage.getItem(preference) === "yes"; } catch { return collapsed; }
}
function toggleSidebar() {
  collapsed = !isCompact();
  try { sessionStorage.setItem(preference, collapsed ? "yes" : "no"); } catch { /* In-memory only. */ }
  window.dispatchEvent(new Event(preference));
}

export function AdminNavigation({ active, name, role, username }: Profile) {
  const mobile = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const compact = useSyncExternalStore(subscribe, isCompact, () => false);
  function showSearch() {
    if (document.querySelector("dialog[open]")) return;
    search.current?.showModal();
    input.current?.select();
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        showSearch();
      }
    }
    const wide = matchMedia("(min-width: 1100px)");
    const close = () => { if (wide.matches) mobile.current?.close(); };
    window.addEventListener("keydown", key);
    wide.addEventListener("change", close);
    return () => {
      window.removeEventListener("keydown", key);
      wide.removeEventListener("change", close);
    };
  }, []);

  function sidebar(drawer: boolean) {
    return <>
      <div className="gm-wordmark">
        <Logo />
        {drawer && <button type="button" className="gm-icon" aria-label="Close navigation" onClick={() => mobile.current?.close()}><X size={20} /></button>}
      </div>
      <nav aria-label="Staff" className="gm-nav">
        {sections.map(group => <div key={group.label}>
          <p>{group.label}</p>
          {group.items.map(({ id, title, href, icon }) => {
            if ((id === "locations" || id === "reports") && role === "Staff") return null;
            const personal = id === "users" && role === "Staff";
            const label = personal ? "My account" : title;
            const Icon = personal ? UserRound : icon;
            return <Link key={id} href={href} prefetch={false} aria-label={label} title={label}
              aria-current={active === id ? "page" : undefined} onClick={() => mobile.current?.close()}>
              <Icon size={20} strokeWidth={1.85} aria-hidden="true" /><span>{label}</span>
            </Link>;
          })}
        </div>)}
      </nav>
      <div className="gm-side-end">
        <a href="/" target="_blank" rel="noopener noreferrer" aria-label="View rental site" title="View rental site">
          <Globe size={19} /><span>View rental site</span><ArrowUpRight size={15} className="ml-auto" />
        </a>
        <form action={logout}>
          <button aria-label="Sign out" title="Sign out"><LogOut size={19} /><span>Sign out</span></button>
        </form>
      </div>
    </>;
  }

  return <div className="gm-chrome" data-compact={compact}>
    <aside className="gm-sidebar">{sidebar(false)}</aside>
    <dialog className="gm-drawer" aria-label="Staff navigation" ref={mobile}
      onClick={event => { if (event.target === event.currentTarget) mobile.current?.close(); }}>
      <div className="gm-drawer-inner">{sidebar(true)}</div>
    </dialog>
    <header className="gm-topbar">
      <button className="gm-icon gm-collapse" onClick={toggleSidebar} aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}>
        {compact ? <PanelLeftOpen size={21} /> : <PanelLeftClose size={21} />}
      </button>
      <button className="gm-icon gm-open" onClick={() => mobile.current?.showModal()} aria-label="Open navigation"><Menu size={22} /></button>
      <button className="gm-find" type="button" onClick={showSearch} aria-label="Search bookings" aria-haspopup="dialog">
        <Search size={18} /><span>Search bookings</span><kbd>⌘ K</kbd>
      </button>
      <div className="gm-mobile-logo"><Logo /></div>
      <Link href="/admin/users" className="gm-user" aria-label="Open account settings" prefetch={false}>
        <span>{name.trim().split(/\s+/).slice(0,2).map(part => part.charAt(0)).join("").toUpperCase()}</span>
        <div><strong>{name}</strong><small>{name.toLowerCase() === role.toLowerCase() ? "@" + username : role}</small></div>
      </Link>
    </header>
    <dialog className="gm-search-panel" aria-label="Booking search" ref={search}
      onClick={event => { if (event.target === event.currentTarget) search.current?.close(); }}>
      <form method="get" action="/admin/bookings">
        <div className="flex items-center justify-between">
          <label htmlFor="gm-reference">Look up by reference</label>
          <button type="button" className="gm-icon" onClick={() => search.current?.close()} aria-label="Close search"><X size={19} /></button>
        </div>
        <input id="gm-reference" ref={input} required autoComplete="off" maxLength={24} name="reference"
          placeholder="GM-XXXXXXXXXXXX" pattern="[Gg][Mm]-[a-fA-F0-9]{12}" title="Enter GM- and the 12 characters in the booking reference." />
        <button type="submit">Open booking <ArrowUpRight size={17} /></button>
      </form>
    </dialog>
  </div>;
}
