/**
 * ML Model Evaluator for Flicc Risk Engine (Spec A10 & Part E).
 *
 * Evaluates exported scikit-learn / logistic regression parameters in pure JavaScript.
 * Runs in sub-millisecond execution time with zero native dependencies.
 */

const { SIGNAL_NAMES, extractFeatureVector } = require("./feature-builder");

class ModelEvaluator {
  constructor(modelConfig = null) {
    this.model = modelConfig;
  }

  loadModel(modelConfig) {
    this.model = modelConfig;
  }

  isLoaded() {
    return Boolean(
      this.model &&
        Array.isArray(this.model.coefficients) &&
        typeof this.model.intercept === "number"
    );
  }

  /**
   * Predicts risk probability (0.0 .. 1.0) and basis points score (0 .. 10,000)
   * using standard logistic regression with feature scaling.
   */
  evaluate(signals) {
    if (!this.isLoaded()) {
      return { modelScoreBps: 0, probability: 0, modelActive: false };
    }

    const {
      featureOrder = SIGNAL_NAMES,
      mean = [],
      scale = [],
      coefficients = [],
      intercept = 0,
      scoreMapping = { minBps: 0, maxBps: 10000 }
    } = this.model;

    // Build feature vector matching featureOrder
    const signalMap = new Map(signals.map((s) => [s.name, s.value]));
    const rawVector = featureOrder.map((name) => signalMap.get(name) ?? 0.0);

    // Standardize features: (x - mean) / scale
    let logit = intercept;
    for (let i = 0; i < rawVector.length; i++) {
      const val = rawVector[i];
      const m = mean[i] ?? 0.0;
      const s = (scale[i] && scale[i] !== 0) ? scale[i] : 1.0;
      const standardized = (val - m) / s;
      const coef = coefficients[i] ?? 0.0;
      logit += standardized * coef;
    }

    // Sigmoid activation: 1 / (1 + exp(-logit))
    const probability = 1 / (1 + Math.exp(-logit));

    // Map probability to bps (0..10,000)
    const range = (scoreMapping.maxBps ?? 10000) - (scoreMapping.minBps ?? 0);
    const scoreBps = Math.round((scoreMapping.minBps ?? 0) + probability * range);
    const clampedScoreBps = Math.min(Math.max(scoreBps, 0), 10000);

    return {
      modelScoreBps: clampedScoreBps,
      probability: Number(probability.toFixed(6)),
      modelActive: true
    };
  }
}

module.exports = {
  ModelEvaluator
};
