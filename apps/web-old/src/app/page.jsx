import Link from "next/link";
import { Smartphone, Store, Activity, CreditCard, ShieldCheck, Zap, ArrowRight } from "lucide-react";

export default function HomePage() {
  const routes = [
    {
      title: "Point of Sale Kiosk",
      desc: "Merchant order builder, NFC & simulated card tap, instant receipt",
      href: "/kiosk",
      icon: Smartphone,
      color: "from-emerald-500/20 to-teal-500/20",
      border: "border-emerald-500/30",
      iconColor: "text-emerald-400"
    },
    {
      title: "Merchant View",
      desc: "Live daily sales, settled balance, transaction history, fraud prevented",
      href: "/merchant",
      icon: Store,
      color: "from-blue-500/20 to-indigo-500/20",
      border: "border-blue-500/30",
      iconColor: "text-blue-400"
    },
    {
      title: "Network Dashboard",
      desc: "Live WebSocket feed, money-in-transit meter, attack simulator, risk chart",
      href: "/dashboard",
      icon: Activity,
      color: "from-purple-500/20 to-pink-500/20",
      border: "border-purple-500/30",
      iconColor: "text-purple-400"
    },
    {
      title: "Cardholder Portal",
      desc: "Fund card (Phantom/Solflare or custodial DEMO), check balance, lock/unlock",
      href: "/card",
      icon: CreditCard,
      color: "from-amber-500/20 to-orange-500/20",
      border: "border-amber-500/30",
      iconColor: "text-amber-400"
    }
  ];

  return (
    <div className="space-y-6">
      <div className="text-center pt-2 pb-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono mb-3">
          <Zap className="w-3.5 h-3.5" />
          <span>Sub-1.5s Solana Contactless Payments</span>
        </div>
        <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
          FLICC PAY
        </h1>
        <p className="text-zinc-400 text-sm mt-1 max-w-sm mx-auto">
          One-transaction card taps on Solana with plain-language fraud rejection in English and Nigerian Pidgin.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {routes.map((route) => {
          const Icon = route.icon;
          return (
            <Link
              key={route.href}
              href={route.href}
              className={`group p-4 rounded-xl bg-gradient-to-br ${route.color} bg-[#121217] border ${route.border} hover:border-zinc-500 transition-all flex items-start justify-between`}
            >
              <div className="space-y-1 pr-3">
                <div className="flex items-center gap-2">
                  <Icon className={`w-5 h-5 ${route.iconColor}`} />
                  <h2 className="font-bold text-base text-white group-hover:text-emerald-400 transition-colors">
                    {route.title}
                  </h2>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {route.desc}
                </p>
              </div>
              <ArrowRight className="w-5 h-5 text-zinc-500 group-hover:text-white group-hover:translate-x-1 transition-all flex-shrink-0 mt-1" />
            </Link>
          );
        })}
      </div>

      <div className="p-4 rounded-xl bg-[#121217] border border-[#27272a] text-xs text-zinc-400 space-y-2">
        <div className="flex items-center gap-2 font-medium text-zinc-200">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>On-Chain Verified Devnet Security</span>
        </div>
        <p>
          Every card tap runs through our 8-check on-chain Anchor protocol. Any fraud pattern (card testing, cloning, balance drain, velocity burst) declines in 1 transaction with zero token movement.
        </p>
      </div>
    </div>
  );
}
