/**
 * Flicc Fraud Checker Module
 * Coordinates Feature Extraction, Deterministic Rule Enforcement, and ML Scoring.
 * Strictly implements Spec A10 and Part E.
 */

const fs = require("fs");
const path = require("path");
const { SIGNAL_NAMES, buildFeatures, extractFeatureVector } = require("./feature-builder");
const { WEIGHTS_BPS, SIGNAL_LABELS, evaluateRuleFlags, computeRuleScore } = require("./rules");
const { ModelEvaluator } = require("./evaluator");

// Reason codes reference from @flicc/shared
const { REASON_CODES } = require("@flicc/shared");

class FraudChecker {
  constructor(options = {}) {
    this.riskThresholdBps = options.riskThresholdBps ?? 8000;
    this.velocityWindowSecs = options.velocityWindowSecs ?? 60;
    this.modelEvaluator = new ModelEvaluator();

    if (options.modelPath) {
      this.loadModelFromFile(options.modelPath);
    } else if (options.modelConfig) {
      this.modelEvaluator.loadModel(options.modelConfig);
    }
  }

  loadModelFromFile(filePath) {
    try {
      const resolved = path.resolve(filePath);
      if (fs.existsSync(resolved)) {
        const raw = fs.readFileSync(resolved, "utf-8");
        const modelData = JSON.parse(raw);
        this.modelEvaluator.loadModel(modelData);
        return true;
      }
    } catch (err) {
      console.warn(`[FraudChecker] Failed to load model from ${filePath}: ${err.message}`);
    }
    return false;
  }

  /**
   * Main scoring function for a tap attempt.
   *
   * @param {Object} params
   * @param {Object} params.card - { balance, dailyLimit, ... }
   * @param {Object} params.merchant - { id, ... }
   * @param {number} params.amount - Base units (6 decimals)
   * @param {Array} params.history - Recent card attempts [{ merchantId, amount, decision, clockTs }]
   * @param {number} params.clockTs - Current unix timestamp
   */
  scoreAttempt({ card, merchant, amount, history = [], clockTs = Math.floor(Date.now() / 1000) }) {
    // 1. Extract 8 normalized features
    const signals = buildFeatures({
      card,
      merchant,
      amount,
      history,
      clockTs
    });

    // 2. Evaluate deterministic attack rule flags
    const ruleFlags = evaluateRuleFlags({
      card,
      merchant,
      amount,
      history,
      clockTs,
      velocityWindowSecs: this.velocityWindowSecs
    });

    // 3. Compute baseline rule-based score
    const { ruleScoreBps, topSignals } = computeRuleScore({
      signals,
      ruleFlags,
      riskThresholdBps: this.riskThresholdBps
    });

    // 4. Compute ML model score (if model loaded)
    const { modelScoreBps, probability, modelActive } = this.modelEvaluator.evaluate(signals);

    // 5. Final Score: A trained model may ONLY RAISE the score relative to rules, never lower it (A10)
    const finalScoreBps = Math.max(ruleScoreBps, modelScoreBps);

    return {
      scoreBps: Math.min(Math.max(finalScoreBps, 0), 10000),
      ruleScoreBps,
      modelScoreBps,
      modelActive,
      probability,
      ruleFlags,
      topSignals,
      signals
    };
  }

  /**
   * Builds English and Nigerian Pidgin reason messages including top signals for codes 4 and 5.
   */
  getReasonMessages(reasonCode, topSignals = []) {
    const base = REASON_CODES[reasonCode] || REASON_CODES[4];
    let en = base.en;
    let pidgin = base.pidgin;

    // Append top risk signals to messages for code 4 and 5
    if ((reasonCode === 4 || reasonCode === 5) && topSignals.length > 0) {
      const signalNamesEn = topSignals
        .map((s) => {
          const info = SIGNAL_LABELS[s.name];
          return info ? info.en : s.name;
        })
        .join(", ");

      const signalNamesPidgin = topSignals
        .map((s) => {
          const info = SIGNAL_LABELS[s.name];
          return info ? info.pidgin : s.name;
        })
        .join(", ");

      en = `${base.en} Reason: ${signalNamesEn}.`;
      pidgin = `${base.pidgin} Reason: ${signalNamesPidgin}.`;
    }

    return { en, pidgin };
  }
}

// Export singleton factory and classes
module.exports = {
  FraudChecker,
  ModelEvaluator,
  SIGNAL_NAMES,
  WEIGHTS_BPS,
  SIGNAL_LABELS,
  buildFeatures,
  extractFeatureVector,
  evaluateRuleFlags,
  computeRuleScore
};
