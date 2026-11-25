"use client";

/**
 * Live event feed (A8). One WebSocket per tab, shared through context, with
 * automatic reconnect. Every envelope and payload is validated with the
 * shared zod schemas; anything that fails validation is dropped and logged.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AttemptCreatedPayloadSchema,
  AttemptScoredPayloadSchema,
  AttemptSettledPayloadSchema,
  CardFundedPayloadSchema,
  EventEnvelopeSchema,
  type AttemptSettledPayload,
  type CardFundedPayload,
  type Signal,
} from "./shared";
import { FeedConnectedSchema } from "./schemas";

export const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:4000/feed";

/** An attempt is considered stuck if it has not settled in this long. */
const STALE_AFTER_MS = 60_000;
const MAX_ATTEMPTS = 300;

export type FeedStatus = "connecting" | "open" | "reconnecting";

export interface LiveAttempt {
  attemptId: string;
  createdAt: string;
  createdMs: number;
  merchantId: string;
  amount: number;
  serial: string;
  orderId: string;
  scoreBps?: number;
  signals?: Signal[];
  ruleFlags?: string[];
  settled?: AttemptSettledPayload & { settledAt: string };
}

interface FeedState {
  status: FeedStatus;
  attempts: LiveAttempt[];
  /** Attempts created but not yet settled (A8 money-in-transit). */
  pending: LiveAttempt[];
  /** Attempts that never received attempt.settled within STALE_AFTER_MS. */
  stale: LiveAttempt[];
  lastEventAt: number | null;
  eventCount: number;
  onCardFunded: (fn: (p: CardFundedPayload) => void) => () => void;
  onSettled: (fn: (a: LiveAttempt) => void) => () => void;
}

const FeedContext = createContext<FeedState | null>(null);

export function FeedProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<FeedStatus>("connecting");
  const [attemptMap, setAttemptMap] = useState<Map<string, LiveAttempt>>(() => new Map());
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);
  const [eventCount, setEventCount] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const fundedListeners = useRef(new Set<(p: CardFundedPayload) => void>());
  const settledListeners = useRef(new Set<(a: LiveAttempt) => void>());

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      setStatus(retry === 0 ? "connecting" : "reconnecting");
      try {
        ws = new WebSocket(WS_URL);
      } catch {
        schedule();
        return;
      }
      ws.onopen = () => {
        retry = 0;
        setStatus("open");
      };
      ws.onmessage = (ev) => handle(ev.data);
      ws.onclose = () => {
        if (!disposed) schedule();
      };
      ws.onerror = () => ws?.close();
    };

    const schedule = () => {
      setStatus("reconnecting");
      const delay = Math.min(10_000, 500 * 2 ** retry);
      retry += 1;
      timer = setTimeout(connect, delay);
    };

    const update = (id: string, fn: (prev: LiveAttempt | undefined) => LiveAttempt | undefined) => {
      setAttemptMap((prev) => {
        const next = new Map(prev);
        const value = fn(prev.get(id));
        if (value) next.set(id, value);
        if (next.size > MAX_ATTEMPTS) {
          const oldest = [...next.values()].sort((a, b) => a.createdMs - b.createdMs).slice(0, next.size - MAX_ATTEMPTS);
          for (const o of oldest) next.delete(o.attemptId);
        }
        return next;
      });
    };

    const handle = (raw: unknown) => {
      let data: unknown;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (FeedConnectedSchema.safeParse(data).success) return;

      const env = EventEnvelopeSchema.safeParse(data);
      if (!env.success) {
        console.warn("Dropped feed event failing envelope validation", env.error.issues);
        return;
      }
      const { type, attemptId, ts, payload } = env.data;
      setLastEventAt(Date.now());
      setEventCount((c) => c + 1);

      if (type === "card.funded") {
        const p = CardFundedPayloadSchema.safeParse(payload);
        if (p.success) fundedListeners.current.forEach((fn) => fn(p.data));
        else console.warn("Dropped card.funded", p.error.issues);
        return;
      }
      if (!attemptId) return;

      if (type === "attempt.created") {
        const p = AttemptCreatedPayloadSchema.safeParse(payload);
        if (!p.success) return console.warn("Dropped attempt.created", p.error.issues);
        update(attemptId, (prev) => ({
          ...prev,
          attemptId,
          createdAt: ts,
          createdMs: new Date(ts).getTime(),
          ...p.data,
        }));
      } else if (type === "attempt.scored") {
        const p = AttemptScoredPayloadSchema.safeParse(payload);
        if (!p.success) return console.warn("Dropped attempt.scored", p.error.issues);
        update(attemptId, (prev) =>
          prev ? { ...prev, scoreBps: p.data.scoreBps, signals: p.data.signals, ruleFlags: p.data.ruleFlags } : prev,
        );
      } else if (type === "attempt.settled") {
        const p = AttemptSettledPayloadSchema.safeParse(payload);
        if (!p.success) return console.warn("Dropped attempt.settled", p.error.issues);
        update(attemptId, (prev) => {
          if (!prev) return prev;
          const next = { ...prev, settled: { ...p.data, settledAt: ts } };
          queueMicrotask(() => settledListeners.current.forEach((fn) => fn(next)));
          return next;
        });
      }
    };

    connect();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      clearInterval(tick);
      ws?.close();
    };
  }, []);

  const onCardFunded = useCallback((fn: (p: CardFundedPayload) => void) => {
    fundedListeners.current.add(fn);
    return () => void fundedListeners.current.delete(fn);
  }, []);
  const onSettled = useCallback((fn: (a: LiveAttempt) => void) => {
    settledListeners.current.add(fn);
    return () => void settledListeners.current.delete(fn);
  }, []);

  const value = useMemo<FeedState>(() => {
    const attempts = [...attemptMap.values()].sort((a, b) => b.createdMs - a.createdMs);
    const unsettled = attempts.filter((a) => !a.settled);
    return {
      status,
      attempts,
      pending: unsettled.filter((a) => now - a.createdMs < STALE_AFTER_MS),
      stale: unsettled.filter((a) => now - a.createdMs >= STALE_AFTER_MS),
      lastEventAt,
      eventCount,
      onCardFunded,
      onSettled,
    };
  }, [attemptMap, status, now, lastEventAt, eventCount, onCardFunded, onSettled]);

  return <FeedContext.Provider value={value}>{children}</FeedContext.Provider>;
}

export function useFeed(): FeedState {
  const ctx = useContext(FeedContext);
  if (!ctx) throw new Error("useFeed must be used inside <FeedProvider>");
  return ctx;
}
