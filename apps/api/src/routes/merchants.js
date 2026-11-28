const express = require("express");
const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const { CreateMerchantRequestSchema } = require("@flicc/shared");

const router = express.Router();

// GET /merchants
router.get("/merchants", async (req, res, next) => {
  try {
    const chainClient = getChainClient();
    const [merchants, metadata] = await Promise.all([
      chainClient.listMerchants(),
      db.getCollection("merchants").find({}).toArray()
    ]);
    const metadataById = new Map(metadata.map((merchant) => [merchant.id, merchant]));
    res.json(merchants.map((merchant) => ({
      ...merchant,
      name: metadataById.get(merchant.id)?.name || merchant.id
    })));
  } catch (err) {
    next(err);
  }
});

// POST /merchants — create a merchant with a chain-ready fUSDC receiving account.
router.post("/merchants", async (req, res, next) => {
  try {
    const { name } = CreateMerchantRequestSchema.parse(req.body);
    const id = name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32)
      .replace(/-+$/g, "");

    if (id.length < 3) {
      return res.status(400).json({
        error: {
          code: "INVALID_MERCHANT_NAME",
          message: "Merchant name must produce an ID of at least 3 letters or numbers."
        }
      });
    }

    const chainClient = getChainClient();
    if (await chainClient.getMerchant(id)) {
      return res.status(409).json({
        error: {
          code: "MERCHANT_ALREADY_EXISTS",
          message: `A merchant with ID ${id} already exists. Choose a different name.`
        }
      });
    }

    const merchant = await chainClient.registerMerchant({ id });
    const createdAt = new Date().toISOString();
    await db.getCollection("merchants").updateOne(
      { id },
      { $set: { id, name, tokenAccount: merchant.tokenAccount, active: merchant.active, settledTotal: merchant.settledTotal, createdAt } },
      { upsert: true }
    );

    res.status(201).json({
      ...merchant,
      id,
      name,
      mode: config.CHAIN_MODE,
      explorerUrl: config.CHAIN_MODE === "real" && merchant.signature
        ? `https://explorer.solana.com/tx/${merchant.signature}?cluster=devnet`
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

// GET /merchants/:id/summary
router.get("/merchants/:id/summary", async (req, res, next) => {
  try {
    const { id } = req.params;
    const chainClient = getChainClient();
    const merchant = await chainClient.getMerchant(id);

    if (!merchant) {
      return res.status(404).json({
        error: {
          code: "MERCHANT_NOT_FOUND",
          message: `Merchant ${id} not found`
        }
      });
    }

    const attemptsCol = db.getCollection("attempts");
    const attempts = await attemptsCol.find({ merchantId: id }).toArray();

    const startOfTodayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
    const todayAttempts = attempts.filter((a) => a.createdAt >= startOfTodayIso);

    let salesToday = 0;
    let count = 0;
    let declines = 0;
    let amountKeptFromFraud = 0;

    for (const a of todayAttempts) {
      count++;
      if (a.decision === 1) {
        salesToday += a.amount;
      } else {
        declines++;
        if (a.reasonCode === 4 || a.reasonCode === 5) {
          amountKeptFromFraud += a.amount;
        }
      }
    }

    res.json({
      id: merchant.id,
      active: merchant.active,
      balance: merchant.settledTotal,
      salesToday,
      count,
      declines,
      amountKeptFromFraud
    });
  } catch (err) {
    next(err);
  }
});

// GET /merchants/:id/transactions
router.get("/merchants/:id/transactions", async (req, res, next) => {
  try {
    const { id } = req.params;
    const attemptsCol = db.getCollection("attempts");
    const attempts = await attemptsCol
      .find({ merchantId: id })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();

    const mode = config.CHAIN_MODE;
    const enriched = attempts.map((a) => ({
      ...a,
      explorerUrl:
        mode === "real" && a.signature
          ? `https://explorer.solana.com/tx/${a.signature}?cluster=devnet`
          : null
    }));

    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

// POST /merchants/:id/active
router.post("/merchants/:id/active", async (req, res, next) => {
  try {
    const { id } = req.params;
    const { active } = req.body;
    const chainClient = getChainClient();
    const updated = await chainClient.setMerchantActive(id, active);
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
