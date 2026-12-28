import type { ReactNode } from "react";

/** Small line illustrations (64x48) drawn for each calculator. Decorative; the title carries the meaning. */
const ART: Record<string, ReactNode> = {
  "dose-calculator": (
    <>
      <rect x="14" y="16" width="36" height="16" rx="8" transform="rotate(-30 32 24)" />
      <path d="M26.5 14.4l11 19" />
      <path d="M8 42h10M12 38v8" />
    </>
  ),
  dilution: (
    <>
      <path d="M24 6h16M26 6v12L16 38a4 4 0 0 0 3.5 6h25a4 4 0 0 0 3.5-6L38 18V6" />
      <path d="M20 31h24" />
      <path d="M32 24v-3" />
    </>
  ),
  "dehydration-deficit": (
    <>
      <path d="M32 4c-8 10-13 16-13 23a13 13 0 0 0 26 0c0-7-5-13-13-23z" />
      <path d="M22 29c3 2 6 2 10 0s7-2 10 0" />
    </>
  ),
  "daily-fluid-need": (
    <>
      <rect x="18" y="4" width="28" height="30" rx="7" />
      <path d="M26 4V2h12v2M24 20c3 2 5 2 8 0s5-2 8 0M32 34v10" />
    </>
  ),
  "infusion-rate": (
    <>
      <rect x="6" y="6" width="22" height="26" rx="6" />
      <path d="M14 22c2 1.5 4 1.5 6 0M17 32v6h22" />
      <circle cx="48" cy="38" r="10" />
      <path d="M48 32v6l4 2" />
    </>
  ),
  "drip-rate": (
    <>
      <path d="M32 2v6" />
      <rect x="22" y="8" width="20" height="24" rx="5" />
      <path d="M32 14c-3.5 4-3.5 7 0 7s3.5-3 0-7z" />
      <path d="M32 32v14" />
    </>
  ),
  cri: (
    <>
      <rect x="10" y="17" width="30" height="14" rx="3" />
      <path d="M10 24H4M4 19v10M40 24h18M18 17v4M25 17v4M32 17v4" />
      <path d="M44 38c3 0 5-2 7-5" />
    </>
  ),
  "flock-water-dose": (
    <>
      <ellipse cx="26" cy="28" rx="15" ry="10" />
      <circle cx="43" cy="17" r="5" />
      <path d="M48 17l6 2M23 38v6M30 38v6M12 25l-6-4" />
      <path d="M56 30c-3 4-3 7 0 7s3-3 0-7z" />
    </>
  ),
  "withdrawal-date": (
    <>
      <rect x="10" y="9" width="44" height="34" rx="5" />
      <path d="M10 19h44M20 4v8M44 4v8M23 31l6 6 12-12" />
    </>
  ),
  "energy-need": (
    <>
      <path d="M10 24h44l-4 14a5 5 0 0 1-5 4H19a5 5 0 0 1-5-4z" />
      <path d="M17 24c1-7 7-10 12-8 3-6 14-5 15 1 3 0 5 3 5 7" />
      <path d="M26 33h12" />
    </>
  ),
  "body-surface-area": (
    <>
      <rect x="12" y="6" width="36" height="36" rx="4" />
      <path d="M12 18h36M12 30h36M24 6v36M36 6v36" />
      <path d="M54 6v36M51 9l3-3 3 3M51 39l3 3 3-3" />
    </>
  ),
  "fluid-additive": (
    <>
      <rect x="10" y="6" width="24" height="30" rx="6" />
      <path d="M22 36v8M15 22c3 2 4 2 7 0s4-2 7 0" />
      <path d="M48 14v12M42 20h12" />
    </>
  ),
  "potassium-rate": (
    <>
      <path d="M4 26h12l4-12 7 24 6-18 4 6h23" />
      <circle cx="50" cy="12" r="6" />
      <path d="M47 12h6M50 9v6" />
    </>
  ),
  "transfusion-volume": (
    <>
      <path d="M24 6c-7 9-11 14-11 20a11 11 0 0 0 22 0c0-6-4-11-11-20z" />
      <path d="M24 21v10M19 26h10" />
      <path d="M44 32V14M39 19l5-5 5 5M38 40h14" />
    </>
  ),
  "dose-sheet": (
    <>
      <rect x="14" y="4" width="36" height="40" rx="5" />
      <path d="M21 14h3M21 23h3M21 32h3M29 14h14M29 23h14M29 32h9" />
    </>
  ),
  "unit-converter": (
    <>
      <path d="M12 16h38M43 9l7 7-7 7M52 34H14M21 27l-7 7 7 7" />
    </>
  ),
};

const FALLBACK = (
  <>
    <rect x="16" y="6" width="32" height="36" rx="5" />
    <path d="M23 14h18M23 24h4M31 24h4M39 24h2M23 32h4M31 32h4M39 32h2" />
  </>
);

/** Drawn in the accent ink: the illustrations are the one place the calculators carry colour. */
export function CalcArt({ slug, className = "h-12 w-16" }: { slug: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 64 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 text-primary ${className}`}
    >
      {ART[slug] ?? FALLBACK}
    </svg>
  );
}
