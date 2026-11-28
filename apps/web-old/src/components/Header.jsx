"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getFeedClient } from "../lib/ws";

export default function Header() {
  const [connected, setConnected] = useState(false);
  const cluster = process.env.NEXT_PUBLIC_CLUSTER || "devnet";

  useEffect(() => {
    const feed = getFeedClient();
    feed.connect();
    const unsub = feed.subscribe("connection", (payload) => {
      setConnected(payload.status === "connected");
    });
    setConnected(feed.isConnected);
    return () => unsub();
  }, []);

  return (
    <header className="border-b border-[#27272a] bg-[#09090b]/80 backdrop-blur sticky top-0 z-40 sm:hidden">
      <div className="max-w-md mx-auto px-4 h-14 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center">
            <span className="text-emerald-400 font-black text-sm">F</span>
          </div>
          <span className="font-bold text-base tracking-wide text-white">FLICC</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700">
            {cluster}
          </span>
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800">
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? "bg-emerald-400 animate-pulse" : "bg-rose-500"
              }`}
            />
            <span className="text-[11px] font-mono text-zinc-400">
              {connected ? "LIVE" : "DISC"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
