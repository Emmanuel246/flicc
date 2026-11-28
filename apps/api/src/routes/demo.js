const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const { requireAdmin, rateLimiter } = require("../middleware/rate-limiter");
const { FaucetRequestSchema } = require("@flicc/shared");

const router = express.Router();

// POST /demo/reset
router.post("/demo/reset", requireAdmin, async (req, res, next) => {
  try {
    if (!config.DEMO_MODE) {
      return res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Reset is only allowed when DEMO_MODE=true."
        }
      });
    }
    if (config.CHAIN_MODE === "real") {
      return res.status(409).json({
        error: {
          code: "LIVE_CHAIN_RESET_UNAVAILABLE",
          message: "Demo reset only resets mock state. Live Solana transactions are permanent and are not cleared by this action."
        }
      });
    }

    const demoCardsPath = path.resolve(__dirname, "../../../../packages/shared/fixtures/demo-cards.json");
    let demoCards = [];
    if (fs.existsSync(demoCardsPath)) {
      demoCards = JSON.parse(fs.readFileSync(demoCardsPath, "utf-8"));
    }

    // Reset chain client
    const chainClient = getChainClient();
    if (chainClient.reset) {
      chainClient.reset(demoCards);
    }

    // Reset DB collections
    await db.getCollection("orders").deleteMany({});
    await db.getCollection("attempts").deleteMany({});
    await db.getCollection("cards").deleteMany({});

    // Seed cards in DB
    const cardsCol = db.getCollection("cards");
    for (const card of demoCards) {
      await cardsCol.insertOne({
        serial: card.serial,
        owner: card.owner,
        dailyLimit: card.dailyLimit,
        fundingMode: card.fundingMode || "generated",
        createdAt: new Date().toISOString()
      });
    }

    // Seed default merchants
    const merchantsCol = db.getCollection("merchants");
    await merchantsCol.deleteMany({});
    await merchantsCol.insertOne({
      id: "coffee-shop",
      tokenAccount: "CoffeeTokenAccount111111111111111111111111",
      active: true,
      settledTotal: 0
    });
    await merchantsCol.insertOne({
      id: "kiosk-lagos",
      tokenAccount: "KioskTokenAccount1111111111111111111111111",
      active: true,
      settledTotal: 0
    });

    res.json({
      status: "reset_successful",
      seededCardsCount: demoCards.length,
      demoMode: true,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    next(err);
  }
});

// POST /faucet
router.post(
  "/faucet",
  rateLimiter({ maxRequests: 5, windowMs: 60000, keyPrefix: "faucet" }),
  async (req, res, next) => {
    try {
      if (!config.DEMO_MODE) {
        return res.status(403).json({
          error: {
            code: "FORBIDDEN",
            message: "Faucet is only allowed in DEMO_MODE."
          }
        });
      }

      const { address, amount } = FaucetRequestSchema.parse(req.body);
      const mintAmount = Math.min(amount || 1000000000, config.FAUCET_MAX_AMOUNT);

      // In real mode issuer keypair mints fUSDC; in mock mode emits confirmed tx
      let signature;
      if (config.CHAIN_MODE === "real") {
        const chainClient = getChainClient();
        if (!chainClient.ensureOwnerFunding) {
          throw new Error("Real-chain faucet is unavailable.");
        }
        const funding = await chainClient.ensureOwnerFunding(address, mintAmount);
        signature = funding.mintSignature;
      } else {
        signature = `faucet_tx_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
      }

      res.json({
        address,
        amount: mintAmount,
        signature,
        status: "confirmed",
        mode: config.CHAIN_MODE,
        explorerUrl: config.CHAIN_MODE === "real" && signature
          ? `https://explorer.solana.com/tx/${signature}?cluster=devnet`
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
  }
);

module.exports = router;
