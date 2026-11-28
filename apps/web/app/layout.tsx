import type { Metadata, Viewport } from "next";
// Self-hosted (no Google Fonts fetch at build or run time).
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/header";
import { EntranceOrder } from "@/components/entrance";
import { THEME_BOOT } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: { default: "Flicc", template: "%s · Flicc" },
  description: "Contactless card payments on Solana with plain-language fraud declines.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0f0f0" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0f12" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <Providers>
          <Header />
          <EntranceOrder />
          <main className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
