"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage, flicc } from "@/lib/api";
import { useAttempts, type ViewAttempt } from "@/lib/attempts";
import { useFeed } from "@/lib/feed";
import { formatAmount } from "@/lib/format";
import type { Merchant, MerchantSummary } from "@/lib/schemas";
import { AttemptRow } from "@/components/attempt-list";
import { Badge, Button, Empty, ErrorNote, MockBadge, Panel, PanelTitle, Skeleton, Stat, cx } from "@/components/ui";

const KEY = "flicc.merchant.selected";

export default function MerchantPage() {
  const [merchants, setMerchants] = useState<Merchant[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [id, setId] = useState<string | null>(null);

  const load = useCallback(() => {
    setListError(null);
    flicc
      .listMerchants()
      .then((list) => {
        setMerchants(list);
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(KEY);
        } catch {}
        setId((cur) => cur ?? (saved && list.some((m) => m.id === saved) ? saved : list[0]?.id ?? null));
      })
      .catch((e) => setListError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);

  const select = (m: string) => {
    setId(m);
    try {
      localStorage.setItem(KEY, m);
    } catch {}
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em]">Merchant</h1>
          <MockBadge />
        </div>
        {merchants && merchants.length > 0 && (
          <div role="tablist" aria-label="Merchant" className="chip flex flex-wrap gap-1 rounded-full p-1">
            {merchants.map((m) => (
              <button
                key={m.id}
                role="tab"
                aria-selected={m.id === id}
                onClick={() => select(m.id)}
                className={cx("rounded-full px-3.5 py-1.5 text-sm font-semibold", m.id === id ? "bg-ink text-white" : "text-muted hover:text-ink")}
              >
                {m.id}
              </button>
            ))}
          </div>
        )}
      </div>
      {listError && <ErrorNote message={listError} onRetry={load} />}
      {!merchants && !listError && <Skeleton className="h-28" />}
      {merchants?.length === 0 && <Empty>No merchants are registered.</Empty>}
      {id && <MerchantDetail id={id} />}
    </div>
  );
}

function MerchantDetail({ id }: { id: string }) {
  const { onSettled } = useFeed();
  const [summary, setSummary] = useState<MerchantSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { attempts, loading, error: txError, reload } = useAttempts(id);

  const loadSummary = useCallback(() => {
    flicc
      .merchantSummary(id)
      .then((s) => {
        setSummary(s);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [id]);

  useEffect(() => {
    setSummary(null);
    loadSummary();
  }, [loadSummary]);
  useEffect(
    () =>
      onSettled((a) => {
        if (a.merchantId === id) setTimeout(loadSummary, 400);
      }),
    [onSettled, id, loadSummary],
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
      <div className="space-y-5">
        <Panel tone="peach">
          <PanelTitle aside={summary && (summary.active ? <Badge tone="approve">Active</Badge> : <Badge tone="decline">Inactive</Badge>)}>
            {id}
          </PanelTitle>
          {error && !summary ? (
            <ErrorNote message={error} onRetry={loadSummary} />
          ) : !summary ? (
            <Skeleton className="h-40" />
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-raised p-4">
                <div className="text-xs text-muted">Settled balance</div>
                <div className="tabular mt-1 text-3xl font-semibold">{formatAmount(summary.balance)}</div>
                <div className="text-xs text-faint">fUSDC</div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Sales today" value={formatAmount(summary.salesToday)} sub="fUSDC, UTC day" tone="approve" />
                <Stat label="Attempts today" value={summary.count} />
                <Stat label="Declines today" value={summary.declines} tone={summary.declines ? "decline" : undefined} />
                <Stat label="Kept from fraud" value={formatAmount(summary.amountKeptFromFraud)} sub="codes 4 and 5" tone="warn" />
              </div>
            </div>
          )}
        </Panel>
      </div>

      <Panel tone="paper">
        <PanelTitle
          aside={
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => exportCsv(id, attempts)} disabled={!attempts.length}>
                Export CSV
              </Button>
              <Button variant="ghost" size="sm" onClick={reload}>
                Refresh
              </Button>
            </div>
          }
        >
          Transactions
        </PanelTitle>
        {txError && <ErrorNote message={txError} onRetry={reload} />}
        {loading && attempts.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : attempts.length === 0 ? (
          <Empty>No attempts at this merchant yet.</Empty>
        ) : (
          <ul className="space-y-1">
            {attempts.map((a) => (
              <AttemptRow key={a.attemptId} a={a} show="merchant" />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function exportCsv(merchantId: string, attempts: ViewAttempt[]) {
  const header = ["createdAt", "attemptId", "orderId", "serial", "amountBaseUnits", "decision", "reasonCode", "scoreBps", "ruleFlags", "signature", "confirmMs", "source", "explorerUrl"];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = attempts.map((a) =>
    [a.ts, a.attemptId, a.orderId, a.serial, a.amount, a.decision ?? "", a.reasonCode ?? "", a.scoreBps ?? "", a.ruleFlags.join("|"), a.signature, a.confirmMs, a.source, a.explorerUrl]
      .map(esc)
      .join(","),
  );
  const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${merchantId}-transactions.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
