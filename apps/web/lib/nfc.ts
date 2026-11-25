"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeSerial } from "./serial";

/* Minimal Web NFC typings (Chrome on Android only). */
interface NDEFReadingEvent extends Event {
  serialNumber: string;
}
interface NDEFReaderLike extends EventTarget {
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  onreading: ((ev: NDEFReadingEvent) => void) | null;
  onreadingerror: ((ev: Event) => void) | null;
}
declare global {
  interface Window {
    NDEFReader?: { new (): NDEFReaderLike };
  }
}

export type NfcState =
  | { kind: "idle" }
  | { kind: "unsupported"; reason: string }
  | { kind: "scanning" }
  | { kind: "error"; message: string };

export function nfcSupport(): { supported: boolean; reason?: string } {
  if (typeof window === "undefined") return { supported: false, reason: "Not in a browser." };
  if (!window.isSecureContext) return { supported: false, reason: "Web NFC needs HTTPS." };
  if (!window.NDEFReader) return { supported: false, reason: "Web NFC needs Chrome on Android." };
  return { supported: true };
}

/**
 * Scan one card. The raw serialNumber is normalized to 14 lowercase hex chars
 * (A4); anything else is rejected and scanning continues.
 */
export function useNfcScan(onSerial: (serial: string) => void) {
  const [state, setState] = useState<NfcState>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const cbRef = useRef(onSerial);
  cbRef.current = onSerial;

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState((s) => (s.kind === "scanning" ? { kind: "idle" } : s));
  }, []);

  const start = useCallback(async () => {
    const support = nfcSupport();
    if (!support.supported) {
      setState({ kind: "unsupported", reason: support.reason ?? "Unsupported" });
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const reader = new window.NDEFReader!();
      reader.onreading = (ev) => {
        const serial = normalizeSerial(ev.serialNumber ?? "");
        if (!serial) {
          setState({
            kind: "error",
            message: `Card serial "${ev.serialNumber || "empty"}" is not a 7-byte ID. Use a supported NFC card.`,
          });
          return;
        }
        ctrl.abort();
        setState({ kind: "idle" });
        cbRef.current(serial);
      };
      reader.onreadingerror = () =>
        setState({ kind: "error", message: "Could not read that card. Hold it still against the phone and try again." });
      await reader.scan({ signal: ctrl.signal });
      setState({ kind: "scanning" });
    } catch (err) {
      const e = err as DOMException;
      const message =
        e?.name === "NotAllowedError"
          ? "NFC permission was denied. Allow NFC for this site in Chrome settings."
          : e?.name === "NotSupportedError"
            ? "NFC is turned off or unavailable on this device."
            : e?.message || "Could not start NFC scanning.";
      setState({ kind: "error", message });
    }
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  return { state, start, stop };
}
