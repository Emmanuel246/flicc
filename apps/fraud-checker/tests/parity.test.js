const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { buildFeatures } = require("../src/feature-builder");

function runParityTests() {
  console.log("Running Feature Parity Tests against feature-vectors.json...");

  const fixturePath = path.resolve(__dirname, "../../../packages/shared/fixtures/feature-vectors.json");
  const fixtures = JSON.parse(fs.readFileSync(fixturePath, "utf-8"));

  for (const caseData of fixtures) {
    const { name, input, expectedSignals } = caseData;
    const signals = buildFeatures(input);
    const expectedMap = new Map(expectedSignals.map((s) => [s.name, s.value]));

    for (const s of signals) {
      const expected = expectedMap.get(s.name);
      assert.notStrictEqual(expected, undefined, `Missing expected signal ${s.name} in fixture`);
      const diff = Math.abs(s.value - expected);
      assert.ok(
        diff <= 1e-4,
        `Parity mismatch in ${name} for ${s.name}: got ${s.value}, expected ${expected} (diff=${diff})`
      );
    }
    console.log(`  ✓ Parity confirmed for scenario: ${name}`);
  }
}

if (require.main === module) {
  runParityTests();
}

module.exports = { runParityTests };
