import { WalletProviders } from "@/components/wallet";
export const metadata = { title: "Card" };
export default function CardLayout({ children }) {
    return <WalletProviders>{children}</WalletProviders>;
}
