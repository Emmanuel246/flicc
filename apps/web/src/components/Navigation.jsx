"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CreditCard, Store, Activity, Smartphone } from "lucide-react";

export default function Navigation() {
  const pathname = usePathname();

  const links = [
    { href: "/kiosk", label: "Kiosk", icon: Smartphone },
    { href: "/merchant", label: "Merchant", icon: Store },
    { href: "/dashboard", label: "Dashboard", icon: Activity },
    { href: "/card", label: "Card", icon: CreditCard }
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-[#121217]/95 backdrop-blur-md border-t border-[#27272a] sm:top-0 sm:bottom-auto">
      <div className="max-w-md mx-auto sm:max-w-4xl px-4 flex justify-around sm:justify-end sm:gap-6 py-2">
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = pathname.startsWith(link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`flex flex-col sm:flex-row items-center gap-1 sm:gap-2 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                isActive
                  ? "text-emerald-400 bg-emerald-500/10"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
              }`}
            >
              <Icon className="w-5 h-5 sm:w-4 sm:h-4" />
              <span>{link.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
