const assert = require("assert");
let expect;
try {
  expect = require("chai").expect;
} catch {
  // Fallback to node assert if chai is not installed yet
  expect = (actual) => ({
    to: {
      equal: (expected, msg) => assert.strictEqual(actual, expected, msg),
      deep: {
        equal: (expected, msg) => assert.deepStrictEqual(actual, expected, msg)
      },
      be: {
        get true() { assert.strictEqual(actual, true); return true; },
        oneOf: (arr) => assert.ok(arr.includes(actual)),
        at: {
          least: (min) => ({
            and: {
              at: {
                most: (max) => assert.ok(actual >= min && actual <= max)
              }
            }
          })
        }
      }
    }
  });
}
const fs = require("fs");
const path = require("path");

/**
 * Pure JavaScript reference simulation of on-chain A6 check sequence.
 * Used to verify `pay-scenarios.json` and as the backend mock chain client.
 */
function simulateOnChainPay(card, merchant, config, input, clockTs) {
  const currentCard = { ...card };
  let settledTotal = merchant.settledTotal;

  // Check 1: (Signer/PDA valid - assumed valid in simulation)

  // Check 2: order_id > card.last_order_id, else code 7 (NO state written, NO rollover)
  if (input.orderId <= currentCard.lastOrderId) {
    return {
      decision: 0,
      reasonCode: 7,
      newCard: currentCard,
      newMerchant: { settledTotal }
    };
  }

  // Day rollover: right after order-ID check
  const currentDay = Math.floor(clockTs / 86400);
  if (currentDay !== currentCard.dayIndex) {
    currentCard.dayIndex = currentDay;
    currentCard.spentToday = 0;
  }

  // Check 3: Card active, else code 1
  if (currentCard.status !== 0) {
    currentCard.lastOrderId = input.orderId;
    return {
      decision: 0,
      reasonCode: 1,
      newCard: currentCard,
      newMerchant: { settledTotal }
    };
  }

  // Check 4: Merchant active, else code 6
  if (!merchant.active) {
    currentCard.lastOrderId = input.orderId;
    return {
      decision: 0,
      reasonCode: 6,
      newCard: currentCard,
      newMerchant: { settledTotal }
    };
  }

  // Check 5: balance >= amount, else code 2
  if (currentCard.balance < input.amount) {
    currentCard.lastOrderId = input.orderId;
    return {
      decision: 0,
      reasonCode: 2,
      newCard: currentCard,
      newMerchant: { settledTotal }
    };
  }

  // Check 6: Daily limit
  const newSpent = currentCard.spentToday + input.amount;
  if (newSpent > currentCard.dailyLimit) {
    currentCard.lastOrderId = input.orderId;
    return {
      decision: 0,
      reasonCode: 3,
      newCard: currentCard,
      newMerchant: { settledTotal }
    };
  }

  // Check 7: Velocity (last_merchant set, different from this merchant, and ts - last_ts < window)
  const isLastMerchantSet = currentCard.lastMerchant && currentCard.lastMerchant !== "11111111111111111111111111111111";
  if (
    isLastMerchantSet &&
    currentCard.lastMerchant !== merchant.id &&
    clockTs - currentCard.lastTs < config.velocityWindowSecs
  ) {
    currentCard.lastOrderId = input.orderId;
    return {
      decision: 0,
      reasonCode: 5,
      newCard: currentCard,
      newMerchant: { settledTotal }
    };
  }

  // Check 8: risk_score_bps < config.risk_threshold_bps, else code 4
  if (input.riskScoreBps >= config.riskThresholdBps) {
    currentCard.lastOrderId = input.orderId;
    return {
      decision: 0,
      reasonCode: 4,
      newCard: currentCard,
      newMerchant: { settledTotal }
    };
  }

  // Check 9: Approve
  currentCard.balance -= input.amount;
  currentCard.spentToday = newSpent;
  currentCard.lastMerchant = merchant.id;
  currentCard.lastTs = clockTs;
  currentCard.lastOrderId = input.orderId;

  return {
    decision: 1,
    reasonCode: 0,
    newCard: currentCard,
    newMerchant: { settledTotal: settledTotal + input.amount }
  };
}

const describeRunner = typeof describe !== "undefined" ? describe : (name, fn) => { console.log(`Running suite: ${name}`); fn(); };
const itRunner = typeof it !== "undefined" ? it : (name, fn) => { fn(); console.log(`  ✓ ${name}`); };

describeRunner("Data-driven Scenario Verification against Spec A6 (JS)", () => {
  const fixturePath = path.resolve(__dirname, "../../../packages/shared/fixtures/pay-scenarios.json");
  const scenarios = JSON.parse(fs.readFileSync(fixturePath, "utf-8"));

  itRunner("contains all 8 reason codes (0 through 7)", () => {
    const presentCodes = new Set(scenarios.map((s) => s.expected.reasonCode));
    for (let code = 0; code <= 7; code++) {
      expect(presentCodes.has(code), `Missing scenario for reason code ${code}`).to.be.true;
    }
  });

  scenarios.forEach((s) => {
    itRunner(`evaluates ${s.name} as expected`, () => {
      const result = simulateOnChainPay(
        s.state.card,
        s.state.merchant,
        s.state.config,
        s.input,
        s.clockTs
      );

      expect(result.decision).to.equal(s.expected.decision, `Decision mismatch for ${s.name}`);
      expect(result.reasonCode).to.equal(s.expected.reasonCode, `ReasonCode mismatch for ${s.name}`);
      expect(result.newCard).to.deep.equal(s.expected.newState.card, `Card state mismatch for ${s.name}`);
      expect(result.newMerchant.settledTotal).to.equal(
        s.expected.newState.merchant.settledTotal,
        `Merchant settledTotal mismatch for ${s.name}`
      );
    });
  });
});

module.exports = {
  simulateOnChainPay
};
