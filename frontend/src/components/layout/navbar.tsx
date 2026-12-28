"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { CalendarCheck, Heart, Menu, X } from "lucide-react";
import { Logo } from "./logo";
import { useSaved } from "@/components/vehicles/saved";

const pages = [
  ["Home", "/"], ["Rental cars", "/vehicles"], ["Locations", "/contact"],
  ["How it works", "/about"], ["FAQs", "/faq"], ["Contact", "/contact#support"],
];

function SavedLink() {
  const { saved } = useSaved();
  const search = useSearchParams();
  const params = new URLSearchParams({ saved: "1" });
  for (const field of ["pickup", "return", "pickupDate", "pickupTime", "returnDate", "returnTime"]) {
    const value = search.get(field);
    if (value) params.set(field, value);
  }
  return (
    <Link className="relative p-1" href={"/vehicles?" + params} aria-label={"Saved cars, " + saved.length}>
      <Heart size={22} strokeWidth={1.8} fill={saved.length ? "currentColor" : "none"} />
      {saved.length > 0 && <span className="saved-count">{saved.length}</span>}
    </Link>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header" onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
      <div className="wrap flex items-center justify-between gap-4" onClick={event => {
        if ((event.target as Element).closest("a")) setOpen(false);
      }}>
        <Logo />
        <nav id="main-links" aria-label="Main" className={"site-links" + (open ? " expanded" : "")}>
          {pages.map(([title, href]) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{title}</Link>
          ))}
          <Link className="sm:hidden" href="/request-status">My request</Link>
        </nav>
        <div className="flex items-center gap-4 sm:gap-6">
          <Suspense fallback={<Link href="/vehicles?saved=1" className="p-1" aria-label="Saved cars"><Heart size={22} /></Link>}>
            <SavedLink />
          </Suspense>
          <Link href="/request-status" className="action dark hidden sm:inline-flex">
            <CalendarCheck size={17} /> My request
          </Link>
          <button type="button" aria-expanded={open} aria-controls="main-links" aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen(!open)} className="menu-toggle">
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
