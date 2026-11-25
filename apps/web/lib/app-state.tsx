"use client";

/**
 * App-wide state: chain mode from /api/health (drives the MOCK badge) and the
 * EN / Pidgin language toggle (A5).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { flicc } from "./api";
import { reasonFor } from "./shared";

export type Lang = "en" | "pidgin";
type HealthState =
  | { kind: "loading" }
  | { kind: "ok"; chainMode: "mock" | "real"; mongoOk?: boolean; rpcOk?: boolean }
  | { kind: "down"; message: string };

interface AppState {
  health: HealthState;
  mode: "mock" | "real" | null;
  refreshHealth: () => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Reason text for a code in the current language, from the shared package. */
  reasonText: (code: number, messages?: { en: string; pidgin: string }) => string;
}

const Ctx = createContext<AppState | null>(null);
const LANG_KEY = "flicc.lang";

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = useState<HealthState>({ kind: "loading" });
  const [lang, setLangState] = useState<Lang>("en");

  const refreshHealth = useCallback(() => {
    flicc
      .health()
      .then((h) => setHealth({ kind: "ok", chainMode: h.chainMode, mongoOk: h["mongo ok"], rpcOk: h["rpc ok"] }))
      .catch((e: Error) => setHealth({ kind: "down", message: e.message }));
  }, []);

  useEffect(() => {
    refreshHealth();
    const t = setInterval(refreshHealth, 15_000);
    return () => clearInterval(t);
  }, [refreshHealth]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === "en" || saved === "pidgin") setLangState(saved);
    } catch {}
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {}
  }, []);

  const reasonText = useCallback(
    (code: number, messages?: { en: string; pidgin: string }) => {
      // Prefer the API's message (it appends top risk signals for codes 4 and 5).
      if (messages) return messages[lang];
      const r = reasonFor(code);
      return r ? r[lang] : `Unknown reason code ${code}`;
    },
    [lang],
  );

  const value = useMemo<AppState>(
    () => ({
      health,
      mode: health.kind === "ok" ? health.chainMode : null,
      refreshHealth,
      lang,
      setLang,
      reasonText,
    }),
    [health, refreshHealth, lang, setLang, reasonText],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppState must be used inside <AppStateProvider>");
  return ctx;
}
