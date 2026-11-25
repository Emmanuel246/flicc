"use client";

import { useAppState } from "@/lib/app-state";
import { formatBps, prettySignal } from "@/lib/format";
import type { Signal } from "@/lib/shared";
import { Badge, cx } from "./ui";

export const THRESHOLD_BPS = 8000;

/** Horizontal bars of each signal's contribution to the risk score (A10). */
export function SignalBars({ signals, scoreBps }: { signals: Signal[]; scoreBps?: number }) {
  if (!signals.length) return <p className="text-sm text-muted">No risk signals contributed to this score.</p>;
  const sorted = [...signals].sort((a, b) => b.contributionBps - a.contributionBps);
  const max = Math.max(...sorted.map((s) => s.contributionBps), 1);
  return (
    <ul className="space-y-2.5" aria-label="Risk signal contributions, largest first">
      {sorted.map((s) => (
        <li key={s.name}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-medium capitalize">{prettySignal(s.name)}</span>
            <span className="tabular text-xs text-muted">+{formatBps(s.contributionBps)} bps</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-raised">
            <div
              className="h-full rounded-full bg-brand"
              style={{ width: `${Math.max(3, (s.contributionBps / max) * 100)}%` }}
            />
          </div>
          {s.detail && <p className="mt-0.5 text-xs text-faint">{s.detail}</p>}
        </li>
      ))}
      {scoreBps !== undefined && (
        <li className="pt-1 text-xs text-muted">
          Total score {formatBps(scoreBps)} / 10,000 · declines at ≥ {formatBps(THRESHOLD_BPS)}
        </li>
      )}
    </ul>
  );
}

export function ScoreMeter({ scoreBps }: { scoreBps: number }) {
  const pct = Math.min(100, (scoreBps / 10000) * 100);
  const over = scoreBps >= THRESHOLD_BPS;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted">Risk score</span>
        <span className={cx("tabular font-semibold", over ? "text-decline" : "text-ink")}>{formatBps(scoreBps)} bps</span>
      </div>
      <div className="relative mt-1.5 h-2.5 rounded-full bg-raised" role="meter" aria-valuemin={0} aria-valuemax={10000} aria-valuenow={scoreBps} aria-label="Risk score">
        <div className={cx("h-full rounded-full", over ? "bg-decline" : "bg-approve")} style={{ width: `${pct}%` }} />
        <div className="absolute inset-y-[-3px] w-0.5 bg-warn" style={{ left: `${(THRESHOLD_BPS / 10000) * 100}%` }} title="Decline threshold 8,000" />
      </div>
    </div>
  );
}

export function RuleFlags({ flags }: { flags: string[] }) {
  if (!flags.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {flags.map((f) => (
        <Badge key={f} tone="decline">
          Rule: {f.replace(/_/g, " ")}
        </Badge>
      ))}
    </div>
  );
}

export function ReasonLine({ code, messages }: { code: number; messages?: { en: string; pidgin: string } }) {
  const { reasonText } = useAppState();
  return <span>{reasonText(code, messages)}</span>;
}
