const config = require("../config");

class MockChainClient {
  constructor() {
    this.cards = new Map();
    this.merchants = new Map();
    this.configState = {
      riskThresholdBps: config.RISK_THRESHOLD_BPS,
      velocityWindowSecs: config.VELOCITY_WINDOW_SECS,
      mint: config.MINT_ADDRESS,
      issuer: "MockIssuer1111111111111111111111111111111111"
    };
    this.txCounter = 1;
    this.initDefaultMerchants();
  }

  initDefaultMerchants() {
    if (this.merchants.size === 0) {
      this.merchants.set("coffee-shop", {
        id: "coffee-shop",
        tokenAccount: "CoffeeTokenAccount111111111111111111111111",
        active: true,
        settledTotal: 0
      });
      this.merchants.set("kiosk-lagos", {
        id: "kiosk-lagos",
        tokenAccount: "KioskTokenAccount1111111111111111111111111",
        active: true,
        settledTotal: 0
      });
    }
  }

  async getConfig() {
    return { ...this.configState };
  }

  async registerMerchant({ id, tokenAccount, active = true }) {
    if (this.merchants.has(id)) {
      throw new Error(`Merchant ${id} already registered`);
    }
    const merchant = {
      id,
      tokenAccount: tokenAccount || `TokenAcc_${id}`,
      active,
      settledTotal: 0
    };
    this.merchants.set(id, merchant);
    return merchant;
  }

  async setMerchantActive(id, active) {
    const merchant = this.merchants.get(id);
    if (!merchant) {
      throw new Error(`Merchant ${id} not found`);
    }
    merchant.active = Boolean(active);
    return merchant;
  }

  async getMerchant(id) {
    return this.merchants.get(id) || null;
  }

  async listMerchants() {
    return Array.from(this.merchants.values());
  }

  async registerCard({ serial, owner = "DemoOwner", dailyLimit = 100000000 }) {
    if (this.cards.has(serial)) {
      // Match the real client: registration is an ensure operation so a retry
      // after a lost response does not make the card impossible to manage.
      return { ...this.cards.get(serial) };
    }
    const card = {
      serial,
      owner,
      status: 0, // 0 active, 1 locked
      balance: 0,
      dailyLimit,
      spentToday: 0,
      dayIndex: Math.floor(Date.now() / 1000 / 86400),
      lastMerchant: "11111111111111111111111111111111",
      lastTs: 0,
      lastOrderId: 0
    };
    this.cards.set(serial, card);
    return card;
  }

  async deposit({ serial, amount }) {
    const card = this.cards.get(serial);
    if (!card) {
      throw new Error(`Card ${serial} not found`);
    }
    if (amount <= 0) {
      throw new Error("Deposit amount must be > 0");
    }
    card.balance += amount;
    const signature = `mock_dep_tx_${Date.now()}_${this.txCounter++}`;
    return {
      signature,
      confirmed: true,
      newBalance: card.balance
    };
  }

  async setCardStatus({ serial, status }) {
    const card = this.cards.get(serial);
    if (!card) {
      throw new Error(`Card ${serial} not found`);
    }
    card.status = status ? 1 : 0;
    const signature = `mock_status_tx_${Date.now()}_${this.txCounter++}`;
    return {
      signature,
      confirmed: true,
      status: card.status
    };
  }

  async getCard(serial) {
    return this.cards.get(serial) || null;
  }

  async listCards() {
    return Array.from(this.cards.values());
  }

  /**
   * Evaluates payment according to on-chain Spec A6.
   */
  async pay({ serial, merchantId, orderId, amount, riskScoreBps, clockTs = Math.floor(Date.now() / 1000) }) {
    const card = this.cards.get(serial);
    if (!card) {
      throw new Error(`Card ${serial} not found`);
    }
    const merchant = this.merchants.get(merchantId);
    if (!merchant) {
      throw new Error(`Merchant ${merchantId} not found`);
    }

    // Check 1: Signer / PDA validity assumed valid in mock
    // Check 2: order_id > card.last_order_id, else code 7 (no state written, no rollover)
    if (orderId <= card.lastOrderId) {
      return {
        decision: 0,
        reasonCode: 7,
        signature: null,
        confirmMs: 5,
        newCard: { ...card },
        newMerchant: { ...merchant }
      };
    }

    // Day rollover: right after order-ID check
    const currentDay = Math.floor(clockTs / 86400);
    if (currentDay !== card.dayIndex) {
      card.dayIndex = currentDay;
      card.spentToday = 0;
    }

    // Check 3: Card active, else code 1
    if (card.status !== 0) {
      card.lastOrderId = orderId;
      return {
        decision: 0,
        reasonCode: 1,
        signature: null,
        confirmMs: 5,
        newCard: { ...card },
        newMerchant: { ...merchant }
      };
    }

    // Check 4: Merchant active, else code 6
    if (!merchant.active) {
      card.lastOrderId = orderId;
      return {
        decision: 0,
        reasonCode: 6,
        signature: null,
        confirmMs: 5,
        newCard: { ...card },
        newMerchant: { ...merchant }
      };
    }

    // Check 5: balance >= amount, else code 2
    if (card.balance < amount) {
      card.lastOrderId = orderId;
      return {
        decision: 0,
        reasonCode: 2,
        signature: null,
        confirmMs: 5,
        newCard: { ...card },
        newMerchant: { ...merchant }
      };
    }

    // Check 6: Daily limit
    const newSpent = card.spentToday + amount;
    if (newSpent > card.dailyLimit) {
      card.lastOrderId = orderId;
      return {
        decision: 0,
        reasonCode: 3,
        signature: null,
        confirmMs: 5,
        newCard: { ...card },
        newMerchant: { ...merchant }
      };
    }

    // Check 7: Velocity (last_merchant set, different from this merchant, and clockTs - lastTs < window)
    const isLastMerchantSet = card.lastMerchant && card.lastMerchant !== "11111111111111111111111111111111";
    if (
      isLastMerchantSet &&
      card.lastMerchant !== merchant.id &&
      clockTs - card.lastTs < this.configState.velocityWindowSecs
    ) {
      card.lastOrderId = orderId;
      return {
        decision: 0,
        reasonCode: 5,
        signature: null,
        confirmMs: 5,
        newCard: { ...card },
        newMerchant: { ...merchant }
      };
    }

    // Check 8: risk_score_bps < config.risk_threshold_bps, else code 4
    if (riskScoreBps >= this.configState.riskThresholdBps) {
      card.lastOrderId = orderId;
      return {
        decision: 0,
        reasonCode: 4,
        signature: null,
        confirmMs: 5,
        newCard: { ...card },
        newMerchant: { ...merchant }
      };
    }

    // Check 9: Approve
    card.balance -= amount;
    card.spentToday = newSpent;
    card.lastMerchant = merchant.id;
    card.lastTs = clockTs;
    card.lastOrderId = orderId;
    merchant.settledTotal += amount;

    return {
      decision: 1,
      reasonCode: 0,
      signature: null, // Explorer URL is null in mock mode
      confirmMs: 12,
      newCard: { ...card },
      newMerchant: { ...merchant }
    };
  }

  reset(demoCards = []) {
    this.cards.clear();
    this.merchants.clear();
    this.initDefaultMerchants();
    if (Array.isArray(demoCards)) {
      for (const card of demoCards) {
        this.cards.set(card.serial, {
          serial: card.serial,
          owner: card.owner,
          status: 0,
          balance: card.balance,
          dailyLimit: card.dailyLimit,
          spentToday: 0,
          dayIndex: Math.floor(Date.now() / 1000 / 86400),
          lastMerchant: "11111111111111111111111111111111",
          lastTs: 0,
          lastOrderId: 0,
          fundingMode: card.fundingMode || "generated"
        });
      }
    }
  }
}

module.exports = new MockChainClient();
