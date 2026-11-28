"use client";

import { useState, useEffect } from "react";
import { createOrder, submitTap, fetchMerchants, fetchCards, fetchCard } from "../../lib/api";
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
  AlertTriangle,
  ChevronDown,
  X
} from "lucide-react";

const PRESET_ITEMS = [
  { name: "Espresso", price: 2500000, display: "2.50 USDC" },
  { name: "Croissant", price: 3500000, display: "3.50 USDC" },
  { name: "Jollof Rice & Chicken", price: 6000000, display: "6.00 USDC" },
  { name: "Transit Pass", price: 1500000, display: "1.50 USDC" }
];

const NFC_CARD_MIME_TYPE = "application/vnd.flicc.card+json";

function recordDataToText(record) {
  if (!record?.data) return "";
  return new TextDecoder().decode(record.data);
}

function textRecordContent(record) {
  const directText = recordDataToText(record).trim();
  if (directText.startsWith("Flicc card ")) return directText;
  const data = record?.data;
  if (data instanceof DataView && data.byteLength > 1) {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const languageLength = bytes[0] & 0x3f;
    if (1 + languageLength < bytes.length) {
      const encoding = bytes[0] & 0x80 ? "utf-16" : "utf-8";
      return new TextDecoder(encoding).decode(bytes.subarray(1 + languageLength)).trim();
    }
  }
  return directText;
}

function serialFromNfcEvent(event) {
  const records = Array.from(event.message?.records || []);
  const cardRecord = records.find((record) => record.recordType === "mime" && record.mediaType === NFC_CARD_MIME_TYPE);
  if (cardRecord) {
    try {
      const payload = JSON.parse(recordDataToText(cardRecord));
      if (typeof payload.serial === "string" && /^[0-9a-f]{14}$/i.test(payload.serial)) {
        return payload.serial.toLowerCase();
      }
    } catch {}
  }

  const textRecord = records.find((record) => record.recordType === "text");
  if (textRecord) {
    const text = textRecordContent(textRecord);
    const match = text.match(/(?:^|\s)Flicc card ([0-9a-f]{14})(?:$|\s)/i);
    if (match) return match[1].toLowerCase();
  }

  const uid = (event.serialNumber || "").replace(/[: -]/g, "").toLowerCase();
  return /^[0-9a-f]{14}$/.test(uid) ? uid : null;
}

export default function KioskPage() {
  const [merchants, setMerchants] = useState([]);
  const [selectedMerchant, setSelectedMerchant] = useState("coffee-shop");
  const [selectedItems, setSelectedItems] = useState([]);
  const [selectedItemsExpanded, setSelectedItemsExpanded] = useState(false);
  const [customAmount, setCustomAmount] = useState("");

  const [order, setOrder] = useState(null);
  const [step, setStep] = useState("builder"); // 'builder' | 'pay' | 'receipt'
  const [nfcSupported, setNfcSupported] = useState(false);
  const [nfcScanning, setNfcScanning] = useState(false);
  const [nfcError, setNfcError] = useState("");
  const [tapLoading, setTapLoading] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [cards, setCards] = useState([]);
  const [showSimulation, setShowSimulation] = useState(false);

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

    fetchCards()
      .then((data) => setCards(Array.isArray(data) ? data : []))
      .catch(() => setCards([]));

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
    setSelectedItemsExpanded(true);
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
      const updatedCard = await fetchCard(serial).catch(() => null);
      if (updatedCard) {
        setCards((current) => current.map((card) => card.serial === serial ? updatedCard : card));
      }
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
      let tapHandled = false;
      ndef.onreading = (event) => {
        if (tapHandled) return;
        const serial = serialFromNfcEvent(event);
        if (!serial) {
          setNfcError("This tag has no Flicc card data and its NFC UID is not a registered 7-byte card. Write a card from the Card page first.");
          return;
        }
        tapHandled = true;
        ndef.onreading = null;
        executeTap(serial, "nfc");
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
              {m.name || m.id}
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

            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60">
              <button
                type="button"
                aria-expanded={selectedItemsExpanded}
                onClick={() => setSelectedItemsExpanded((expanded) => !expanded)}
                className="w-full px-3 py-2.5 flex items-center justify-between text-left"
              >
                <span className="text-xs font-semibold text-zinc-300">
                  Selected items{selectedItems.length > 0 ? ` (${selectedItems.length})` : ""}
                  {customAmount && ` · ${Number(customAmount || 0).toFixed(2)} fUSDC custom charge`}
                </span>
                <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform ${selectedItemsExpanded ? "rotate-180" : ""}`} />
              </button>
              {selectedItemsExpanded && (
                <div className="px-3 pb-3 space-y-1 border-t border-zinc-800">
                  {selectedItems.map((item, index) => (
                    <div key={`${item.name}-${index}`} className="pt-2 flex items-center justify-between text-xs">
                      <span className="text-zinc-300">{item.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-zinc-500">{(item.price / 1000000).toFixed(2)} fUSDC</span>
                        <button type="button" aria-label={`Remove ${item.name}`} onClick={() => setSelectedItems((items) => items.filter((_, itemIndex) => itemIndex !== index))} className="text-zinc-500 hover:text-rose-400">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {selectedItems.length === 0 && !customAmount && <p className="pt-2 text-[11px] text-zinc-500">No items selected.</p>}
                  {customAmount && <p className="pt-2 text-xs text-zinc-300">Custom charge <span className="float-right font-mono text-zinc-500">{Number(customAmount || 0).toFixed(2)} fUSDC</span></p>}
                </div>
              )}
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
            <p className="text-sm font-bold text-zinc-200 mt-4">Tap your Flicc card</p>
            <p className="text-xs text-zinc-400 mt-0.5">Write an app card serial to a blank tag from the Card page first.</p>
          </div>

          {nfcError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2 text-left">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{nfcError}</span>
            </div>
          )}

          <button
            onClick={startNfcScan}
            disabled={!nfcSupported || nfcScanning || tapLoading}
            className="w-full py-3 rounded-xl font-bold text-sm bg-emerald-500 hover:bg-emerald-400 text-black disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
          >
            <Smartphone className="w-4 h-4" />
            <span>{nfcScanning ? "Waiting for card tap…" : nfcSupported ? "Start contactless NFC tap" : "NFC unavailable in this browser"}</span>
          </button>
          {!nfcSupported && <p className="text-[11px] text-zinc-500">Use Android Chrome over HTTPS for contactless NFC. Simulation remains available below.</p>}

          {/* Simulation remains available as a secondary reader fallback. */}
          <div className="pt-3 border-t border-zinc-800 space-y-2 text-left">
            <button onClick={() => setShowSimulation((shown) => !shown)} className="w-full flex items-center justify-between text-xs font-semibold text-zinc-400 hover:text-zinc-200">
              <span>{showSimulation ? "Hide simulated tap" : "Use simulated tap instead"}</span>
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            {showSimulation && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-zinc-500">This only simulates the NFC read.</span>
                  <button onClick={() => fetchCards().then((data) => setCards(Array.isArray(data) ? data : [])).catch((error) => setNfcError(error.message))} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700 inline-flex items-center gap-1">
                    <RotateCcw className="w-3 h-3" /> REFRESH
                  </button>
                </div>
                {cards.map((card) => (
                  <button
                    key={card.serial}
                    onClick={() => executeTap(card.serial, "simulated")}
                    disabled={tapLoading || card.locked}
                    className="w-full p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-emerald-500/50 flex items-center justify-between text-xs transition-all disabled:opacity-50"
                  >
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-zinc-400" />
                      <div>
                        <p className="font-medium text-white">Card · {card.serial.slice(-4).toUpperCase()}</p>
                        <p className="text-[10px] font-mono text-zinc-500">{card.serial}</p>
                      </div>
                    </div>
                    <span className="font-mono text-zinc-400 text-[11px]">
                      {`${(card.balance / 1000000).toFixed(2)} fUSDC${card.locked ? " · LOCKED" : ""}`}
                    </span>
                  </button>
                ))}
                {cards.length === 0 && <p className="py-3 text-center text-xs text-zinc-600">No issued cards found. Create one from the Card page.</p>}
              </div>
            )}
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
          <div className="grid grid-cols-3 gap-2 text-left text-xs font-mono">
            <div className="p-2.5 rounded-lg bg-[#121217] border border-[#27272a]">
              <span className="text-[10px] text-zinc-500 block">Confirm Latency</span>
              <span className="text-white font-bold">{receipt.confirmMs} ms</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#121217] border border-[#27272a]">
              <span className="text-[10px] text-zinc-500 block">Risk Score</span>
              <span className="text-white font-bold">{receipt.scoreBps} bps</span>
            </div>
            <div className="p-2.5 rounded-lg bg-[#121217] border border-[#27272a]">
              <span className="text-[10px] text-zinc-500 block">Fraud Model</span>
              <span className={`font-bold ${receipt.modelActive ? "text-emerald-400" : "text-amber-400"}`}>
                {receipt.modelActive ? "ACTIVE" : "RULES ONLY"}
              </span>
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
                MOCK MODE · NO ON-CHAIN TRANSFER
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
