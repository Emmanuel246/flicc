const assert = require("assert");
const path = require("path");
const { FraudChecker } = require("../src");
const { ModelEvaluator } = require("../src/evaluator");

function runEvaluatorTests() {
  console.log("Running Model Evaluator Tests...");

  // Mock model configuration
  const mockModel = {
    modelType: "logistic_regression",
    featureOrder: [
      "amount_vs_usual",
      "amount_share_balance",
      "amount_share_limit",
      "tx_count_5m",
      "tx_count_1h",
      "distinct_merchants_10m",
      "secs_since_last",
      "first_time_merchant_category"
    ],
    mean: [0.3, 0.2, 0.1, 0.2, 0.1, 0.1, 0.5, 0.4],
    scale: [0.2, 0.2, 0.1, 0.2, 0.1, 0.1, 0.3, 0.4],
    coefficients: [2.5, 3.0, 1.5, 2.0, 1.0, 1.8, 1.2, 0.8],
    intercept: -3.5,
    scoreMapping: { minBps: 0, maxBps: 10000 }
  };

  const evaluator = new ModelEvaluator(mockModel);
  assert.ok(evaluator.isLoaded(), "Model should be loaded");

  // High risk signals
  const highRiskSignals = mockModel.featureOrder.map((name) => ({ name, value: 0.9 }));
  const highResult = evaluator.evaluate(highRiskSignals);
  assert.ok(highResult.probability > 0.8, `Expected high probability, got ${highResult.probability}`);
  assert.ok(highResult.modelScoreBps > 8000, `Expected high score > 8000 bps, got ${highResult.modelScoreBps}`);
  console.log(`  ✓ Evaluates high risk vector -> prob: ${highResult.probability}, score: ${highResult.modelScoreBps} bps`);

  // Low risk signals
  const lowRiskSignals = mockModel.featureOrder.map((name) => ({ name, value: 0.05 }));
  const lowResult = evaluator.evaluate(lowRiskSignals);
  assert.ok(lowResult.probability < 0.2, `Expected low probability, got ${lowResult.probability}`);
  console.log(`  ✓ Evaluates low risk vector -> prob: ${lowResult.probability}, score: ${lowResult.modelScoreBps} bps`);

  // Test Spec A10 constraint: Model may ONLY RAISE score, never lower it
  const fraudChecker = new FraudChecker({
    riskThresholdBps: 8000,
    modelConfig: mockModel
  });

  // Tap that triggers card_testing rule (floor = 8200), but with low features
  const clockTs = 1728000000;
  const card = { balance: 50000000, dailyLimit: 100000000 };
  const history = [
    { merchantId: "coffee-shop", amount: 100000, decision: 1, clockTs: clockTs - 40 },
    { merchantId: "coffee-shop", amount: 100000, decision: 1, clockTs: clockTs - 30 },
    { merchantId: "coffee-shop", amount: 100000, decision: 1, clockTs: clockTs - 10 }
  ];

  const res = fraudChecker.scoreAttempt({
    card,
    merchant: { id: "coffee-shop" },
    amount: 100000,
    history,
    clockTs
  });

  assert.ok(res.ruleScoreBps >= 8200, "Rule score should hit floor 8200");
  assert.ok(res.scoreBps >= res.ruleScoreBps, "Final score must never be lowered below rule score");
  console.log(`  ✓ Enforces A10 constraint: scoreBps (${res.scoreBps}) >= ruleScoreBps (${res.ruleScoreBps})`);
}

if (require.main === module) {
  runEvaluatorTests();
}

module.exports = { runEvaluatorTests };
