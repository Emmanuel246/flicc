"use client";

import { useEffect, useState } from "react";
import {
  CreditCard,
  Copy,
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
  fetchCards,
  fetchCardFunding,
  registerCard,
  requestFaucet,
  updateCardStatus
} from "../../lib/api";

const DEMO_SERIAL = "04a1b2c3d4e5f6";
const NFC_CARD_MIME_TYPE = "application/vnd.flicc.card+json";

function formatUsdc(baseUnits) {
  return ((Number(baseUnits) || 0) / 1000000).toFixed(2);
}

export default function CardPage() {
  const [serial, setSerial] = useState(DEMO_SERIAL);
  const [card, setCard] = useState(null);
  const [issuedCards, setIssuedCards] = useState([]);
  const [funding, setFunding] = useState(null);
  const [dailyLimit, setDailyLimit] = useState("100.00");
  const [depositAmount, setDepositAmount] = useState("10.00");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [nfcSupported, setNfcSupported] = useState(false);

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
    fetchCards().then(setIssuedCards).catch(() => setIssuedCards([]));
    setNfcSupported(typeof window !== "undefined" && "NDEFReader" in window);
  }, []);

  const issueCard = async (serialToIssue = serial) => {
    if (!/^[0-9a-f]{14}$/.test(serialToIssue)) {
      setMessage({ type: "error", text: "Serial must be 14 lowercase hexadecimal characters." });
      return;
    }
    setSerial(serialToIssue);
    setLoading(true);
    try {
      const result = await registerCard({
        serial: serialToIssue,
        dailyLimit: Math.round(Number(dailyLimit) * 1000000)
      });
      setCard({
        serial: serialToIssue,
        owner: result.owner,
        status: 0,
        locked: false,
        balance: result.balance || 0,
        dailyLimit: Math.round(Number(dailyLimit) * 1000000),
        fundingMode: result.fundingMode,
        recentAttempts: []
      });
      await loadCard(serialToIssue);
      const currentCards = await fetchCards().catch(() => null);
      if (currentCards) setIssuedCards(currentCards);
      setMessage({
        type: "success",
        text: result.signature
          ? "Card issued on Solana devnet and saved to this app."
          : "Card loaded from the chain and saved to this app.",
        explorerUrl: result.explorerUrl
      });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const issueNewCard = () => {
    const bytes = new Uint8Array(7);
    window.crypto.getRandomValues(bytes);
    const newSerial = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    issueCard(newSerial);
  };

  const toggleLock = async () => {
    if (!card) return;
    setLoading(true);
    try {
      const result = await updateCardStatus(serial, !card.locked);
      setCard((current) => ({ ...current, locked: result.locked, status: result.status }));
      setMessage({
        type: "success",
        text: result.locked ? "Card locked. Payments will be declined." : "Card unlocked. Payments can resume.",
        explorerUrl: result.explorerUrl
      });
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
        throw new Error("Linked-wallet deposits are not enabled in this demo. Select Generate devnet address and use the custodial demo funding flow.");
      } else {
        setMessage({
          type: "success",
          text: `Devnet deposit confirmed: ${formatUsdc(amount)} fUSDC${result.signature ? ` · tx ${result.signature.slice(0, 8)}…` : ""}.`,
          explorerUrl: result.explorerUrl
        });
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
          : "Test fUSDC faucet request received.",
        explorerUrl: result.explorerUrl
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

  const writeCardToNfc = async () => {
    if (!card) return;
    if (!nfcSupported) {
      setMessage({ type: "error", text: "NFC writing requires a supported Android browser over HTTPS. You can still use the card serial with the simulated tap option." });
      return;
    }
    setLoading(true);
    setMessage({ type: "success", text: "Hold a blank, writable NFC tag near your phone." });
    try {
      const ndef = new window.NDEFReader();
      await ndef.write({
        records: [
          {
            recordType: "mime",
            mediaType: NFC_CARD_MIME_TYPE,
            data: JSON.stringify({ application: "Flicc", version: 1, serial: card.serial })
          },
          { recordType: "text", data: `Flicc card ${card.serial}` }
        ]
      });
      setMessage({ type: "success", text: `NFC card written and linked to ${card.serial}. Tap it at the kiosk to pay.` });
    } catch (error) {
      setMessage({ type: "error", text: error.message || "Could not write this NFC tag. Use a writable NDEF tag and try again." });
    } finally {
      setLoading(false);
    }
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
          <div>
            <span>{message.text}</span>
            {message.explorerUrl && (
              <a href={message.explorerUrl} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 underline underline-offset-2">
                View transaction <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      <section className="p-4 rounded-xl bg-flicc-card border border-flicc-border space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-200">Cards issued to this app</h2>
            <p className="text-[11px] text-zinc-500">Loaded from the active chain. Newly issued devnet cards remain available after reload.</p>
          </div>
          <button onClick={issueNewCard} disabled={loading} className="px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[11px] font-bold text-black disabled:opacity-40">
            Issue new card
          </button>
        </div>
        <div className="flex gap-2 overflow-x-auto">
          {issuedCards.map((issued) => (
            <button key={issued.serial} onClick={() => { setSerial(issued.serial); loadCard(issued.serial); }} className={`shrink-0 px-3 py-2 rounded-lg border text-left ${card?.serial === issued.serial ? "border-emerald-500/50 bg-emerald-500/10" : "border-zinc-800 bg-zinc-900"}`}>
              <span className="block text-[11px] font-mono text-zinc-200">{issued.serial}</span>
              <span className="block mt-1 text-[10px] text-zinc-500">{formatUsdc(issued.balance)} fUSDC · {issued.locked ? "locked" : "active"}</span>
            </button>
          ))}
          {issuedCards.length === 0 && <p className="text-xs text-zinc-500">No cards issued yet. Issue one to get started.</p>}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="p-4 rounded-xl bg-flicc-card border border-flicc-border space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <CreditCard className="w-4 h-4 text-emerald-400" /> Issue or load card
          </div>

          <label className="block">
            <span className="text-[11px] text-zinc-500">Card serial · 14 lowercase hex characters</span>
            <input value={serial} onChange={(e) => setSerial(e.target.value.toLowerCase())} className="mt-1 w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none" />
          </label>

          <p className="text-[11px] text-zinc-500">Cards are registered on-chain. Use the NFC serial for a physical card, or issue a new app card for the demo.</p>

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

          <button onClick={writeCardToNfc} disabled={!card || loading} className="w-full py-2.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-xs font-bold text-cyan-200 flex items-center justify-center gap-2 disabled:opacity-40">
            <CreditCard className="w-4 h-4" /> Write card details to blank NFC
          </button>
          <p className="text-[10px] text-zinc-500">Writes this card's app serial to a writable NDEF tag. Use Android Chrome over HTTPS.</p>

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
