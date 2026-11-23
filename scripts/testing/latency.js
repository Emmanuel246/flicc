const fs = require("fs");
const path = require("path");

const API_BASE = process.env.API_URL || "http://localhost:4000/api";

function calculatePercentile(arr, p) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

async function measureLatency(totalTaps = 30) {
  console.log(`Starting Latency Benchmark over ${totalTaps} taps against ${API_BASE}...`);

  const serial = "04a1b2c3d4e5f6";
  const merchantId = "coffee-shop";

  const confirmTimes = [];
  let errorCount = 0;
  let rpcFailures = 0;

  for (let i = 1; i <= totalTaps; i++) {
    const startTime = Date.now();
    try {
      // 1. Create order
      const ordRes = await fetch(`${API_BASE}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchantId, amount: 100000 })
      });
      if (!ordRes.ok) {
        errorCount++;
        continue;
      }
      const order = await ordRes.json();

      // 2. Tap
      const tapStart = Date.now();
      const tapRes = await fetch(`${API_BASE}/tap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serial,
          merchantId,
          orderId: order.orderId,
          tapSource: "simulated"
        })
      });

      const elapsed = Date.now() - tapStart;

      if (!tapRes.ok) {
        if (tapRes.status === 502) {
          rpcFailures++;
        }
        errorCount++;
      } else {
        const tapData = await tapRes.json();
        const recordedMs = tapData.confirmMs || elapsed;
        confirmTimes.push(recordedMs);
        process.stdout.write(`Tap ${i}/${totalTaps}: ${recordedMs}ms (status: ${tapData.reasonKey})\n`);
      }
    } catch (err) {
      errorCount++;
      console.error(`Tap ${i} network error:`, err.message);
    }
  }

  const p50 = calculatePercentile(confirmTimes, 50);
  const p95 = calculatePercentile(confirmTimes, 95);
  const mean = confirmTimes.length > 0 ? Math.round(confirmTimes.reduce((a, b) => a + b, 0) / confirmTimes.length) : 0;

  const results = {
    timestamp: new Date().toISOString(),
    totalTaps,
    successfulTaps: confirmTimes.length,
    errors: errorCount,
    rpcFailures,
    p50Ms: p50,
    p95Ms: p95,
    meanMs: mean,
    under1500msMedian: p50 < 1500,
    rawTimes: confirmTimes
  };

  console.log("\n==================================");
  console.log(`Latency Benchmark Results:`);
  console.log(`  Successful: ${confirmTimes.length}/${totalTaps}`);
  console.log(`  Median (p50): ${p50} ms`);
  console.log(`  p95:          ${p95} ms`);
  console.log(`  Mean:         ${mean} ms`);
  console.log(`  Errors:       ${errorCount}`);
  console.log(`  RPC Failures: ${rpcFailures}`);
  console.log(`  Meets <1.5s:  ${p50 < 1500 ? "YES" : "NO"}`);
  console.log("==================================\n");

  const resultsDir = path.resolve(__dirname, "../../docs");
  if (!fs.existsSync(resultsDir)) {
    fs.mkdirSync(resultsDir, { recursive: true });
  }
  const outputPath = path.join(resultsDir, "latency-results.json");
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
  console.log(`Results saved to ${outputPath}`);

  return results;
}

if (require.main === module) {
  measureLatency(30);
}

module.exports = { measureLatency };
