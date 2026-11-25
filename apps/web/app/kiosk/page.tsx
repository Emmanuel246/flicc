"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, errorMessage, flicc } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { useFeed } from "@/lib/feed";
import { formatAmount, formatMs, formatSerial, formatToken, parseAmount, shortId } from "@/lib/format";
import { nfcSupport, useNfcScan } from "@/lib/nfc";
import type { Merchant, Order } from "@/lib/schemas";
import { DEMO_CARDS, type TapResponse } from "@/lib/shared";
import { menuFor, tipAmount, TIP_OPTIONS, type MenuItem } from "@/lib/menu";
import { UI_STRINGS } from "@/lib/ui-strings";
import QRCode from "qrcode";
import { ReasonLine, RuleFlags, ScoreMeter, SignalBars } from "@/components/attempt-detail";
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  ExplorerLink,
  MockBadge,
  Panel,
  SimulatedBadge,
  Skeleton,
  Spinner,
  cx,
} from "@/components/ui";

type Item = { name: string; qty: number; price: number };
type Step =
  | { kind: "merchant" }
  | { kind: "order" }
  | { kind: "summary" }
  | { kind: "pay"; order: Order }
  | { kind: "processing"; order: Order; serial: string; tapSource: "nfc" | "simulated" }
  | { kind: "result"; order: Order; serial: string; result: TapResponse };

const MERCHANT_KEY = "flicc.kiosk.merchant";

export default function KioskPage() {
  const [merchants, setMerchants] = useState<Merchant[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [merchantId, setMerchantId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: "merchant" });
  const [items, setItems] = useState<Item[]>([]);
  const [amountInput, setAmountInput] = useState("");
  const [orderMode, setOrderMode] = useState<"amount" | "items">("items");
  const [tipPct, setTipPct] = useState<number>(0);

  const loadMerchants = useCallback(() => {
    setLoadError(null);
    flicc
      .listMerchants()
      .then((list) => {
        setMerchants(list);
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(MERCHANT_KEY);
        } catch {}
        if (saved && list.some((m) => m.id === saved)) {
          setMerchantId(saved);
          setStep((s) => (s.kind === "merchant" ? { kind: "order" } : s));
        }
      })
      .catch((e) => setLoadError(errorMessage(e)));
  }, []);
  useEffect(loadMerchants, [loadMerchants]);

  const merchant = merchants?.find((m) => m.id === merchantId) ?? null;
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const tip = orderMode === "items" ? tipAmount(subtotal, tipPct) : 0;
  const amount = orderMode === "items" ? (subtotal > 0 ? subtotal + tip : null) : parseAmount(amountInput);
  const orderLines: Item[] =
    orderMode === "items" ? (tip > 0 ? [...items, { name: `Tip ${tipPct}%`, qty: 1, price: tip }] : items) : [];

  const chooseMerchant = (id: string) => {
    setMerchantId(id);
    try {
      localStorage.setItem(MERCHANT_KEY, id);
    } catch {}
    setStep({ kind: "order" });
  };

  const newOrder = () => {
    setItems([]);
    setAmountInput("");
    setTipPct(0);
    setStep({ kind: "order" });
  };

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em]">Kiosk</h1>
          <p className="text-sm text-muted">{merchant ? `Charging as ${merchant.id}` : "Choose the merchant for this terminal."}</p>
        </div>
        {merchant && step.kind !== "merchant" && step.kind !== "processing" && (
          <Button variant="ghost" size="sm" onClick={() => setStep({ kind: "merchant" })}>
            Change merchant
          </Button>
        )}
      </div>

      <Stepper step={step.kind} />

      {step.kind === "merchant" && (
        <Panel tone="mist">
          {loadError ? (
            <ErrorNote message={loadError} onRetry={loadMerchants} />
          ) : !merchants ? (
            <div className="space-y-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : merchants.length === 0 ? (
            <Empty>No merchants are registered yet.</Empty>
          ) : (
            <ul className="space-y-2">
              {merchants.map((m) => (
                <li key={m.id}>
                  <button
                    onClick={() => chooseMerchant(m.id)}
                    className={cx(
                      "flex w-full items-center justify-between rounded-xl border bg-raised px-4 py-3 text-left transition-colors hover:border-brand/60",
                      m.id === merchantId ? "border-brand" : "border-line",
                    )}
                  >
                    <span className="font-medium">{m.id}</span>
                    {m.active ? <Badge tone="approve">Active</Badge> : <Badge tone="decline">Inactive</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {step.kind === "order" && (
        <Panel tone="paper">
          <div role="tablist" aria-label="Order input" className="chip mb-4 grid grid-cols-2 rounded-full p-1 text-sm">
            {(["items", "amount"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={orderMode === m}
                onClick={() => setOrderMode(m)}
                className={cx("rounded-full py-2 font-semibold", orderMode === m ? "bg-ink text-bg" : "text-muted hover:text-ink")}
              >
                {m === "amount" ? "Custom amount" : "Menu"}
              </button>
            ))}
          </div>
          {orderMode === "amount" ? (
            <AmountPad value={amountInput} onChange={setAmountInput} />
          ) : (
            <MenuOrder merchantId={merchantId} items={items} onChange={setItems} tipPct={tipPct} onTip={setTipPct} />
          )}
          <Button
            size="lg"
            className="mt-5 w-full"
            disabled={amount === null}
            onClick={() => setStep({ kind: "summary" })}
          >
            {amount === null
              ? orderMode === "items"
                ? "Add items to the cart"
                : "Enter an amount"
              : `Pay ${formatToken(amount)}`}
          </Button>
        </Panel>
      )}

      {step.kind === "summary" && merchant && amount !== null && (
        <Summary
          merchant={merchant}
          amount={amount}
          items={orderLines}
          onBack={() => setStep({ kind: "order" })}
          onCreated={(order) => setStep({ kind: "pay", order })}
        />
      )}

      {step.kind === "pay" && (
        <PayScreen
          order={step.order}
          onCancel={newOrder}
          onTap={(serial, tapSource) => setStep({ kind: "processing", order: step.order, serial, tapSource })}
        />
      )}

      {step.kind === "processing" && (
        <Processing
          order={step.order}
          serial={step.serial}
          tapSource={step.tapSource}
          onDone={(result) => setStep({ kind: "result", order: step.order, serial: step.serial, result })}
          onFail={() => setStep({ kind: "pay", order: step.order })}
        />
      )}

      {step.kind === "result" && (
        <Receipt
          order={step.order}
          serial={step.serial}
          result={step.result}
          onNew={newOrder}
          onRetry={async () => {
            const o = step.order;
            const order = await flicc.createOrder({
              merchantId: o.merchantId,
              amount: o.amount,
              items: o.items && o.items.length ? o.items : undefined,
            });
            setStep({ kind: "pay", order });
          }}
        />
      )}
    </div>
  );
}

function Stepper({ step }: { step: Step["kind"] }) {
  const steps = ["merchant", "order", "summary", "pay", "result"];
  const idx = step === "processing" ? 3 : steps.indexOf(step);
  return (
    <ol className="flex gap-1.5" aria-label="Checkout progress">
      {steps.map((s, i) => (
        <li key={s} className={cx("h-1 flex-1 rounded-full", i <= idx ? "bg-brand" : "bg-raised")}>
          <span className="sr-only">
            {s} {i < idx ? "done" : i === idx ? "current" : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}

function AmountPad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (k: string) => {
    if (k === "⌫") return onChange(value.slice(0, -1));
    if (k === "." && value.includes(".")) return;
    const next = value === "" && k === "." ? "0." : value + k;
    if (/^\d{0,9}(\.\d{0,2})?$/.test(next)) onChange(next);
  };
  const parsed = parseAmount(value);
  return (
    <div>
      <label htmlFor="amount" className="text-xs text-muted">
        Amount (fUSDC)
      </label>
      <div className="mt-1 flex items-baseline gap-2 border-b border-line pb-2">
        <input
          id="amount"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => {
            const v = e.target.value.replace(/[^\d.]/g, "");
            if (/^\d{0,9}(\.\d{0,6})?$/.test(v)) onChange(v);
          }}
          placeholder="0.00"
          className="tabular w-full bg-transparent text-4xl font-semibold outline-none placeholder:text-faint"
        />
        <span className="text-muted">fUSDC</span>
      </div>
      {value && parsed === null && <p className="mt-1 text-xs text-decline">Enter an amount above zero.</p>}
      <div className="mt-4 grid grid-cols-3 gap-2" aria-hidden>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map((k) => (
          <button
            key={k}
            tabIndex={-1}
            onClick={() => press(k)}
            className="h-14 rounded-xl bg-raised text-xl font-semibold transition-colors hover:bg-line active:scale-[0.98]"
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}

function MenuOrder({
  merchantId,
  items,
  onChange,
  tipPct,
  onTip,
}: {
  merchantId: string | null;
  items: Item[];
  onChange: (items: Item[]) => void;
  tipPct: number;
  onTip: (pct: number) => void;
}) {
  const menu = menuFor(merchantId);
  const qtyOf = (name: string) => items.find((i) => i.name === name)?.qty ?? 0;
  const setQty = (m: { name: string; price: number }, qty: number) => {
    const idx = items.findIndex((i) => i.name === m.name);
    if (qty <= 0) return onChange(items.filter((i) => i.name !== m.name));
    const line = { name: m.name, qty, price: m.price };
    onChange(idx >= 0 ? items.map((i, j) => (j === idx ? line : i)) : [...items, line]);
  };
  const subtotal = items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const tip = tipAmount(subtotal, tipPct);

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Menu">
        {menu.map((m: MenuItem) => {
          const q = qtyOf(m.name);
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setQty(m, q + 1)}
                aria-label={`Add ${m.name}, ${formatAmount(m.price)} fUSDC${q ? `, ${q} in cart` : ""}`}
                className={cx(
                  "relative flex h-full min-h-[76px] w-full flex-col items-start justify-end rounded-2xl bg-raised p-3 text-left transition-[box-shadow,translate] active:translate-y-px",
                  q ? "shadow-[0_0_0_2px_var(--color-ink)]" : "ring-soft hover:shadow-[0_0_0_2px_rgb(0_0_0/0.12)]",
                )}
              >
                <span>
                  <span className="block text-sm leading-tight font-semibold">{m.name}</span>
                  <span className="tabular text-xs text-muted">{formatAmount(m.price)}</span>
                </span>
                {q > 0 && (
                  <span className="tabular absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-ink text-xs font-bold text-bg">
                    {q}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {items.length === 0 ? (
        <Empty>Tap items to add them to the cart.</Empty>
      ) : (
        <ul className="ring-soft divide-y divide-line rounded-2xl bg-raised/70" aria-label="Cart">
          {items.map((it) => (
            <li key={it.name} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{it.name}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`Remove one ${it.name}`}
                  className="grid size-9 place-items-center rounded-full bg-bg text-lg"
                  onClick={() => setQty(it, it.qty - 1)}
                >
                  −
                </button>
                <span className="tabular w-6 text-center font-semibold">{it.qty}</span>
                <button
                  type="button"
                  aria-label={`Add one ${it.name}`}
                  className="grid size-9 place-items-center rounded-full bg-bg text-lg"
                  onClick={() => setQty(it, it.qty + 1)}
                >
                  +
                </button>
              </div>
              <span className="tabular w-16 text-right">{formatAmount(it.price * it.qty)}</span>
            </li>
          ))}
        </ul>
      )}

      <div>
        <div className="mb-2 text-xs font-medium text-muted">Tip (optional)</div>
        <div role="radiogroup" aria-label="Tip" className="chip grid grid-cols-4 rounded-full p-1 text-sm">
          {TIP_OPTIONS.map((pct) => (
            <button
              key={pct}
              type="button"
              role="radio"
              aria-checked={tipPct === pct}
              onClick={() => onTip(pct)}
              className={cx("rounded-full py-1.5 font-semibold", tipPct === pct ? "bg-ink text-bg" : "text-muted hover:text-ink")}
            >
              {pct === 0 ? "None" : `${pct}%`}
            </button>
          ))}
        </div>
      </div>

      <dl className="space-y-1 text-sm">
        <div className="flex justify-between text-muted">
          <dt>Subtotal</dt>
          <dd className="tabular">{formatAmount(subtotal)}</dd>
        </div>
        {tip > 0 && (
          <div className="flex justify-between text-muted">
            <dt>Tip {tipPct}%</dt>
            <dd className="tabular">{formatAmount(tip)}</dd>
          </div>
        )}
        <div className="flex justify-between text-base font-extrabold">
          <dt>Total</dt>
          <dd className="tabular">{formatToken(subtotal + tip)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Summary({
  merchant,
  amount,
  items,
  onBack,
  onCreated,
}: {
  merchant: Merchant;
  amount: number;
  items: Item[];
  onBack: () => void;
  onCreated: (o: Order) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const order = await flicc.createOrder({
        merchantId: merchant.id,
        amount,
        items: items.length ? items : undefined,
      });
      onCreated(order);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel tone="lime" className="space-y-4">
      <div className="text-center">
        <div className="text-sm text-muted">Charge</div>
        <div className="tabular text-5xl font-semibold tracking-tight">{formatAmount(amount)}</div>
        <div className="text-sm text-muted">fUSDC · {merchant.id}</div>
      </div>
      {items.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-raised p-3 text-sm">
          {items.map((i, idx) => (
            <li key={idx} className="flex justify-between">
              <span>
                {i.qty} × {i.name}
              </span>
              <span className="tabular">{formatAmount(i.qty * i.price)}</span>
            </li>
          ))}
        </ul>
      )}
      {!merchant.active && <ErrorNote message="This merchant is inactive on-chain. Taps will be declined (code 6)." />}
      {error && <ErrorNote message={error} />}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          Edit
        </Button>
        <Button onClick={create} loading={busy}>
          Ready for tap
        </Button>
      </div>
    </Panel>
  );
}

function PayScreen({
  order,
  onTap,
  onCancel,
}: {
  order: Order;
  onTap: (serial: string, src: "nfc" | "simulated") => void;
  onCancel: () => void;
}) {
  const [support, setSupport] = useState<{ supported: boolean; reason?: string } | null>(null);
  const nfc = useNfcScan((serial) => onTap(serial, "nfc"));
  const [demoSerial, setDemoSerial] = useState(DEMO_CARDS[0]?.serial ?? "");

  useEffect(() => setSupport(nfcSupport()), []);
  useEffect(() => {
    if (support?.supported) void nfc.start();
    return () => nfc.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [support?.supported]);

  return (
    <div className="space-y-4">
      <Panel tone="lime" className="text-center">
        <div className="text-sm text-muted">Amount due</div>
        <div className="tabular text-4xl font-semibold">{formatAmount(order.amount)}</div>
        <div className="mt-1 text-xs text-faint">
          Order {shortId(order.orderId, 10, 4)} · {order.merchantId}
        </div>

        <div className="relative mx-auto my-8 grid size-36 place-items-center">
          {nfc.state.kind === "scanning" && (
            <>
              <span className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-brand" />
              <span className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-brand [animation-delay:0.9s]" />
            </>
          )}
          <div className="grid size-28 place-items-center rounded-full bg-raised">
            <ContactlessIcon className={cx("size-12", nfc.state.kind === "scanning" ? "text-brand" : "text-faint")} />
          </div>
        </div>

        {support === null ? null : support.supported ? (
          nfc.state.kind === "scanning" ? (
            <p className="text-sm font-medium" aria-live="polite">
              Hold the card to the back of this phone
            </p>
          ) : (
            <Button variant="secondary" onClick={() => void nfc.start()}>
              Start NFC scan
            </Button>
          )
        ) : (
          <p className="text-sm text-muted">NFC unavailable: {support.reason} Use Simulate tap below.</p>
        )}
        {nfc.state.kind === "error" && (
          <div className="mt-3 text-left">
            <ErrorNote message={nfc.state.message} onRetry={() => void nfc.start()} />
          </div>
        )}
      </Panel>

      <Panel tone="lavender">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Simulate tap</h2>
          <SimulatedBadge />
        </div>
        <p className="mb-3 text-xs text-muted">
          Uses a demo card from the shared fixture. The attempt is sent with tapSource &quot;simulated&quot; and labeled as
          such everywhere.
        </p>
        <div className="flex gap-2">
          <label htmlFor="demo-card" className="sr-only">
            Demo card
          </label>
          <select
            id="demo-card"
            value={demoSerial}
            onChange={(e) => setDemoSerial(e.target.value)}
            className="tabular h-11 min-w-0 flex-1 rounded-xl border border-line bg-raised px-3 text-sm"
          >
            {DEMO_CARDS.map((c) => (
              <option key={c.serial} value={c.serial}>
                {formatSerial(c.serial)}
              </option>
            ))}
          </select>
          <Button
            onClick={() => {
              nfc.stop();
              onTap(demoSerial, "simulated");
            }}
            disabled={!demoSerial}
          >
            Simulate tap
          </Button>
        </div>
      </Panel>

      <Button variant="ghost" className="w-full" onClick={onCancel}>
        Cancel order
      </Button>
    </div>
  );
}

function Processing({
  order,
  serial,
  tapSource,
  onDone,
  onFail,
}: {
  order: Order;
  serial: string;
  tapSource: "nfc" | "simulated";
  onDone: (r: TapResponse) => void;
  onFail: () => void;
}) {
  const { attempts } = useFeed();
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const live = useMemo(() => attempts.find((a) => a.orderId === order.orderId), [attempts, order.orderId]);
  const { lang } = useAppState();

  // Send exactly one /tap per mount. A second tap on the same order would be a
  // replay (code 7), so guard against StrictMode's double effect invocation.
  const sent = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    if (!sent.current) {
      sent.current = true;
      flicc
        .tap({ serial, merchantId: order.merchantId, orderId: order.orderId, tapSource })
        .then((r) => mounted.current && onDone(r))
        .catch((e) => {
          if (!mounted.current) return;
          setError({ message: errorMessage(e), code: e instanceof ApiError ? e.code : "UNKNOWN" });
        });
    }
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <Panel tone="pink" className="space-y-3">
        <h2 className="font-semibold">Tap was not processed</h2>
        <ErrorNote message={error.message} />
        <p className="text-xs text-muted">
          No payment was attempted on-chain{error.code === "RATE_LIMITED" ? " (rate limited)" : ""}. You can tap again on
          this order.
        </p>
        <Button className="w-full" onClick={onFail}>
          Back to tap
        </Button>
      </Panel>
    );
  }

  const stages = [
    { label: "Tap received", done: true },
    { label: "Attempt created", done: !!live },
    { label: live?.scoreBps !== undefined ? `Risk scored · ${live.scoreBps.toLocaleString()} bps` : "Risk scoring", done: live?.scoreBps !== undefined },
    { label: "Awaiting confirmation", done: !!live?.settled },
  ];
  return (
    <Panel tone="mist" className="space-y-4" aria-live="polite">
      <div className="flex items-center gap-3">
        <Spinner className="size-5 text-brand" />
        <div>
          <div className="font-semibold">
            {UI_STRINGS.checking[lang]} {formatToken(order.amount)}
          </div>
          <div className="text-xs text-muted">
            Card {formatSerial(serial)} {tapSource === "simulated" && "· simulated tap"}
          </div>
        </div>
      </div>
      <ol className="space-y-2 text-sm">
        {stages.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className={cx("grid size-5 place-items-center rounded-full text-[10px]", s.done ? "bg-approve text-bg" : "bg-raised text-faint")}>
              {s.done && (
                <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              )}
            </span>
            <span className={s.done ? "text-ink" : "text-muted"}>{s.label}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Receipt({
  order,
  serial,
  result,
  onNew,
  onRetry,
}: {
  order: Order;
  serial: string;
  result: TapResponse;
  onNew: () => void;
  onRetry: () => Promise<void> | void;
}) {
  const approved = result.decision === 1;
  const { lang } = useAppState();
  const [qr, setQr] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  useEffect(() => {
    if (!result.explorerUrl) return;
    QRCode.toString(result.explorerUrl, { type: "svg", margin: 1, color: { dark: "#141414", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [result.explorerUrl]);
  const retry = async () => {
    setRetrying(true);
    setRetryError(null);
    try {
      await onRetry();
    } catch (e) {
      setRetryError(errorMessage(e));
      setRetrying(false);
    }
  };
  return (
    <div className="space-y-4">
      <Panel tone={approved ? "lime" : "pink"} className="text-center">
        <div
          className={cx(
            "mx-auto grid size-20 animate-pop place-items-center rounded-full text-4xl",
            approved ? "bg-approve-bg text-approve" : "bg-decline-bg text-decline",
          )}
          aria-hidden
        >
          <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            {approved ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />}
          </svg>
        </div>
        <h2 className={cx("mt-3 text-2xl font-semibold", approved ? "text-approve" : "text-decline")}>
          {approved ? "Approved" : "Declined"}
        </h2>
        <p className="mx-auto mt-1 max-w-sm text-base break-words" aria-live="assertive">
          <ReasonLine code={result.reasonCode} messages={result.messages} />
        </p>
        {!approved && (
          <p className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full bg-raised px-4 py-1.5 text-lg font-extrabold tracking-[-0.02em] text-ink">
            <svg viewBox="0 0 20 20" className="size-5 text-approve" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 10.5l4 4 8-9" />
            </svg>
            {UI_STRINGS.notCharged[lang]}
          </p>
        )}
        <div className="tabular mt-4 text-4xl font-semibold">{formatAmount(order.amount)}</div>
        <div className="text-sm text-muted">fUSDC · {order.merchantId}</div>
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {result.mode === "mock" ? <MockBadge /> : <Badge tone="brand">Devnet</Badge>}
          {result.tapSource === "simulated" ? <SimulatedBadge /> : <Badge tone="brand">NFC tap</Badge>}
          {!approved && <Badge tone="decline">Code {result.reasonCode}</Badge>}
        </div>
      </Panel>

      <Panel tone="paper" className="space-y-3 text-sm">
        <Row label="Card" value={formatSerial(serial)} mono />
        <Row label="Order" value={shortId(order.orderId, 12, 4)} mono />
        <Row label="Attempt" value={shortId(result.attemptId, 12, 4)} mono />
        <Row label="Confirm time" value={formatMs(result.confirmMs)} />
        <Row
          label="Transaction"
          value={
            result.explorerUrl ? (
              <ExplorerLink url={result.explorerUrl} label={shortId(result.signature ?? "", 8, 6)} />
            ) : result.mode === "mock" ? (
              <span className="text-muted">Mock mode · no on-chain transaction</span>
            ) : (
              <span className="text-muted">No signature returned</span>
            )
          }
        />
        {!approved && (
          <p className="text-xs text-muted">
            No tokens moved. A declined order is final on-chain, so trying another card opens a new order with the same items.
          </p>
        )}
        {approved && (
          <div className="flex items-center gap-4 border-t border-line pt-3">
            {qr ? (
              <div
                className="size-28 shrink-0 overflow-hidden rounded-xl bg-white p-1"
                role="img"
                aria-label="QR code linking to this transaction on Solana Explorer"
                dangerouslySetInnerHTML={{ __html: qr }}
              />
            ) : (
              <div className="grid size-28 shrink-0 place-items-center rounded-xl border border-dashed border-line p-2 text-center text-[11px] text-faint">
                QR appears with a devnet transaction
              </div>
            )}
            <p className="text-xs text-muted">
              {qr ? "Scan to open the transaction on Solana Explorer." : "Mock mode has no transaction to link to."}
            </p>
          </div>
        )}
      </Panel>

      <Panel tone="peach" className="space-y-4">
        <ScoreMeter scoreBps={result.scoreBps} />
        <RuleFlags flags={result.ruleFlags} />
        <SignalBars signals={result.topSignals} />
      </Panel>

      {retryError && <ErrorNote message={retryError} />}
      <div className="grid grid-cols-2 gap-2">
        <Button variant={approved ? "secondary" : "primary"} onClick={retry} loading={retrying}>
          {approved ? "Same order again" : "Try another card"}
        </Button>
        <Button variant={approved ? "primary" : "secondary"} onClick={onNew} disabled={retrying}>
          New order
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className={cx("text-right", mono && "font-mono text-xs")}>{value}</span>
    </div>
  );
}

function ContactlessIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
      <path d="M8.5 9a4.5 4.5 0 0 1 0 6" />
      <path d="M12 6.5a8 8 0 0 1 0 11" />
      <path d="M15.5 4a11.5 11.5 0 0 1 0 16" />
      <path d="M5 11a1.5 1.5 0 0 1 0 2" />
    </svg>
  );
}
