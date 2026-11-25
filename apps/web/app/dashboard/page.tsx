"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage, flicc } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { useAttempts } from "@/lib/attempts";
import { useFeed } from "@/lib/feed";
import { formatAmount, formatMs, formatSerial, formatToken } from "@/lib/format";
import type { AttackResult, NetworkStats } from "@/lib/schemas";
import { DEMO_CARDS, reasonFor, type AttackType } from "@/lib/shared";
import { AttemptRow } from "@/components/attempt-list";
import { RuleFlags, ScoreMeter, SignalBars } from "@/components/attempt-detail";
import { RiskScatter } from "@/components/risk-scatter";
import { Badge, Button, Empty, ErrorNote, ExplorerLink, MockBadge, Panel, PanelTitle, Skeleton, Stat, cx } from "@/components/ui";

export default function DashboardPage() {
  const { attempts, loading, error, reload } = useAttempts(null);
  const { stats, statsError, refreshStats } = useNetworkStats();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = attempts.find((a) => a.attemptId === selectedId) ?? attempts.find((a) => a.scoreBps !== undefined) ?? null;

  const refreshAll = useCallback(() => {
    reload();
    refreshStats();
  }, [reload, refreshStats]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em]">Network dashboard</h1>
          <MockBadge />
        </div>
        <LiveIndicator />
      </div>

      <Counters stats={stats} error={statsError} onRetry={refreshStats} />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <MoneyInTransit />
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
            <PanelTitle aside={selected && <span className="font-mono text-xs text-faint">{selected.attemptId}</span>}>Why this decision</PanelTitle>
            {selected ? <Explanation a={selected} /> : <Empty>Select an attempt to see its risk signals.</Empty>}
          </Panel>
          <AttackSimulator onDone={refreshAll} />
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

function Counters({ stats, error, onRetry }: { stats: NetworkStats | null; error: string | null; onRetry: () => void }) {
  if (error && !stats) return <ErrorNote message={error} onRetry={onRetry} />;
  if (!stats)
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <Stat label="Volume settled" value={formatAmount(stats.volume)} sub="fUSDC" />
      <Stat label="Attempts" value={stats.count.toLocaleString()} />
      <Stat label="Approved" value={stats.approved.toLocaleString()} tone="approve" />
      <Stat label="Declined" value={stats.declined.toLocaleString()} tone="decline" />
      <Stat label="Rule / model stops" value={`${stats.ruleStops} / ${stats.modelStops}`} />
      <Stat label="Avg confirm" value={formatMs(stats.avgConfirmMs)} sub="measured" />
    </div>
  );
}

/** Money in transit (A8): attempts created but not yet settled, with measured confirm times. */
function MoneyInTransit() {
  const { pending, stale, attempts } = useFeed();
  const amount = pending.reduce((s, a) => s + a.amount, 0);
  const recentConfirms = attempts
    .filter((a) => a.settled)
    .slice(0, 30)
    .map((a) => a.settled!.confirmMs)
    .sort((a, b) => a - b);
  const median = recentConfirms.length ? recentConfirms[Math.floor(recentConfirms.length / 2)] : null;
  const last = attempts.find((a) => a.settled)?.settled?.confirmMs ?? null;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!pending.length) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [pending.length]);

  return (
    <Panel tone="pink">
      <PanelTitle aside={pending.length > 0 && <Badge tone="warn">{pending.length} in flight</Badge>}>Money in transit</PanelTitle>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="col-span-2 sm:col-span-1">
          <Stat label="Pending amount" value={formatAmount(amount)} sub="fUSDC" tone={amount > 0 ? "warn" : undefined} />
        </div>
        <Stat label="Median confirm" value={formatMs(median)} sub={recentConfirms.length ? `last ${recentConfirms.length} on feed` : "no data yet"} />
        <Stat label="Last confirm" value={formatMs(last)} />
      </div>
      {pending.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {pending.map((a) => {
            const elapsed = now - a.createdMs;
            const ref = median ?? 1500;
            return (
              <li key={a.attemptId} className="text-xs">
                <div className="flex justify-between text-muted">
                  <span>
                    {formatToken(a.amount)} → {a.merchantId}
                  </span>
                  <span className="tabular">{formatMs(elapsed)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-raised">
                  <div className="h-full rounded-full bg-warn transition-[width]" style={{ width: `${Math.min(100, (elapsed / ref) * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {stale.length > 0 && (
        <p className="mt-3 text-xs text-decline">
          {stale.length} attempt{stale.length > 1 ? "s" : ""} never reported settlement on the feed (over 60 s). Check the API logs.
        </p>
      )}
    </Panel>
  );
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

function AttackSimulator({ onDone }: { onDone: () => void }) {
  const [serial, setSerial] = useState<string>("");
  const [running, setRunning] = useState<AttackType | null>(null);
  const [results, setResults] = useState<AttackResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  const run = async (type: AttackType) => {
    setRunning(type);
    setError(null);
    try {
      const r = await flicc.attack(serial ? { type, serial } : { type });
      setResults((prev) => [r, ...prev].slice(0, 8));
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRunning(null);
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
              Taps: {summary.results.map((r) => (r.decision === 1 ? "✓" : `✕${r.reasonCode}`)).join("  ")}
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
