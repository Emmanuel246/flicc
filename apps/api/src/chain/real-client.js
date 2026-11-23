const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const { Program, AnchorProvider, Wallet } = require("@coral-xyz/anchor");
const config = require("../config");
const { idl } = require("@flicc/shared");

class RealChainClient {
  constructor() {
    this.primaryRpcUrl = config.RPC_URL;
    this.fallbackRpcUrl = config.RPC_URL_FALLBACK;
    this.currentRpcUrl = this.primaryRpcUrl;
    this.connection = null;
    this.cachedBlockhash = null;
    this.blockhashExpiresAt = 0;
    this.program = null;
    this.provider = null;
    this.programId = new PublicKey(config.PROGRAM_ID);
    this.issuerKeypair = null;
  }

  ensureInitialized() {
    if (this.program) return;
    this.connection = new Connection(this.currentRpcUrl, "confirmed");
    this.issuerKeypair = this.loadIssuerKeypair();
    this.provider = new AnchorProvider(
      this.connection,
      new Wallet(this.issuerKeypair),
      { commitment: "confirmed", preflightCommitment: "confirmed" }
    );
    this.program = new Program(idl, this.provider);
  }

  loadIssuerKeypair() {
    if (!config.ISSUER_KEYPAIR) {
      return Keypair.generate();
    }
    try {
      const secret = JSON.parse(config.ISSUER_KEYPAIR);
      return Keypair.fromSecretKey(Uint8Array.from(secret));
    } catch {
      return Keypair.generate();
    }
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
    const serialBytes = Buffer.from(serialHex, "hex");
    return PublicKey.findProgramAddressSync([Buffer.from("card"), serialBytes], this.programId)[0];
  }

  async getCard(serial) {
    this.ensureInitialized();
    try {
      const cardPda = this.findCardPDA(serial);
      const cardAccount = await this.program.account.card.fetch(cardPda);
      return {
        serial,
        owner: cardAccount.owner.toBase58(),
        status: cardAccount.status,
        balance: cardAccount.balance.toNumber(),
        dailyLimit: cardAccount.dailyLimit.toNumber(),
        spentToday: cardAccount.spentToday.toNumber(),
        dayIndex: cardAccount.dayIndex.toNumber(),
        lastMerchant: cardAccount.lastMerchant.toBase58(),
        lastTs: cardAccount.lastTs.toNumber(),
        lastOrderId: cardAccount.lastOrderId.toNumber()
      };
    } catch {
      return null;
    }
  }

  async getMerchant(id) {
    this.ensureInitialized();
    try {
      const merchantPda = this.findMerchantPDA(id);
      const merchantAccount = await this.program.account.merchant.fetch(merchantPda);
      return {
        id,
        tokenAccount: merchantAccount.tokenAccount.toBase58(),
        active: merchantAccount.active,
        settledTotal: merchantAccount.settledTotal.toNumber()
      };
    } catch {
      return null;
    }
  }

  async setMerchantActive(id, active) {
    this.ensureInitialized();
    const merchantPda = this.findMerchantPDA(id);
    const tx = await this.program.methods
      .setMerchantActive(Boolean(active))
      .accounts({
        merchant: merchantPda,
        issuer: this.issuerKeypair.publicKey
      })
      .signers([this.issuerKeypair])
      .rpc();
    return { id, active, signature: tx };
  }

  async pay({ serial, merchantId, orderId, amount, riskScoreBps }) {
    this.ensureInitialized();
    const startTime = Date.now();
    const cardPda = this.findCardPDA(serial);
    const merchantPda = this.findMerchantPDA(merchantId);
    const configPda = this.findConfigPDA();
    const vaultPda = this.findVaultPDA();

    const merchantAccount = await this.program.account.merchant.fetch(merchantPda);

    const tx = await this.program.methods
      .pay(
        new (require("@coral-xyz/anchor").BN)(orderId),
        new (require("@coral-xyz/anchor").BN)(amount),
        riskScoreBps
      )
      .accounts({
        config: configPda,
        card: cardPda,
        merchant: merchantPda,
        merchantTokenAccount: merchantAccount.tokenAccount,
        vaultTokenAccount: vaultPda,
        issuer: this.issuerKeypair.publicKey
      })
      .signers([this.issuerKeypair])
      .rpc();

    const confirmMs = Date.now() - startTime;
    const card = await this.getCard(serial);
    const merchant = await this.getMerchant(merchantId);

    return {
      decision: 1,
      reasonCode: 0,
      signature: tx,
      confirmMs,
      newCard: card,
      newMerchant: merchant
    };
  }

  async isRpcHealthy() {
    this.ensureInitialized();
    try {
      const version = await this.connection.getVersion();
      return Boolean(version);
    } catch {
      return false;
    }
  }
}

module.exports = new RealChainClient();
