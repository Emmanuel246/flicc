import Link from "next/link";

const ROUTES = [
  { href: "/kiosk", title: "Kiosk", body: "Build an order and take a card tap with Web NFC or a simulated demo card." },
  { href: "/merchant", title: "Merchant", body: "Balance, sales today, declines and every attempt with its Explorer link." },
  { href: "/dashboard", title: "Dashboard", body: "Live event feed, risk scores against the 8,000 threshold, attack simulator." },
  { href: "/card", title: "Card", body: "Issue a card, fund it, lock or unlock it, and see its history and limits." },
];

export default function Home() {
  return (
    <div className="space-y-8">
      <div className="max-w-2xl space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Tap to pay, settled on Solana.</h1>
        <p className="text-muted">
          One tap moves fUSDC from the card vault to the merchant in a single transaction. Risky patterns are declined with a
          reason in English and Nigerian Pidgin.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {ROUTES.map((r) => (
          <Link
            key={r.href}
            href={r.href}
            className="group rounded-[var(--radius-card)] border border-line bg-surface p-5 transition-colors hover:border-brand/60"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{r.title}</h2>
              <span aria-hidden className="text-muted transition-transform group-hover:translate-x-1">→</span>
            </div>
            <p className="mt-1 text-sm text-muted">{r.body}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
