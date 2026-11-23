class NonceGenerator {
  constructor() {
    this.lastNonce = 0;
  }

  nextNonce() {
    const nowMs = Date.now();
    const candidate = Math.max(this.lastNonce + 1, nowMs * 1000);
    // Ensure always below 2^53 (Number.MAX_SAFE_INTEGER is 2^53 - 1)
    const nonce = candidate % Number.MAX_SAFE_INTEGER;
    this.lastNonce = nonce;
    return nonce;
  }
}

module.exports = new NonceGenerator();
