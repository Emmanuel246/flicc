const express = require("express");
const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const { fraudChecker } = require("../services/scoring");

const router = express.Router();

router.get("/health", async (req, res) => {
  const chainClient = getChainClient();
  const mongoOk = await db.isMongoOk();
  let rpcOk = true;

  if (config.CHAIN_MODE === "real" && chainClient.isRpcHealthy) {
    rpcOk = await chainClient.isRpcHealthy();
  }

  const ready = config.NODE_ENV !== "production" || (mongoOk && rpcOk);
  res.status(ready ? 200 : 503).json({
    status: ready ? "ok" : "not_ready",
    chainMode: config.CHAIN_MODE,
    "mongo ok": mongoOk,
    "rpc ok": rpcOk,
    fraudModelLoaded: fraudChecker.modelEvaluator.isLoaded(),
    fraudScoringMode: fraudChecker.modelEvaluator.isLoaded() ? "rules+model" : "rules-only"
  });
});

module.exports = router;
