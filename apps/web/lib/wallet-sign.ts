"use client";

import { Transaction, VersionedTransaction } from "@solana/web3.js";
import { WalletSignTransactionError } from "@solana/wallet-adapter-base";
import type { PreparedTx } from "./schemas";

/** Prepared transactions expire 90 s after the API builds them (A7b). */
export const PREPARED_TX_TTL_MS = 90_000;

export class SignFlowError extends Error {
  constructor(
    message: string,
    public readonly kind: "rejected" | "expired" | "unreadable" | "no-wallet",
  ) {
    super(message);
  }
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

/** Decode the API's base64 transaction (legacy or v0). */
export function decodeTx(b64: string): Transaction | VersionedTransaction {
  const bytes = b64ToBytes(b64);
  try {
    return VersionedTransaction.deserialize(bytes);
  } catch {
    return Transaction.from(bytes);
  }
}

type Signer = <T extends Transaction | VersionedTransaction>(tx: T) => Promise<T>;

/**
 * Sign a partially-signed transaction from the API with the connected wallet
 * and return it base64-encoded for POST /cards/:serial/submit. The issuer's
 * fee-payer signature is preserved; the wallet only adds the owner signature.
 */
export async function signPrepared(prepared: PreparedTx, receivedAt: number, signTransaction: Signer | undefined): Promise<string> {
  if (!signTransaction) throw new SignFlowError("Connect a wallet that supports transaction signing.", "no-wallet");
  if (Date.now() - receivedAt > PREPARED_TX_TTL_MS) {
    throw new SignFlowError("This request expired (90 s). Start it again.", "expired");
  }

  let tx: Transaction | VersionedTransaction;
  try {
    tx = decodeTx(prepared.tx);
  } catch {
    throw new SignFlowError("The API returned a transaction the wallet cannot read.", "unreadable");
  }

  let signed: Transaction | VersionedTransaction;
  try {
    signed = await signTransaction(tx);
  } catch (err) {
    if (err instanceof WalletSignTransactionError || (err as Error)?.name === "WalletSignTransactionError") {
      throw new SignFlowError("Signature request was rejected in the wallet.", "rejected");
    }
    throw new SignFlowError((err as Error)?.message || "The wallet could not sign.", "rejected");
  }

  if (Date.now() - receivedAt > PREPARED_TX_TTL_MS) {
    throw new SignFlowError("Signed too late: the request expired (90 s). Start it again.", "expired");
  }

  const bytes =
    signed instanceof VersionedTransaction
      ? signed.serialize()
      : signed.serialize({ requireAllSignatures: false, verifySignatures: false });
  return bytesToB64(bytes);
}
