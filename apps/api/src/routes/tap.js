const express = require("express");
const crypto = require("crypto");
const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const { TapRequestSchema, TapResponseSchema } = require("@flicc/shared");
const nonceGenerator = require("../services/nonce-generator");
const { buildFeatures } = require("../services/feature-builder");
const { scoreAttempt, getReasonMessages } = require("../services/scoring");
const eventFeed = require("../feed/ws-feed");
const { rateLimiter } = require("../middleware/rate-limiter");

const router = express.Router();

router.post("/tap", rateLimiter({ maxRequests: 60, windowMs: 60000, keyPrefix: "tap" }), async (req, res, next) => {
  const startTime = Date.now();
  const attemptId = `att_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

  try {
    const validated = TapRequestSchema.parse(req.body);
    const { serial, merchantId, orderId, tapSource } = validated;

    // Retrieve order
    const ordersCol = db.getCollection("orders");
    let order = await ordersCol.findOne({ orderId });
    if (!order) {
      return res.status(400).json({
        error: {
          code: "ORDER_NOT_FOUND",
          message: `Order ${orderId} does not exist. Create order first.`
        }
      });
    }

    // Mint or reuse u64 nonce per A7
    let nonce = order.nonce;
    if (!nonce) {
      nonce = nonceGenerator.nextNonce();
      await ordersCol.updateOne({ orderId }, { $set: { nonce } });
    }

    const chainClient = getChainClient();

    // Verify card & merchant exist
    const card = await chainClient.getCard(serial);
    if (!card) {
      return res.status(400).json({
        error: {
          code: "CARD_NOT_FOUND",
          message: `Card ${serial} is not registered.`
        }
      });
    }

    const merchant = await chainClient.getMerchant(merchantId);
    if (!merchant) {
      return res.status(400).json({
        error: {
          code: "MERCHANT_NOT_FOUND",
          message: `Merchant ${merchantId} is not registered.`
        }
      });
    }

    // 1. Emit attempt.created
    eventFeed.emitAttemptCreated(attemptId, {
      merchantId,
      amount: order.amount,
      serial,
      orderId
    });

    // Fetch attempt history for feature builder
    const attemptsCol = db.getCollection("attempts");
    const historyAttempts = await attemptsCol
      .find({ serial })
      .sort({ createdAt: -1 })
      .limit(30)
      .toArray();

    // Map history to scoring format
    const history = historyAttempts.map((h) => ({
      merchantId: h.merchantId,
      amount: h.amount,
      decision: h.decision,
      clockTs: Math.floor(new Date(h.createdAt).getTime() / 1000)
    }));

    const currentClockTs = Math.floor(Date.now() / 1000);

    // Build features (8 signals)
    const signals = buildFeatures({
      card,
      merchant,
      amount: order.amount,
      history,
      clockTs: currentClockTs
    });

    // Compute risk score and rule flags
    const scoringResult = scoreAttempt({
      card,
      merchant,
      amount: order.amount,
      history,
      signals,
      clockTs: currentClockTs
    });

    // 2. Emit attempt.scored
    eventFeed.emitAttemptScored(attemptId, {
      scoreBps: scoringResult.scoreBps,
      signals: scoringResult.topSignals,
      ruleFlags: scoringResult.ruleFlags
    });

    // Execute payment on chain (or mock)
    const payResult = await chainClient.pay({
      serial,
      merchantId,
      orderId: nonce,
      amount: order.amount,
      riskScoreBps: scoringResult.scoreBps,
      clockTs: currentClockTs
    });

    const confirmMs = Date.now() - startTime;
    const reasonKey = getReasonKey(payResult.reasonCode);
    const messages = getReasonMessages(payResult.reasonCode, scoringResult.topSignals);

    const mode = config.CHAIN_MODE;
    const explorerUrl =
      mode === "real" && payResult.signature
        ? `https://explorer.solana.com/tx/${payResult.signature}?cluster=devnet`
        : null;

    // 3. Emit attempt.settled
    eventFeed.emitAttemptSettled(attemptId, {
      decision: payResult.decision,
      reasonCode: payResult.reasonCode,
      signature: payResult.signature,
      confirmMs,
      messages
    });

    // Record attempt in MongoDB after confirmation (Spec A9)
    await attemptsCol.insertOne({
      attemptId,
      orderId,
      serial,
      merchantId,
      amount: order.amount,
      scoreBps: scoringResult.scoreBps,
      signals: scoringResult.topSignals,
      ruleFlags: scoringResult.ruleFlags,
      decision: payResult.decision,
      reasonCode: payResult.reasonCode,
      signature: payResult.signature,
      confirmMs,
      createdAt: new Date().toISOString(),
      source: "live"
    });

    const tapResponse = {
      attemptId,
      orderId,
      decision: payResult.decision,
      reasonCode: payResult.reasonCode,
      reasonKey,
      messages,
      scoreBps: scoringResult.scoreBps,
      modelScoreBps: scoringResult.modelScoreBps,
      modelActive: scoringResult.modelActive,
      topSignals: scoringResult.topSignals,
      ruleFlags: scoringResult.ruleFlags,
      signature: payResult.signature,
      confirmMs,
      explorerUrl,
      mode,
      tapSource
    };

    TapResponseSchema.parse(tapResponse);
    res.json(tapResponse);
  } catch (err) {
    if (err.name === "ZodError") {
      err.status = 400;
      err.code = "VALIDATION_ERROR";
      err.details = err.errors;
    }
    next(err);
  }
});

function getReasonKey(code) {
  const map = {
    0: "approved",
    1: "card_locked",
    2: "insufficient_balance",
    3: "daily_limit_exceeded",
    4: "risk_threshold",
    5: "velocity_two_merchants",
    6: "merchant_inactive",
    7: "replayed_order"
  };
  return map[code] || "unknown";
}

module.exports = router;
