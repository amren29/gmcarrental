"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
          <div className="wrap flex items-center justify-between gap-3 text-xs font-semibold">
            <span>Test site · Use sample details only</span>
            <Link href="/admin/bookings" prefetch={false}
              className="shrink-0 py-3 font-bold text-[#d3fa62] hover:underline">
              Staff inbox <span aria-hidden="true">→</span>
            </Link>
          </div>
        </aside>
      )}
      <Navbar />
      <main className="flex-1">
        {inRentalFlow ? <RequestDraftProvider>{children}</RequestDraftProvider> : children}
      </main>
      <Footer />
    </>
  );
}
