import { WalletProviders } from "@/components/wallet";
export const metadata = { title: "Fee-payer spike", robots: { index: false } };
export default function SpikeLayout({ children }) {
    return <WalletProviders>{children}</WalletProviders>;
}
