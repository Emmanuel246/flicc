const express = require("express");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const fundingService = require("../services/funding");
const fundingSweeper = require("../services/funding-sweeper");
const { getSolUsdQuote } = require("../services/sol-price");
const {
  RegisterCardRequestSchema,
  CardNameRequestSchema,
  DepositRequestSchema,
  CardStatusRequestSchema
} = require("@flicc/shared");
const config = require("../config");

const router = express.Router();

// GET /cards — list cards from the active chain client. In real mode this is
// read directly from program accounts so issued cards remain discoverable
// even if the app's metadata database is temporarily unavailable.
router.get("/cards", async (req, res, next) => {
  try {
    const chainClient = getChainClient();
    const [chainCards, metadata] = await Promise.all([
      chainClient.listCards(),
      db.getCollection("cards").find({}).toArray()
    ]);
    const metadataBySerial = new Map(metadata.map((card) => [card.serial, card]));
    res.json(chainCards.map((card) => {
      const cardMetadata = metadataBySerial.get(card.serial);
      return {
        serial: card.serial,
        owner: card.owner,
        status: card.status,
        locked: card.status === 1,
        balance: card.balance,
        dailyLimit: card.dailyLimit,
        spentToday: card.spentToday,
        fundingMode: cardMetadata?.fundingMode || "generated",
        name: cardMetadata?.name || null,
        createdAt: cardMetadata?.createdAt || null
      };
    }));
  } catch (err) {
    next(err);
  }
});

// POST /cards
router.post("/cards", async (req, res, next) => {
  try {
    const validated = RegisterCardRequestSchema.parse(req.body);
    const { serial, owner, dailyLimit, name } = validated;

    if (owner) {
      const error = new Error("Linked-wallet cards are not supported by the current transaction signer flow. Omit owner to use the custodial demo signer.");
      error.status = 501;
      error.code = "LINKED_WALLET_NOT_IMPLEMENTED";
      throw error;
    }

    const fundingMode = owner ? "linked" : "generated";
    const chainClient = getChainClient();

    let effectiveOwner = owner;
    if (fundingMode === "generated") {
      const details = fundingService.getFundingDetails(serial);
      effectiveOwner = details.address;
    }

    const card = await chainClient.registerCard({
      serial,
      owner: effectiveOwner,
      dailyLimit
    });

    const cardsCol = db.getCollection("cards");
    await cardsCol.updateOne(
      { serial },
      {
        $set: {
          serial,
          owner: effectiveOwner,
          dailyLimit,
          fundingMode,
          ...(name ? { name } : {}),
          createdAt: new Date().toISOString()
        }
      },
      { upsert: true }
    );

    res.status(201).json({
      ...card,
      fundingMode,
      name: name || null,
      mode: config.CHAIN_MODE,
      explorerUrl: config.CHAIN_MODE === "real" && card.signature
        ? `https://explorer.solana.com/tx/${card.signature}?cluster=devnet`
        : null
    });
  } catch (err) {
    if (err.name === "ZodError") {
      err.status = 400;
      err.code = "VALIDATION_ERROR";
      err.details = err.errors;
    }
    next(err);
  }
});

// GET /cards/:serial
router.get("/cards/:serial", async (req, res, next) => {
  try {
    const { serial } = req.params;
    const chainClient = getChainClient();
    const card = await chainClient.getCard(serial);
    if (!card) {
      return res.status(404).json({
        error: {
          code: "CARD_NOT_FOUND",
          message: `Card ${serial} not found`
        }
      });
    }

    const cardsCol = db.getCollection("cards");
    const cardDoc = await cardsCol.findOne({ serial });

    const attemptsCol = db.getCollection("attempts");
    const recentAttempts = await attemptsCol
      .find({ serial })
      .sort({ createdAt: -1 })
      .limit(10)
      .toArray();

    res.json({
      serial: card.serial,
      owner: card.owner,
      status: card.status,
      locked: card.status === 1,
      balance: card.balance,
      dailyLimit: card.dailyLimit,
      spentToday: card.spentToday,
      fundingMode: cardDoc?.fundingMode || "generated",
      name: cardDoc?.name || null,
      recentAttempts
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /cards/:serial/name
router.patch("/cards/:serial/name", async (req, res, next) => {
  try {
    const { serial } = req.params;
    const { name } = CardNameRequestSchema.parse(req.body);
    const chainClient = getChainClient();
    const card = await chainClient.getCard(serial);
    if (!card) {
      return res.status(404).json({ error: { code: "CARD_NOT_FOUND", message: `Card ${serial} not found` } });
    }
    const cards = db.getCollection("cards");
    const existing = await cards.findOne({ serial });
    await cards.updateOne(
      { serial },
      { $set: {
        serial,
        name,
        owner: existing?.owner || card.owner,
        dailyLimit: existing?.dailyLimit || card.dailyLimit,
        fundingMode: existing?.fundingMode || "generated",
        createdAt: existing?.createdAt || new Date().toISOString()
      } },
      { upsert: true }
    );
    return res.json({ serial, name });
  } catch (err) {
    if (err.name === "ZodError") {
      err.status = 400;
      err.code = "VALIDATION_ERROR";
      err.details = err.issues;
    }
    next(err);
  }
});

// POST /cards/:serial/deposit
router.post("/cards/:serial/deposit", async (req, res, next) => {
  try {
    const { serial } = req.params;
    const { amount } = DepositRequestSchema.parse(req.body);

    const cardsCol = db.getCollection("cards");
    const cardDoc = await cardsCol.findOne({ serial });
    const fundingMode = cardDoc ? cardDoc.fundingMode : "generated";

    const chainClient = getChainClient();

    if (fundingMode === "linked") {
      return res.status(501).json({
        error: {
          code: "LINKED_WALLET_NOT_IMPLEMENTED",
          message: "Linked-wallet deposits are not supported by the current transaction signer flow. Use a custodial demo card."
        }
      });
    }

    // Generated funding wallet sweeps server-side (custodial DEMO)
    const depResult = await fundingSweeper.deposit(serial, amount);

    const explorerUrl =
      config.CHAIN_MODE === "real" && depResult.signature
        ? `https://explorer.solana.com/tx/${depResult.signature}?cluster=devnet`
        : null;

    res.json({
      serial,
      amount,
      signature: depResult.signature,
      newBalance: depResult.newBalance,
      fundingMode: "generated",
      mode: config.CHAIN_MODE,
      explorerUrl
    });
  } catch (err) {
    if (err.name === "ZodError") {
      err.status = 400;
      err.code = "VALIDATION_ERROR";
      err.details = err.errors;
    }
    next(err);
  }
});

// POST /cards/:serial/status
router.post("/cards/:serial/status", async (req, res, next) => {
  try {
    const { serial } = req.params;
    const { locked } = CardStatusRequestSchema.parse(req.body);
    const chainClient = getChainClient();

    const statusResult = await chainClient.setCardStatus({
      serial,
      status: locked ? 1 : 0
    });

    res.json({
      serial,
      locked: statusResult.status === 1,
      status: statusResult.status,
      signature: statusResult.signature,
      mode: config.CHAIN_MODE,
      explorerUrl: config.CHAIN_MODE === "real" && statusResult.signature
        ? `https://explorer.solana.com/tx/${statusResult.signature}?cluster=devnet`
        : null
    });
  } catch (err) {
    if (err.name === "ZodError") {
      err.status = 400;
      err.code = "VALIDATION_ERROR";
      err.details = err.errors;
    }
    next(err);
  }
});

// GET /cards/:serial/funding
router.get("/cards/:serial/funding", async (req, res, next) => {
  try {
    const { serial } = req.params;
    const details = fundingService.getFundingDetails(serial);
    let solUsdQuote = null;
    if (config.CHAIN_MODE === "real" && config.SOLANA_CLUSTER === "devnet") {
      try {
        const quote = await getSolUsdQuote();
        solUsdQuote = {
          priceUsd: quote.priceUsd,
          fetchedAt: quote.fetchedAt,
          stale: quote.stale,
          provider: quote.provider
        };
      } catch {
        // Keep the custodial address available when the market-price service is down.
      }
    }
    res.json({ ...details, solUsdQuote });
  } catch (err) {
    next(err);
  }
});

// POST /cards/:serial/submit
router.post("/cards/:serial/submit", async (req, res, next) => {
  res.status(501).json({
    error: {
      code: "LINKED_WALLET_NOT_IMPLEMENTED",
      message: "Linked-wallet transaction submission is not implemented. No transaction was sent or confirmed."
    }
  });
});

module.exports = router;
