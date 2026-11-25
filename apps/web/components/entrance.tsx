"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Gives each route panel (.card inside <main>) its DOM index as --i so the
 * CSS panel-settle entrance plays in reading order. Panels that mount later
 * (after data loads) keep --i = 0 and settle immediately.
 */
export function EntranceOrder() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    document.querySelectorAll<HTMLElement>("main .card").forEach((el, i) => el.style.setProperty("--i", String(i)));
  }, [pathname]);
  return null;
}
