"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { useFeed } from "@/lib/feed";
import { LangToggle, MockBadge, NavLink, cx } from "./ui";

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
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Logo />
          <span>Flicc</span>
        </Link>
        <MockBadge />
        <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {ROUTES.map((r) => (
            <NavLink key={r.href} href={r.href} active={pathname?.startsWith(r.href) ?? false}>
              {r.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <StatusDots apiOk={health.kind === "ok"} apiLoading={health.kind === "loading"} feed={status} />
          <LangToggle />
        </div>
      </div>
      {health.kind === "down" && (
        <div role="alert" className="border-t border-decline/40 bg-decline-bg px-4 py-2 text-center text-sm text-decline">
          API unreachable: {health.message}
        </div>
      )}
    </header>
  );
}

function StatusDots({ apiOk, apiLoading, feed }: { apiOk: boolean; apiLoading: boolean; feed: string }) {
  const feedOk = feed === "open";
  return (
    <div className="hidden items-center gap-3 text-xs text-muted sm:flex">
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
      <rect width="32" height="32" rx="9" fill="var(--color-brand)" />
      <path d="M11 10h11M11 16h8M11 10v13" stroke="var(--color-brand-ink)" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M22 18.5a5 5 0 0 1 0 6" stroke="var(--color-brand-ink)" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
