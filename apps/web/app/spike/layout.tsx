import type { Metadata } from "next";
import { WalletProviders } from "@/components/wallet";

export const metadata: Metadata = { title: "Fee-payer spike", robots: { index: false } };

export default function SpikeLayout({ children }: { children: React.ReactNode }) {
  return <WalletProviders>{children}</WalletProviders>;
}
