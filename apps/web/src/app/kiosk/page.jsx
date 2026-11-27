"use client";

import { useState, useEffect } from "react";
import { createOrder, submitTap, fetchMerchants } from "../../lib/api";
import PidginBadge from "../../components/PidginBadge";
import {
  Smartphone,
  CheckCircle2,
  XCircle,
  ExternalLink,
  RotateCcw,
  Wifi,
  ShoppingBag,
  CreditCard,
  AlertTriangle
} from "lucide-react";

const DEMO_CARDS = [
  { serial: "04a1b2c3d4e5f6", label: "Card A (Primary - Funded)", balance: "100.00 USDC" },
  { serial: "04b2c3d4e5f6a1", label: "Card B (Secondary)", balance: "50.00 USDC" },
  { serial: "04c3d4e5f6a1b2", label: "Card C (Low Balance)", balance: "2.00 USDC" }
];

const PRESET_ITEMS = [
  { name: "Espresso", price: 2500000, display: "2.50 USDC" },
  { name: "Croissant", price: 3500000, display: "3.50 USDC" },
  { name: "Jollof Rice & Chicken", price: 6000000, display: "6.00 USDC" },
  { name: "Transit Pass", price: 1500000, display: "1.50 USDC" }
];

export default function KioskPage() {
  const [merchants, setMerchants] = useState([]);
  const [selectedMerchant, setSelectedMerchant] = useState("coffee-shop");
  const [selectedItems, setSelectedItems] = useState([]);
  const [customAmount, setCustomAmount] = useState("");

  const [order, setOrder] = useState(null);
  const [step, setStep] = useState("builder"); // 'builder' | 'pay' | 'receipt'
  const [nfcSupported, setNfcSupported] = useState(false);
  const [nfcScanning, setNfcScanning] = useState(false);
  const [nfcError, setNfcError] = useState("");
  const [tapLoading, setTapLoading] = useState(false);
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    fetchMerchants()
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setMerchants(data);
          setSelectedMerchant(data[0].id);
        }
      })
      .catch(() => {
        setMerchants([{ id: "coffee-shop", active: true }]);
      });

    if (typeof window !== "undefined" && "NDEFReader" in window) {
      setNfcSupported(true);
    }
  }, []);

  const totalAmount =
    customAmount && !isNaN(Number(customAmount))
      ? Math.round(Number(customAmount) * 1000000)
      : selectedItems.reduce((sum, item) => sum + item.price, 0);

  const handleAddItem = (item) => {
    setSelectedItems((prev) => [...prev, item]);
    setCustomAmount("");
  };

  const handleCreateOrder = async () => {
    if (totalAmount <= 0) return;
    setTapLoading(true);
    try {
      const res = await createOrder({
        merchantId: selectedMerchant,
        amount: totalAmount,
        items: selectedItems.map((i) => i.name)
      });
      setOrder(res);
      setStep("pay");
    } catch (err) {
      alert("Failed to create order: " + err.message);
    } finally {
      setTapLoading(false);
    }
  };

  const executeTap = async (serial, tapSource) => {
    if (!order) return;
    setTapLoading(true);
    setNfcError("");
    try {
      const res = await submitTap({
        serial,
        merchantId: selectedMerchant,
        orderId: order.orderId,
        tapSource
      });
      setReceipt(res);
      setStep("receipt");
    } catch (err) {
      setNfcError(err.message || "Tap transaction failed");
    } finally {
      setTapLoading(false);
      setNfcScanning(false);
    }
  };

  const startNfcScan = async () => {
    if (!nfcSupported) {
      setNfcError("Web NFC is not supported on this browser/device.");
      return;
    }
    setNfcScanning(true);
    setNfcError("");
    try {
      const ndef = new window.NDEFReader();
      await ndef.scan();
      ndef.onreading = (event) => {
        const rawSerial = event.serialNumber || "";
        // Normalize 7-byte serial to 14 lowercase hex
        const normalized = rawSerial.replace(/[: -]/g, "").toLowerCase();
        if (normalized.length !== 14 || !/^[0-9a-f]{14}$/.test(normalized)) {
          setNfcError(`Unsupported card format (${rawSerial}). Need 14 hex chars.`);
          return;
        }
        executeTap(normalized, "nfc");
      };
      ndef.onreadingerror = () => {
        setNfcError("Could not read NFC card. Hold card closer to device.");
      };
    } catch (err) {
      setNfcScanning(false);
      setNfcError(err.message || "NFC scanning failed to start");
    }
  };

  const handleReset = () => {
    setOrder(null);
    setReceipt(null);
    setSelectedItems([]);
    setCustomAmount("");
    setNfcError("");
    setStep("builder");
  };

  return (
    <div className="space-y-4">
      {/* Kiosk Header */}
      <div className="flex items-center justify-between pb-2 border-b border-[#27272a]">
        <div>
          <h1 className="text-xl font-black text-white tracking-wide">POS KIOSK</h1>
          <p className="text-xs text-zinc-400">Point of Sale Terminal</p>
        </div>
        <select
          value={selectedMerchant}
          onChange={(e) => setSelectedMerchant(e.target.value)}
          className="bg-[#121217] border border-[#27272a] text-zinc-200 text-xs rounded-lg px-2.5 py-1.5 focus:border-emerald-500 focus:outline-none"
        >
          {merchants.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
            </option>
          ))}
        </select>
      </div>

      {/* STEP 1: ORDER BUILDER */}
      {step === "builder" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] space-y-3">
            <div className="flex items-center gap-2 text-zinc-300 text-xs font-semibold uppercase tracking-wider">
              <ShoppingBag className="w-4 h-4 text-emerald-400" />
              <span>Select Items or Custom Amount</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {PRESET_ITEMS.map((item) => (
                <button
                  key={item.name}
                  onClick={() => handleAddItem(item)}
                  className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-emerald-500/50 text-left transition-all"
                >
                  <p className="text-xs font-medium text-white">{item.name}</p>
                  <p className="text-[11px] font-mono text-emerald-400">{item.display}</p>
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-zinc-800">
              <label className="text-xs text-zinc-400 block mb-1">Custom Amount (USDC)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="e.g. 5.00"
                value={customAmount}
                onChange={(e) => {
                  setCustomAmount(e.target.value);
                  setSelectedItems([]);
                }}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Cart Summary */}
          <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400">Total Charge</p>
              <p className="text-2xl font-black font-mono text-white">
                {(totalAmount / 1000000).toFixed(2)}{" "}
                <span className="text-xs text-emerald-400 font-sans font-bold">fUSDC</span>
              </p>
              {selectedItems.length > 0 && (
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {selectedItems.length} item{selectedItems.length > 1 ? "s" : ""} selected
                </p>
              )}
            </div>

            <button
              onClick={handleCreateOrder}
              disabled={totalAmount <= 0 || tapLoading}
              className="px-5 py-2.5 rounded-xl font-bold text-sm bg-emerald-500 hover:bg-emerald-400 text-black disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg shadow-emerald-500/20"
            >
              Charge Tap
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: TAP PAY SCREEN */}
      {step === "pay" && (
        <div className="p-6 rounded-2xl bg-[#121217] border border-[#27272a] text-center space-y-6">
          <div className="space-y-1">
            <p className="text-xs text-zinc-400 uppercase tracking-widest font-mono">Order {order?.orderId}</p>
            <p className="text-3xl font-black font-mono text-white">
              {(totalAmount / 1000000).toFixed(2)}{" "}
              <span className="text-sm font-sans text-emerald-400 font-bold">fUSDC</span>
            </p>
            <p className="text-xs text-zinc-500">Merchant: {selectedMerchant}</p>
          </div>

          {/* Contactless Tap Radar Animation */}
          <div className="relative py-4 flex flex-col items-center justify-center">
            <div className="w-24 h-24 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center animate-tap-radar">
              <Wifi className="w-10 h-10 text-emerald-400 rotate-90" />
            </div>
            <p className="text-sm font-bold text-zinc-200 mt-4">Hold Card Near Reader</p>
            <p className="text-xs text-zinc-400 mt-0.5">Tap card or choose simulated card below</p>
          </div>

          {nfcError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2 text-left">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{nfcError}</span>
            </div>
          )}

          {/* Web NFC Action */}
          {nfcSupported && (
            <button
              onClick={startNfcScan}
              disabled={nfcScanning || tapLoading}
              className="w-full py-2.5 rounded-xl font-bold text-xs bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 transition-all flex items-center justify-center gap-2"
            >
              <Smartphone className="w-4 h-4 text-emerald-400" />
              <span>{nfcScanning ? "Scanning NFC Card..." : "Scan with Web NFC"}</span>
            </button>
          )}

          {/* Simulated Tap Options */}
          <div className="pt-4 border-t border-zinc-800 space-y-2 text-left">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                Simulated Cards (Demo Mode)
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-amber-400 border border-zinc-700">
                SIMULATED
              </span>
            </div>

            <div className="space-y-1.5">
              {DEMO_CARDS.map((card) => (
                <button
                  key={card.serial}
                  onClick={() => executeTap(card.serial, "simulated")}
                  disabled={tapLoading}
                  className="w-full p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-emerald-500/50 flex items-center justify-between text-xs transition-all disabled:opacity-50"
                >
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-zinc-400" />
                    <div>
                      <p className="font-medium text-white">{card.label}</p>
                      <p className="text-[10px] font-mono text-zinc-500">{card.serial}</p>
                    </div>
                  </div>
                  <span className="font-mono text-zinc-400 text-[11px]">{card.balance}</span>
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={handleReset}
            className="text-xs text-zinc-500 hover:text-zinc-300 inline-flex items-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Cancel Order</span>
          </button>
        </div>
      )}

      {/* STEP 3: RECEIPT */}
      {step === "receipt" && receipt && (
        <div
          className={`p-6 rounded-2xl border text-center space-y-5 ${
            receipt.decision === 1
              ? "bg-emerald-950/20 border-emerald-500/40"
              : "bg-rose-950/20 border-rose-500/40"
          }`}
        >
          <div className="flex flex-col items-center">
            {receipt.decision === 1 ? (
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center mb-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-400" />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-full bg-rose-500/20 border border-rose-500 flex items-center justify-center mb-2">
                <XCircle className="w-8 h-8 text-rose-400" />
              </div>
            )}
            <h2 className="text-2xl font-black tracking-tight text-white">
              {receipt.decision === 1 ? "PAYMENT APPROVED" : "PAYMENT DECLINED"}
            </h2>
            <p className="text-xs text-zinc-400 font-mono mt-0.5">
              Code {receipt.reasonCode} — {receipt.reasonKey}
            </p>
          </div>

          {/* Plain language messages */}
          <div className="p-3.5 rounded-xl bg-[#121217] border border-[#27272a] text-left space-y-2 text-xs">
            <div>
              <p className="text-[10px] uppercase font-semibold text-zinc-500">English</p>
              <p className="text-zinc-200 mt-0.5">{receipt.messages?.en}</p>
            </div>
            <div className="pt-2 border-t border-zinc-800">
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase font-semibold text-zinc-500">Nigerian Pidgin</p>
                <PidginBadge />
              </div>
              <p className="text-zinc-300 mt-0.5 font-medium">{receipt.messages?.pidgin}</p>
            </div>
          </div>

          {/* Transaction Metadata */}
          <div className="grid grid-cols-2 gap-2 text-left text-xs font-mono">
            <div className="p-2.5 rounded-lg bg-[#121217] border border-[#27272a]">
              <span className="text-[10px] text-zinc-500 block">Confirm Latency</span>
              <span className="text-white font-bold">{receipt.confirmMs} ms</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#121217] border border-[#27272a]">
              <span className="text-[10px] text-zinc-500 block">Risk Score</span>
              <span className="text-white font-bold">{receipt.scoreBps} bps</span>
            </div>
          </div>

          {/* Explorer Link / MOCK Badge */}
          <div className="pt-1">
            {receipt.mode === "real" && receipt.signature ? (
              <a
                href={receipt.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:underline font-mono"
              >
                <span>View on Solana Explorer</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-400 border border-zinc-700">
                MOCK DEVNET EXECUTION
              </span>
            )}
          </div>

          <button
            onClick={handleReset}
            className="w-full py-3 rounded-xl font-bold text-sm bg-white hover:bg-zinc-200 text-black transition-all shadow-md"
          >
            Start New Order
          </button>
        </div>
      )}
    </div>
  );
}
