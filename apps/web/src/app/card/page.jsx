"use client";

import { useEffect, useState } from "react";
import {
  CreditCard,
  Copy,
  Wallet,
  Lock,
  Unlock,
  Droplets,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle
} from "lucide-react";
import {
  depositCard,
  fetchCard,
  fetchCardFunding,
  registerCard,
  requestFaucet,
  submitLinkedTransaction,
  updateCardStatus
} from "../../lib/api";

const DEMO_SERIAL = "04a1b2c3d4e5f6";

function formatUsdc(baseUnits) {
  return ((Number(baseUnits) || 0) / 1000000).toFixed(2);
}

export default function CardPage() {
  const [serial, setSerial] = useState(DEMO_SERIAL);
  const [card, setCard] = useState(null);
  const [funding, setFunding] = useState(null);
  const [owner, setOwner] = useState("");
  const [dailyLimit, setDailyLimit] = useState("100.00");
  const [depositAmount, setDepositAmount] = useState("10.00");
  const [walletAddress, setWalletAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);

  const loadCard = async (cardSerial = serial) => {
    if (!/^[0-9a-f]{14}$/.test(cardSerial)) {
      setMessage({ type: "error", text: "Serial must be 14 lowercase hexadecimal characters." });
      return;
    }
    setLoading(true);
    try {
      const [cardData, fundingData] = await Promise.all([
        fetchCard(cardSerial),
        fetchCardFunding(cardSerial)
      ]);
      setCard(cardData);
      setFunding(fundingData);
      setMessage(null);
    } catch (error) {
      setCard(null);
      setFunding(null);
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCard(DEMO_SERIAL);
  }, []);

  const connectWallet = async () => {
    const provider = window?.solana;
    if (!provider?.isSolana) {
      setMessage({ type: "error", text: "Open this page in Phantom or Solflare, or use the DEMO funding address." });
      return;
    }
    try {
      const response = await provider.connect();
      const address = response.publicKey?.toString?.() || provider.publicKey?.toString?.();
      if (!address) throw new Error("Wallet did not return a public key.");
      setWalletAddress(address);
      setOwner(address);
      setMessage({ type: "success", text: `Wallet connected: ${address.slice(0, 6)}…${address.slice(-4)}` });
    } catch (error) {
      setMessage({ type: "error", text: error.message || "Wallet connection was rejected." });
    }
  };

  const issueCard = async () => {
    setLoading(true);
    try {
      const result = await registerCard({
        serial,
        owner: owner.trim() || undefined,
        dailyLimit: Math.round(Number(dailyLimit) * 1000000)
      });
      setCard({
        serial,
        owner: result.owner,
        status: 0,
        locked: false,
        balance: result.balance || 0,
        dailyLimit: Math.round(Number(dailyLimit) * 1000000),
        fundingMode: result.fundingMode,
        recentAttempts: []
      });
      await loadCard(serial);
      setMessage({ type: "success", text: owner.trim() ? "Card issued and linked to your wallet." : "DEMO card issued with a custodial devnet funding address." });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const toggleLock = async () => {
    if (!card) return;
    setLoading(true);
    try {
      const result = await updateCardStatus(serial, !card.locked);
      setCard((current) => ({ ...current, locked: result.locked, status: result.status }));
      setMessage({ type: "success", text: result.locked ? "Card locked. Payments will be declined." : "Card unlocked. Payments can resume." });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const deposit = async () => {
    if (!card) return;
    setLoading(true);
    try {
      const amount = Math.round(Number(depositAmount) * 1000000);
      if (amount <= 0) throw new Error("Enter a deposit amount greater than zero.");
      const result = await depositCard(serial, amount);

      if (result.requiresSignature) {
        const provider = window?.solana;
        if (!provider?.signMessage) {
          throw new Error("Wallet signing is unavailable. Reconnect a compatible wallet.");
        }
        const signature = await provider.signMessage(new TextEncoder().encode(result.tx), "utf8");
        const signedTx = btoa(String.fromCharCode(...signature.signature));
        await submitLinkedTransaction(serial, result.txId, signedTx);
        setMessage({ type: "success", text: "Linked-wallet deposit authorization submitted." });
      } else {
        setMessage({ type: "success", text: `Devnet deposit confirmed: ${formatUsdc(amount)} fUSDC${result.signature ? ` · tx ${result.signature.slice(0, 8)}…` : ""}.` });
      }
      await loadCard(serial);
    } catch (error) {
      setMessage({ type: "error", text: error.message || "Transaction signing was rejected or expired." });
    } finally {
      setLoading(false);
    }
  };

  const faucet = async () => {
    if (!funding?.address) return;
    setLoading(true);
    try {
      const result = await requestFaucet({ address: funding.address, amount: 10000000 });
      setMessage({
        type: "success",
        text: result.signature
          ? `Test fUSDC minted: ${formatUsdc(result.amount)} · tx ${result.signature.slice(0, 8)}…`
          : "Test fUSDC faucet request received."
      });
      await loadCard(serial);
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const copyAddress = async () => {
    if (!funding?.address) return;
    await navigator.clipboard.writeText(funding.address);
    setMessage({ type: "success", text: "Funding address copied." });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-flicc-border">
        <div>
          <h1 className="text-xl font-black text-white tracking-wide">CARD WALLET</h1>
          <p className="text-xs text-zinc-400">Funding, limits & card controls</p>
        </div>
        <button onClick={() => loadCard(serial)} disabled={loading} className="p-2 rounded-lg border border-flicc-border bg-flicc-card text-zinc-400 hover:text-white">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {message && (
        <div className={`p-3 rounded-xl border text-xs flex gap-2 ${message.type === "success" ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-300" : "bg-rose-950/20 border-rose-500/30 text-rose-300"}`}>
          {message.type === "success" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="p-4 rounded-xl bg-flicc-card border border-flicc-border space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <CreditCard className="w-4 h-4 text-emerald-400" /> Issue or load card
          </div>

          <label className="block">
            <span className="text-[11px] text-zinc-500">Card serial · 14 lowercase hex characters</span>
            <input value={serial} onChange={(e) => setSerial(e.target.value.toLowerCase())} className="mt-1 w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none" />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={connectWallet} className="p-3 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 text-xs font-bold flex items-center justify-center gap-2">
              <Wallet className="w-4 h-4" /> {walletAddress ? "Wallet linked" : "Connect wallet"}
            </button>
            <button onClick={() => { setOwner(""); setWalletAddress(""); setMessage({ type: "success", text: "Custodial devnet funding address selected. The backend will create and fund the ATA on request." }); }} className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-bold">
              Generate devnet address
            </button>
          </div>

          {owner && <p className="text-[10px] font-mono text-zinc-500 break-all">Owner: {owner}</p>}

          <label className="block">
            <span className="text-[11px] text-zinc-500">Daily limit (USDC)</span>
            <input type="number" min="0.01" step="0.01" value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} className="mt-1 w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none" />
          </label>

          <button onClick={issueCard} disabled={loading} className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-bold text-sm">
            Issue / Register Card
          </button>
        </section>

        <section className="p-4 rounded-xl bg-flicc-card border border-flicc-border space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase text-zinc-500">Card balance</p>
              <p className="text-3xl font-black font-mono text-white">{formatUsdc(card?.balance)} <span className="text-xs text-emerald-400">fUSDC</span></p>
            </div>
            <span className={`px-2 py-1 rounded text-[10px] font-mono border ${card?.locked ? "text-rose-400 bg-rose-500/10 border-rose-500/30" : "text-emerald-400 bg-emerald-500/10 border-emerald-500/30"}`}>
              {card ? (card.locked ? "LOCKED" : "ACTIVE") : "UNLOADED"}
            </span>
          </div>

          {funding?.address && (
            <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase text-zinc-500">Funding address · {funding?.label || "DEMO"}</span>
                <button onClick={copyAddress} className="text-zinc-400 hover:text-white"><Copy className="w-4 h-4" /></button>
              </div>
              <p className="mt-1 text-[11px] font-mono text-zinc-300 break-all">{funding.address}</p>
            </div>
          )}

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <input type="number" min="0.01" step="0.01" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none" />
            <button onClick={deposit} disabled={!card || loading} className="px-4 py-2 rounded-lg bg-white text-black text-xs font-bold disabled:opacity-40">Deposit</button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={toggleLock} disabled={!card || loading} className="py-2.5 rounded-lg border border-zinc-800 bg-zinc-900 text-xs font-bold text-zinc-300 flex items-center justify-center gap-2 disabled:opacity-40">
              {card?.locked ? <Unlock className="w-4 h-4 text-emerald-400" /> : <Lock className="w-4 h-4 text-rose-400" />}
              {card?.locked ? "Unlock card" : "Lock card"}
            </button>
            <button onClick={faucet} disabled={!funding?.address || loading} className="py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs font-bold text-emerald-300 flex items-center justify-center gap-2 disabled:opacity-40">
              <Droplets className="w-4 h-4" /> Get test fUSDC
            </button>
          </div>

          <div className="pt-3 border-t border-zinc-800">
            <div className="flex items-center justify-between text-[10px] text-zinc-500 uppercase">
              <span>Recent attempts</span><span>{card?.recentAttempts?.length || 0}</span>
            </div>
            <div className="mt-2 space-y-1 max-h-32 overflow-y-auto">
              {(card?.recentAttempts || []).map((attempt) => (
                <div key={attempt.attemptId} className="py-1.5 flex items-center justify-between text-[11px] font-mono">
                  <span className={attempt.decision === 1 ? "text-emerald-400" : "text-rose-400"}>{attempt.decision === 1 ? "APPROVED" : "DECLINED"}</span>
                  <span className="text-zinc-500">{formatUsdc(attempt.amount)} USDC</span>
                  {attempt.signature && <ExternalLink className="w-3 h-3 text-zinc-600" />}
                </div>
              ))}
              {(!card?.recentAttempts || card.recentAttempts.length === 0) && <p className="py-3 text-center text-xs text-zinc-600">No card history yet.</p>}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
