"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { MapDraftProvider } from "@/components/booking/map-draft";
import { RequestDraftProvider } from "@/components/booking/request-draft";
import { Navbar } from "./navbar";
import { Footer } from "./footer";

export function ConditionalLayout({ children, staffPreview }: {
  children: React.ReactNode;
  staffPreview: boolean;
}) {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith("/admin");
  const inRentalFlow = /^\/(vehicles|booking)(\/|$)/.test(pathname);

  if (isAdmin) return <>{children}</>;

  return (
    <>
      {staffPreview && (
        <aside className="bg-[#102e26] text-white print:hidden">
          <div className="wrap py-3 text-center text-xs font-semibold">
            Test site · Use sample details only
          </div>
        </aside>
      )}
      <Navbar />
      <main className="flex-1">
        {inRentalFlow || pathname === "/" ? (
          <MapDraftProvider>{inRentalFlow ? <RequestDraftProvider>{children}</RequestDraftProvider> : children}</MapDraftProvider>
        ) : children}
      </main>
      <Footer />
    </>
  );
}
