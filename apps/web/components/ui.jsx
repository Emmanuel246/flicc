"use client";
import Link from "next/link";
import { forwardRef, useEffect, useId, useRef, useState } from "react";
import { useAppState } from "@/lib/app-state";
import { PIDGIN_IS_DRAFT } from "@/lib/shared";
export function cx(...parts) {
    return parts.filter(Boolean).join(" ");
}
const variants = {
    primary: "bg-ink text-bg hover:opacity-90 shadow-[0_4px_14px_rgb(20_20_20/0.18)]",
    secondary: "chip text-ink hover:bg-raised",
    ghost: "text-muted hover:text-ink hover:bg-raised",
    danger: "bg-decline-bg text-decline shadow-[0_0_0_2px_rgb(179_36_62/0.18)] hover:shadow-[0_0_0_2px_rgb(179_36_62/0.5)]",
};
export const Button = forwardRef(function Button({ variant = "primary", loading, size = "md", className, children, disabled, ...rest }, ref) {
    return (<button ref={ref} disabled={disabled || loading} aria-busy={loading || undefined} className={cx("inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-[-0.01em] transition-[background,box-shadow,color]", "disabled:cursor-not-allowed disabled:opacity-50", size === "lg" && "h-14 px-6 text-base", size === "md" && "h-11 px-4 text-sm", size === "sm" && "h-9 px-3 text-xs", variants[variant], className)} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>);
});
export function Spinner({ className }) {
    return (<span aria-hidden className={cx("inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent", className)}/>);
}
export function Panel({ className, children, tone = "paper", ...rest }) {
    return (<section className={cx("card p-5 sm:p-6", `tone-${tone}`, className)} {...rest}>
      {children}
    </section>);
}
export function PanelTitle({ children, aside }) {
    return (<div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-[15px] font-extrabold tracking-[-0.02em] text-ink">{children}</h2>
      {aside}
    </div>);
}
export function InfoTip({ children, label = "More information" }) {
    const id = useId();
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState(null);
    const hovered = useRef(false);
    const triggerRef = useRef(null);
    const tooltipRef = useRef(null);
    const place = () => {
        const trigger = triggerRef.current;
        const tooltip = tooltipRef.current;
        if (!trigger || !tooltip) return;
        const anchor = trigger.getBoundingClientRect();
        const box = tooltip.getBoundingClientRect();
        const margin = 12;
        const left = Math.max(margin, Math.min(anchor.left + anchor.width / 2 - box.width / 2, window.innerWidth - box.width - margin));
        let top = anchor.bottom + 8;
        if (top + box.height > window.innerHeight - margin) {
            const above = anchor.top - box.height - 8;
            top = above >= margin ? above : Math.max(margin, window.innerHeight - box.height - margin);
        }
        setPosition({ left, top });
    };
    useEffect(() => {
        if (!open) return undefined;
        place();
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        return () => {
            window.removeEventListener("resize", place);
            window.removeEventListener("scroll", place, true);
        };
    }, [open, children]);
    const dismissIfOutside = (event) => {
        if (event.relatedTarget instanceof Node && tooltipRef.current?.contains(event.relatedTarget)) return;
        setOpen(false);
    };
    return (<span className="inline-flex align-middle" onMouseEnter={() => { hovered.current = true; setOpen(true); }} onMouseLeave={(event) => { hovered.current = false; dismissIfOutside(event); }}>
      <button ref={triggerRef} type="button" aria-label={label} aria-expanded={open} aria-describedby={id} onPointerDown={(event) => event.preventDefault()} onClick={(event) => setOpen(event.detail === 0 || hovered.current ? true : (value) => !value)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(event) => { if (event.key === "Escape") { setOpen(false); event.currentTarget.blur(); } }} className="inline-grid size-5 place-items-center rounded-full text-muted/75 transition hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand" title={label}>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="10" cy="10" r="7.25"/><path d="M10 9v4M10 6.5h.01" strokeLinecap="round"/></svg>
      </button>
      <span ref={tooltipRef} id={id} role="tooltip" style={{ position: "fixed", left: position?.left ?? 12, top: position?.top ?? 12, visibility: position && open ? "visible" : "hidden" }} className={cx("z-[100] w-64 max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-xl border border-[#c9aa75] bg-[#f5deb3] p-3 text-left text-xs font-normal leading-relaxed text-[#2b2418] shadow-lg", open ? "block" : "hidden")}>
        {children}
      </span>
    </span>);
}
const tones = {
    neutral: "bg-raised/80 text-muted border-black/5",
    approve: "bg-approve-bg text-approve border-approve/15",
    decline: "bg-decline-bg text-decline border-decline/15",
    warn: "bg-warn-bg text-warn border-warn/15",
    info: "bg-[#e6e5f5] text-info border-info/15",
    brand: "bg-[#e9f0d8] text-brand border-brand/15",
};
export function Badge({ tone = "neutral", children, className, title }) {
    return (<span title={title} className={cx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[-0.005em]", tones[tone], className)}>
      {children}
    </span>);
}
export function MockBadge() {
    const { mode } = useAppState();
    if (mode !== "mock")
        return null;
    return (<Badge tone="warn" title="Chain mode is mock: no devnet transactions are sent.">
      Mock
    </Badge>);
}
export function SimulatedBadge() {
    return (<Badge tone="info" title="This tap was simulated in the UI, not read from a physical card.">
      Simulated tap
    </Badge>);
}
export function DemoBadge() {
    return (<Badge tone="warn" title="Custodial demo wallet. Keys are derived server-side.">
      Demo · custodial
    </Badge>);
}
export function DecisionBadge({ decision }) {
    if (decision === undefined)
        return <Badge tone="neutral">Pending</Badge>;
    return decision === 1 ? <Badge tone="approve">Approved</Badge> : <Badge tone="decline">Declined</Badge>;
}
export function LangToggle() {
    const { lang, setLang } = useAppState();
    return (<div className="flex items-center gap-1.5 sm:gap-2">
      <div role="group" aria-label="Message language" className="chip inline-flex rounded-full p-0.5 text-xs">
        {["en", "pidgin"].map((l) => (<button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={cx("rounded-full px-3 py-1 font-semibold transition-colors", lang === l ? "bg-ink text-bg" : "text-muted hover:text-ink")}>
            {l === "en" ? "EN" : "Pidgin"}
          </button>))}
      </div>
      {lang === "pidgin" && PIDGIN_IS_DRAFT && (<Badge tone="warn" title="Pidgin text has not been signed off by a native speaker yet.">
          <span className="sm:hidden">Draft</span>
          <span className="hidden sm:inline">Pidgin (draft)</span>
        </Badge>)}
    </div>);
}
export function ExplorerLink({ url, label = "View on Explorer" }) {
    if (!url)
        return null;
    return (<a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong underline-offset-4 hover:underline">
      {label}
      <svg aria-hidden viewBox="0 0 20 20" className="size-3.5" fill="currentColor">
        <path d="M11 3h6v6h-2V6.4l-6.3 6.3-1.4-1.4L13.6 5H11V3zM5 5h4v2H5v8h8v-4h2v6H3V5h2z"/>
      </svg>
    </a>);
}
export function Stat({ label, value, sub, tone }) {
    return (<div className="ring-soft rounded-2xl bg-raised/75 p-3.5">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={cx("tabular mt-1 text-[22px] font-extrabold tracking-[-0.03em]", tone === "approve" && "text-approve", tone === "decline" && "text-decline", tone === "warn" && "text-warn")}>
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
    </div>);
}
export function ErrorNote({ message, onRetry }) {
    return (<div role="alert" className="flex items-start justify-between gap-3 rounded-2xl bg-decline-bg p-3 text-sm text-decline shadow-[0_0_0_2px_rgb(179_36_62/0.12)]">
      <span>{message}</span>
      {onRetry && (<button onClick={onRetry} className="shrink-0 font-semibold underline underline-offset-4">
          Retry
        </button>)}
    </div>);
}
export function Empty({ children }) {
    return <div className="rounded-2xl border border-dashed border-black/10 bg-raised/40 p-6 text-center text-sm text-muted">{children}</div>;
}
export function Skeleton({ className }) {
    return <div className={cx("animate-pulse rounded-2xl bg-raised/60", className)}/>;
}
export function NavLink({ href, active, children, className }) {
    return (<Link href={href} aria-current={active ? "page" : undefined} className={cx("flex rounded-full px-3.5 py-1.5 text-sm font-semibold tracking-[-0.01em] transition-colors", active ? "bg-ink text-bg" : "text-muted hover:text-ink hover:bg-raised", className)}>
      {children}
    </Link>);
}
