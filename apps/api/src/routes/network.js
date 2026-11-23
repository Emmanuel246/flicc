const express = require("express");
const db = require("../db/mongo");
const eventFeed = require("../feed/ws-feed");

const router = express.Router();

router.get("/network/stats", async (req, res, next) => {
  try {
    const attemptsCol = db.getCollection("attempts");
    const attempts = await attemptsCol.find().toArray();

    // Exclude seed rows from volume stats (Spec A9)
    const liveAttempts = attempts.filter((a) => a.source !== "seed");

    let volume = 0;
    let count = 0;
    let approved = 0;
    let declined = 0;
    let totalConfirmMs = 0;
    let ruleStops = 0;
    let modelStops = 0;

    for (const a of liveAttempts) {
      count++;
      totalConfirmMs += a.confirmMs || 0;

      if (a.decision === 1) {
        approved++;
        volume += a.amount;
      } else {
        declined++;
        if (a.ruleFlags && a.ruleFlags.length > 0) {
          ruleStops++;
        } else if (a.reasonCode === 4) {
          modelStops++;
        }
      }
    }

    const avgConfirmMs = count > 0 ? Math.round(totalConfirmMs / count) : 0;
    const { pendingCount, pendingAmount } = eventFeed.getMoneyInTransit();

    res.json({
      volume,
      count,
      approved,
      declined,
      avgConfirmMs,
      ruleStops,
      modelStops,
      pendingCount,
      pendingAmount
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
