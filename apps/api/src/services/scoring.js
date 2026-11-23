const config = require("../config");
const { REASON_CODES } = require("@flicc/shared");

const WEIGHTS_BPS = {
  amount_vs_usual: 1800,
  amount_share_balance: 1800,
  amount_share_limit: 1200,
  tx_count_5m: 1500,
  tx_count_1h: 800,
  distinct_merchants_10m: 1200,
  secs_since_last: 700,
  first_time_merchant_category: 1000
};

const SIGNAL_LABELS = {
  amount_vs_usual: {
    en: "unusual purchase amount",
    pidgin: "amount big pass wetin you dey spend before"
  },
  amount_share_balance: {
    en: "depleting most of card balance",
    pidgin: "e wan chop almost all money for card"
  },
  amount_share_limit: {
    en: "near daily spending limit",
    pidgin: "e dey close to your daily limit"
  },
  tx_count_5m: {
    en: "too many taps in 5 minutes",
    pidgin: "too many tap within 5 minutes"
  },
  tx_count_1h: {
    en: "high frequency taps in 1 hour",
    pidgin: "you don tap plenty times inside 1 hour"
  },
  distinct_merchants_10m: {
    en: "card used across multiple shops quickly",
    pidgin: "card dey jump from shop to shop quick quick"
  },
  secs_since_last: {
    en: "rapid consecutive tap",
    pidgin: "tap fast fast without rest"
  },
  first_time_merchant_category: {
    en: "first time visiting this merchant",
    pidgin: "na first time wey you dey pay this shop"
  }
};

function scoreAttempt({ card, merchant, amount, history = [], signals, clockTs = Math.floor(Date.now() / 1000) }) {
  const threshold = config.RISK_THRESHOLD_BPS;
  const ruleFlags = [];

  // Check 1: card_testing: >= 4 small taps within 60s on one merchant
  const oneMinAgo = clockTs - 60;
  const recentOneMerchantTaps = history.filter(
    (h) => h.clockTs >= oneMinAgo && h.merchantId === merchant.id
  );
  if (recentOneMerchantTaps.length >= 3) {
    ruleFlags.push("card_testing");
  }

  // Check 2: clone: tap at merchant B within 60s of approval at merchant A
  const lastApproval = [...history].reverse().find((h) => h.decision === 1);
  if (
    lastApproval &&
    lastApproval.merchantId !== merchant.id &&
    clockTs - lastApproval.clockTs < 60
  ) {
    ruleFlags.push("clone");
  }

  // Check 3: drain: repeated large taps toward full balance
  if (card && card.balance > 0 && amount >= card.balance * 0.8) {
    const recentLargeTaps = history.filter(
      (h) => h.clockTs >= clockTs - 180 && h.amount >= card.balance * 0.5
    );
    if (recentLargeTaps.length >= 1) {
      ruleFlags.push("drain");
    }
  }

  // Check 4: burst: taps A to B to A across two merchants inside velocity window
  if (
    history.length >= 2 &&
    lastApproval &&
    lastApproval.merchantId !== merchant.id &&
    clockTs - lastApproval.clockTs < config.VELOCITY_WINDOW_SECS
  ) {
    ruleFlags.push("burst");
  }

  // Calculate weighted score
  let totalScoreBps = 0;
  const topSignals = [];

  for (const sig of signals) {
    const weight = WEIGHTS_BPS[sig.name] || 0;
    const contributionBps = Math.round(sig.value * weight);
    totalScoreBps += contributionBps;

    const label = SIGNAL_LABELS[sig.name] || { en: sig.name, pidgin: sig.name };
    topSignals.push({
      name: sig.name,
      contributionBps,
      detail: `${label.en} (${Math.round(sig.value * 100)}%)`
    });
  }

  // If any rule flag fired, lift to floor threshold + 200
  if (ruleFlags.length > 0) {
    const floor = threshold + 200;
    if (totalScoreBps < floor) {
      totalScoreBps = floor;
    }
  }

  // Sort top signals by highest contribution
  topSignals.sort((a, b) => b.contributionBps - a.contributionBps);
  const highestSignals = topSignals.slice(0, 3);

  return {
    scoreBps: Math.min(Math.max(totalScoreBps, 0), 10000),
    topSignals: highestSignals,
    ruleFlags
  };
}

function getReasonMessages(reasonCode, topSignals = []) {
  const base = REASON_CODES[reasonCode] || REASON_CODES[4];
  let en = base.en;
  let pidgin = base.pidgin;

  // Append top risk signals to messages for code 4 and 5
  if ((reasonCode === 4 || reasonCode === 5) && topSignals.length > 0) {
    const signalNamesEn = topSignals.map((s) => {
      const info = SIGNAL_LABELS[s.name];
      return info ? info.en : s.name;
    }).join(", ");

    const signalNamesPidgin = topSignals.map((s) => {
      const info = SIGNAL_LABELS[s.name];
      return info ? info.pidgin : s.name;
    }).join(", ");

    en = `${base.en} Reason: ${signalNamesEn}.`;
    pidgin = `${base.pidgin} Reason: ${signalNamesPidgin}.`;
  }

  return { en, pidgin };
}

module.exports = {
  scoreAttempt,
  getReasonMessages,
  WEIGHTS_BPS
};
