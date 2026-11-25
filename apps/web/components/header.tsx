"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { useFeed } from "@/lib/feed";
import { LangToggle, MockBadge, NavLink, cx } from "./ui";
import { ThemeToggle } from "./theme-toggle";

const ROUTES = [
  { href: "/kiosk", label: "Kiosk" },
  { href: "/merchant", label: "Merchant" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/card", label: "Card" },
];

export function Header() {
  const pathname = usePathname();
  const { health } = useAppState();
  const { status } = useFeed();

  return (
    <header className="sticky top-0 z-30 bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1400px] items-center gap-x-3 px-4 py-3 sm:gap-x-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-[17px] font-extrabold tracking-[-0.03em]">
          <Logo />
          <span>Flicc</span>
        </Link>
        <MockBadge />
        <nav aria-label="Main" className="chip hidden gap-0.5 rounded-full p-1 md:flex">
          {ROUTES.map((r) => (
            <NavLink key={r.href} href={r.href} active={pathname?.startsWith(r.href) ?? false}>
              {r.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <StatusDots apiOk={health.kind === "ok"} apiLoading={health.kind === "loading"} feed={status} />
          <LangToggle />
          <ThemeToggle />
        </div>
      </div>
      {/* Phones and small tablets: full-width segmented nav, no sideways scroll. */}
      <div className="px-4 pb-3 md:hidden">
        <nav aria-label="Main" className="chip grid grid-cols-4 gap-0.5 rounded-full p-1">
          {ROUTES.map((r) => (
            <NavLink key={r.href} href={r.href} active={pathname?.startsWith(r.href) ?? false} className="justify-center px-1 text-center">
              {r.label}
            </NavLink>
          ))}
        </nav>
      </div>
      {health.kind === "down" && (
        <div role="alert" className="bg-decline-bg px-4 py-2 text-center text-sm font-medium text-decline">
          API unreachable: {health.message}
        </div>
      )}
    </header>
  );
}

function StatusDots({ apiOk, apiLoading, feed }: { apiOk: boolean; apiLoading: boolean; feed: string }) {
  const feedOk = feed === "open";
  return (
    <div className="hidden items-center gap-3 text-xs text-muted lg:flex">
      <span className="flex items-center gap-1.5" title={apiOk ? "API reachable" : "API not reachable"}>
        <Dot ok={apiOk} pending={apiLoading} /> API
      </span>
      <span className="flex items-center gap-1.5" title={`Live feed: ${feed}`}>
        <Dot ok={feedOk} pending={!feedOk} /> Feed
      </span>
    </div>
  );
}

function Dot({ ok, pending }: { ok: boolean; pending?: boolean }) {
  return (
    <span
      aria-hidden
      className={cx("inline-block size-2 rounded-full", ok ? "bg-approve" : pending ? "bg-warn animate-pulse" : "bg-decline")}
    />
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx("size-7", className)} aria-hidden>
      <defs>
        <linearGradient id="flicc-logo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2b705" />
          <stop offset="0.52" stopColor="#a8a422" />
          <stop offset="1" stopColor="#3d7a3e" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="10" fill="url(#flicc-logo)" />
      <path d="M11 10h11M11 16h8M11 10v13" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M22 18.5a5 5 0 0 1 0 6" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
