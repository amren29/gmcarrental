import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" aria-label="GM Car Rental home" className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <svg width="66" height="31" viewBox="0 0 66 31" aria-hidden="true" fill="currentColor">
        <g transform="translate(7,2) skewX(-14)">
          <path d="M28 0H10C4 0 0 4 0 10v7c0 6 4 10 10 10h18V11H14v5h7v5H11c-2.5 0-4-1.6-4-4V10c0-2.4 1.5-4 4-4h17Z" />
          <path d="M31 27V0h8l8 13 8-13h8v27h-7V11l-9 14-9-14v16Z" />
        </g>
      </svg>
      <span className="text-[18px] font-extrabold tracking-[-.055em]">Car Rental</span>
    </Link>
  );
}
