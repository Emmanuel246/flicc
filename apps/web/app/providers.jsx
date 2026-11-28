"use client";
import { AppStateProvider } from "@/lib/app-state";
import { FeedProvider } from "@/lib/feed";
export function Providers({ children }) {
    return (<AppStateProvider>
      <FeedProvider>{children}</FeedProvider>
    </AppStateProvider>);
}
