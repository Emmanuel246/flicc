import { SerialSchema } from "./shared";

/**
 * Normalize a Web NFC serialNumber (e.g. "04:A1:B2:C3:D4:E5:F6") to the A4
 * card serial format: 7 bytes as 14 lowercase hex chars. Anything else is
 * rejected (returns null) rather than guessed at.
 */
export function normalizeSerial(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  let hex: string;
  if (trimmed.includes(":")) {
    const parts = trimmed.split(":");
    if (parts.length !== 7 || !parts.every((p) => /^[0-9a-f]{2}$/.test(p))) return null;
    hex = parts.join("");
  } else {
    hex = trimmed;
  }
  return SerialSchema.safeParse(hex).success ? hex : null;
}

/** Random 7-byte serial for issuing a virtual card from /card. */
export function generateSerial(): string {
  const bytes = new Uint8Array(7);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function explorerTxUrl(signature: string): string {
  const cluster = process.env.NEXT_PUBLIC_CLUSTER ?? "devnet";
  return `https://explorer.solana.com/tx/${signature}?cluster=${cluster}`;
}

export function explorerAddressUrl(address: string): string {
  const cluster = process.env.NEXT_PUBLIC_CLUSTER ?? "devnet";
  return `https://explorer.solana.com/address/${address}?cluster=${cluster}`;
}
