const crypto = require("crypto");
const { Keypair, PublicKey } = require("@solana/web3.js");
const config = require("../config");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");

class FundingService {
  constructor() {
    this.preparedTransactions = new Map(); // txId -> { tx, expiresAt, serial, type, expectedAmount }
  }

  /**
   * Derive ed25519 keypair from FUNDING_MASTER_SEED and card serial via HMAC-SHA256
   */
  deriveFundingKeypair(serial) {
    const hmac = crypto.createHmac("sha256", Buffer.from(config.FUNDING_MASTER_SEED, "hex"));
    hmac.update(serial.toLowerCase());
    const seed = hmac.digest(); // 32 bytes
    return Keypair.fromSeed(seed);
  }

  getFundingDetails(serial) {
    const keypair = this.deriveFundingKeypair(serial);
    const address = keypair.publicKey.toBase58();
    const mint = new PublicKey(config.MINT_ADDRESS);
    const owner = new PublicKey(address);
    const tokenAccount = getAssociatedTokenAddressSync(mint, owner);
    return {
      fundingMode: "generated",
      address,
      tokenAccount: tokenAccount.toBase58(),
      mint: config.MINT_ADDRESS,
      label: config.CHAIN_MODE === "real" ? "REAL DEVNET CUSTODIAL" : "DEMO"
    };
  }

  prepareTransaction({ serial, type, instructionData, feePayerPublicKey }) {
    const txId = `tx_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
    const expiresAt = Date.now() + 90000; // 90 seconds expiry

    // Placeholder base64 transaction representation
    const tx = Buffer.from(
      JSON.stringify({
        txId,
        serial,
        type,
        instructionData,
        feePayer: feePayerPublicKey,
        mint: config.MINT_ADDRESS,
        timestamp: Date.now()
      })
    ).toString("base64");

    this.preparedTransactions.set(txId, {
      txId,
      tx,
      serial,
      type,
      expiresAt,
      instructionData
    });

    return {
      requiresSignature: true,
      txId,
      tx
    };
  }

  verifyAndConsumeTransaction(txId, signedTx) {
    const prepared = this.preparedTransactions.get(txId);
    if (!prepared) {
      throw new Error("Transaction expired or not found");
    }
    if (Date.now() > prepared.expiresAt) {
      this.preparedTransactions.delete(txId);
      throw new Error("Transaction expired (90s limit)");
    }

    this.preparedTransactions.delete(txId);
    return {
      valid: true,
      serial: prepared.serial,
      type: prepared.type,
      signedTx
    };
  }
}

module.exports = new FundingService();
