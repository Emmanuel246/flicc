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
  primary: "bg-brand text-brand-ink hover:bg-brand-strong hover:text-ink",
  secondary: "bg-raised text-ink border border-line hover:border-brand/60",
  ghost: "text-muted hover:text-ink hover:bg-raised",
  danger: "bg-decline-bg text-decline border border-decline/40 hover:border-decline",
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
        "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors",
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

export function Panel({ className, children, ...rest }: React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={cx("rounded-[var(--radius-card)] border border-line bg-surface p-4 sm:p-5", className)} {...rest}>
      {children}
    </section>
  );
}

export function PanelTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">{children}</h2>
      {aside}
    </div>
  );
}

type Tone = "neutral" | "approve" | "decline" | "warn" | "info" | "brand";
const tones: Record<Tone, string> = {
  neutral: "bg-raised text-muted border-line",
  approve: "bg-approve-bg text-approve border-approve/30",
  decline: "bg-decline-bg text-decline border-decline/30",
  warn: "bg-warn-bg text-warn border-warn/30",
  info: "bg-info/10 text-info border-info/30",
  brand: "bg-brand/10 text-brand border-brand/30",
};

export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase",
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
    <div className="flex items-center gap-2">
      <div role="group" aria-label="Message language" className="inline-flex rounded-lg border border-line bg-raised p-0.5 text-xs">
        {(["en", "pidgin"] as const).map((l) => (
          <button
            key={l}
            onClick={() => setLang(l)}
            aria-pressed={lang === l}
            className={cx(
              "rounded-md px-2.5 py-1 font-semibold transition-colors",
              lang === l ? "bg-brand text-brand-ink" : "text-muted hover:text-ink",
            )}
          >
            {l === "en" ? "EN" : "Pidgin"}
          </button>
        ))}
      </div>
      {lang === "pidgin" && PIDGIN_IS_DRAFT && (
        <Badge tone="warn" title="Pidgin text has not been signed off by a native speaker yet.">
          Pidgin (draft)
        </Badge>
      )}
    </div>
  );
}

export function ExplorerLink({ url, label = "View on Explorer" }: { url: string | null | undefined; label?: string }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-brand underline-offset-4 hover:underline">
      {label}
      <svg aria-hidden viewBox="0 0 20 20" className="size-3.5" fill="currentColor">
        <path d="M11 3h6v6h-2V6.4l-6.3 6.3-1.4-1.4L13.6 5H11V3zM5 5h4v2H5v8h8v-4h2v6H3V5h2z" />
      </svg>
    </a>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "approve" | "decline" | "warn" }) {
  return (
    <div className="rounded-xl border border-line bg-raised/60 p-3">
      <div className="text-xs text-muted">{label}</div>
      <div
        className={cx(
          "tabular mt-1 text-xl font-semibold",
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
    <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-decline/40 bg-decline-bg p-3 text-sm text-decline">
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
  return <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-raised", className)} />;
}

export function NavLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
        active ? "bg-raised text-ink" : "text-muted hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}
