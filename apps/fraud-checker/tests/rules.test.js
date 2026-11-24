const assert = require("assert");
const { evaluateRuleFlags, computeRuleScore } = require("../src/rules");
const { buildFeatures } = require("../src/feature-builder");

function runRuleTests() {
  console.log("Running Rule Engine Tests (Attack Patterns)...");

  const clockTs = 1728000000;
  const card = { balance: 50000000, dailyLimit: 100000000 };
  const merchant = { id: "coffee-shop" };

  // 1. Test card_testing: >=4 small taps within 60s on one merchant
  const historyCardTesting = [
    { merchantId: "coffee-shop", amount: 100000, decision: 1, clockTs: clockTs - 50 },
    { merchantId: "coffee-shop", amount: 100000, decision: 1, clockTs: clockTs - 35 },
    { merchantId: "coffee-shop", amount: 100000, decision: 1, clockTs: clockTs - 15 }
  ];
  const flagsTesting = evaluateRuleFlags({
    card,
    merchant,
    amount: 100000,
    history: historyCardTesting,
    clockTs
  });
  assert.ok(flagsTesting.includes("card_testing"), "Expected card_testing flag to trigger");

  const sigsTesting = buildFeatures({ card, merchant, amount: 100000, history: historyCardTesting, clockTs });
  const scoreTesting = computeRuleScore({ signals: sigsTesting, ruleFlags: flagsTesting, riskThresholdBps: 8000 });
  assert.ok(scoreTesting.ruleScoreBps >= 8200, `Expected score >= 8200 floor, got ${scoreTesting.ruleScoreBps}`);
  console.log("  ✓ card_testing rule triggers and enforces score floor >= 8200");

  // 2. Test clone: tap at merchant B within 60s of approval at merchant A
  const historyClone = [
    { merchantId: "merchant-A", amount: 2000000, decision: 1, clockTs: clockTs - 25 }
  ];
  const flagsClone = evaluateRuleFlags({
    card,
    merchant: { id: "merchant-B" },
    amount: 15000000,
    history: historyClone,
    clockTs
  });
  assert.ok(flagsClone.includes("clone"), "Expected clone flag to trigger");
  console.log("  ✓ clone rule triggers on merchant switch within 60s");

  // 3. Test drain: repeated large taps toward full balance
  const historyDrain = [
    { merchantId: "coffee-shop", amount: 35000000, decision: 1, clockTs: clockTs - 80 }
  ];
  const flagsDrain = evaluateRuleFlags({
    card: { balance: 40000000, dailyLimit: 100000000 },
    merchant,
    amount: 36000000,
    history: historyDrain,
    clockTs
  });
  assert.ok(flagsDrain.includes("drain"), "Expected drain flag to trigger");
  console.log("  ✓ drain rule triggers on large taps consuming >=80% balance");

  // 4. Test burst: taps A to B to A across two merchants inside velocity window
  const historyBurst = [
    { merchantId: "merchant-A", amount: 1000000, decision: 1, clockTs: clockTs - 40 },
    { merchantId: "merchant-B", amount: 1000000, decision: 1, clockTs: clockTs - 20 }
  ];
  const flagsBurst = evaluateRuleFlags({
    card,
    merchant: { id: "merchant-A" },
    amount: 1000000,
    history: historyBurst,
    clockTs,
    velocityWindowSecs: 60
  });
  assert.ok(flagsBurst.includes("burst"), "Expected burst flag to trigger");
  console.log("  ✓ burst rule triggers on alternating merchants inside window");
}

if (require.main === module) {
  runRuleTests();
}

module.exports = { runRuleTests };
