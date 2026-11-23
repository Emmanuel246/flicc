const http = require("http");

const API_BASE = process.env.API_URL || "http://localhost:4000/api";
const ADMIN_TOKEN = process.env.DEMO_ADMIN_TOKEN || "demo_admin_secret_token_12345";

async function runAttack(type) {
  console.log(`\n--- Running Attack Scenario: ${type} ---`);
  try {
    const res = await fetch(`${API_BASE}/sim/attack`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-demo-admin": ADMIN_TOKEN
      },
      body: JSON.stringify({ type })
    });

    const data = await res.json();
    console.log(`Attack Type: ${data.type}`);
    console.log(`Card Serial: ${data.serial}`);
    console.log(`Starting Balance: ${data.startingBalance}`);
    console.log(`Total Approved:   ${data.totalApprovedAmount}`);
    console.log(`Designated Code:  ${data.designatedCode} (Appeared: ${data.designatedCodeAppeared})`);
    console.log(`30% Spend Cap:    ${data.spendCapHolds ? "HELD" : "BREACHED"}`);
    console.log(`Overall Status:   ${data.passed ? "PASSED (Protected)" : "FAILED"}`);
    return data.passed;
  } catch (err) {
    console.error(`Attack simulation failed for ${type}:`, err.message);
    return false;
  }
}

async function main() {
  const attacks = ["card_testing", "clone", "drain", "burst"];
  let allPassed = true;

  for (const attack of attacks) {
    const passed = await runAttack(attack);
    if (!passed) allPassed = false;
  }

  console.log("\n=================================");
  console.log(allPassed ? "ALL ATTACK SCENARIOS PASSED!" : "SOME ATTACK SCENARIOS FAILED.");
  console.log("=================================");
  process.exit(allPassed ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = { runAttack };
