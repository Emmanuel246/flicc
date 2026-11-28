"use client";

import { useEffect, useState } from "react";
import { flicc, errorMessage } from "@/lib/api";
import { formatAmount, formatToken } from "@/lib/format";
import { Button, ErrorNote, ExplorerLink, InfoTip, Panel, PanelTitle } from "@/components/ui";
import { explorerTxUrl } from "@/lib/serial";

const CURRENCIES = ["NGN", "USD", "EUR", "GBP"];

function parseMinorAmount(input) {
  const value = input.trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d{0,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (minor < 1n || minor > 1_000_000_000n) return null;
  return Number(minor);
}

function money(amount, currency) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
}

export function GatewayFunding({ card, mode, onFunded }) {
  const [currency, setCurrency] = useState("NGN");
  const [fiatAmount, setFiatAmount] = useState("5000");
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState(null);
  const [paymentError, setPaymentError] = useState(null);
  const amountMinor = parseMinorAmount(fiatAmount);
  const usdEstimate = amountMinor !== null && quote
    ? amountMinor / 100 * quote.usdPerUnit
    : null;
  const fusdcEstimate = usdEstimate === null ? null : Math.round(usdEstimate * 1_000_000);

  useEffect(() => {
    let active = true;
    setQuote(null);
    setQuoteError(null);
    flicc.gatewayQuote(currency)
      .then((value) => { if (active) setQuote(value); })
      .catch((err) => { if (active) setQuoteError(errorMessage(err)); });
    return () => { active = false; };
  }, [currency]);

  const simulatePayment = async () => {
    if (amountMinor === null || !quote || busy) return;
    setBusy(true);
    setPayment(null);
    setPaymentError(null);
    try {
      const result = await flicc.simulateGateway({
        paymentId: globalThis.crypto.randomUUID(),
        serial: card.serial,
        currency,
        amountMinor
      });
      setPayment(result);
      onFunded();
    } catch (err) {
      setPaymentError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel tone="mist">
      <PanelTitle><span className="inline-flex items-center gap-1">Fund with Fiat <InfoTip label="About fiat funding">{mode === "real"
        ? "Demo checkout only: no fiat is charged. A successful simulation mints test fUSDC and credits this card."
        : "Demo checkout only: no fiat is charged. A successful simulation updates the mock card balance; no on-chain token is minted."}</InfoTip></span></PanelTitle>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <label className="space-y-1 text-xs font-medium text-muted">
          Payment amount
          <input
            value={fiatAmount}
            onChange={(event) => setFiatAmount(event.target.value)}
            inputMode="decimal"
            aria-label="Simulated payment amount"
            className="tabular h-11 w-full rounded-xl border border-line bg-raised px-3 text-sm text-ink outline-none focus:border-brand"
          />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted">
          Currency
          <select
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="h-11 w-full rounded-xl border border-line bg-raised px-3 text-sm text-ink outline-none focus:border-brand"
          >
            {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-3 space-y-1 text-xs text-muted">
        {quoteError ? <ErrorNote message={quoteError}/> : !quote ? <p>Loading latest exchange rate…</p> : (
          <>
            <p>
              1 USD ≈ {quote.currencyPerUsd.toLocaleString("en-NG", { maximumFractionDigits: 4 })} {currency}
              {quote.stale ? " · cached rate" : ""}
            </p>
            {usdEstimate !== null && fusdcEstimate !== null && (
              <p>Estimated credit: {money(usdEstimate, "USD")} ≈ {formatToken(fusdcEstimate)}</p>
            )}
            <p className="flex items-center gap-1">Rate updated {new Date(quote.updatedAt).toLocaleDateString()} <InfoTip label="About this exchange rate">This provider updates its reference rate daily. It is not a real-time market quote.</InfoTip></p>
            <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer" className="inline-block underline underline-offset-2">
              Rates by ExchangeRate-API
            </a>
          </>
        )}
      </div>

      <Button
        className="mt-4 w-full"
        loading={busy}
        disabled={amountMinor === null || !quote || Boolean(quoteError)}
        onClick={simulatePayment}
      >
        Pay {amountMinor !== null ? money(amountMinor / 100, currency) : "payment"}
      </Button>

      {amountMinor === null && <p className="mt-2 text-xs text-warn">Enter an amount up to 10,000,000 {currency}.</p>}
      {paymentError && <div className="mt-3"><ErrorNote message={paymentError}/></div>}
      {payment && (
        <div className="mt-3 rounded-xl bg-approve-bg p-3 text-sm text-approve" role="status">
          <p>
            {payment.pendingSweep
              ? `${formatToken(payment.fusdcAmount)} minted; card credit is pending confirmation.`
              : `${money(payment.usdAmount, "USD")} = ${formatToken(payment.fusdcAmount)} credited.`}
          </p>
          {payment.fxStale && <p className="mt-1 text-xs">Used a cached exchange-rate quote.</p>}
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
            {payment.mintSignature && <ExplorerLink url={explorerTxUrl(payment.mintSignature)} label="Mint transaction"/>}
            {payment.depositSignature && <ExplorerLink url={explorerTxUrl(payment.depositSignature)} label="Card credit transaction"/>}
          </div>
        </div>
      )}
    </Panel>
  );
}
