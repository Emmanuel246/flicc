const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const eventFeed = require("../feed/ws-feed");
const { getSolUsdQuote } = require("./sol-price");

const POLL_INTERVAL_MS = 10_000;
const LAMPORTS_PER_SOL = 1_000_000_000n;

class FundingSweeper {
  constructor() {
    this.timer = null;
    this.polling = false;
    this.locks = new Map();
  }

  start() {
    if (config.CHAIN_MODE !== "real" || this.timer) return;

    void this.sweepAll();
    this.timer = setInterval(() => void this.sweepAll(), POLL_INTERVAL_MS);
    this.timer.unref?.();
    console.log(`Custodial fUSDC funding watcher started (polling every ${POLL_INTERVAL_MS / 1000}s).`);
  }

  async sweepAll() {
    if (this.polling) return;
    this.polling = true;

    try {
      const cards = await db.getCollection("cards").find({}).toArray();
      for (const card of cards) {
        if (card.fundingMode === "linked" || !card.serial) continue;
        try {
          await this.convertSolForCard(card);
          await this.sweepCard(card.serial);
        } catch (err) {
          console.warn(`Could not process custodial funding for card ${card.serial}:`, err.message);
        }
      }
    } catch (err) {
      console.warn("Could not load cards for custodial funding sweep:", err.message);
    } finally {
      this.polling = false;
    }
  }

  async convertSolForCard(card) {
    if (config.SOLANA_CLUSTER !== "devnet") return;
    const chainClient = getChainClient();
    if (typeof chainClient.getFundingTransactions !== "function" || typeof chainClient.mintFundingToken !== "function") {
      return;
    }

    return this.withCardLock(card.serial, async () => {
      const cards = db.getCollection("cards");
      const deposits = db.getCollection("solDeposits");
      let cursor = card.solFundingCursor || null;
      const transactions = await chainClient.getFundingTransactions(card.serial, cursor);

      for (const transaction of transactions) {
        if (transaction.lamports > 0) {
          await this.convertSolDeposit(card.serial, transaction, deposits, chainClient);
        }
        await cards.updateOne(
          { serial: card.serial },
          { $set: { solFundingCursor: transaction.signature } }
        );
        cursor = transaction.signature;
      }
    });
  }

  async convertSolDeposit(serial, transaction, deposits, chainClient) {
    let deposit = await deposits.findOne({ signature: transaction.signature, serial });
    if (deposit?.status === "converted" || deposit?.status === "below-minimum") return;

    if (!deposit) {
      deposit = {
        serial,
        signature: transaction.signature,
        lamports: transaction.lamports,
        status: "pending",
        createdAt: new Date().toISOString()
      };
      try {
        await deposits.insertOne(deposit);
      } catch (err) {
        if (err.code !== 11000) throw err;
        deposit = await deposits.findOne({ signature: transaction.signature, serial });
        if (deposit?.status === "converted" || deposit?.status === "below-minimum") return;
      }
    }

    let solUsdQuote = deposit.solUsdQuote || null;
    if (!Number.isSafeInteger(deposit.fusdcAmount)) {
      solUsdQuote = await getSolUsdQuote();
    }
    const amount = Number.isSafeInteger(deposit.fusdcAmount)
      ? deposit.fusdcAmount
      : Number((BigInt(deposit.lamports) * BigInt(solUsdQuote.priceMicros) + LAMPORTS_PER_SOL / 2n) / LAMPORTS_PER_SOL);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      await deposits.updateOne(
        { signature: transaction.signature, serial },
        { $set: { status: "below-minimum", fusdcAmount: 0, solUsdQuote, updatedAt: new Date().toISOString() } }
      );
      return;
    }

    // Recover cleanly if the issuer mint confirmed just before the process
    // stopped and the corresponding ledger update did not finish.
    if (deposit.status === "minting" && Number.isSafeInteger(deposit.balanceBefore)) {
      const currentBalance = await chainClient.getFundingTokenBalance(serial);
      if (currentBalance >= deposit.balanceBefore + amount) {
        await deposits.updateOne(
          { signature: transaction.signature, serial },
          { $set: { status: "converted", fusdcAmount: amount, recoveredAfterRestart: true, updatedAt: new Date().toISOString() } }
        );
        return;
      }
    }

    const balanceBefore = await chainClient.getFundingTokenBalance(serial);
    await deposits.updateOne(
      { signature: transaction.signature, serial },
      { $set: {
        status: "minting",
        fusdcAmount: amount,
        solUsdQuote,
        balanceBefore,
        updatedAt: new Date().toISOString()
      } }
    );

    const minted = await chainClient.mintFundingToken(serial, amount);
    await deposits.updateOne(
      { signature: transaction.signature, serial },
      { $set: {
        status: "converted",
        fusdcAmount: amount,
        solUsdQuote,
        mintSignature: minted.signature,
        tokenAccount: minted.tokenAccount,
        updatedAt: new Date().toISOString()
      } }
    );
    console.log(
      `Converted ${(transaction.lamports / Number(LAMPORTS_PER_SOL)).toFixed(9)} Devnet SOL at ` +
      `$${solUsdQuote.priceUsd.toFixed(2)}/SOL to ` +
      `${(amount / Number(FUSDC_BASE_UNITS)).toFixed(6)} test fUSDC for card ${serial}.`
    );
  }

  async sweepCard(serial) {
    const chainClient = getChainClient();
    if (typeof chainClient.getFundingTokenBalance !== "function") return null;

    return this.withCardLock(serial, async () => {
      const amount = await chainClient.getFundingTokenBalance(serial);
      if (!Number.isSafeInteger(amount) || amount <= 0) return null;
      return this.depositUnlocked(serial, amount, chainClient);
    });
  }

  async deposit(serial, amount) {
    const chainClient = getChainClient();
    return this.withCardLock(serial, () => this.depositUnlocked(serial, amount, chainClient));
  }

  async mintAndDeposit(serial, amount) {
    const chainClient = getChainClient();
    return this.withCardLock(serial, async () => {
      let mintSignature = null;
      if (typeof chainClient.mintFundingToken === "function") {
        const minted = await chainClient.mintFundingToken(serial, amount);
        mintSignature = minted.signature;
      }

      try {
        const deposit = await this.depositUnlocked(serial, amount, chainClient);
        return { ...deposit, mintSignature, pendingSweep: false };
      } catch (error) {
        if (!mintSignature) throw error;
        // The confirmed mint remains in the funding ATA; the background
        // watcher will retry the card deposit on its next pass.
        console.warn(`Minted fUSDC for card ${serial}, but card deposit is pending:`, error.message);
        return { signature: null, confirmed: false, mintSignature, pendingSweep: true };
      }
    });
  }

  async depositUnlocked(serial, amount, chainClient) {
    const result = await chainClient.deposit({ serial, amount });
    eventFeed.emitCardFunded({
      serial,
      amount,
      signature: result.signature,
      fundingMode: "generated"
    });
    return result;
  }

  async withCardLock(serial, work) {
    const previous = this.locks.get(serial) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    this.locks.set(serial, current);

    await previous;
    try {
      return await work();
    } finally {
      release();
      if (this.locks.get(serial) === current) this.locks.delete(serial);
    }
  }
}

module.exports = new FundingSweeper();
