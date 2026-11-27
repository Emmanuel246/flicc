const express = require("express");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const fundingService = require("../services/funding");
const eventFeed = require("../feed/ws-feed");
const {
  RegisterCardRequestSchema,
  DepositRequestSchema,
  CardStatusRequestSchema,
  SubmitTxRequestSchema
} = require("@flicc/shared");
const config = require("../config");

const router = express.Router();

// POST /cards
router.post("/cards", async (req, res, next) => {
  try {
    const validated = RegisterCardRequestSchema.parse(req.body);
    const { serial, owner, dailyLimit } = validated;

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
          createdAt: new Date().toISOString()
        }
      },
      { upsert: true }
    );

    res.status(201).json({
      ...card,
      fundingMode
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
      fundingMode: cardDoc ? cardDoc.fundingMode : "generated",
      recentAttempts
    });
  } catch (err) {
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
      // Linked wallet returns unsigned transaction for user wallet to sign (A7b)
      const prepared = fundingService.prepareTransaction({
        serial,
        type: "deposit",
        instructionData: { amount },
        feePayerPublicKey: cardDoc.owner
      });
      return res.json(prepared);
    }

    // Generated funding wallet sweeps server-side (custodial DEMO)
    const depResult = await chainClient.deposit({ serial, amount });

    // Emit card.funded event
    eventFeed.emitCardFunded({
      serial,
      amount,
      signature: depResult.signature,
      fundingMode
    });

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
      signature: statusResult.signature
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
router.get("/cards/:serial/funding", (req, res) => {
  const { serial } = req.params;
  const details = fundingService.getFundingDetails(serial);
  res.json(details);
});

// POST /cards/:serial/submit
router.post("/cards/:serial/submit", async (req, res, next) => {
  try {
    const { serial } = req.params;
    const { txId, signedTx } = SubmitTxRequestSchema.parse(req.body);

    const verified = fundingService.verifyAndConsumeTransaction(txId, signedTx);
    if (verified.serial !== serial) {
      return res.status(400).json({
        error: {
          code: "INVALID_TRANSACTION",
          message: "Transaction serial mismatch"
        }
      });
    }

    const chainClient = getChainClient();
    const signature = `sub_tx_${Date.now()}`;

    res.json({
      txId,
      signature,
      status: "confirmed"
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

module.exports = router;
