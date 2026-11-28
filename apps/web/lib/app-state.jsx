"use client";
/**
 * App-wide state: chain mode from /api/health (drives the MOCK badge) and the
 * EN / Pidgin language toggle (A5).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { flicc } from "./api";
import { reasonFor } from "./shared";
const Ctx = createContext(null);
const LANG_KEY = "flicc.lang";
export function AppStateProvider({ children }) {
    const [health, setHealth] = useState({ kind: "loading" });
    const [lang, setLangState] = useState("en");
    const refreshHealth = useCallback(() => {
        flicc
            .health()
            .then((h) => setHealth({ kind: "ok", chainMode: h.chainMode, mongoOk: h["mongo ok"], rpcOk: h["rpc ok"] }))
            .catch((e) => setHealth({ kind: "down", message: e.message }));
    }, []);
    useEffect(() => {
        refreshHealth();
        const t = setInterval(refreshHealth, 15_000);
        return () => clearInterval(t);
    }, [refreshHealth]);
    useEffect(() => {
        try {
            const saved = localStorage.getItem(LANG_KEY);
            if (saved === "en" || saved === "pidgin")
                setLangState(saved);
        }
        catch { }
    }, []);
    const setLang = useCallback((l) => {
        setLangState(l);
        try {
            localStorage.setItem(LANG_KEY, l);
        }
        catch { }
    }, []);
    const reasonText = useCallback((code, messages) => {
        // Prefer the API's message (it appends top risk signals for codes 4 and 5).
        if (messages)
            return messages[lang];
        const r = reasonFor(code);
        return r ? r[lang] : `Unknown reason code ${code}`;
    }, [lang]);
    const value = useMemo(() => ({
        health,
        mode: health.kind === "ok" ? health.chainMode : null,
        refreshHealth,
        lang,
        setLang,
        reasonText,
    }), [health, refreshHealth, lang, setLang, reasonText]);
    return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useAppState() {
    const ctx = useContext(Ctx);
    if (!ctx)
        throw new Error("useAppState must be used inside <AppStateProvider>");
    return ctx;
}
