const CACHE_MS = 15_000;
const MAX_STALE_MS = 5 * 60_000;

let cachedQuote = null;
let pendingRequest = null;

async function getSolUsdQuote() {
  const now = Date.now();
  if (cachedQuote && now - cachedQuote.fetchedAtMs < CACHE_MS) return cachedQuote;
  if (pendingRequest) return pendingRequest;

  pendingRequest = (async () => {
    try {
      const response = await fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
        cache: "no-store"
      });
      if (!response.ok) throw new Error(`SOL price provider returned ${response.status}.`);
      const data = await response.json();
      const amount = data?.data?.amount;
      const match = typeof amount === "string" && amount.match(/^(\d+)(?:\.(\d{1,}))?$/);
      if (data?.data?.currency !== "USD" || !match) {
        throw new Error("SOL price provider returned an invalid USD spot quote.");
      }

      const whole = BigInt(match[1]);
      const fraction = BigInt((match[2] || "").slice(0, 6).padEnd(6, "0"));
      const priceMicros = whole * 1_000_000n + fraction;
      const priceUsd = Number(priceMicros) / 1_000_000;
      if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
        throw new Error("SOL price provider returned a non-positive spot quote.");
      }

      cachedQuote = {
        priceUsd,
        priceMicros: priceMicros.toString(),
        fetchedAt: new Date().toISOString(),
        fetchedAtMs: Date.now(),
        stale: false,
        provider: "Coinbase"
      };
      return cachedQuote;
    } catch (error) {
      if (cachedQuote && Date.now() - cachedQuote.fetchedAtMs <= MAX_STALE_MS) {
        return { ...cachedQuote, stale: true };
      }
      throw new Error(`Current SOL/USD spot price is unavailable: ${error.message}`);
    } finally {
      pendingRequest = null;
    }
  })();

  return pendingRequest;
}

module.exports = { getSolUsdQuote };
