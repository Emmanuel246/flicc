const express = require("express");
const crypto = require("crypto");
const db = require("../db/mongo");
const { OrderRequestSchema } = require("@flicc/shared");

const router = express.Router();

router.post("/orders", async (req, res, next) => {
  try {
    const validated = OrderRequestSchema.parse(req.body);
    const orderId = `ord_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

    const orderDoc = {
      orderId,
      merchantId: validated.merchantId,
      amount: validated.amount,
      items: validated.items || [],
      nonce: null, // Minted at the order's first tap attempt
      createdAt: new Date().toISOString()
    };

    const ordersCol = db.getCollection("orders");
    await ordersCol.insertOne(orderDoc);

    res.status(201).json({
      orderId,
      merchantId: orderDoc.merchantId,
      amount: orderDoc.amount,
      items: orderDoc.items,
      createdAt: orderDoc.createdAt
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
