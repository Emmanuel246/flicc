import type { Metadata } from "next";
import { WalletProviders } from "@/components/wallet";

export const metadata: Metadata = { title: "Card" };

export default function CardLayout({ children }: { children: React.ReactNode }) {
  return <WalletProviders>{children}</WalletProviders>;
}
