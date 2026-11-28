const crypto = require("crypto");
const {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction
} = require("@solana/web3.js");
const {
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAssociatedTokenAddressSync,
  ASSOCIATED_TOKEN_PROGRAM_ID
} = require("@solana/spl-token");
const config = require("../config");

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const SYSTEM_PROGRAM_ID = SystemProgram.programId;
const DISCRIMINATOR_CACHE = new Map();

function discriminator(name) {
  if (!DISCRIMINATOR_CACHE.has(name)) {
    DISCRIMINATOR_CACHE.set(
      name,
      crypto.createHash("sha256").update(`global:${name}`).digest().subarray(0, 8)
    );
  }
  return DISCRIMINATOR_CACHE.get(name);
}

function encodeU16(value) {
  const out = Buffer.alloc(2);
  out.writeUInt16LE(Number(value), 0);
  return out;
}

function encodeU64(value) {
  const out = Buffer.alloc(8);
  out.writeBigUInt64LE(BigInt(value), 0);
  return out;
}

function encodeI64(value) {
  const out = Buffer.alloc(8);
  out.writeBigInt64LE(BigInt(value), 0);
  return out;
}

function numberFromU64(buffer, offset) {
  return Number(buffer.readBigUInt64LE(offset));
}

function numberFromI64(buffer, offset) {
  return Number(buffer.readBigInt64LE(offset));
}

class RealChainClient {
  constructor() {
    this.primaryRpcUrl = config.RPC_URL;
    this.fallbackRpcUrl = config.RPC_URL_FALLBACK;
    this.currentRpcUrl = this.primaryRpcUrl;
    this.connection = null;
    this.cachedBlockhash = null;
    this.blockhashExpiresAt = 0;
    this.programId = new PublicKey(config.PROGRAM_ID);
    this.mint = new PublicKey(config.MINT_ADDRESS);
    this.issuerKeypair = null;
  }

  ensureInitialized() {
    if (this.connection) return;
    this.connection = new Connection(this.currentRpcUrl, "confirmed");
    this.issuerKeypair = this.loadIssuerKeypair();
  }

  loadIssuerKeypair() {
    if (!config.ISSUER_KEYPAIR) {
      throw new Error("ISSUER_KEYPAIR must be configured to sign real Solana transactions.");
    }
    try {
      const secretKey = JSON.parse(config.ISSUER_KEYPAIR);
      if (!Array.isArray(secretKey) || secretKey.length !== 64 || secretKey.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
        throw new Error("expected a JSON array of 64 bytes");
      }
      return Keypair.fromSecretKey(Uint8Array.from(secretKey));
    } catch (error) {
      throw new Error(`ISSUER_KEYPAIR must be a JSON array of 64 secret-key bytes (${error.message}).`);
    }
  }

  deriveFundingKeypair(serial) {
    const seed = crypto
      .createHmac("sha256", Buffer.from(config.FUNDING_MASTER_SEED, "hex"))
      .update(serial.toLowerCase())
      .digest();
    return Keypair.fromSeed(seed);
  }

  async getLatestBlockhash() {
    this.ensureInitialized();
    const now = Date.now();
    if (this.cachedBlockhash && now < this.blockhashExpiresAt) {
      return this.cachedBlockhash;
    }
    try {
      const { blockhash } = await this.connection.getLatestBlockhash("confirmed");
      this.cachedBlockhash = blockhash;
      this.blockhashExpiresAt = now + 15000;
      return blockhash;
    } catch (err) {
      if (this.currentRpcUrl !== this.fallbackRpcUrl && this.fallbackRpcUrl) {
        console.warn("Primary RPC failed, switching to fallback RPC:", this.fallbackRpcUrl);
        this.currentRpcUrl = this.fallbackRpcUrl;
        this.connection = new Connection(this.currentRpcUrl, "confirmed");
        const { blockhash } = await this.connection.getLatestBlockhash("confirmed");
        this.cachedBlockhash = blockhash;
        this.blockhashExpiresAt = now + 15000;
        return blockhash;
      }
      throw err;
    }
  }

  findConfigPDA() {
    return PublicKey.findProgramAddressSync([Buffer.from("config")], this.programId)[0];
  }

  findVaultPDA() {
    return PublicKey.findProgramAddressSync([Buffer.from("vault")], this.programId)[0];
  }

  findMerchantPDA(id) {
    return PublicKey.findProgramAddressSync([Buffer.from("merchant"), Buffer.from(id)], this.programId)[0];
  }

  findCardPDA(serialHex) {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("card"), Buffer.from(serialHex, "hex")],
      this.programId
    )[0];
  }

  async sendInstruction(keys, data, extraSigners = []) {
    this.ensureInitialized();
    const instruction = new TransactionInstruction({
      keys,
      programId: this.programId,
      data
    });
    const transaction = new Transaction().add(instruction);
    transaction.feePayer = this.issuerKeypair.publicKey;
    transaction.recentBlockhash = await this.getLatestBlockhash();
    transaction.sign(this.issuerKeypair, ...extraSigners);
    const signature = await this.connection.sendRawTransaction(transaction.serialize(), {
      skipPreflight: false,
      preflightCommitment: "confirmed"
    });
    await this.connection.confirmTransaction(signature, "confirmed");
    return signature;
  }

  async getConfig() {
    this.ensureInitialized();
    const accountInfo = await this.connection.getAccountInfo(this.findConfigPDA(), "confirmed");
    if (!accountInfo) return null;
    const data = accountInfo.data;
    return {
      issuer: new PublicKey(data.subarray(8, 40)).toBase58(),
      mint: new PublicKey(data.subarray(40, 72)).toBase58(),
      riskThresholdBps: data.readUInt16LE(72),
      velocityWindowSecs: numberFromI64(data, 74),
      bump: data[82],
      vaultBump: data[83]
    };
  }

  async getCard(serial) {
    this.ensureInitialized();
    try {
      const accountInfo = await this.connection.getAccountInfo(this.findCardPDA(serial), "confirmed");
      if (!accountInfo) return null;
      const data = accountInfo.data;
      return {
        serial,
        owner: new PublicKey(data.subarray(15, 47)).toBase58(),
        status: data[47],
        balance: numberFromU64(data, 48),
        dailyLimit: numberFromU64(data, 56),
        spentToday: numberFromU64(data, 64),
        dayIndex: numberFromI64(data, 72),
        lastMerchant: new PublicKey(data.subarray(80, 112)).toBase58(),
        lastTs: numberFromI64(data, 112),
        lastOrderId: numberFromU64(data, 120)
      };
    } catch {
      return null;
    }
  }

  async listCards() {
    this.ensureInitialized();
    const accountDiscriminator = crypto.createHash("sha256").update("account:Card").digest().subarray(0, 8);
    const accounts = await this.connection.getProgramAccounts(this.programId, {
      commitment: "confirmed",
      encoding: "base64"
    });
    const cards = [];
    for (const { account } of accounts) {
      const data = Buffer.isBuffer(account.data) ? account.data : Buffer.from(account.data[0], "base64");
      if (data.length !== 129 || !data.subarray(0, 8).equals(accountDiscriminator)) continue;
      cards.push({
        serial: data.subarray(8, 15).toString("hex"),
        owner: new PublicKey(data.subarray(15, 47)).toBase58(),
        status: data[47],
        balance: numberFromU64(data, 48),
        dailyLimit: numberFromU64(data, 56),
        spentToday: numberFromU64(data, 64),
        dayIndex: numberFromI64(data, 72),
        lastMerchant: new PublicKey(data.subarray(80, 112)).toBase58(),
        lastTs: numberFromI64(data, 112),
        lastOrderId: numberFromU64(data, 120)
      });
    }
    return cards;
  }

  async getMerchant(id) {
    this.ensureInitialized();
    try {
      const accountInfo = await this.connection.getAccountInfo(this.findMerchantPDA(id), "confirmed");
      if (!accountInfo) return null;
      const data = accountInfo.data;
      const idLength = data.readUInt32LE(8);
      const idStart = 12;
      const tokenAccountOffset = idStart + idLength;
      const activeOffset = tokenAccountOffset + 32;
      const settledOffset = activeOffset + 1;
      return {
        id: data.subarray(idStart, idStart + idLength).toString("utf8"),
        tokenAccount: new PublicKey(data.subarray(tokenAccountOffset, tokenAccountOffset + 32)).toBase58(),
        active: data[activeOffset] === 1,
        settledTotal: numberFromU64(data, settledOffset)
      };
    } catch {
      return null;
    }
  }

  async listMerchants() {
    this.ensureInitialized();
    const accounts = await this.connection.getProgramAccounts(this.programId, {
      commitment: "confirmed",
      encoding: "base64"
    });
    const merchants = [];
    for (const { account } of accounts) {
      const data = Buffer.isBuffer(account.data) ? account.data : Buffer.from(account.data[0], "base64");
      if (data.length < 56) continue;
      try {
        const idLength = data.readUInt32LE(8);
        if (idLength < 3 || idLength > 32 || 12 + idLength + 42 > data.length) continue;
        const idStart = 12;
        const id = data.subarray(idStart, idStart + idLength).toString("utf8");
        const tokenAccountOffset = idStart + idLength;
        const activeOffset = tokenAccountOffset + 32;
        const settledOffset = activeOffset + 1;
        merchants.push({
          id,
          tokenAccount: new PublicKey(data.subarray(tokenAccountOffset, tokenAccountOffset + 32)).toBase58(),
          active: data[activeOffset] === 1,
          settledTotal: numberFromU64(data, settledOffset)
        });
      } catch {}
    }
    return merchants;
  }

  async registerMerchant({ id, tokenAccount }) {
    this.ensureInitialized();
    const existing = await this.getMerchant(id);
    if (existing) {
      const error = new Error(`Merchant ${id} already exists`);
      error.status = 409;
      error.code = "MERCHANT_ALREADY_EXISTS";
      throw error;
    }
    const receivingAccount = tokenAccount || (await this.ensureOwnerFunding(this.issuerKeypair.publicKey.toBase58(), 0)).tokenAccount;
    const configPda = this.findConfigPDA();
    const merchantPda = this.findMerchantPDA(id);
    const idBytes = Buffer.from(id, "utf8");
    const data = Buffer.concat([
      discriminator("register_merchant"),
      Buffer.from([idBytes.length & 255, (idBytes.length >> 8) & 255, (idBytes.length >> 16) & 255, (idBytes.length >> 24) & 255]),
      idBytes
    ]);
    const signature = await this.sendInstruction([
      { pubkey: this.issuerKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: configPda, isSigner: false, isWritable: false },
      { pubkey: merchantPda, isSigner: false, isWritable: true },
      { pubkey: new PublicKey(receivingAccount), isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }
    ], data);
    return { ...(await this.getMerchant(id)), signature };
  }

  async setMerchantActive(id, active) {
    this.ensureInitialized();
    const merchantPda = this.findMerchantPDA(id);
    const data = Buffer.concat([discriminator("set_merchant_active"), Buffer.from([active ? 1 : 0])]);
    const signature = await this.sendInstruction([
      { pubkey: this.issuerKeypair.publicKey, isSigner: true, isWritable: false },
      { pubkey: this.findConfigPDA(), isSigner: false, isWritable: false },
      { pubkey: merchantPda, isSigner: false, isWritable: true }
    ], data);
    return { id, active: Boolean(active), signature };
  }

  async registerCard({ serial, owner, dailyLimit }) {
    this.ensureInitialized();
    const existing = await this.getCard(serial);
    if (existing) {
      await this.ensureOwnerFunding(owner, 0);
      return existing;
    }
    await this.ensureOwnerFunding(owner, 0);
    const serialBytes = Buffer.from(serial, "hex");
    if (serialBytes.length !== 7) throw new Error("Card serial must be exactly 7 bytes / 14 hex characters");
    const cardPda = this.findCardPDA(serial);
    const data = Buffer.concat([
      discriminator("register_card"),
      serialBytes,
      new PublicKey(owner).toBytes(),
      encodeU64(dailyLimit)
    ]);
    const signature = await this.sendInstruction([
      { pubkey: this.issuerKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: this.findConfigPDA(), isSigner: false, isWritable: false },
      { pubkey: cardPda, isSigner: false, isWritable: true },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }
    ], data);
    const registered = await this.getCard(serial);
    return { ...registered, signature };
  }

  async setCardStatus({ serial, status }) {
    this.ensureInitialized();
    const card = await this.getCard(serial);
    if (!card) throw new Error(`Card ${serial} not found`);
    const owner = this.deriveFundingKeypair(serial);
    if (card.owner !== owner.publicKey.toBase58()) {
      const error = new Error("This card is not owned by its generated demo key; card controls require the linked wallet signer.");
      error.status = 409;
      error.code = "CARD_OWNER_MISMATCH";
      throw error;
    }
    const data = Buffer.concat([discriminator("set_card_status"), Buffer.from([status ? 1 : 0])]);
    const signature = await this.sendInstruction([
      { pubkey: owner.publicKey, isSigner: true, isWritable: false },
      { pubkey: this.findCardPDA(serial), isSigner: false, isWritable: true }
    ], data, [owner]);
    return { signature, confirmed: true, status: status ? 1 : 0 };
  }

  async deposit({ serial, amount }) {
    this.ensureInitialized();
    const card = await this.getCard(serial);
    if (!card) throw new Error(`Card ${serial} not found`);
    const owner = this.deriveFundingKeypair(serial);
    if (card.owner !== owner.publicKey.toBase58()) {
      const error = new Error("This card is not owned by its generated demo key; linked-wallet deposits are not available in this flow.");
      error.status = 409;
      error.code = "CARD_OWNER_MISMATCH";
      throw error;
    }
    const funding = await this.ensureOwnerFunding(owner.publicKey.toBase58(), 0);
    const walletBalance = await this.connection.getTokenAccountBalance(new PublicKey(funding.tokenAccount), "confirmed");
    if (BigInt(walletBalance.value.amount) < BigInt(amount)) {
      const error = new Error(`Funding wallet has ${walletBalance.value.uiAmountString || "0"} fUSDC; request test fUSDC from the faucet before depositing.`);
      error.status = 400;
      error.code = "INSUFFICIENT_FAUCET_BALANCE";
      throw error;
    }

    const data = Buffer.concat([discriminator("deposit"), encodeU64(amount)]);
    const signature = await this.sendInstruction([
      { pubkey: owner.publicKey, isSigner: true, isWritable: false },
      { pubkey: this.issuerKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: this.findConfigPDA(), isSigner: false, isWritable: false },
      { pubkey: this.findCardPDA(serial), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(funding.tokenAccount), isSigner: false, isWritable: true },
      { pubkey: this.findVaultPDA(), isSigner: false, isWritable: true },
      { pubkey: this.mint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }
    ], data, [owner]);

    const updated = await this.getCard(serial);
    return { signature, confirmed: true, newBalance: updated ? updated.balance : null };
  }

  async getFundingTokenBalance(serial) {
    this.ensureInitialized();
    const owner = this.deriveFundingKeypair(serial);
    const funding = await this.ensureOwnerFunding(owner.publicKey.toBase58(), 0);
    const balance = await this.connection.getTokenAccountBalance(
      new PublicKey(funding.tokenAccount),
      "confirmed"
    );
    return Number(BigInt(balance.value.amount));
  }

  async getFundingTransactions(serial, untilSignature) {
    this.ensureInitialized();
    const owner = this.deriveFundingKeypair(serial).publicKey;
    const options = untilSignature ? { limit: 1000, until: untilSignature } : { limit: 100 };
    const signatures = await this.connection.getSignaturesForAddress(owner, options, "confirmed");
    const transactions = [];

    // RPC returns newest first; process oldest first so the persistent cursor is safe to advance.
    for (const item of signatures.reverse()) {
      const transaction = await this.connection.getParsedTransaction(item.signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0
      });
      if (!transaction?.meta) throw new Error(`Transaction ${item.signature} is not available from RPC yet.`);

      let lamports = 0;
      if (!transaction.meta.err) {
        const accountIndex = transaction.transaction.message.accountKeys.findIndex((key) => {
          const address = typeof key.pubkey === "string" ? key.pubkey : key.pubkey.toBase58();
          return address === owner.toBase58();
        });
        if (accountIndex >= 0) {
          lamports = Math.max(0,
            transaction.meta.postBalances[accountIndex] - transaction.meta.preBalances[accountIndex]
          );
        }
      }

      transactions.push({ signature: item.signature, lamports });
    }

    return transactions;
  }

  async mintFundingToken(serial, amount) {
    this.ensureInitialized();
    const owner = this.deriveFundingKeypair(serial);
    const funding = await this.ensureOwnerFunding(owner.publicKey.toBase58(), 0);
    const signature = await mintTo(
      this.connection,
      this.issuerKeypair,
      this.mint,
      new PublicKey(funding.tokenAccount),
      this.issuerKeypair,
      BigInt(amount)
    );
    return { signature, tokenAccount: funding.tokenAccount };
  }

  async pay({ serial, merchantId, orderId, amount, riskScoreBps }) {
    this.ensureInitialized();
    const startTime = Date.now();
    const cardPda = this.findCardPDA(serial);
    const merchantPda = this.findMerchantPDA(merchantId);
    const oldCard = await this.getCard(serial);
    const oldMerchant = await this.getMerchant(merchantId);
    if (!oldCard) throw new Error(`Card ${serial} not found`);
    if (!oldMerchant) throw new Error(`Merchant ${merchantId} not found`);

    const data = Buffer.concat([
      discriminator("pay"),
      encodeU64(orderId),
      encodeU64(amount),
      encodeU16(riskScoreBps)
    ]);

    const signature = await this.sendInstruction([
      { pubkey: this.issuerKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: this.findConfigPDA(), isSigner: false, isWritable: false },
      { pubkey: cardPda, isSigner: false, isWritable: true },
      { pubkey: merchantPda, isSigner: false, isWritable: true },
      { pubkey: this.findVaultPDA(), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(oldMerchant.tokenAccount), isSigner: false, isWritable: true },
      { pubkey: this.mint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }
    ], data);

    const newCard = await this.getCard(serial);
    const newMerchant = await this.getMerchant(merchantId);

    // Prefer the reason emitted by the on-chain program so the receipt always
    // reflects Solana's decision, including its Clock timestamp and rollover.
    const payEvent = await this.getPayEvent(signature).catch(() => null);

    let decision = payEvent?.decision ?? 1;
    let reasonCode = payEvent?.reasonCode ?? 0;

    if (!payEvent && orderId <= oldCard.lastOrderId) {
      decision = 0;
      reasonCode = 7;
    } else if (!payEvent && oldCard.status !== 0) {
      decision = 0;
      reasonCode = 1;
    } else if (!payEvent && !oldMerchant.active) {
      decision = 0;
      reasonCode = 6;
    } else if (!payEvent && oldCard.balance < amount) {
      decision = 0;
      reasonCode = 2;
    } else if (!payEvent) {
      const clockNow = Math.floor(Date.now() / 1000);
      const currentDay = Math.floor(clockNow / 86400);
      const spentToday = oldCard.dayIndex === currentDay ? oldCard.spentToday : 0;
      const newSpent = spentToday + amount;

      if (newSpent > oldCard.dailyLimit) {
        decision = 0;
        reasonCode = 3;
      } else {
        const config = await this.getConfig();
        const lastMerchantSet = oldCard.lastMerchant !== "11111111111111111111111111111111";
        if (
          lastMerchantSet &&
          oldCard.lastMerchant !== merchantPda.toBase58() &&
          clockNow - oldCard.lastTs < (config?.velocityWindowSecs ?? 60)
        ) {
          decision = 0;
          reasonCode = 5;
        } else if (riskScoreBps >= (config?.riskThresholdBps ?? 8000)) {
          decision = 0;
          reasonCode = 4;
        }
      }
    }

    return {
      decision,
      reasonCode,
      signature,
      confirmMs: Date.now() - startTime,
      newCard,
      newMerchant
    };
  }

  async getPayEvent(signature) {
    const eventDiscriminator = crypto.createHash("sha256").update("event:PayEvent").digest().subarray(0, 8);
    const transaction = await this.connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0
    });
    for (const log of transaction?.meta?.logMessages || []) {
      const prefix = "Program data: ";
      if (!log.startsWith(prefix)) continue;
      const data = Buffer.from(log.slice(prefix.length), "base64");
      if (!data.subarray(0, 8).equals(eventDiscriminator)) continue;
      let offset = 8 + 7;
      const merchantLength = data.readUInt32LE(offset);
      offset += 4 + merchantLength;
      const amount = numberFromU64(data, offset);
      offset += 8;
      const orderId = numberFromU64(data, offset);
      offset += 8;
      const decision = data[offset++];
      const reasonCode = data[offset++];
      const riskScoreBps = data.readUInt16LE(offset);
      return { amount, orderId, decision, reasonCode, riskScoreBps };
    }
    return null;
  }

  async isRpcHealthy() {
    this.ensureInitialized();
    try {
      return Boolean(await this.connection.getVersion());
    } catch {
      return false;
    }
  }

  async initConfig({ riskThresholdBps = config.RISK_THRESHOLD_BPS, velocityWindowSecs = config.VELOCITY_WINDOW_SECS } = {}) {
    this.ensureInitialized();
    const data = Buffer.concat([
      discriminator("init_config"),
      encodeU16(riskThresholdBps),
      encodeI64(velocityWindowSecs)
    ]);
    const signature = await this.sendInstruction([
      { pubkey: this.issuerKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: this.findConfigPDA(), isSigner: false, isWritable: true },
      { pubkey: this.findVaultPDA(), isSigner: false, isWritable: true },
      { pubkey: this.mint, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_ID, isSigner: false, isWritable: false }
    ], data);
    return { signature, config: await this.getConfig() };
  }

  async ensureOwnerFunding(ownerAddress, amount = 0) {
    this.ensureInitialized();
    const owner = new PublicKey(ownerAddress);
    const ownerTokenAccount = await getOrCreateAssociatedTokenAccount(
      this.connection,
      this.issuerKeypair,
      this.mint,
      owner,
      false,
      "confirmed",
      { commitment: "confirmed" },
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID
    );

    let mintSignature = null;
    if (amount > 0) {
      mintSignature = await mintTo(
        this.connection,
        this.issuerKeypair,
        this.mint,
        ownerTokenAccount.address,
        this.issuerKeypair,
        BigInt(amount)
      );
    }

    return {
      address: owner.toBase58(),
      tokenAccount: ownerTokenAccount.address.toBase58(),
      mintSignature
    };
  }
}

module.exports = new RealChainClient();
