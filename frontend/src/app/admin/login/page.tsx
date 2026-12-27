import Link from "next/link";
import { ArrowLeft, ArrowRight, LockKeyhole } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { login } from "@/lib/server/actions";

export const metadata = {
  title: "Staff sign in",
  robots: { index: false, follow: false },
};

const errors = new Map([
  ["invalid", "The username or password was incorrect. Please try again."],
  ["limit", "Too many sign-in attempts. Please wait a few minutes and try again."],
  ["offline", "Staff sign-in is temporarily unavailable. Please try again later."],
]);

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; changed?: string }>;
}) {
  const { error, changed } = await searchParams;
  const message = typeof error === "string" ? errors.get(error) : undefined;

  return (
    <main className="grid min-h-dvh place-items-center bg-[#102e26] px-5 py-10 text-[#102e26]">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center text-white">
          <Logo />
        </div>
        <section className="rounded-3xl bg-white p-6 shadow-xl sm:p-8">
          <LockKeyhole size={24} aria-hidden="true" />
          <h1 className="mt-4 text-3xl font-bold tracking-tight">Staff sign in</h1>
          <p className="mt-2 text-sm text-[#50645d]">Use your own GM Car Rental account.</p>
          {changed === "1" && !message && (
            <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
              Password changed. Sign in with your new password.
            </p>
          )}
          <form action={login} className="mt-7">
            <label htmlFor="username" className="text-sm font-semibold">Username</label>
            <input
              id="username" name="username" type="text" autoComplete="username"
              autoCapitalize="none" spellCheck={false} maxLength={40} required
              aria-describedby={message ? "login-error" : undefined}
              className="mt-2 mb-5 block h-12 w-full rounded-xl border border-[#bbc9c3] px-3 focus:outline-2 focus:outline-[#316953]"
            />
            <label htmlFor="password" className="text-sm font-semibold">Password</label>
            <input
              id="password"
              type="password"
              name="password" maxLength={128}
              autoComplete="current-password"
              required
              aria-describedby={message ? "login-error" : undefined}
              className="mt-2 block h-12 w-full rounded-xl border border-[#bbc9c3] px-3 focus:outline-2 focus:outline-[#316953]"
            />
            {message && <p id="login-error" role="alert" className="mt-3 text-sm text-red-800">{message}</p>}
            <button
              type="submit"
              className="mt-5 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#d3fa62] font-bold hover:bg-[#c4ed48]"
            >
              Sign in <ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>
        </section>
        <Link href="/" className="mx-auto mt-6 flex min-h-11 w-fit items-center gap-2 text-sm text-white hover:underline">
          <ArrowLeft size={16} aria-hidden="true" /> Back to the rental site
        </Link>
      </div>
    </main>
  );
}
