const express = require("express");
const crypto = require("crypto");
const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const { SimAttackRequestSchema } = require("@flicc/shared");
const { requireAdmin, rateLimiter } = require("../middleware/rate-limiter");
const nonceGenerator = require("../services/nonce-generator");
const { buildFeatures } = require("../services/feature-builder");
const { scoreAttempt, getReasonMessages } = require("../services/scoring");
const eventFeed = require("../feed/ws-feed");

const router = express.Router();

router.post(
  "/sim/attack",
  requireAdmin,
  rateLimiter({ maxRequests: 10, windowMs: 60000, keyPrefix: "sim_attack" }),
  async (req, res, next) => {
    try {
      const validated = SimAttackRequestSchema.parse(req.body);
      const { type } = validated;

      const chainClient = getChainClient();
      let serial = validated.serial;

      if (!serial) {
        // Pick an existing card or register attack card
        const cards = await chainClient.listCards();
        if (cards.length > 0) {
          serial = cards[0].serial;
        } else {
          serial = "04010203040506";
          await chainClient.registerCard({ serial, dailyLimit: 100000000 });
          await chainClient.deposit({ serial, amount: 50000000 });
        }
      }

      const card = await chainClient.getCard(serial);
      const startingBalance = card.balance;

      let designatedCode = 4;
      if (type === "card_testing") designatedCode = 4;
      if (type === "clone") designatedCode = 5;
      if (type === "drain") designatedCode = 4;
      if (type === "burst") designatedCode = 5;

      const results = [];
      let totalApprovedAmount = 0;
      let designatedCodeAppeared = false;

      // Define attack tap sequences
      let taps = [];
      if (type === "card_testing") {
        // 4 small taps in quick succession on coffee-shop
        for (let i = 0; i < 4; i++) {
          taps.push({ merchantId: "coffee-shop", amount: 100000, delayMs: 100 });
        }
      } else if (type === "clone") {
        // Approval at coffee-shop, then tap at kiosk-lagos within 60s with unusual amount
        taps = [
          { merchantId: "coffee-shop", amount: 1000000, delayMs: 0 },
          { merchantId: "kiosk-lagos", amount: 15000000, delayMs: 500 }
        ];
      } else if (type === "drain") {
        // Repeated large taps toward balance
        taps = [
          { merchantId: "coffee-shop", amount: Math.floor(startingBalance * 0.85), delayMs: 0 },
          { merchantId: "coffee-shop", amount: Math.floor(startingBalance * 0.85), delayMs: 500 }
        ];
      } else if (type === "burst") {
        // taps A to B to A across two merchants inside velocity window
        taps = [
          { merchantId: "coffee-shop", amount: 1000000, delayMs: 0 },
          { merchantId: "kiosk-lagos", amount: 1000000, delayMs: 200 },
          { merchantId: "coffee-shop", amount: 1000000, delayMs: 200 }
        ];
      }

      const ordersCol = db.getCollection("orders");
      const attemptsCol = db.getCollection("attempts");

      for (const tap of taps) {
        const orderId = `ord_atk_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
        const nonce = nonceGenerator.nextNonce();
        await ordersCol.insertOne({
          orderId,
          merchantId: tap.merchantId,
          amount: tap.amount,
          nonce,
          createdAt: new Date().toISOString()
        });

        const historyAttempts = await attemptsCol.find({ serial }).sort({ createdAt: -1 }).limit(20).toArray();
        const history = historyAttempts.map((h) => ({
          merchantId: h.merchantId,
          amount: h.amount,
          decision: h.decision,
          clockTs: Math.floor(new Date(h.createdAt).getTime() / 1000)
        }));

        const currentClockTs = Math.floor(Date.now() / 1000);
        const currentCard = await chainClient.getCard(serial);
        const merchant = await chainClient.getMerchant(tap.merchantId);

        const signals = buildFeatures({
          card: currentCard,
          merchant,
          amount: tap.amount,
          history,
          clockTs: currentClockTs
        });

        const scoringResult = scoreAttempt({
          card: currentCard,
          merchant,
          amount: tap.amount,
          history,
          signals,
          clockTs: currentClockTs
        });

        const payResult = await chainClient.pay({
          serial,
          merchantId: tap.merchantId,
          orderId: nonce,
          amount: tap.amount,
          riskScoreBps: scoringResult.scoreBps,
          clockTs: currentClockTs
        });

        const messages = getReasonMessages(payResult.reasonCode, scoringResult.topSignals);

        if (payResult.decision === 1) {
          totalApprovedAmount += tap.amount;
        }
        if (payResult.reasonCode === designatedCode) {
          designatedCodeAppeared = true;
        }

        // Record attempt
        const attemptDoc = {
          attemptId: `att_atk_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
          orderId,
          serial,
          merchantId: tap.merchantId,
          amount: tap.amount,
          scoreBps: scoringResult.scoreBps,
          signals: scoringResult.topSignals,
          ruleFlags: scoringResult.ruleFlags,
          decision: payResult.decision,
          reasonCode: payResult.reasonCode,
          signature: payResult.signature,
          confirmMs: 10,
          createdAt: new Date().toISOString(),
          source: "attack"
        };
        await attemptsCol.insertOne(attemptDoc);

        results.push({
          merchantId: tap.merchantId,
          amount: tap.amount,
          decision: payResult.decision,
          reasonCode: payResult.reasonCode,
          ruleFlags: scoringResult.ruleFlags,
          messages
        });
      }

      const spendCapHolds = totalApprovedAmount <= (startingBalance > 0 ? startingBalance * 0.3 : Infinity);
      const passed = designatedCodeAppeared && spendCapHolds;

      res.json({
        type,
        serial,
        startingBalance,
        totalApprovedAmount,
        designatedCode,
        designatedCodeAppeared,
        spendCapHolds,
        passed,
        tapsExecuted: results.length,
        results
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
