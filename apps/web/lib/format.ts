/** Amount helpers. Amounts are integer base units with 6 decimals (A4); never floats. */
export const DECIMALS = 6;
const UNIT = 1_000_000;

/** 12_500_000 -> "12.50". Integer math only. */
export function formatAmount(base: number, opts: { minFraction?: number } = {}): string {
  const minFraction = opts.minFraction ?? 2;
  const negative = base < 0;
  const abs = Math.abs(Math.trunc(base));
  const whole = Math.floor(abs / UNIT);
  let frac = String(abs % UNIT).padStart(DECIMALS, "0").replace(/0+$/, "");
  if (frac.length < minFraction) frac = frac.padEnd(minFraction, "0");
  const wholeStr = whole.toLocaleString("en-US");
  return `${negative ? "-" : ""}${wholeStr}${frac ? "." + frac : ""}`;
}

export function formatToken(base: number): string {
  return `${formatAmount(base)} fUSDC`;
}

/**
 * Parse a user-typed decimal like "12.5" into base units without floats.
 * Returns null for anything that is not a positive amount with <= 6 decimals.
 */
export function parseAmount(input: string): number | null {
  const s = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{0,6})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const base = Number(whole) * UNIT + Number(frac.padEnd(DECIMALS, "0"));
  if (!Number.isSafeInteger(base) || base <= 0) return null;
  return base;
}

export function formatBps(bps: number): string {
  return bps.toLocaleString("en-US");
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}

export function shortId(id: string, head = 6, tail = 4): string {
  return id.length <= head + tail + 1 ? id : `${id.slice(0, head)}…${id.slice(-tail)}`;
}

export function formatSerial(serial: string): string {
  return serial.match(/.{1,2}/g)?.join(":") ?? serial;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const diff = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (diff < 5) return "just now";
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function prettySignal(name: string): string {
  return name.replace(/_/g, " ");
}
