"use client";

import { AppStateProvider } from "@/lib/app-state";
import { FeedProvider } from "@/lib/feed";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AppStateProvider>
      <FeedProvider>{children}</FeedProvider>
    </AppStateProvider>
  );
}
