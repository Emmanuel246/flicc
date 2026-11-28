const express = require("express");
const config = require("../config");
const db = require("../db/mongo");
const { getChainClient } = require("../chain");
const { fraudChecker } = require("../services/scoring");

const router = express.Router();

router.get("/health", async (req, res) => {
  const chainClient = getChainClient();
  let rpcOk = true;

  if (config.CHAIN_MODE === "real" && chainClient.isRpcHealthy) {
    rpcOk = await chainClient.isRpcHealthy();
  }

  res.json({
    status: "ok",
    chainMode: config.CHAIN_MODE,
    "mongo ok": db.isMongoOk(),
    "rpc ok": rpcOk,
    fraudModelLoaded: fraudChecker.modelEvaluator.isLoaded(),
    fraudScoringMode: fraudChecker.modelEvaluator.isLoaded() ? "rules+model" : "rules-only"
  });
});

module.exports = router;
