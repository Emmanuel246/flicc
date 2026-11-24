/**
 * Feature Builder for Flicc Risk Engine (Spec A10 & Part E).
 * Extracts eight standardized risk features in fixed order.
 */

const SIGNAL_NAMES = [
  "amount_vs_usual",
  "amount_share_balance",
  "amount_share_limit",
  "tx_count_5m",
  "tx_count_1h",
  "distinct_merchants_10m",
  "secs_since_last",
  "first_time_merchant_category"
];

function buildFeatures({ card, merchant, amount, history = [], clockTs = Math.floor(Date.now() / 1000) }) {
  // 1. amount_vs_usual: ratio of current amount to average past approved amount
  const approvedAttempts = history.filter((h) => h.decision === 1);
  let amountVsUsual = 0.5;
  if (approvedAttempts.length > 0) {
    const avgPast = approvedAttempts.reduce((sum, h) => sum + h.amount, 0) / approvedAttempts.length;
    if (avgPast > 0) {
      const ratio = amount / avgPast;
      amountVsUsual = Math.min(Math.max((ratio - 1) / 3, 0), 1);
    }
  } else {
    // First transaction on card
    amountVsUsual = 0.2;
  }

  // 2. amount_share_balance: ratio of amount to current card balance
  let amountShareBalance = 0;
  if (card && card.balance > 0) {
    amountShareBalance = Math.min(amount / card.balance, 1);
  } else {
    amountShareBalance = 1;
  }

  // 3. amount_share_limit: ratio of amount to daily spending limit
  let amountShareLimit = 0;
  if (card && card.dailyLimit > 0) {
    amountShareLimit = Math.min(amount / card.dailyLimit, 1);
  }

  // 4. tx_count_5m: transaction count in past 300s
  const fiveMinsAgo = clockTs - 300;
  const count5m = history.filter((h) => h.clockTs >= fiveMinsAgo).length;
  const txCount5m = Math.min(count5m / 5, 1);

  // 5. tx_count_1h: transaction count in past 3600s
  const oneHourAgo = clockTs - 3600;
  const count1h = history.filter((h) => h.clockTs >= oneHourAgo).length;
  const txCount1h = Math.min(count1h / 15, 1);

  // 6. distinct_merchants_10m: distinct merchants visited in past 600s
  const tenMinsAgo = clockTs - 600;
  const recentMerchants = new Set(
    history.filter((h) => h.clockTs >= tenMinsAgo).map((h) => h.merchantId)
  );
  recentMerchants.add(merchant.id);
  const distinctMerchants10m = Math.min(Math.max(recentMerchants.size - 1, 0) / 3, 1);

  // 7. secs_since_last: seconds elapsed since last attempt
  let secsSinceLast = 1.0;
  if (history.length > 0) {
    const lastClock = history[history.length - 1].clockTs;
    const diff = Math.max(clockTs - lastClock, 0);
    secsSinceLast = Math.max(1 - diff / 60, 0);
  }

  // 8. first_time_merchant_category: 0 if previously visited, 0.8 if first time
  const previouslyTapped = history.some((h) => h.merchantId === merchant.id);
  const firstTimeMerchantCategory = previouslyTapped ? 0.0 : 0.8;

  const signals = [
    { name: "amount_vs_usual", value: Number(amountVsUsual.toFixed(4)) },
    { name: "amount_share_balance", value: Number(amountShareBalance.toFixed(4)) },
    { name: "amount_share_limit", value: Number(amountShareLimit.toFixed(4)) },
    { name: "tx_count_5m", value: Number(txCount5m.toFixed(4)) },
    { name: "tx_count_1h", value: Number(txCount1h.toFixed(4)) },
    { name: "distinct_merchants_10m", value: Number(distinctMerchants10m.toFixed(4)) },
    { name: "secs_since_last", value: Number(secsSinceLast.toFixed(4)) },
    { name: "first_time_merchant_category", value: Number(firstTimeMerchantCategory.toFixed(4)) }
  ];

  return signals;
}

function extractFeatureVector(signals) {
  const signalMap = new Map(signals.map((s) => [s.name, s.value]));
  return SIGNAL_NAMES.map((name) => signalMap.get(name) ?? 0.0);
}

module.exports = {
  SIGNAL_NAMES,
  buildFeatures,
  extractFeatureVector
};
