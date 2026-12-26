import Link from "next/link";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { logout } from "@/lib/server/actions";

const views = {
  bookings: { label: "Rental requests", href: "/admin/bookings" },
  calendar: { label: "Calendar", href: "/admin/calendar" },
  payments: { label: "Payments", href: "/admin/payments" },
  schedule: { label: "Schedule", href: "/admin/dashboard" },
  fleet: { label: "Fleet", href: "/admin/vehicles" },
};

export function StaffHeader({ active }: { active: keyof typeof views }) {
  return (
    <header className="bg-[#102e26] text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-8">
        <Logo />
        <nav aria-label="Staff" className="order-last flex w-full justify-between text-[11px] font-semibold sm:gap-1 sm:text-sm lg:order-none lg:w-auto lg:gap-3">
          {Object.entries(views).map(([name, view]) => (
            <Link key={name} href={view.href} aria-current={active === name ? "page" : undefined}
              className={`flex min-h-11 items-center justify-center rounded-xl px-1 py-2 text-center sm:px-3 ${active === name ? "bg-[#d3fa62] text-[#102e26]" : "hover:bg-white/10"}`}>
              {view.label}
            </Link>
          ))}
        </nav>
        <form action={logout}>
          <button className="flex min-h-11 items-center gap-2 text-sm font-medium hover:underline">
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
