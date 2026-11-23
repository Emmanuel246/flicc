const assert = require("assert");
const EventEmitter = require("events");
const app = require("../src/app");
const { getChainClient } = require("../src/chain");

function request({ method = "GET", path, body = null, headers = {} }) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = path;
    req.originalUrl = path;
    req.headers = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );
    req.connection = { remoteAddress: "127.0.0.1" };
    req.ip = "127.0.0.1";
    req.body = body ? JSON.parse(JSON.stringify(body)) : {};

    const res = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    res.setHeader = (k, v) => {
      res.headers[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => res.headers[k.toLowerCase()];
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data) => {
      res.body = data;
      resolve({ status: res.statusCode, headers: res.headers, body: data });
    };
    res.send = (data) => {
      res.body = data;
      resolve({ status: res.statusCode, headers: res.headers, body: data });
    };
    res.end = (data) => {
      resolve({ status: res.statusCode, headers: res.headers, body: data });
    };

    app(req, res, (err) => {
      if (err) {
        resolve({ status: 500, body: { error: { message: err.message } } });
      }
    });
  });
}

async function runTests() {
  console.log("Starting Flicc Backend API Test Suite...");

  const testSerial = "04112233445566";
  const merchantA = "coffee-shop";
  const merchantB = "kiosk-lagos";

  // 0. Test /health
  console.log("1. Testing GET /api/health...");
  const healthRes = await request({ path: "/api/health" });
  assert.strictEqual(healthRes.status, 200);
  assert.strictEqual(healthRes.body.status, "ok");
  assert.ok(healthRes.body.chainMode);
  console.log("   ✓ Health check passed");

  // 1. Reset demo state
  console.log("2. Testing POST /api/demo/reset...");
  const resetRes = await request({
    method: "POST",
    path: "/api/demo/reset",
    headers: { "x-demo-admin": "demo_admin_secret_token_12345" }
  });
  assert.strictEqual(resetRes.status, 200);
  console.log("   ✓ Demo reset passed");

  // 2. Register card and fund it
  console.log("3. Testing Card Registration & Funding...");
  const regRes = await request({
    method: "POST",
    path: "/api/cards",
    body: {
      serial: testSerial,
      dailyLimit: 20000000 // 20 tokens
    }
  });
  assert.strictEqual(regRes.status, 201);
  assert.strictEqual(regRes.body.serial, testSerial);

  // Deposit 15 tokens
  const depRes = await request({
    method: "POST",
    path: `/api/cards/${testSerial}/deposit`,
    body: { amount: 15000000 }
  });
  assert.strictEqual(depRes.status, 200);
  assert.strictEqual(depRes.body.newBalance, 15000000);
  console.log("   ✓ Card registration and funding passed");

  // Scenario 1: Success (Normal tap approval -> code 0)
  console.log("4. Testing Scenario 1: Success (Reason Code 0)...");
  const ord1Res = await request({
    method: "POST",
    path: "/api/orders",
    body: { merchantId: merchantA, amount: 2000000 }
  });
  assert.strictEqual(ord1Res.status, 201);
  const ord1 = ord1Res.body;

  const tap1Res = await request({
    method: "POST",
    path: "/api/tap",
    body: {
      serial: testSerial,
      merchantId: merchantA,
      orderId: ord1.orderId,
      tapSource: "simulated"
    }
  });
  assert.strictEqual(tap1Res.status, 200);
  const tap1 = tap1Res.body;
  assert.strictEqual(tap1.decision, 1);
  assert.strictEqual(tap1.reasonCode, 0);
  assert.strictEqual(tap1.reasonKey, "approved");
  assert.strictEqual(tap1.mode, "mock");
  assert.strictEqual(tap1.explorerUrl, null); // In mock mode it is null per A4
  console.log("   ✓ Scenario 1: Approved successfully");

  // Scenario 2: Replay (Second tap on same order -> code 7)
  console.log("5. Testing Scenario 2: Replay (Reason Code 7)...");
  const tapReplayRes = await request({
    method: "POST",
    path: "/api/tap",
    body: {
      serial: testSerial,
      merchantId: merchantA,
      orderId: ord1.orderId,
      tapSource: "simulated"
    }
  });
  const tapReplay = tapReplayRes.body;
  assert.strictEqual(tapReplay.decision, 0);
  assert.strictEqual(tapReplay.reasonCode, 7);
  assert.strictEqual(tapReplay.reasonKey, "replayed_order");
  console.log("   ✓ Scenario 2: Replay detected and declined with Code 7");

  // Scenario 3: Card Locked (Lock card, then tap -> code 1)
  console.log("6. Testing Scenario 3: Card Locked (Reason Code 1)...");
  await request({
    method: "POST",
    path: `/api/cards/${testSerial}/status`,
    body: { locked: true }
  });

  const ord2Res = await request({
    method: "POST",
    path: "/api/orders",
    body: { merchantId: merchantA, amount: 1000000 }
  });
  const ord2 = ord2Res.body;

  const tapLockRes = await request({
    method: "POST",
    path: "/api/tap",
    body: {
      serial: testSerial,
      merchantId: merchantA,
      orderId: ord2.orderId,
      tapSource: "simulated"
    }
  });
  const tapLock = tapLockRes.body;
  assert.strictEqual(tapLock.decision, 0);
  assert.strictEqual(tapLock.reasonCode, 1);
  assert.strictEqual(tapLock.reasonKey, "card_locked");
  console.log("   ✓ Scenario 3: Locked card declined with Code 1");

  // Unlock card
  await request({
    method: "POST",
    path: `/api/cards/${testSerial}/status`,
    body: { locked: false }
  });

  // Scenario 4: Inactive Merchant (Deactivate merchant -> code 6)
  console.log("7. Testing Scenario 4: Inactive Merchant (Reason Code 6)...");
  await request({
    method: "POST",
    path: `/api/merchants/${merchantB}/active`,
    body: { active: false }
  });

  const ord3Res = await request({
    method: "POST",
    path: "/api/orders",
    body: { merchantId: merchantB, amount: 1000000 }
  });
  const ord3 = ord3Res.body;

  const tapInactiveRes = await request({
    method: "POST",
    path: "/api/tap",
    body: {
      serial: testSerial,
      merchantId: merchantB,
      orderId: ord3.orderId,
      tapSource: "simulated"
    }
  });
  const tapInactive = tapInactiveRes.body;
  assert.strictEqual(tapInactive.decision, 0);
  assert.strictEqual(tapInactive.reasonCode, 6);
  assert.strictEqual(tapInactive.reasonKey, "merchant_inactive");
  console.log("   ✓ Scenario 4: Inactive merchant declined with Code 6");

  // Re-activate merchantB
  await request({
    method: "POST",
    path: `/api/merchants/${merchantB}/active`,
    body: { active: true }
  });

  // Scenario 5: Insufficient Balance (Tap amount > balance -> code 2)
  console.log("8. Testing Scenario 5: Insufficient Balance (Reason Code 2)...");
  const ord4Res = await request({
    method: "POST",
    path: "/api/orders",
    body: { merchantId: merchantA, amount: 999000000 }
  });
  const ord4 = ord4Res.body;

  const tapInsuffRes = await request({
    method: "POST",
    path: "/api/tap",
    body: {
      serial: testSerial,
      merchantId: merchantA,
      orderId: ord4.orderId,
      tapSource: "simulated"
    }
  });
  const tapInsuff = tapInsuffRes.body;
  assert.strictEqual(tapInsuff.decision, 0);
  assert.strictEqual(tapInsuff.reasonCode, 2);
  assert.strictEqual(tapInsuff.reasonKey, "insufficient_balance");
  console.log("   ✓ Scenario 5: Insufficient balance declined with Code 2");

  // Scenario 6: Daily Limit Exceeded (code 3)
  console.log("9. Testing Scenario 6: Daily Limit Exceeded (Reason Code 3)...");
  const limitSerial = "0477889900aabb";
  await request({
    method: "POST",
    path: "/api/cards",
    body: { serial: limitSerial, dailyLimit: 2000000 }
  });
  await request({
    method: "POST",
    path: `/api/cards/${limitSerial}/deposit`,
    body: { amount: 50000000 }
  });

  const ordLimitRes = await request({
    method: "POST",
    path: "/api/orders",
    body: { merchantId: merchantA, amount: 3000000 }
  });
  const ordLimit = ordLimitRes.body;

  const tapLimitRes = await request({
    method: "POST",
    path: "/api/tap",
    body: {
      serial: limitSerial,
      merchantId: merchantA,
      orderId: ordLimit.orderId,
      tapSource: "simulated"
    }
  });
  const tapLimit = tapLimitRes.body;
  assert.strictEqual(tapLimit.decision, 0);
  assert.strictEqual(tapLimit.reasonCode, 3);
  assert.strictEqual(tapLimit.reasonKey, "daily_limit_exceeded");
  console.log("   ✓ Scenario 6: Daily limit exceeded declined with Code 3");

  // Scenario 7: Velocity (Code 5)
  console.log("10. Testing Scenario 7: Velocity Two Merchants within 60s (Reason Code 5)...");
  const velSerial = "04aabbccddeeff";
  await request({
    method: "POST",
    path: "/api/cards",
    body: { serial: velSerial, dailyLimit: 50000000 }
  });
  await request({
    method: "POST",
    path: `/api/cards/${velSerial}/deposit`,
    body: { amount: 50000000 }
  });

  // 1st tap at Merchant A
  const ordA = (
    await request({
      method: "POST",
      path: "/api/orders",
      body: { merchantId: merchantA, amount: 1000000 }
    })
  ).body;

  const tapA = (
    await request({
      method: "POST",
      path: "/api/tap",
      body: {
        serial: velSerial,
        merchantId: merchantA,
        orderId: ordA.orderId,
        tapSource: "simulated"
      }
    })
  ).body;
  assert.strictEqual(tapA.decision, 1);

  // 2nd tap immediately at Merchant B (within 60s)
  const ordB = (
    await request({
      method: "POST",
      path: "/api/orders",
      body: { merchantId: merchantB, amount: 1000000 }
    })
  ).body;

  const tapB = (
    await request({
      method: "POST",
      path: "/api/tap",
      body: {
        serial: velSerial,
        merchantId: merchantB,
        orderId: ordB.orderId,
        tapSource: "simulated"
      }
    })
  ).body;
  assert.strictEqual(tapB.decision, 0);
  assert.strictEqual(tapB.reasonCode, 5);
  assert.strictEqual(tapB.reasonKey, "velocity_two_merchants");
  console.log("   ✓ Scenario 7: Velocity across 2 merchants declined with Code 5");

  // Scenario 8: Attack Simulator (POST /api/sim/attack)
  console.log("11. Testing Scenario 8: Attack Simulator (card_testing)...");
  const atkRes = await request({
    method: "POST",
    path: "/api/sim/attack",
    headers: {
      "x-demo-admin": "demo_admin_secret_token_12345"
    },
    body: { type: "card_testing" }
  });
  assert.strictEqual(atkRes.status, 200);
  const atkData = atkRes.body;
  assert.strictEqual(atkData.passed, true);
  assert.strictEqual(atkData.designatedCodeAppeared, true);
  console.log("   ✓ Scenario 8: Attack simulation passed");

  // Scenario 9: Network Stats
  console.log("12. Testing Scenario 9: Network Stats (GET /api/network/stats)...");
  const statsRes = await request({ path: "/api/network/stats" });
  assert.strictEqual(statsRes.status, 200);
  const stats = statsRes.body;
  assert.ok(stats.count > 0);
  assert.ok(stats.approved > 0);
  assert.ok(stats.declined > 0);
  console.log("   ✓ Scenario 9: Network stats aggregated correctly");

  // Scenario 10: Merchant Summary & Fraud Protection
  console.log("13. Testing Scenario 10: Merchant Summary & Fraud Protection (GET /api/merchants/:id/summary)...");
  const sumRes = await request({ path: `/api/merchants/${merchantA}/summary` });
  assert.strictEqual(sumRes.status, 200);
  const summary = sumRes.body;
  assert.strictEqual(summary.id, merchantA);
  assert.ok(summary.salesToday >= 0);
  console.log("   ✓ Scenario 10: Merchant summary returned correctly");

  console.log("\n==================================================");
  console.log("  ALL 10 API TEST SCENARIOS PASSED SUCCESSFULLY!");
  console.log("==================================================");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
