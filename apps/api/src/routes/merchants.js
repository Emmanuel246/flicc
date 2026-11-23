const express = require("express");
const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");

const router = express.Router();

// GET /merchants
router.get("/merchants", async (req, res, next) => {
  try {
    const chainClient = getChainClient();
    const merchants = await chainClient.listMerchants();
    res.json(merchants);
  } catch (err) {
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
