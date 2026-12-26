"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { RequestDraftProvider } from "@/components/booking/request-draft";
import { Navbar } from "./navbar";
import { Footer } from "./footer";

export function ConditionalLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith("/admin");
  const inRentalFlow = /^\/(vehicles|booking)(\/|$)/.test(pathname);

  if (isAdmin) return <>{children}</>;

  return (
    <>
      <Navbar />
      <main className="flex-1">
        {inRentalFlow ? <RequestDraftProvider>{children}</RequestDraftProvider> : children}
      </main>
      <Footer />
    </>
  );
}
