const REASON_CODES = {
  0: {
    code: 0,
    key: "approved",
    en: "Payment approved.",
    pidgin: "Payment don go through.",
    reviewed: false
  },
  1: {
    code: 1,
    key: "card_locked",
    en: "This card is locked. Unlock it in the app.",
    pidgin: "Dis card dey locked. Unlock am for di app.",
    reviewed: false
  },
  2: {
    code: 2,
    key: "insufficient_balance",
    en: "Not enough balance on this card.",
    pidgin: "Money for di card no reach. Load am first.",
    reviewed: false
  },
  3: {
    code: 3,
    key: "daily_limit_exceeded",
    en: "Daily spending limit reached.",
    pidgin: "You don reach di limit wey you fit spend today.",
    reviewed: false
  },
  4: {
    code: 4,
    key: "risk_threshold",
    en: "Blocked: payment looks risky.",
    pidgin: "We block dis payment, e look like say something no correct.",
    reviewed: false
  },
  5: {
    code: 5,
    key: "velocity_two_merchants",
    en: "Blocked: card used at two merchants within 60 seconds.",
    pidgin: "We block am: dis card just pay for another shop small time ago.",
    reviewed: false
  },
  6: {
    code: 6,
    key: "merchant_inactive",
    en: "This merchant is not active.",
    pidgin: "Dis shop no dey active now. Try another one.",
    reviewed: false
  },
  7: {
    code: 7,
    key: "replayed_order",
    en: "Order already used or out of date. Start a new order.",
    pidgin: "Dis order don already use or e don old. Start new order.",
    reviewed: false
  }
};

module.exports = {
  REASON_CODES
};
