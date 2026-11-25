"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { flicc, errorMessage } from "./api";
import { useAppState } from "./app-state";
import { useFeed, type LiveAttempt } from "./feed";
import type { AttemptRecord } from "./schemas";
import { explorerTxUrl } from "./serial";
import type { Signal } from "./shared";

/** One attempt as the dashboard and merchant view display it. */
export interface ViewAttempt {
  attemptId: string;
  ts: string;
  merchantId: string;
  amount: number;
  serial: string;
  orderId: string;
  scoreBps?: number;
  signals: Signal[];
  ruleFlags: string[];
  decision?: number;
  reasonCode?: number;
  messages?: { en: string; pidgin: string };
  signature: string | null;
  explorerUrl: string | null;
  confirmMs?: number | null;
  source: "live" | "attack" | "seed" | "feed";
}

export function fromLive(a: LiveAttempt, mode: "mock" | "real" | null): ViewAttempt {
  const sig = a.settled?.signature ?? null;
  return {
    attemptId: a.attemptId,
    ts: a.createdAt,
    merchantId: a.merchantId,
    amount: a.amount,
    serial: a.serial,
    orderId: a.orderId,
    scoreBps: a.scoreBps,
    signals: a.signals ?? [],
    ruleFlags: a.ruleFlags ?? [],
    decision: a.settled?.decision,
    reasonCode: a.settled?.reasonCode,
    messages: a.settled?.messages,
    signature: sig,
    explorerUrl: mode === "real" && sig ? explorerTxUrl(sig) : null,
    confirmMs: a.settled?.confirmMs,
    source: "feed",
  };
}

export function fromRecord(r: AttemptRecord): ViewAttempt {
  return {
    attemptId: r.attemptId,
    ts: r.createdAt,
    merchantId: r.merchantId,
    amount: r.amount,
    serial: r.serial,
    orderId: r.orderId,
    scoreBps: r.scoreBps,
    signals: r.signals ?? [],
    ruleFlags: r.ruleFlags ?? [],
    decision: r.decision,
    reasonCode: r.reasonCode,
    signature: r.signature,
    explorerUrl: r.explorerUrl ?? null,
    confirmMs: r.confirmMs ?? null,
    source: r.source ?? "live",
  };
}

/**
 * Persisted attempts (REST) merged with live attempts (WS feed). Live entries
 * win for the same attemptId because they carry the localized messages.
 * `merchantId` limits to one merchant; otherwise all merchants are loaded.
 */
export function useAttempts(merchantId?: string | null) {
  const { attempts: live, onSettled } = useFeed();
  const { mode } = useAppState();
  const [history, setHistory] = useState<AttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const ids = merchantId ? [merchantId] : (await flicc.listMerchants()).map((m) => m.id);
        const lists = await Promise.all(ids.map((id) => flicc.merchantTransactions(id)));
        if (!cancelled) {
          setHistory(lists.flat());
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(errorMessage(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [merchantId, version]);

  // Attempts are written to Mongo after settlement; refresh history on settle.
  useEffect(() => onSettled(() => setTimeout(reload, 400)), [onSettled, reload]);

  const attempts = useMemo(() => {
    const map = new Map<string, ViewAttempt>();
    for (const r of history) map.set(r.attemptId, fromRecord(r));
    for (const a of live) {
      if (merchantId && a.merchantId !== merchantId) continue;
      const v = fromLive(a, mode);
      const prev = map.get(a.attemptId);
      map.set(a.attemptId, prev ? { ...prev, ...v, source: prev.source, explorerUrl: prev.explorerUrl ?? v.explorerUrl } : v);
    }
    return [...map.values()].sort((a, b) => (a.ts < b.ts ? 1 : -1));
  }, [history, live, merchantId, mode]);

  return { attempts, loading, error, reload };
}
