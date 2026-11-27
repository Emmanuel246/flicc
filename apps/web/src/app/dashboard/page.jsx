"use client";

import { useState, useEffect } from "react";
import { fetchNetworkStats, triggerAttack, triggerDemoReset } from "../../lib/api";
import { getFeedClient } from "../../lib/ws";
import PidginBadge from "../../components/PidginBadge";
import {
  Activity,
  ShieldAlert,
  Zap,
  TrendingDown,
  RotateCcw,
  CheckCircle,
  AlertTriangle,
  Play
} from "lucide-react";

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [liveEvents, setLiveEvents] = useState([]);
  const [pendingAttempts, setPendingAttempts] = useState(new Map());
  const [pidginMode, setPidginMode] = useState(false);
  const [attackLoading, setAttackLoading] = useState(false);
  const [attackReport, setAttackReport] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [riskPoints, setRiskPoints] = useState([]);

  const loadStats = async () => {
    try {
      const data = await fetchNetworkStats();
      setStats(data);
    } catch (err) {
      console.warn("Failed to load network stats:", err);
    }
  };

  useEffect(() => {
    loadStats();

    const feed = getFeedClient();
    feed.connect();

    const unsubCreated = feed.subscribe("attempt.created", (payload, full) => {
      setPendingAttempts((prev) => {
        const next = new Map(prev);
        next.set(full.attemptId, {
          attemptId: full.attemptId,
          amount: payload.amount,
          merchantId: payload.merchantId,
          serial: payload.serial,
          startedAt: Date.now()
        });
        return next;
      });
      setLiveEvents((prev) => [
        { type: "created", attemptId: full.attemptId, payload, ts: Date.now() },
        ...prev.slice(0, 24)
      ]);
    });

    const unsubSettled = feed.subscribe("attempt.settled", (payload, full) => {
      setPendingAttempts((prev) => {
        const next = new Map(prev);
        next.delete(full.attemptId);
        return next;
      });
      setLiveEvents((prev) => [
        { type: "settled", attemptId: full.attemptId, payload, ts: Date.now() },
        ...prev.slice(0, 24)
      ]);
      loadStats();
    });

    const unsubScored = feed.subscribe("attempt.scored", (payload) => {
      setRiskPoints((prev) => [
        { score: payload.scoreBps, signals: payload.signals || [], ts: Date.now() },
        ...prev.slice(0, 29)
      ]);
    });

    const unsubRisk = feed.subscribe("risk.updated", (payload) => {
      setRiskPoints((prev) => {
        const next = [...prev];
        next[payload.index] = payload.value;
        return next;
      });
    });

    return () => {
      unsubCreated();
      unsubSettled();
      unsubScored();
      unsubRisk();
    };
  }, []);

  const handleSimulateAttack = async (type) => {
    setAttackLoading(true);
    setAttackReport(null);
    try {
      const res = await triggerAttack(type);
      setAttackReport(res);
      loadStats();
    } catch (err) {
      alert("Attack simulation failed: " + err.message);
    } finally {
      setAttackLoading(false);
    }
  };

  const handleResetDemo = async () => {
    if (!confirm("Reset demo environment? This registers fresh demo cards.")) return;
    setResetting(true);
    try {
      await triggerDemoReset();
      setAttackReport(null);
      setLiveEvents([]);
      loadStats();
      alert("Demo environment reset cleanly.");
    } catch (err) {
      alert("Demo reset failed: " + err.message);
    } finally {
      setResetting(false);
    }
  };

  // Money in transit calculations
  const pendingList = Array.from(pendingAttempts.values());
  const pendingCount = pendingList.length;
  const pendingAmount = pendingList.reduce((sum, item) => sum + (item.amount || 0), 0);

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-2 border-b border-[#27272a]">
        <div>
          <h1 className="text-xl font-black text-white tracking-wide">NETWORK MONITOR</h1>
          <p className="text-xs text-zinc-400">Solana Devnet Live Activity</p>
        </div>
        <div className="flex items-center gap-2">
          {/* EN / Pidgin Language Toggle */}
          <button
            onClick={() => setPidginMode(!pidginMode)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-mono text-zinc-300 hover:border-zinc-700 transition-colors"
          >
            <span>{pidginMode ? "Pidgin" : "English"}</span>
            {pidginMode && <PidginBadge />}
          </button>

          <button
            onClick={handleResetDemo}
            disabled={resetting}
            className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-rose-500/50 text-xs font-mono text-zinc-400 hover:text-rose-400 transition-colors flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{resetting ? "Resetting..." : "Reset Demo"}</span>
          </button>
        </div>
      </div>

      {/* MONEY IN TRANSIT METER (A8 / Part D) */}
      <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-950/40 via-[#121217] to-zinc-900 border border-emerald-500/30 flex items-center justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
            <span className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
              Money in Transit
            </span>
          </div>
          <p className="text-2xl font-black font-mono text-white">
            {(pendingAmount / 1000000).toFixed(2)}{" "}
            <span className="text-xs font-sans text-emerald-400">fUSDC</span>
          </p>
          <p className="text-[11px] text-zinc-400">
            {pendingCount} tap{pendingCount === 1 ? "" : "s"} currently in flight to Solana
          </p>
        </div>

        <div className="text-right font-mono">
          <span className="text-[10px] text-zinc-500 block uppercase">Median Latency</span>
          <span className="text-lg font-black text-emerald-400">
            {stats?.avgConfirmMs ? `${stats.avgConfirmMs} ms` : "< 1500 ms"}
          </span>
          <span className="text-[10px] text-zinc-500 block">Devnet Target: &lt;1.5s</span>
        </div>
      </div>

      {/* Network Overview Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-0.5">
          <span className="text-[11px] text-zinc-500 block">Total Volume</span>
          <p className="text-lg font-black font-mono text-white">
            {stats ? (stats.volume / 1000000).toFixed(2) : "0.00"}{" "}
            <span className="text-[10px] text-zinc-400">USDC</span>
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-0.5">
          <span className="text-[11px] text-zinc-500 block">Approved Taps</span>
          <p className="text-lg font-black font-mono text-emerald-400">
            {stats?.approved ?? 0} <span className="text-[10px] text-zinc-500">/ {stats?.count ?? 0}</span>
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-0.5">
          <span className="text-[11px] text-zinc-500 block">Rule Stops</span>
          <p className="text-lg font-black font-mono text-amber-400">
            {stats?.ruleStops ?? 0}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-0.5">
          <span className="text-[11px] text-zinc-500 block">Model Stops</span>
          <p className="text-lg font-black font-mono text-purple-400">
            {stats?.modelStops ?? 0}
          </p>
        </div>
      </div>

      {/* ATTACK SIMULATOR (A10 / Part D) */}
      <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            <span className="text-xs font-semibold text-white uppercase tracking-wider">
              Attack Simulator (Controlled Runs)
            </span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">30% Spend Cap Rule</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { id: "card_testing", label: "Card Testing", desc: ">=4 small taps / 60s" },
            { id: "clone", label: "Clone Attack", desc: "Merchant switch < 60s" },
            { id: "drain", label: "Balance Drain", desc: "Repeated large taps" },
            { id: "burst", label: "Velocity Burst", desc: "A -> B -> A rapid taps" }
          ].map((atk) => (
            <button
              key={atk.id}
              onClick={() => handleSimulateAttack(atk.id)}
              disabled={attackLoading}
              className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-rose-500/50 text-left transition-all disabled:opacity-50"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-white">{atk.label}</span>
                <Play className="w-3 h-3 text-rose-400" />
              </div>
              <p className="text-[10px] text-zinc-500">{atk.desc}</p>
            </button>
          ))}
        </div>

        {attackReport && (
          <div
            className={`p-3 rounded-lg border text-xs font-mono space-y-1.5 ${
              attackReport.passed
                ? "bg-emerald-950/20 border-emerald-500/40 text-emerald-300"
                : "bg-rose-950/20 border-rose-500/40 text-rose-300"
            }`}
          >
            <div className="flex items-center justify-between font-bold">
              <span>Attack Result: {attackReport.type}</span>
              <span>{attackReport.passed ? "PROTECTED (PASS)" : "BREACHED (FAIL)"}</span>
            </div>
            <div className="text-[11px] space-y-0.5 text-zinc-400">
              <p>Designated Code: {attackReport.designatedCode} (Triggered: {attackReport.designatedCodeAppeared ? "YES" : "NO"})</p>
              <p>Approved in Attack: {(attackReport.totalApprovedAmount / 1000000).toFixed(2)} USDC (Cap Held: {attackReport.spendCapHolds ? "YES" : "NO"})</p>
            </div>
          </div>
        )}
      </div>

      {/* RISK SCORE SCATTERPLOT (NEW SECTION) */}
      <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-semibold text-white uppercase tracking-wider">
              Risk Score Scatterplot
            </span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">Live Data</span>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span>Low Risk</span>
            <span>Threshold</span>
            <span>High Risk</span>
          </div>
          <div className="h-2.5 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-rose-500"
              style={{ width: `${Math.min(100, (stats?.riskThreshold || 0) * 100)}%` }}
            />
          </div>
        </div>

        <div className="divide-y divide-zinc-800/60 max-h-60 overflow-y-auto">
          {riskPoints.length === 0 ? (
            <p className="py-4 text-center text-zinc-500 text-xs font-sans">
              No risk data available yet.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {riskPoints.map((point, idx) => (
                <div
                  key={idx}
                  className="flex flex-col items-center text-xs font-mono"
                >
                  <div
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor:
                        point.value < 0.3
                          ? "rgb(16 185 129 /  var(--tw-bg-opacity))"
                          : point.value < 0.7
                          ? "rgb(229 231 235 /  var(--tw-bg-opacity))"
                          : "rgb(220 38 38 /  var(--tw-bg-opacity))",
                      transition: "background-color 0.3s"
                    }}
                  />
                  <span className="mt-1" style={{ color: "rgb(229 231 235)" }}>
                    {point.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* LIVE RISK SCATTER */}
      <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-purple-400" />
            <span className="text-xs font-semibold text-white uppercase tracking-wider">Live Risk Scatter</span>
          </div>
          <span className="text-[10px] font-mono text-rose-400">DECLINE ≥ 8,000 bps</span>
        </div>
        <div className="relative h-28 rounded-lg bg-zinc-950 border border-zinc-800 overflow-hidden">
          <div className="absolute left-0 right-0 border-t border-dashed border-rose-500/60" style={{ top: "20%" }}>
            <span className="absolute right-2 -top-4 text-[9px] font-mono text-rose-400">8,000</span>
          </div>
          {riskPoints.map((point, index) => {
            const score = typeof point === "object" ? point.score : point;
            if (typeof score !== "number") return null;
            const left = `${Math.min(96, 4 + index * 3.15)}%`;
            const top = `${Math.max(5, Math.min(92, 92 - (score / 10000) * 88))}%`;
            return (
              <span
                key={`${point.ts || index}-${index}`}
                title={`${score} bps`}
                className={`absolute w-2 h-2 rounded-full -translate-x-1/2 -translate-y-1/2 ${score >= 8000 ? "bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,.8)]" : "bg-emerald-400"}`}
                style={{ left, top }}
              />
            );
          })}
          {riskPoints.length === 0 && (
            <p className="absolute inset-0 flex items-center justify-center text-[11px] text-zinc-600">Waiting for live attempts</p>
          )}
        </div>
      </div>

      {/* LIVE EVENT FEED */}
      <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-semibold text-white uppercase tracking-wider">
              Live Event Feed (/feed)
            </span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">Auto-updating</span>
        </div>

        <div className="divide-y divide-zinc-800/60 max-h-80 overflow-y-auto font-mono text-xs">
          {liveEvents.length === 0 ? (
            <p className="py-4 text-center text-zinc-500 text-xs font-sans">
              Listening for card taps on WebSocket feed...
            </p>
          ) : (
            liveEvents.map((evt, idx) => (
              <div key={idx} className="py-2 flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                        evt.type === "created"
                          ? "bg-blue-500/10 text-blue-400 border border-blue-500/30"
                          : evt.payload.decision === 1
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                          : "bg-rose-500/10 text-rose-400 border border-rose-500/30"
                      }`}
                    >
                      {evt.type === "created"
                        ? "ATTEMPT CREATED"
                        : evt.payload.decision === 1
                        ? "APPROVED"
                        : `DECLINED (Code ${evt.payload.reasonCode})`}
                    </span>
                    <span className="text-zinc-400 text-[11px]">
                      {evt.payload.orderId || evt.attemptId}
                    </span>
                  </div>
                  {evt.payload.messages && (
                    <p className="text-[11px] text-zinc-300 font-sans">
                      {pidginMode ? evt.payload.messages.pidgin : evt.payload.messages.en}
                    </p>
                  )}
                </div>
                <span className="text-[10px] text-zinc-600">
                  {new Date(evt.ts).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
