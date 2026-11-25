"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { useAppState } from "@/lib/app-state";
import { PIDGIN_IS_DRAFT } from "@/lib/shared";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-black shadow-[0_4px_14px_rgb(20_20_20/0.18)]",
  secondary: "chip text-ink hover:bg-white",
  ghost: "text-muted hover:text-ink hover:bg-white/70",
  danger: "bg-decline-bg text-decline shadow-[0_0_0_2px_rgb(179_36_62/0.18)] hover:shadow-[0_0_0_2px_rgb(179_36_62/0.5)]",
};

export const Button = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; loading?: boolean; size?: "md" | "lg" | "sm" }
>(function Button({ variant = "primary", loading, size = "md", className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-[-0.01em] transition-[background,box-shadow,color]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        size === "lg" && "h-14 px-6 text-base",
        size === "md" && "h-11 px-4 text-sm",
        size === "sm" && "h-9 px-3 text-xs",
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
});

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx("inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent", className)}
    />
  );
}

export type CardTone = "paper" | "pink" | "mist" | "lime" | "peach" | "lavender";

export function Panel({ className, children, tone = "paper", ...rest }: React.HTMLAttributes<HTMLElement> & { tone?: CardTone }) {
  return (
    <section className={cx("card p-5 sm:p-6", `tone-${tone}`, className)} {...rest}>
      {children}
    </section>
  );
}

export function PanelTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-[15px] font-extrabold tracking-[-0.02em] text-ink">{children}</h2>
      {aside}
    </div>
  );
}

type Tone = "neutral" | "approve" | "decline" | "warn" | "info" | "brand";
const tones: Record<Tone, string> = {
  neutral: "bg-white/80 text-muted border-black/5",
  approve: "bg-approve-bg text-approve border-approve/15",
  decline: "bg-decline-bg text-decline border-decline/15",
  warn: "bg-warn-bg text-warn border-warn/15",
  info: "bg-[#e6e5f5] text-info border-info/15",
  brand: "bg-[#e9f0d8] text-brand border-brand/15",
};

export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[-0.005em]",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function MockBadge() {
  const { mode } = useAppState();
  if (mode !== "mock") return null;
  return (
    <Badge tone="warn" title="Chain mode is mock: no devnet transactions are sent.">
      Mock
    </Badge>
  );
}

export function SimulatedBadge() {
  return (
    <Badge tone="info" title="This tap was simulated in the UI, not read from a physical card.">
      Simulated tap
    </Badge>
  );
}

export function DemoBadge() {
  return (
    <Badge tone="warn" title="Custodial demo wallet. Keys are derived server-side.">
      Demo · custodial
    </Badge>
  );
}

export function DecisionBadge({ decision }: { decision: number | undefined }) {
  if (decision === undefined) return <Badge tone="neutral">Pending</Badge>;
  return decision === 1 ? <Badge tone="approve">Approved</Badge> : <Badge tone="decline">Declined</Badge>;
}

export function LangToggle() {
  const { lang, setLang } = useAppState();
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <div role="group" aria-label="Message language" className="chip inline-flex rounded-full p-0.5 text-xs">
        {(["en", "pidgin"] as const).map((l) => (
          <button
            key={l}
            onClick={() => setLang(l)}
            aria-pressed={lang === l}
            className={cx(
              "rounded-full px-3 py-1 font-semibold transition-colors",
              lang === l ? "bg-ink text-white" : "text-muted hover:text-ink",
            )}
          >
            {l === "en" ? "EN" : "Pidgin"}
          </button>
        ))}
      </div>
      {lang === "pidgin" && PIDGIN_IS_DRAFT && (
        <Badge tone="warn" title="Pidgin text has not been signed off by a native speaker yet.">
          <span className="sm:hidden">Draft</span>
          <span className="hidden sm:inline">Pidgin (draft)</span>
        </Badge>
      )}
    </div>
  );
}

export function ExplorerLink({ url, label = "View on Explorer" }: { url: string | null | undefined; label?: string }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong underline-offset-4 hover:underline">
      {label}
      <svg aria-hidden viewBox="0 0 20 20" className="size-3.5" fill="currentColor">
        <path d="M11 3h6v6h-2V6.4l-6.3 6.3-1.4-1.4L13.6 5H11V3zM5 5h4v2H5v8h8v-4h2v6H3V5h2z" />
      </svg>
    </a>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "approve" | "decline" | "warn" }) {
  return (
    <div className="ring-soft rounded-2xl bg-white/75 p-3.5">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div
        className={cx(
          "tabular mt-1 text-[22px] font-extrabold tracking-[-0.03em]",
          tone === "approve" && "text-approve",
          tone === "decline" && "text-decline",
          tone === "warn" && "text-warn",
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-2xl bg-decline-bg p-3 text-sm text-decline shadow-[0_0_0_2px_rgb(179_36_62/0.12)]">
      <span>{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 font-semibold underline underline-offset-4">
          Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-black/10 bg-white/40 p-6 text-center text-sm text-muted">{children}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-2xl bg-white/60", className)} />;
}

export function NavLink({ href, active, children, className }: { href: string; active: boolean; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex rounded-full px-3.5 py-1.5 text-sm font-semibold tracking-[-0.01em] transition-colors",
        active ? "bg-ink text-white" : "text-muted hover:text-ink hover:bg-white/70",
        className,
      )}
    >
      {children}
    </Link>
  );
}
