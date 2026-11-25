"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { flicc } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { useAttempts, type ViewAttempt } from "@/lib/attempts";
import { useFeed } from "@/lib/feed";
import { formatAmount, formatToken } from "@/lib/format";
import type { NetworkStats } from "@/lib/schemas";
import { normalizeSerial } from "@/lib/serial";
import { cx } from "@/components/ui";
import s from "./home.module.css";

export default function Home() {
  const { attempts } = useAttempts(null);
  return (
    <div className={s.stage} role="region" aria-label="Flicc overview">
      <Notification attempts={attempts} />
      <Surfaces />
      <Hero />
      <Insights attempts={attempts} />
      <FindCard />
    </div>
  );
}

/* ---------- Latest settled attempt, live from the feed ---------- */
function Notification({ attempts }: { attempts: ViewAttempt[] }) {
  const { reasonText } = useAppState();
  const latest = attempts.find((a) => a.decision !== undefined);
  const approved = latest?.decision === 1;

  let title = "Waiting for the first tap";
  let sub = "The latest payment appears here as soon as it settles.";
  if (latest) {
    title = approved ? "Payment approved" : "Payment declined";
    sub = approved
      ? `${formatToken(latest.amount)} at ${latest.merchantId}`
      : `${formatToken(latest.amount)} at ${latest.merchantId}: ${reasonText(latest.reasonCode ?? 0, latest.messages)}`;
  }
  const time = latest ? new Date(latest.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;

  return (
    <section className={cx("card tone-pink", s.notif)} aria-label="Latest payment">
      <div className={s.toastWrap} aria-live="polite">
        <div className={s.toastLedge} aria-hidden />
        <div className={s.toast}>
          <SparkleDisc className={s.toastIcon} declined={!!latest && !approved} />
          <div className={s.toastText}>
            <div className={s.toastTitle}>{title}</div>
            <div className={s.toastSub}>{sub}</div>
          </div>
          {time && <time className={s.toastTime}>{time}</time>}
        </div>
      </div>
    </section>
  );
}

/* ---------- The four surfaces as chips ---------- */
function Surfaces() {
  return (
    <section className={cx("card tone-mist", s.connect)} aria-label="Surfaces">
      <h2 className={s.h2}>
        Every surface,
        <br />
        one live feed.
      </h2>
      <p className={s.sub}>Kiosk, merchant, dashboard and card</p>

      <span className={cx("chip", s.chipItem, s.chipFloat)} aria-hidden>
        <ContactlessIcon />
        Tap with NFC
      </span>

      <nav className={s.chips} aria-label="Open a surface">
        <Link href="/kiosk" className={cx("chip", s.chipItem)}>
          <KioskIcon />
          Kiosk
        </Link>
        <Link href="/merchant" className={cx("chip", s.chipItem)}>
          <StoreIcon />
          Merchant
        </Link>
        <Link href="/dashboard" className={cx("chip", s.chipItem)}>
          <ChartIcon />
          Dashboard
        </Link>
        <Link href="/card" className={cx("chip", s.chipItem)}>
          <CardIcon />
          My card
        </Link>
        <a
          href="https://explorer.solana.com/?cluster=devnet"
          target="_blank"
          rel="noopener noreferrer"
          className={cx("chip", s.chipItem, s.chipWide)}
        >
          <SolanaIcon />
          Solana Explorer
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={s.ext} aria-hidden>
            <path d="M7 13l6-6M8 7h5v5" />
          </svg>
        </a>
      </nav>
    </section>
  );
}

/* ---------- Hero ---------- */
function Hero() {
  return (
    <section className={cx("card tone-lime", s.automate)} aria-label="Tap to pay">
      <div className={s.copy}>
        <h2 className={s.h2}>
          <span className={s.g}>Tap</span> to pay.
          <br />
          Settled on Solana.
        </h2>
        <p className={s.sub}>One tap moves fUSDC from the card vault to the merchant in a single transaction.</p>
        <Link href="/kiosk" className={s.cta}>
          Open the kiosk
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M3 8h10M9 4l4 4-4 4" />
          </svg>
        </Link>
      </div>

      {/* Decorative illustration: a merchant screen, a kiosk screen and a card tapping it. */}
      <div className={s.illo} aria-hidden>
        <div className={cx(s.win, s.winBack)}>
          <div className={s.winBar}>
            <i />
            <i />
            <i />
          </div>
          <div className={s.winBody}>
            <div className={s.strip} />
            <div className={s.skel}>
              <i style={{ width: "62%" }} />
              <i style={{ width: "84%" }} />
              <i style={{ width: "48%" }} />
            </div>
          </div>
        </div>
        <div className={cx(s.win, s.winFront)}>
          <div className={s.winBar}>
            <i />
            <i />
            <i />
          </div>
          <div className={s.winBody}>
            <div className={s.strip} />
            <div className={s.winContent}>
              <ContactlessIcon />
            </div>
          </div>
        </div>
        <div className={s.pillWf}>
          <span className={s.tick}>
            <svg viewBox="0 0 16 16" fill="none" stroke="#161616" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
          </span>
          Settled in one transaction
        </div>
        <div className={s.pillAi}>
          <DualSparkle />
          <div className={s.aiText}>
            Risk scored
            <span>8 signals, plain reason</span>
          </div>
        </div>
        <div className={cx("grad-gold", s.tapCard)}>
          <ContactlessIcon />
        </div>
      </div>
    </section>
  );
}

/* ---------- Network insights: decisions by reason code ---------- */
const COLUMNS: { code: number; label: string }[] = [
  { code: 1, label: "LOCK" },
  { code: 2, label: "BAL" },
  { code: 3, label: "LIM" },
  { code: 4, label: "RISK" },
  { code: 5, label: "VEL" },
  { code: 6, label: "SHOP" },
  { code: 7, label: "RPLY" },
  { code: 0, label: "OK" },
];
const CHART_H = 265;
const MIN_H = 30;

function Insights({ attempts }: { attempts: ViewAttempt[] }) {
  const { onSettled } = useFeed();
  const [stats, setStats] = useState<NetworkStats | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const load = () =>
      flicc
        .networkStats()
        .then((v) => {
          setStats(v);
          setError(false);
        })
        .catch(() => setError(true));
    load();
    const off = onSettled(() => setTimeout(load, 400));
    const t = setInterval(load, 20_000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [onSettled]);

  const counts = useMemo(() => {
    const c = new Map<number, number>();
    for (const a of attempts) if (a.reasonCode !== undefined) c.set(a.reasonCode, (c.get(a.reasonCode) ?? 0) + 1);
    return c;
  }, [attempts]);
  const max = Math.max(1, ...COLUMNS.map((col) => counts.get(col.code) ?? 0));
  const label = `Attempts by decision: ${COLUMNS.map((c) => `${c.label} ${counts.get(c.code) ?? 0}`).join(", ")}`;

  return (
    <section className={cx("card tone-peach", s.insights)} aria-label="Network insights">
      <span className={s.tag}>Network volume</span>
      <h2 className={s.h2}>
        {stats ? formatAmount(stats.volume) : error ? "—" : "…"}
        <span className={s.unit}>fUSDC</span>
      </h2>
      <p className={s.sub}>
        {stats
          ? `settled · ${stats.approved} approved, ${stats.declined} declined`
          : error
            ? "Stats unavailable: the API is not reachable."
            : "Loading network stats…"}
      </p>

      <div className={s.chart} role="img" aria-label={label}>
        {COLUMNS.map((col) => {
          const n = counts.get(col.code) ?? 0;
          const hot = col.code === 0;
          const h = MIN_H + (n / max) * (CHART_H - MIN_H);
          return (
            <div key={col.code} className={s.col} title={`Code ${col.code}: ${n}`}>
              <div className={cx(s.bar, hot && s.barHot)} style={{ height: `calc(var(--u) * ${h.toFixed(1)})` }}>
                {n}
              </div>
              <div className={s.day}>{col.label}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Find a card by serial ---------- */
function FindCard() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const serial = normalizeSerial(value);
    if (!serial) {
      setError("Enter 7 bytes: 14 hex characters, colons optional.");
      return;
    }
    router.push(`/card?serial=${serial}`);
  };

  return (
    <section className={cx("card tone-lavender", s.search)} aria-label="Find a card">
      <h2 className={s.h2}>
        Find any card
        <br />
        instantly
      </h2>
      <form className={s.bar2} onSubmit={submit} role="search">
        <span className={s.mag} aria-hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="#121212" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="10.5" cy="10.5" r="7.1" />
            <path d="M15.8 15.8L21 21" />
          </svg>
        </span>
        <label htmlFor="home-serial" className="sr-only">
          Card serial
        </label>
        <input
          id="home-serial"
          className={s.input}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          placeholder="Card serial, e.g. 04:a1:b2:c3:d4:e5:f6"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? "home-serial-err" : undefined}
        />
        <button type="submit" className={s.go} disabled={!value.trim()} aria-label="Open card">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M3 8h10M9 4l4 4-4 4" />
          </svg>
        </button>
        {error && (
          <p id="home-serial-err" className={s.searchErr} role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}

/* ---------- Icons ---------- */
function SparkleDisc({ className, declined }: { className?: string; declined?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <mask id="spark-hole">
          <rect width="24" height="24" fill="#fff" />
          <path d="M12 5.2c.5 3.4 1.9 5 5.3 5.5v.6c-3.4.5-4.8 2.1-5.3 5.5h-.6c-.5-3.4-1.9-5-5.3-5.5v-.6c3.4-.5 4.8-2.1 5.3-5.5z" fill="#000" />
        </mask>
      </defs>
      <circle cx="12" cy="12" r="12" fill={declined ? "#b3243e" : "#0d0d0d"} mask="url(#spark-hole)" />
    </svg>
  );
}

function DualSparkle() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M17.5 2.5c.3 2 1.1 2.8 3 3.1-1.9.3-2.7 1.1-3 3.1-.3-2-1.1-2.8-3-3.1 1.9-.3 2.7-1.1 3-3.1z" fill="#eff4e6" stroke="#4f7433" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9.5 6c.6 4.2 2.3 6 6.5 6.6-4.2.6-5.9 2.4-6.5 6.6C8.9 15 7.2 13.2 3 12.6 7.2 12 8.9 10.2 9.5 6z" fill="#eff4e6" stroke="#4f7433" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

function ContactlessIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M8.5 9a4.5 4.5 0 0 1 0 6" />
      <path d="M12 6.5a8 8 0 0 1 0 11" />
      <path d="M15.5 4a11.5 11.5 0 0 1 0 16" />
      <path d="M5 11a1.5 1.5 0 0 1 0 2" />
    </svg>
  );
}

function KioskIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <rect x="4" y="2" width="16" height="20" rx="4" fill="#5f8b3e" />
      <rect x="7" y="5" width="10" height="7" rx="1.5" fill="#e9f0c4" />
      <circle cx="12" cy="17" r="2" fill="#e9f0c4" />
    </svg>
  );
}

function StoreIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M3 9l1.6-5h14.8L21 9z" fill="#e7b208" />
      <rect x="4" y="9" width="16" height="12" rx="2" fill="#f2c94c" />
      <rect x="10" y="14" width="4" height="7" fill="#6a8f33" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <rect x="2" y="2" width="20" height="20" rx="6" fill="#cfcdea" />
      <rect x="6" y="12" width="3" height="6" rx="1.2" fill="#3f3c94" />
      <rect x="10.5" y="8" width="3" height="10" rx="1.2" fill="#3f3c94" />
      <rect x="15" y="5" width="3" height="13" rx="1.2" fill="#e7b208" />
    </svg>
  );
}

function CardIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <defs>
        <linearGradient id="chip-card" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2b705" />
          <stop offset="1" stopColor="#3d7a3e" />
        </linearGradient>
      </defs>
      <rect x="2" y="5" width="20" height="14" rx="3" fill="url(#chip-card)" />
      <rect x="5" y="9" width="5" height="4" rx="1" fill="#fff" opacity=".85" />
    </svg>
  );
}

function SolanaIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <defs>
        <linearGradient id="sol" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#9945ff" />
          <stop offset="1" stopColor="#14f195" />
        </linearGradient>
      </defs>
      <path d="M6 5h15l-3 3H3zM3 10.5h15l3 3H6zM6 16h15l-3 3H3z" fill="url(#sol)" />
    </svg>
  );
}
