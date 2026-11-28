const express = require("express");
const db = require("../db/mongo");
const config = require("../config");
const { getChainClient } = require("../chain");
const fundingSweeper = require("../services/funding-sweeper");
const fxRates = require("../services/fx-rates");
const { requireAdmin, rateLimiter } = require("../middleware/rate-limiter");
const { GatewaySimulateRequestSchema } = require("@flicc/shared");

const router = express.Router();
const CURRENCY_MINOR_UNITS = 100n;
const USD_NANOS_PER_UNIT = 1_000_000_000n;
const FUSDC_BASE_UNITS = 1_000_000n;

router.get("/funding/rate", async (req, res, next) => {
  try {
    const currency = String(req.query.currency || "NGN").toUpperCase();
    res.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
    res.json(await fxRates.getQuote(currency));
  } catch (err) {
    next(err);
  }
});

router.post(
  "/gateway/simulate",
  requireAdmin,
  rateLimiter({ maxRequests: 10, windowMs: 60000, keyPrefix: "gateway" }),
  async (req, res, next) => {
    let paymentId;
    try {
      if (!config.DEMO_MODE) {
        return res.status(403).json({
          error: { code: "FORBIDDEN", message: "Simulated gateway funding requires DEMO_MODE=true." }
        });
      }

      const payment = GatewaySimulateRequestSchema.parse(req.body);
      paymentId = payment.paymentId;
      const payments = db.getCollection("gatewayPayments");
      const previous = await payments.findOne({ paymentId });
      if (previous) {
        const sameRequest = previous.serial === payment.serial &&
          previous.currency === payment.currency &&
          previous.amountMinor === payment.amountMinor;
        if (!sameRequest) {
          return res.status(409).json({
            error: { code: "PAYMENT_ID_REUSED", message: "This payment ID was already used for a different checkout." }
          });
        }
        if (previous.status === "succeeded" || previous.status === "credited_pending_sweep") {
          return res.json(previous.result);
        }
        return res.status(409).json({
          error: { code: "PAYMENT_ALREADY_PROCESSING", message: "This simulated payment is already being processed." }
        });
      }

      const chainClient = getChainClient();
      const card = await chainClient.getCard(payment.serial);
      if (!card) {
        return res.status(404).json({ error: { code: "CARD_NOT_FOUND", message: "Card not found." } });
      }
      const cardMetadata = await db.getCollection("cards").findOne({ serial: payment.serial });
      if (cardMetadata?.fundingMode === "linked") {
        return res.status(409).json({
          error: { code: "LINKED_CARD_UNSUPPORTED", message: "Simulated gateway funding currently supports generated custodial cards." }
        });
      }

      const quote = await fxRates.getQuote(payment.currency);
      const usdNanosPerCurrencyUnit = BigInt(Math.round(quote.usdPerUnit * Number(USD_NANOS_PER_UNIT)));
      const numerator = BigInt(payment.amountMinor) * usdNanosPerCurrencyUnit * FUSDC_BASE_UNITS;
      const denominator = CURRENCY_MINOR_UNITS * USD_NANOS_PER_UNIT;
      const fusdcAmount = Number((numerator + denominator / 2n) / denominator);
      if (!Number.isSafeInteger(fusdcAmount) || fusdcAmount <= 0) {
        return res.status(400).json({
          error: { code: "AMOUNT_TOO_SMALL", message: "This payment converts to less than one fUSDC base unit." }
        });
      }

      const usdAmount = payment.amountMinor / 100 * quote.usdPerUnit;
      const record = {
        paymentId,
        serial: payment.serial,
        currency: payment.currency,
        amountMinor: payment.amountMinor,
        usdAmount,
        fusdcAmount,
        fxCurrencyPerUsd: quote.currencyPerUsd,
        fxUpdatedAt: quote.updatedAt,
        status: "processing",
        createdAt: new Date().toISOString()
      };
      try {
        await payments.insertOne(record);
      } catch (err) {
        if (err.code !== 11000) throw err;
        const duplicate = await payments.findOne({ paymentId });
        if (duplicate?.result) return res.json(duplicate.result);
        return res.status(409).json({
          error: { code: "PAYMENT_ALREADY_PROCESSING", message: "This simulated payment is already being processed." }
        });
      }

      const funding = await fundingSweeper.mintAndDeposit(payment.serial, fusdcAmount);
      const result = {
        paymentId,
        status: funding.pendingSweep ? "credited_pending_sweep" : "succeeded",
        mode: "simulated",
        currency: payment.currency,
        amountMinor: payment.amountMinor,
        usdAmount,
        fxCurrencyPerUsd: quote.currencyPerUsd,
        fxUpdatedAt: quote.updatedAt,
        fxStale: quote.stale,
        fusdcAmount,
        mintSignature: funding.mintSignature,
        depositSignature: funding.signature,
        newBalance: funding.newBalance ?? null,
        pendingSweep: funding.pendingSweep
      };
      await payments.updateOne(
        { paymentId },
        { $set: { status: result.status, result, completedAt: new Date().toISOString() } }
      );
      return res.json(result);
    } catch (err) {
      if (paymentId) {
        await db.getCollection("gatewayPayments").updateOne(
          { paymentId },
          { $set: { status: "failed", error: err.message, completedAt: new Date().toISOString() } }
        ).catch(() => {});
      }
      if (err.name === "ZodError") {
        err.status = 400;
        err.code = "VALIDATION_ERROR";
        err.details = err.issues;
      }
      next(err);
    }
  }
);

module.exports = router;
