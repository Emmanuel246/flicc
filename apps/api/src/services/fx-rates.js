const CACHE_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const SUPPORTED_CURRENCIES = new Set(["USD", "NGN", "EUR", "GBP"]);

let cachedRates = null;
let pendingRequest = null;
let retryAfter = 0;

async function getUsdRates() {
  const now = Date.now();
  if (cachedRates && now < cachedRates.expiresAt) return cachedRates;
  if (pendingRequest) return pendingRequest;

  if (now < retryAfter) {
    if (cachedRates) return { ...cachedRates, stale: true };
    throw new Error("Live exchange rates are temporarily unavailable.");
  }

  pendingRequest = (async () => {
    try {
      const response = await fetch("https://open.er-api.com/v6/latest/USD", {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store"
      });
      if (!response.ok) throw new Error(`Exchange rate provider returned ${response.status}.`);
      const data = await response.json();
      if (data.result !== "success" || data.base_code !== "USD" || !data.rates) {
        throw new Error("Exchange rate provider returned invalid data.");
      }

      cachedRates = {
        rates: data.rates,
        updatedAt: data.time_last_update_utc,
        fetchedAt: new Date().toISOString(),
        expiresAt: Date.now() + CACHE_MS,
        stale: false
      };
      retryAfter = 0;
      return cachedRates;
    } catch (error) {
      retryAfter = Date.now() + RETRY_MS;
      if (cachedRates) return { ...cachedRates, stale: true };
      throw new Error(`Live exchange rates are unavailable: ${error.message}`);
    } finally {
      pendingRequest = null;
    }
  })();

  return pendingRequest;
}

async function getQuote(currency) {
  if (!SUPPORTED_CURRENCIES.has(currency)) {
    const error = new Error(`Unsupported currency: ${currency}`);
    error.status = 400;
    error.code = "UNSUPPORTED_CURRENCY";
    throw error;
  }

  const snapshot = await getUsdRates();
  const currencyPerUsd = currency === "USD" ? 1 : Number(snapshot.rates[currency]);
  if (!Number.isFinite(currencyPerUsd) || currencyPerUsd <= 0) {
    throw new Error(`No ${currency} exchange rate is available.`);
  }

  return {
    currency,
    currencyPerUsd,
    usdPerUnit: 1 / currencyPerUsd,
    updatedAt: snapshot.updatedAt,
    fetchedAt: snapshot.fetchedAt,
    stale: Boolean(snapshot.stale),
    provider: "ExchangeRate-API"
  };
}

module.exports = { getQuote, SUPPORTED_CURRENCIES };
