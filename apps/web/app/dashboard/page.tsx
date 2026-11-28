"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage, flicc } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { useAttempts } from "@/lib/attempts";
import { useFeed } from "@/lib/feed";
import { formatAmount, formatMs, formatSerial, formatToken } from "@/lib/format";
import type { AttackResult, Merchant, NetworkStats } from "@/lib/schemas";
import type { ViewAttempt } from "@/lib/attempts";
import { generateSerial, normalizeSerial } from "@/lib/serial";
import { parseAmount } from "@/lib/format";
import { DEMO_CARDS, reasonFor, type AttackType } from "@/lib/shared";
import { AttemptRow } from "@/components/attempt-list";
import { RuleFlags, ScoreMeter, SignalBars } from "@/components/attempt-detail";
import { RiskScatter } from "@/components/risk-scatter";
import { Badge, Button, DecisionBadge, Empty, ErrorNote, ExplorerLink, MockBadge, Panel, PanelTitle, SimulatedBadge, Skeleton, Stat, cx } from "@/components/ui";

export default function DashboardPage() {
  const { attempts, loading, error, reload } = useAttempts(null);
  const { stats, statsError, refreshStats } = useNetworkStats();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attackRunning, setAttackRunning] = useState<AttackType | null>(null);
  // Default explanation: the last declined attempt (PRD 6.3 "Why it was stopped").
  const selected =
    attempts.find((a) => a.attemptId === selectedId) ??
    attempts.find((a) => a.decision === 0 && a.scoreBps !== undefined) ??
    attempts.find((a) => a.scoreBps !== undefined) ??
    null;

  const refreshAll = useCallback(() => {
    reload();
    refreshStats();
    setSelectedId(null);
  }, [reload, refreshStats]);

  return (
    <div className="space-y-5">
      {attackRunning && (
        <div
          role="status"
          className="fixed inset-x-0 top-[72px] z-40 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-full bg-warn-bg px-4 py-2 text-sm font-bold text-warn shadow-[0_0_0_2px_rgb(138_90_0/0.25),0_8px_24px_rgb(0_0_0/0.12)]"
        >
          <span className="size-2 animate-pulse rounded-full bg-warn" />
          Simulation running: {attackRunning.replace("_", " ")} attack
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em]">Network dashboard</h1>
          <MockBadge />
        </div>
        <LiveIndicator />
      </div>

      <Counters stats={stats} attempts={attempts} error={statsError} onRetry={refreshStats} />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <MoneyInTransit attempts={attempts} />
          <Panel tone="lavender">
            <PanelTitle>Risk scores</PanelTitle>
            {loading && attempts.length === 0 ? (
              <Skeleton className="h-48" />
            ) : attempts.some((a) => a.scoreBps !== undefined) ? (
              <RiskScatter attempts={attempts} selectedId={selected?.attemptId ?? null} onSelect={setSelectedId} />
            ) : (
              <Empty>No scored attempts yet. Take a tap at the kiosk or run an attack below.</Empty>
            )}
          </Panel>
          <Panel tone="peach">
            <PanelTitle aside={selected && <span className="font-mono text-xs text-faint">{selected.attemptId}</span>}>
              {selected?.decision === 0 ? "Why it was stopped" : "Why this decision"}
            </PanelTitle>
            {selected ? <Explanation a={selected} /> : <Empty>Select an attempt to see its risk signals.</Empty>}
          </Panel>
          <SimulateTap />
          <AttackSimulator onDone={refreshAll} onRunning={setAttackRunning} />
        </div>

        <Panel tone="paper" className="lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
          <PanelTitle aside={<Button variant="ghost" size="sm" onClick={refreshAll}>Refresh</Button>}>Live feed</PanelTitle>
          {error && <ErrorNote message={error} onRetry={reload} />}
          {loading && attempts.length === 0 ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : attempts.length === 0 ? (
            <Empty>Waiting for the first tap…</Empty>
          ) : (
            <ul className="space-y-1">
              {attempts.slice(0, 100).map((a) => (
                <AttemptRow key={a.attemptId} a={a} show="both" selected={a.attemptId === selected?.attemptId} onSelect={() => setSelectedId(a.attemptId)} />
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function useNetworkStats() {
  const { onSettled } = useFeed();
  const [stats, setStats] = useState<NetworkStats | null>(null);
  const [statsError, setError] = useState<string | null>(null);
  const refreshStats = useCallback(() => {
    flicc
      .networkStats()
      .then((s) => {
        setStats(s);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(() => {
    refreshStats();
    const t = setInterval(refreshStats, 20_000); // fallback; the feed drives updates
    return () => clearInterval(t);
  }, [refreshStats]);
  useEffect(() => onSettled(() => setTimeout(refreshStats, 400)), [onSettled, refreshStats]);
  return { stats, statsError, refreshStats };
}

function LiveIndicator() {
  const { status, eventCount } = useFeed();
  return (
    <div className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
      <span className={cx("size-2 rounded-full", status === "open" ? "bg-approve" : "animate-pulse bg-warn")} />
      {status === "open" ? `Live · ${eventCount} events` : status === "connecting" ? "Connecting to feed…" : "Reconnecting to feed…"}
    </div>
  );
}

function Counters({
  stats,
  attempts,
  error,
  onRetry,
}: {
  stats: NetworkStats | null;
  attempts: ViewAttempt[];
  error: string | null;
  onRetry: () => void;
}) {
  // Kept from fraud: declined amounts for codes 4 and 5 (same rule as the merchant summary), seed rows excluded.
  const kept = attempts
    .filter((a) => a.decision === 0 && (a.reasonCode === 4 || a.reasonCode === 5) && a.source !== "seed")
    .reduce((sum, a) => sum + a.amount, 0);
  if (error && !stats) return <ErrorNote message={error} onRetry={onRetry} />;
  if (!stats)
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      <Stat label="Settled volume" value={formatAmount(stats.volume)} sub="fUSDC" />
      <Stat
        label="Transactions"
        value={stats.count.toLocaleString()}
        sub={
          <span>
            <span className="text-approve">{stats.approved} approved</span> · <span className="text-decline">{stats.declined} declined</span>
          </span>
        }
      />
      <Stat label="Avg settle time" value={formatMs(stats.avgConfirmMs)} sub="measured confirmMs" />
      <Stat label="Stopped by rule" value={stats.ruleStops.toLocaleString()} tone="decline" />
      <Stat label="Stopped by model" value={stats.modelStops.toLocaleString()} tone="decline" />
      <Stat label="Kept from fraud" value={formatAmount(kept)} sub="fUSDC · codes 4 and 5" tone="warn" />
    </div>
  );
}

/** Typical card settlement used for the comparison: about two days (an assumption, labeled as such). */
const TRADITIONAL_HOLD_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Money in transit (PRD 7.2): the same approved sales, side by side.
 * Left: a traditional card network that holds funds for about two days
 * (typical-settlement assumption). Right: Flicc, where only attempts still
 * in flight are waiting, settled in the measured average confirm time.
 * The Flicc time uses real confirmMs values only (attack-sim rows excluded,
 * since the simulator records a fixed confirm time).
 */
function MoneyInTransit({ attempts }: { attempts: ViewAttempt[] }) {
  const { pending, stale } = useFeed();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), pending.length ? 100 : 1000);
    return () => clearInterval(t);
  }, [pending.length]);

  const approved = attempts.filter((a) => a.decision === 1 && a.source !== "seed");
  const traditionalWaiting = approved
    .filter((a) => now - new Date(a.ts).getTime() < TRADITIONAL_HOLD_MS)
    .reduce((sum, a) => sum + a.amount, 0);
  const oldestHeld = approved
    .filter((a) => now - new Date(a.ts).getTime() < TRADITIONAL_HOLD_MS)
    .reduce<number | null>((min, a) => {
      const t = new Date(a.ts).getTime();
      return min === null || t < min ? t : min;
    }, null);
  const releaseIn = oldestHeld ? oldestHeld + TRADITIONAL_HOLD_MS - now : null;

  const measured = attempts.filter((a) => a.decision !== undefined && a.source !== "attack" && a.source !== "seed" && typeof a.confirmMs === "number");
  const avgConfirm = measured.length ? measured.reduce((s, a) => s + (a.confirmMs as number), 0) / measured.length : null;
  const flicWaiting = pending.reduce((s, a) => s + a.amount, 0);

  return (
    <Panel tone="pink">
      <PanelTitle aside={pending.length > 0 && <Badge tone="warn">{pending.length} in flight</Badge>}>Money in transit</PanelTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="ring-soft rounded-2xl bg-raised/75 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">Traditional card</span>
            <Badge tone="warn" title="Typical card settlement is about two days. This is an assumption, not a measurement.">
              Assumption
            </Badge>
          </div>
          <div className="tabular mt-2 text-[30px] leading-none font-extrabold tracking-[-0.035em] text-warn">{formatAmount(traditionalWaiting)}</div>
          <div className="mt-1 text-xs text-muted">fUSDC waiting · funds held ~2 days</div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-warn"
              style={{ width: `${traditionalWaiting > 0 && releaseIn !== null ? Math.max(4, 100 - (releaseIn / TRADITIONAL_HOLD_MS) * 100) : 0}%` }}
            />
          </div>
          <div className="mt-1.5 text-[11px] text-faint">
            {releaseIn !== null ? `Oldest sale released in ${formatDuration(releaseIn)}` : "No sales yet"}
          </div>
        </div>

        <div className="ring-soft rounded-2xl bg-raised/75 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">Flicc on Solana</span>
            <Badge tone="approve" title="Average of measured confirmMs values from live taps.">
              Measured
            </Badge>
          </div>
          <div className={cx("tabular mt-2 text-[30px] leading-none font-extrabold tracking-[-0.035em]", flicWaiting > 0 ? "text-warn" : "text-approve")}>
            {formatAmount(flicWaiting)}
          </div>
          <div className="mt-1 text-xs text-muted">
            fUSDC waiting · settled in {avgConfirm !== null ? formatMs(avgConfirm) : "— (no live taps yet)"}
          </div>
          <ul className="mt-3 space-y-1.5">
            {pending.length === 0 ? (
              <li className="text-[11px] text-faint">Nothing in flight: every approved sale is already in the merchant&apos;s account.</li>
            ) : (
              pending.map((a) => {
                const elapsed = now - a.createdMs;
                const ref = avgConfirm ?? 1500;
                return (
                  <li key={a.attemptId} className="text-xs">
                    <div className="flex justify-between text-muted">
                      <span>
                        {formatToken(a.amount)} → {a.merchantId}
                      </span>
                      <span className="tabular">{formatMs(elapsed)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-warn transition-[width]" style={{ width: `${Math.min(100, (elapsed / ref) * 100)}%` }} />
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </div>
      {stale.length > 0 && (
        <p className="mt-3 text-xs text-decline">
          {stale.length} attempt{stale.length > 1 ? "s" : ""} never reported settlement on the feed (over 60 s). Check the API logs.
        </p>
      )}
    </Panel>
  );
}

function formatDuration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d >= 1) return `${d}d ${h % 24}h`;
  if (h >= 1) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

function Explanation({ a }: { a: ReturnType<typeof useAttempts>["attempts"][number] }) {
  const { reasonText } = useAppState();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="tabular font-semibold">{formatToken(a.amount)}</span>
        <span className="text-muted">
          at {a.merchantId} · card <span className="font-mono">{formatSerial(a.serial)}</span>
        </span>
      </div>
      {a.decision !== undefined && a.reasonCode !== undefined && (
        <p className={cx("rounded-xl p-3 text-sm", a.decision === 1 ? "bg-approve-bg text-approve" : "bg-decline-bg text-decline")}>
          <span className="font-semibold">{a.decision === 1 ? "Approved" : `Declined · code ${a.reasonCode} (${reasonFor(a.reasonCode)?.key})`}</span>
          <br />
          {reasonText(a.reasonCode, a.messages)}
        </p>
      )}
      {a.scoreBps !== undefined && <ScoreMeter scoreBps={a.scoreBps} />}
      <RuleFlags flags={a.ruleFlags} />
      <SignalBars signals={a.signals} />
      <ExplorerLink url={a.explorerUrl} />
    </div>
  );
}

const ATTACKS: { type: AttackType; title: string; body: string; code: number }[] = [
  { type: "card_testing", title: "Card testing", body: "4+ small taps within 60 s at one merchant", code: 4 },
  { type: "clone", title: "Clone", body: "Tap at merchant B within 60 s of an approval at A, unusual amount", code: 5 },
  { type: "drain", title: "Drain", body: "Repeated large taps toward the full balance", code: 4 },
  { type: "burst", title: "Burst", body: "A → B → A across two merchants inside the velocity window", code: 5 },
];

function AttackSimulator({ onDone, onRunning }: { onDone: () => void; onRunning: (t: AttackType | null) => void }) {
  const [serial, setSerial] = useState<string>("");
  const [running, setRunning] = useState<AttackType | null>(null);
  const [results, setResults] = useState<AttackResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  const run = async (type: AttackType) => {
    setRunning(type);
    onRunning(type);
    setError(null);
    try {
      const r = await flicc.attack(serial ? { type, serial } : { type });
      setResults((prev) => [r, ...prev].slice(0, 8));
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRunning(null);
      onRunning(null);
    }
  };

  const reset = async () => {
    if (!window.confirm("Reset the demo? This clears orders and attempts and re-registers demo cards.")) return;
    setResetting(true);
    setError(null);
    setResetMsg(null);
    try {
      const r = await flicc.reset();
      setResults([]);
      setResetMsg(`Demo reset · ${r.seededCardsCount} demo cards registered.`);
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setResetting(false);
    }
  };

  const summary = useMemo(() => results[0], [results]);

  return (
    <Panel tone="mist">
      <PanelTitle aside={<Badge tone="warn">Admin · via server proxy</Badge>}>Attack simulator</PanelTitle>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor="atk-card" className="text-xs text-muted">
          Target card
        </label>
        <select
          id="atk-card"
          value={serial}
          onChange={(e) => setSerial(e.target.value)}
          className="h-9 rounded-lg border border-line bg-raised px-2 font-mono text-xs"
        >
          <option value="">API default</option>
          {DEMO_CARDS.map((c) => (
            <option key={c.serial} value={c.serial}>
              {formatSerial(c.serial)}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {ATTACKS.map((atk) => (
          <button
            key={atk.type}
            onClick={() => run(atk.type)}
            disabled={running !== null || resetting}
            className="rounded-xl border border-line bg-raised p-3 text-left transition-colors hover:border-decline/60 disabled:opacity-50"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">{atk.title}</span>
              {running === atk.type ? <span className="text-xs text-warn">running…</span> : <Badge>code {atk.code}</Badge>}
            </div>
            <p className="mt-1 text-xs text-muted">{atk.body}</p>
          </button>
        ))}
      </div>
      {error && (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      )}
      {resetMsg && <p className="mt-3 text-sm text-approve">{resetMsg}</p>}
      {summary && (
        <div className={cx("mt-3 rounded-xl border p-3 text-sm", summary.passed ? "border-approve/40 bg-approve-bg" : "border-decline/40 bg-decline-bg")}>
          <div className="flex items-center justify-between">
            <span className="font-semibold">
              {summary.type.replace("_", " ")} · {summary.passed ? "passed" : "did not pass"}
            </span>
            <span className="font-mono text-xs text-muted">{formatSerial(summary.serial)}</span>
          </div>
          <ul className="mt-2 space-y-0.5 text-xs text-muted">
            <li>
              Designated code {summary.designatedCode} {summary.designatedCodeAppeared ? "appeared" : "did not appear"}
            </li>
            <li>
              Approved {formatToken(summary.totalApprovedAmount)} of {formatToken(summary.startingBalance)} starting balance ·
              30% cap {summary.spendCapHolds ? "held" : "exceeded"}
            </li>
            <li>
              Taps: {summary.results.map((r) => (r.decision === 1 ? "approved" : `declined (code ${r.reasonCode})`)).join(", ")}
            </li>
          </ul>
        </div>
      )}
      <div className="mt-4 border-t border-line pt-3">
        <Button variant="danger" size="sm" onClick={reset} loading={resetting} disabled={running !== null}>
          Reset demo
        </Button>
      </div>
    </Panel>
  );
}

/**
 * Simulate tap on the dashboard (PRD 5): pick or type a serial (or generate
 * one), a merchant and an amount. It creates an order and posts the same
 * /api/tap request as the kiosk, with tapSource "simulated".
 */
function SimulateTap() {
  const { reasonText } = useAppState();
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [merchantId, setMerchantId] = useState("");
  const [serialText, setSerialText] = useState(DEMO_CARDS[0]?.serial ?? "");
  const [amountText, setAmountText] = useState("5");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ decision: number; reasonCode: number; messages: { en: string; pidgin: string }; amount: number } | null>(null);

  useEffect(() => {
    flicc
      .listMerchants()
      .then((list) => {
        setMerchants(list);
        setMerchantId((cur) => cur || list[0]?.id || "");
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const serial = normalizeSerial(serialText);
  const amount = parseAmount(amountText);

  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serial || amount === null || !merchantId) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const order = await flicc.createOrder({ merchantId, amount });
      const r = await flicc.tap({ serial, merchantId, orderId: order.orderId, tapSource: "simulated" });
      setResult({ decision: r.decision, reasonCode: r.reasonCode, messages: r.messages, amount });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const field = "h-10 w-full rounded-xl border border-line bg-raised px-3 text-sm outline-none focus:border-ink";
  return (
    <Panel tone="lavender">
      <PanelTitle aside={<SimulatedBadge />}>Simulate tap</PanelTitle>
      <form onSubmit={go} className="grid gap-2 sm:grid-cols-[1.4fr_1fr_0.7fr_auto] sm:items-end">
        <div>
          <label htmlFor="sim-serial" className="mb-1 block text-xs font-medium text-muted">
            Card serial
          </label>
          <div className="flex gap-1.5">
            <input
              id="sim-serial"
              list="sim-demo-cards"
              value={serialText}
              onChange={(e) => setSerialText(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!!serialText && !serial}
              className={cx(field, "font-mono")}
            />
            <datalist id="sim-demo-cards">
              {DEMO_CARDS.map((c) => (
                <option key={c.serial} value={c.serial} />
              ))}
            </datalist>
            <Button type="button" variant="secondary" size="sm" className="h-10 shrink-0" onClick={() => setSerialText(generateSerial())} title="Generate a random serial">
              New
            </Button>
          </div>
        </div>
        <div>
          <label htmlFor="sim-merchant" className="mb-1 block text-xs font-medium text-muted">
            Merchant
          </label>
          <select id="sim-merchant" value={merchantId} onChange={(e) => setMerchantId(e.target.value)} className={field}>
            {merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sim-amount" className="mb-1 block text-xs font-medium text-muted">
            fUSDC
          </label>
          <input id="sim-amount" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} className={cx(field, "tabular")} />
        </div>
        <Button type="submit" loading={busy} disabled={!serial || amount === null || !merchantId} className="h-10">
          Simulate tap
        </Button>
      </form>
      {serialText && !serial && <p className="mt-2 text-xs text-decline">A serial is 14 hex characters (7 bytes), colons optional.</p>}
      {error && (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      )}
      {result && (
        <div className={cx("mt-3 flex flex-wrap items-center gap-2 rounded-2xl p-3 text-sm", result.decision === 1 ? "bg-approve-bg text-approve" : "bg-decline-bg text-decline")} role="status">
          <DecisionBadge decision={result.decision} />
          <span className="tabular font-semibold">{formatToken(result.amount)}</span>
          <span className="min-w-0 break-words">{reasonText(result.reasonCode, result.messages)}</span>
        </div>
      )}
    </Panel>
  );
}
