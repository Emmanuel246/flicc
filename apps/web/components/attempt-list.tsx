"use client";

import { useAppState } from "@/lib/app-state";
import type { ViewAttempt } from "@/lib/attempts";
import { formatAmount, formatBps, formatMs, formatSerial, timeAgo } from "@/lib/format";
import { Badge, DecisionBadge, ExplorerLink, cx } from "./ui";

export function AttemptRow({
  a,
  selected,
  onSelect,
  show = "merchant",
}: {
  a: ViewAttempt;
  selected?: boolean;
  onSelect?: () => void;
  show?: "merchant" | "card" | "both";
}) {
  const { reasonText, mode } = useAppState();
  const settled = a.decision !== undefined;
  const Comp = onSelect ? "button" : "div";
  return (
    <li>
      <Comp
        {...(onSelect ? { onClick: onSelect, "aria-pressed": selected } : {})}
        className={cx(
          "flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
          selected ? "border-brand bg-raised" : "border-transparent hover:bg-raised/60",
        )}
      >
        <span
          aria-hidden
          className={cx(
            "mt-1.5 size-2.5 shrink-0 rounded-full",
            !settled ? "animate-pulse bg-warn" : a.decision === 1 ? "bg-approve" : "bg-decline",
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular font-semibold">{formatAmount(a.amount)}</span>
            <span className="shrink-0 text-xs text-faint">{timeAgo(a.ts)}</span>
          </div>
          <div className="truncate text-xs text-muted">
            {show !== "merchant" && a.merchantId}
            {show === "both" && " · "}
            {show !== "card" && <span className="font-mono">card {formatSerial(a.serial)}</span>}
          </div>
          {settled ? (
            a.decision === 0 && a.reasonCode !== undefined && (
              <p className="mt-0.5 text-xs text-decline">{reasonText(a.reasonCode, a.messages)}</p>
            )
          ) : (
            <p className="mt-0.5 text-xs text-warn">In transit · awaiting confirmation</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <DecisionBadge decision={a.decision} />
            {a.scoreBps !== undefined && (
              <Badge tone={a.scoreBps >= 8000 ? "decline" : "neutral"}>{formatBps(a.scoreBps)} bps</Badge>
            )}
            {a.source === "attack" && <Badge tone="warn">Attack sim</Badge>}
            {a.source === "seed" && <Badge>Seed</Badge>}
            {a.ruleFlags.map((f) => (
              <Badge key={f} tone="decline">
                {f.replace(/_/g, " ")}
              </Badge>
            ))}
            {a.confirmMs != null && settled && <span className="text-[11px] text-faint">{formatMs(a.confirmMs)}</span>}
            {a.explorerUrl ? (
              <span onClick={(e) => e.stopPropagation()}>
                <ExplorerLink url={a.explorerUrl} label="Explorer" />
              </span>
            ) : (
              settled && mode === "mock" && <span className="text-[11px] text-faint">mock · no tx</span>
            )}
          </div>
        </div>
      </Comp>
    </li>
  );
}
