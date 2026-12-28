import Link from "next/link";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { requireStaff } from "@/lib/server/staff";
import { logout } from "@/lib/server/actions";

const views = {
  bookings: { label: "Rental requests", href: "/admin/bookings" },
  calendar: { label: "Calendar", href: "/admin/calendar" },
  payments: { label: "Payments", href: "/admin/payments" },
  schedule: { label: "Schedule", href: "/admin/dashboard" },
  fleet: { label: "Fleet", href: "/admin/vehicles" },
  locations: { label: "Locations", href: "/admin/locations" },
  users: { label: "Users", href: "/admin/users" },
  cleanup: { label: "Delete data", href: "/admin/cleanup" },
};

export async function StaffHeader({ active }: { active: keyof typeof views }) {
  const user = await requireStaff();
  return (
    <header className="bg-[#102e26] text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-8">
        <Logo />
        <nav aria-label="Staff" className="order-last grid w-full grid-cols-3 gap-1 text-xs font-semibold sm:flex sm:flex-wrap sm:justify-between sm:text-sm 2xl:order-none 2xl:w-auto">
          {Object.entries(views).filter(([name]) => (name !== "cleanup" || user.id === "superadmin") &&
            (name !== "locations" || user.role === "admin")).map(([name, view]) => (
            <Link key={name} href={view.href} prefetch={name === "cleanup" ? false : null} aria-current={active === name ? "page" : undefined}
              className={`flex min-h-11 items-center justify-center rounded-xl px-1 py-2 text-center sm:px-3 ${active === name ? "bg-[#d3fa62] text-[#102e26]" : "hover:bg-white/10"}`}>
              {name === "users" && user.role === "staff" ? "My account" : view.label}
            </Link>
          ))}
        </nav>
        <form action={logout} className="flex min-w-0 items-center gap-3">
          <span className="hidden max-w-32 truncate text-sm font-semibold text-[#d3fa62] sm:block" title={user.name}>
            @{user.username}
          </span>
          <button className="flex min-h-11 items-center gap-2 text-sm font-medium hover:underline">
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
