"use client";

import { useState, useEffect, useRef } from "react";
import { createMerchant, fetchMerchants, fetchMerchantSummary, fetchMerchantTransactions } from "../../lib/api";
import { getFeedClient } from "../../lib/ws";
import { Store, ShieldCheck, DollarSign, TrendingUp, AlertOctagon, ExternalLink, Plus, CheckCircle2, AlertTriangle } from "lucide-react";

export default function MerchantPage() {
  const [merchants, setMerchants] = useState([]);
  const [selectedId, setSelectedId] = useState("coffee-shop");
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [merchantName, setMerchantName] = useState("");
  const [creatingMerchant, setCreatingMerchant] = useState(false);
  const [createMessage, setCreateMessage] = useState(null);
  const selectedIdRef = useRef(selectedId);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const loadData = async (mId) => {
    try {
      const [sumData, txData] = await Promise.all([
        fetchMerchantSummary(mId),
        fetchMerchantTransactions(mId)
      ]);
      if (mId !== selectedIdRef.current) return;
      setSummary(sumData);
      setTransactions(Array.isArray(txData) ? txData : []);
    } catch (err) {
      console.warn("Failed to load merchant data:", err);
    }
  };

  useEffect(() => {
    fetchMerchants().then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        setMerchants(data);
        setSelectedId((currentId) =>
          data.some((merchant) => merchant.id === currentId) ? currentId : data[0].id
        );
      }
    }).catch((err) => {
      console.warn("Failed to load merchants:", err);
    });

    // Subscribe to WebSocket feed for real-time updates
    const feed = getFeedClient();
    feed.connect();
    const unsub = feed.subscribe("attempt.settled", (payload) => {
      loadData(selectedIdRef.current);
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (selectedId) loadData(selectedId);
  }, [selectedId]);

  const handleCreateMerchant = async (event) => {
    event.preventDefault();
    if (!merchantName.trim()) return;
    setCreatingMerchant(true);
    setCreateMessage(null);
    try {
      const created = await createMerchant(merchantName.trim());
      setMerchants((current) => [...current.filter((merchant) => merchant.id !== created.id), created]);
      selectedIdRef.current = created.id;
      setSelectedId(created.id);
      setMerchantName("");
      setCreateMessage({
        type: "success",
        text: `${created.name} is ready to accept payments.`,
        explorerUrl: created.explorerUrl
      });
    } catch (error) {
      setCreateMessage({ type: "error", text: error.message });
    } finally {
      setCreatingMerchant(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-2 border-b border-[#27272a]">
        <div>
          <h1 className="text-xl font-black text-white tracking-wide">MERCHANT TERMINAL</h1>
          <p className="text-xs text-zinc-400">Real-Time Settlements & Protection</p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => {
            const nextId = e.target.value;
            selectedIdRef.current = nextId;
            setSelectedId(nextId);
          }}
          className="bg-[#121217] border border-[#27272a] text-zinc-200 text-xs rounded-lg px-2.5 py-1.5 focus:border-emerald-500 focus:outline-none"
        >
          {merchants.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name || m.id}
            </option>
          ))}
        </select>
      </div>

      <section className="p-4 rounded-xl bg-[#121217] border border-[#27272a] space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
          <Store className="w-4 h-4 text-emerald-400" /> Create merchant
        </div>
        <form onSubmit={handleCreateMerchant} className="flex gap-2">
          <input
            value={merchantName}
            onChange={(event) => setMerchantName(event.target.value)}
            placeholder="Merchant name"
            maxLength={48}
            className="min-w-0 flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
          />
          <button type="submit" disabled={creatingMerchant || merchantName.trim().length < 2} className="px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-black disabled:opacity-40 inline-flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> {creatingMerchant ? "Creating" : "Create"}
          </button>
        </form>
        <p className="text-[10px] text-zinc-500">Creates an active merchant with an fUSDC receiving account and adds it to the kiosk.</p>
        {createMessage && (
          <div className={`text-xs flex items-start gap-2 ${createMessage.type === "success" ? "text-emerald-300" : "text-rose-300"}`}>
            {createMessage.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{createMessage.text}{createMessage.explorerUrl && <a href={createMessage.explorerUrl} target="_blank" rel="noreferrer" className="ml-2 underline">View registration</a>}</span>
          </div>
        )}
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-1">
          <div className="flex items-center justify-between text-zinc-500 text-xs">
            <span>Settled Vault</span>
            <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <p className="text-lg font-black font-mono text-white">
            {summary ? (summary.balance / 1000000).toFixed(2) : "0.00"}{" "}
            <span className="text-[10px] font-sans text-emerald-400">fUSDC</span>
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-1">
          <div className="flex items-center justify-between text-zinc-500 text-xs">
            <span>Sales Today</span>
            <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <p className="text-lg font-black font-mono text-white">
            {summary ? (summary.salesToday / 1000000).toFixed(2) : "0.00"}{" "}
            <span className="text-[10px] font-sans text-blue-400">fUSDC</span>
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-1">
          <div className="flex items-center justify-between text-zinc-500 text-xs">
            <span>Saved from Fraud</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <p className="text-lg font-black font-mono text-emerald-400">
            {summary ? (summary.amountKeptFromFraud / 1000000).toFixed(2) : "0.00"}{" "}
            <span className="text-[10px] font-sans">USDC</span>
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] space-y-1">
          <div className="flex items-center justify-between text-zinc-500 text-xs">
            <span>Declines</span>
            <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <p className="text-lg font-black font-mono text-rose-400">
            {summary ? summary.declines : "0"}
          </p>
        </div>
      </div>

      {/* Recent Transactions List */}
      <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
            Settlement Feed (Live)
          </span>
          <span className="text-[10px] font-mono text-zinc-500">
            {transactions.length} recorded
          </span>
        </div>

        <div className="divide-y divide-zinc-800/60 max-h-96 overflow-y-auto">
          {transactions.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4 text-center">No transactions recorded yet.</p>
          ) : (
            transactions.map((tx) => (
              <div key={tx.attemptId || tx.orderId} className="py-2.5 flex items-center justify-between text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ${
                        tx.decision === 1
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                          : "bg-rose-500/10 text-rose-400 border border-rose-500/30"
                      }`}
                    >
                      {tx.decision === 1 ? "SETTLED" : "BLOCKED"}
                    </span>
                    <span className="font-mono text-zinc-300">
                      {(tx.amount / 1000000).toFixed(2)} fUSDC
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-500 font-mono">
                    Card: {tx.serial} • {new Date(tx.createdAt).toLocaleTimeString()}
                  </p>
                </div>

                <div className="text-right">
                  {tx.explorerUrl ? (
                    <a
                      href={tx.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline font-mono"
                    >
                      <span>Explorer</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-[10px] font-mono text-zinc-500">MOCK</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
