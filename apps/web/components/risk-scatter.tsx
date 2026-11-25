"use client";

import type { ViewAttempt } from "@/lib/attempts";
import { formatAmount, formatBps } from "@/lib/format";
import { THRESHOLD_BPS } from "./attempt-detail";

const W = 640;
const H = 240;
const PAD = { l: 44, r: 12, t: 12, b: 34 };

/**
 * Risk score of recent attempts (y, 0–10,000 bps) against amount (x, log), with the
 * decline threshold drawn at 8,000. Click a point to explain it.
 */
export function RiskScatter({
  attempts,
  selectedId,
  onSelect,
}: {
  attempts: ViewAttempt[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  // Each attempt plotted by amount (x, log scale) and score (y). Points are keyed,
  // so new attempts are appended without redrawing the rest.
  const scored = attempts.filter((a) => a.scoreBps !== undefined).slice(0, 150);
  const amounts = scored.map((a) => Math.max(a.amount, 1));
  const minA = amounts.length ? Math.min(...amounts) : 100_000;
  const maxA = amounts.length ? Math.max(...amounts) : 100_000_000;
  const lo = Math.log10(minA) - 0.25;
  const hi = Math.max(Math.log10(maxA) + 0.25, lo + 1);
  const x = (amount: number) => PAD.l + ((Math.log10(Math.max(amount, 1)) - lo) / (hi - lo)) * (W - PAD.l - PAD.r);
  const y = (bps: number) => PAD.t + (1 - bps / 10000) * (H - PAD.t - PAD.b);
  const xTicks: number[] = [];
  for (let e = Math.ceil(lo); e <= Math.floor(hi); e++) xTicks.push(10 ** e);

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Risk score against amount for ${scored.length} attempts, with the 8,000 bps decline threshold`}>
        <rect x={PAD.l} y={y(10000)} width={W - PAD.l - PAD.r} height={y(THRESHOLD_BPS) - y(10000)} fill="var(--color-decline)" opacity={0.07} />
        {[0, 2500, 5000, 7500, 10000].map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeDasharray="2 4" />
            <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--color-faint)">
              {t / 1000}k
            </text>
          </g>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(THRESHOLD_BPS)} y2={y(THRESHOLD_BPS)} stroke="var(--color-warn)" strokeWidth={1.5} />
        <text x={W - PAD.r} y={y(THRESHOLD_BPS) - 5} textAnchor="end" fontSize="10" fontWeight="600" fill="var(--color-warn)">
          Decline threshold 8,000
        </text>
        {xTicks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={PAD.t} y2={H - PAD.b} stroke="var(--color-line)" strokeDasharray="2 4" />
            <text x={x(t)} y={H - PAD.b + 13} textAnchor="middle" fontSize="10" fill="var(--color-faint)">
              {formatAmount(t, { minFraction: 0 })}
            </text>
          </g>
        ))}
        <text x={W - PAD.r} y={H - 4} textAnchor="end" fontSize="10" fill="var(--color-faint)">
          amount, fUSDC (log scale) →
        </text>
        <text x={PAD.l + 6} y={PAD.t + 11} textAnchor="start" fontSize="10" fill="var(--color-faint)">
          ↑ risk score (bps)
        </text>
        {scored.map((a) => {
          const color = a.decision === undefined ? "var(--color-warn)" : a.decision === 1 ? "var(--color-approve)" : "var(--color-decline)";
          const sel = a.attemptId === selectedId;
          return (
            <g key={a.attemptId} onClick={() => onSelect(a.attemptId)} className="cursor-pointer">
              <title>
                {`${formatAmount(a.amount)} fUSDC at ${a.merchantId} · ${formatBps(a.scoreBps!)} bps · ${a.decision === undefined ? "pending" : a.decision === 1 ? "approved" : "declined"}`}
              </title>
              <circle cx={x(a.amount)} cy={y(a.scoreBps!)} r={12} fill="transparent" />
              <circle cx={x(a.amount)} cy={y(a.scoreBps!)} r={sel ? 7 : 5} fill={color} stroke={sel ? "var(--color-ink)" : "var(--color-bg)"} strokeWidth={sel ? 2 : 1.5} />
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <Legend color="var(--color-approve)">Approved</Legend>
        <Legend color="var(--color-decline)">Declined</Legend>
        <Legend color="var(--color-warn)">In transit</Legend>
      </figcaption>
    </figure>
  );
}

function Legend({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}
