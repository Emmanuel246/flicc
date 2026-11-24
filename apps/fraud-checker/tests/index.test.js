const { runParityTests } = require("./parity.test");
const { runRuleTests } = require("./rules.test");
const { runEvaluatorTests } = require("./evaluator.test");

function runAllTests() {
  console.log("==================================================");
  console.log("  FLICC FRAUD CHECKER COMPREHENSIVE TEST SUITE    ");
  console.log("==================================================\n");

  try {
    runParityTests();
    console.log();
    runRuleTests();
    console.log();
    runEvaluatorTests();
    console.log("\n==================================================");
    console.log("  ALL FRAUD CHECKER TESTS PASSED WITH 100% SUCCESS ");
    console.log("==================================================");
  } catch (err) {
    console.error("\n❌ FRAUD CHECKER TEST FAILED:", err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  runAllTests();
}

module.exports = { runAllTests };
