const path = require("path");
const fs = require("fs");
const config = require("../config");
const { FraudChecker, WEIGHTS_BPS, SIGNAL_LABELS } = require("../../../fraud-checker/src");

// Determine model path: use env RISK_MODEL_PATH if provided, else default to exported model
let defaultModelPath = config.RISK_MODEL_PATH;
if (!defaultModelPath) {
  const candidatePath = path.resolve(__dirname, "../../../fraud-checker/models/risk-model.json");
  if (fs.existsSync(candidatePath)) {
    defaultModelPath = candidatePath;
  }
}

const fraudChecker = new FraudChecker({
  riskThresholdBps: config.RISK_THRESHOLD_BPS,
  velocityWindowSecs: config.VELOCITY_WINDOW_SECS,
  modelPath: defaultModelPath
});

function scoreAttempt({ card, merchant, amount, history = [], signals, clockTs = Math.floor(Date.now() / 1000) }) {
  return fraudChecker.scoreAttempt({
    card,
    merchant,
    amount,
    history,
    clockTs
  });
}

function getReasonMessages(reasonCode, topSignals = []) {
  return fraudChecker.getReasonMessages(reasonCode, topSignals);
}

module.exports = {
  fraudChecker,
  scoreAttempt,
  getReasonMessages,
  WEIGHTS_BPS,
  SIGNAL_LABELS
};
