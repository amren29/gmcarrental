import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, LockKeyhole, MapPin, UserRound } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { login } from "@/lib/server/actions";
import styles from "./login.module.css";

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
    <main className={styles.page}>
      <div className={styles.brand}>
        <div className={styles.logo}>
          <Logo />
        </div>
        <div className={styles.art} aria-hidden="true">
          <svg viewBox="0 0 660 470" fill="none" className={styles.route}>
            <circle cx="330" cy="240" r="207" fill="#d3e8db" />
            <circle cx="330" cy="240" r="226" stroke="#bedaca" strokeWidth="1.5" />
            <path d="M75 160C168 -10 268 166 367 94S505 15 563 91"
              stroke="#58937c" strokeWidth="3" strokeLinecap="round" strokeDasharray="6 11" />
            <circle cx="75" cy="160" r="15" fill="#fff" />
            <circle cx="75" cy="160" r="8" fill="#71a635" />
            <path d="M563 96s-24-22-24-38a24 24 0 1 1 48 0c0 16-24 38-24 38Z" fill="#21634f" />
            <circle cx="563" cy="58" r="9" fill="white" />
          </svg>
          <Image className={styles.car} src="/fleet/proton-x50.jpg" width={600} height={308} alt="" unoptimized />
        </div>
        <p className={styles.location}>
          <MapPin size={16} aria-hidden="true" /> Sandakan, Sabah
        </p>
      </div>
      <section className="mx-auto w-full max-w-[440px] self-center px-6 py-10 sm:px-8">
        <h1 className="text-[32px] leading-tight font-extrabold tracking-[-0.045em] sm:text-4xl">Staff sign in</h1>
        <p className="mt-2 text-[15px] text-[#52695f]">Use your own GM Car Rental account.</p>
        {changed === "1" && !message && (
          <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
            Password changed. Sign in with your new password.
          </p>
        )}
        <form action={login} className="mt-8">
          <label htmlFor="username" className="text-sm font-bold">Username</label>
          <div className={styles.field}>
            <UserRound size={19} aria-hidden="true" />
            <input
              id="username" name="username" type="text" autoComplete="username"
              autoCapitalize="none" spellCheck={false} maxLength={40} required
              aria-describedby={message ? "login-error" : undefined}
            />
          </div>
          <label htmlFor="password" className="text-sm font-bold">Password</label>
          <div className={styles.field}>
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              id="password" name="password" type="password" autoComplete="current-password"
              maxLength={128} required
              aria-describedby={message ? "login-error" : undefined}
            />
          </div>
          {message && <p id="login-error" role="alert" className="mb-4 text-sm font-semibold text-red-800">{message}</p>}
          <button
            type="submit"
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#d3fa62] text-[15px] font-bold text-[#102e26] transition-colors hover:bg-[#c4ed48]"
          >
            Sign in <ArrowRight size={17} aria-hidden="true" />
          </button>
        </form>
        <Link href="/" className="mx-auto mt-5 flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-[#52695f] hover:text-[#102e26] hover:underline">
          <ArrowLeft size={16} aria-hidden="true" /> Back to the rental site
        </Link>
      </section>
    </main>
  );
}
