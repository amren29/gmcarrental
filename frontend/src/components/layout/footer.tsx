import Link from "next/link";
import { Logo } from "./logo";

export function Footer() {
  return (
    <footer className="bg-[#102e26] text-white mt-16">
      <div className="wrap py-10">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold">
            <Link href="/vehicles">Rental cars</Link>
            <Link href="/contact">Pickup locations</Link>
            <Link href="/about">How it works</Link>
            <Link href="/contact#support">Customer service</Link>
            <Link href="/faq">FAQs</Link>
            <Link href="/request-status">Track a request</Link>
          </nav>
        </div>
        <div className="mt-8 pt-6 border-t border-white/20 flex flex-wrap gap-4 text-xs text-white/80">
          <p className="mr-auto">GM Car Rental &nbsp;·&nbsp; Sandakan, Sabah</p>
          <Link href="/terms">Rental terms</Link>
          <Link href="/privacy">Privacy</Link>
        </div>
      </div>
    </footer>
  );
}
