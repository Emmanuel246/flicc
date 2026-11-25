"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { useWallet } from "@solana/wallet-adapter-react";
import { ApiError, errorMessage, flicc } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { fromRecord } from "@/lib/attempts";
import { useFeed } from "@/lib/feed";
import { formatAmount, formatSerial, formatToken, parseAmount, shortId } from "@/lib/format";
import { nfcSupport, useNfcScan } from "@/lib/nfc";
import type { CardDetail, FundingDetails, PreparedTx } from "@/lib/schemas";
import { PreparedTxSchema } from "@/lib/schemas";
import { explorerAddressUrl, explorerTxUrl, generateSerial, normalizeSerial } from "@/lib/serial";
import { DEMO_CARDS } from "@/lib/shared";
import { signPrepared, SignFlowError } from "@/lib/wallet-sign";
import { AttemptRow } from "@/components/attempt-list";
import { Badge, Button, DemoBadge, Empty, ErrorNote, ExplorerLink, MockBadge, Panel, PanelTitle, Skeleton, cx } from "@/components/ui";
import { WalletButton } from "@/components/wallet";
import { CardCarousel } from "@/components/card-carousel";

const MY_CARDS_KEY = "flicc.card.mine";

function loadMine(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(MY_CARDS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((s) => typeof s === "string" && normalizeSerial(s)) : [];
  } catch {
    return [];
  }
}
function saveMine(list: string[]) {
  try {
    localStorage.setItem(MY_CARDS_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {}
}

export default function CardPage() {
  const [serial, setSerial] = useState<string | null>(null);
  const [mine, setMine] = useState<string[]>([]);
  const [view, setView] = useState<"open" | "issue">("open");
  // Bumped when the open card changes (deposit, lock) so the deck refreshes.
  const [deckVersion, setDeckVersion] = useState(0);

  useEffect(() => {
    const m = loadMine();
    // /card?serial=... (from the home search) opens that card directly.
    const fromQuery = normalizeSerial(new URLSearchParams(window.location.search).get("serial") ?? "");
    if (fromQuery) {
      const next = [fromQuery, ...m.filter((x) => x !== fromQuery)];
      setMine(next);
      saveMine(next);
      setSerial(fromQuery);
      return;
    }
    setMine(m);
    if (m[0]) setSerial(m[0]);
  }, []);

  // Keep the deck order stable so the carousel rolls to a card instead of reshuffling.
  const open = (s: string) => {
    setSerial(s);
    if (mine.includes(s)) return;
    const next = [s, ...mine];
    setMine(next);
    saveMine(next);
  };
  const deck = [...mine, ...DEMO_CARDS.map((c) => c.serial).filter((d) => !mine.includes(d))];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em]">My card</h1>
          <MockBadge />
        </div>
        {serial && (
          <Button variant="ghost" size="sm" onClick={() => setSerial(null)}>
            Switch card
          </Button>
        )}
      </div>

      {serial ? (
        <>
          <CardDeck serials={deck} selected={serial} onSelect={open} version={deckVersion} />
          <CardView serial={serial} onChanged={() => setDeckVersion((v) => v + 1)} />
        </>
      ) : (
        <>
          <div role="tablist" className="chip grid grid-cols-2 rounded-full p-1 text-sm">
            {(["open", "issue"] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={cx("rounded-full py-2 font-semibold", view === v ? "bg-ink text-white" : "text-muted hover:text-ink")}
              >
                {v === "open" ? "Open a card" : "Issue a new card"}
              </button>
            ))}
          </div>
          {view === "open" ? <OpenCard mine={mine} onOpen={open} /> : <IssueCard onIssued={open} />}
        </>
      )}
    </div>
  );
}

function SerialCapture({ onSerial, label }: { onSerial: (s: string) => void; label: string }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [support, setSupport] = useState<{ supported: boolean; reason?: string } | null>(null);
  const nfc = useNfcScan(onSerial);
  useEffect(() => setSupport(nfcSupport()), []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const s = normalizeSerial(text);
    if (!s) return setErr("Enter 14 hex characters (7 bytes), with or without colons.");
    setErr(null);
    onSerial(s);
  };
  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="serial" className="sr-only">
          Card serial
        </label>
        <input
          id="serial"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="04:a1:b2:c3:d4:e5:f6"
          autoComplete="off"
          spellCheck={false}
          className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-raised px-3 font-mono text-sm outline-none focus:border-brand"
        />
        <Button type="submit" variant="secondary">
          {label}
        </Button>
      </form>
      {err && <p className="text-xs text-decline">{err}</p>}
      {support?.supported ? (
        <Button variant="secondary" className="w-full" onClick={() => (nfc.state.kind === "scanning" ? nfc.stop() : void nfc.start())}>
          {nfc.state.kind === "scanning" ? "Scanning… hold card to phone (tap to cancel)" : "Read serial by tapping a card"}
        </Button>
      ) : (
        support && <p className="text-xs text-faint">Tap-to-read unavailable: {support.reason}</p>
      )}
      {nfc.state.kind === "error" && <ErrorNote message={nfc.state.message} />}
    </div>
  );
}

function OpenCard({ mine, onOpen }: { mine: string[]; onOpen: (s: string) => void }) {
  return (
    <Panel tone="mist" className="space-y-4">
      <SerialCapture onSerial={onOpen} label="Open" />
      {mine.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold text-muted uppercase">Recent on this device</h3>
          <div className="flex flex-wrap gap-2">
            {mine.map((s) => (
              <Button key={s} variant="secondary" size="sm" className="font-mono" onClick={() => onOpen(s)}>
                {formatSerial(s)}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div>
        <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted uppercase">
          Demo cards <DemoBadge />
        </h3>
        <div className="flex flex-wrap gap-2">
          {DEMO_CARDS.map((c) => (
            <Button key={c.serial} variant="secondary" size="sm" className="font-mono" onClick={() => onOpen(c.serial)}>
              {formatSerial(c.serial)}
            </Button>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function IssueCard({ onIssued }: { onIssued: (s: string) => void }) {
  const { publicKey } = useWallet();
  const [serial, setSerial] = useState<string | null>(null);
  const [mode, setMode] = useState<"generated" | "linked">("generated");
  const [limit, setLimit] = useState("100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dailyLimit = parseAmount(limit);

  const issue = async () => {
    if (!serial || dailyLimit === null) return;
    if (mode === "linked" && !publicKey) return setError("Connect a wallet first.");
    setBusy(true);
    setError(null);
    try {
      await flicc.registerCard({ serial, dailyLimit, owner: mode === "linked" ? publicKey!.toBase58() : undefined });
      onIssued(serial);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel tone="lime" className="space-y-5">
      <section>
        <h3 className="mb-2 text-sm font-semibold">1. Card serial</h3>
        {serial ? (
          <div className="flex items-center justify-between rounded-xl bg-raised px-3 py-2">
            <span className="font-mono">{formatSerial(serial)}</span>
            <Button variant="ghost" size="sm" onClick={() => setSerial(null)}>
              Change
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <SerialCapture onSerial={setSerial} label="Use" />
            <Button variant="ghost" size="sm" onClick={() => setSerial(generateSerial())}>
              Generate a virtual serial instead
            </Button>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">2. Who funds and controls the card</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <ModeOption
            active={mode === "generated"}
            onClick={() => setMode("generated")}
            title="Generate funding address"
            body="Flicc derives a custodial demo wallet for this card. No browser wallet needed."
            badge={<DemoBadge />}
          />
          <ModeOption
            active={mode === "linked"}
            onClick={() => setMode("linked")}
            title="Connect wallet"
            body="Your Phantom or Solflare wallet (devnet) owns the card and signs deposits and lock/unlock."
          />
        </div>
        {mode === "linked" && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <WalletButton />
            {publicKey && <span className="font-mono text-xs text-muted">{shortId(publicKey.toBase58(), 6, 6)}</span>}
          </div>
        )}
      </section>

      <section>
        <label htmlFor="limit" className="mb-2 block text-sm font-semibold">
          3. Daily spending limit (fUSDC)
        </label>
        <input
          id="limit"
          value={limit}
          inputMode="decimal"
          onChange={(e) => setLimit(e.target.value)}
          className="tabular h-11 w-40 rounded-xl border border-line bg-raised px-3 outline-none focus:border-brand"
        />
        {dailyLimit === null && <p className="mt-1 text-xs text-decline">Enter a limit above zero.</p>}
      </section>

      {error && <ErrorNote message={error} />}
      <Button
        size="lg"
        className="w-full"
        loading={busy}
        disabled={!serial || dailyLimit === null || (mode === "linked" && !publicKey)}
        onClick={issue}
      >
        Issue card
      </Button>
    </Panel>
  );
}

function ModeOption({ active, onClick, title, body, badge }: { active: boolean; onClick: () => void; title: string; body: string; badge?: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx("rounded-xl border p-3 text-left transition-colors", active ? "border-brand bg-raised" : "border-line hover:border-brand/50")}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{title}</span>
        {badge}
      </div>
      <p className="mt-1 text-xs text-muted">{body}</p>
    </button>
  );
}

/** Loads every card opened on this device and shows them in the 3D carousel. */
function CardDeck({ serials, selected, onSelect, version }: { serials: string[]; selected: string; onSelect: (s: string) => void; version: number }) {
  const [cards, setCards] = useState<CardDetail[] | null>(null);
  const key = serials.join(",");
  useEffect(() => {
    let cancelled = false;
    Promise.allSettled(serials.map((s) => flicc.getCard(s))).then((res) => {
      if (cancelled) return;
      setCards(res.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  if (!cards) return <div className="card h-[360px] animate-pulse bg-black/90 sm:h-[440px]" />;
  if (!cards.some((c) => c.serial === selected)) return null;
  return <CardCarousel cards={cards} selected={selected} onSelect={onSelect} />;
}

function CardView({ serial, onChanged }: { serial: string; onChanged: () => void }) {
  const { onCardFunded } = useFeed();
  const { mode } = useAppState();
  const [card, setCard] = useState<CardDetail | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [arrival, setArrival] = useState<{ amount: number; signature: string | null } | null>(null);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const load = useCallback(() => {
    flicc
      .getCard(serial)
      .then((c) => {
        setCard(c);
        setError(null);
        onChangedRef.current();
      })
      .catch((e) => setError({ message: errorMessage(e), notFound: e instanceof ApiError && e.status === 404 }));
  }, [serial]);

  useEffect(() => {
    setCard(null);
    setError(null);
    setArrival(null);
    load();
  }, [load]);

  useEffect(
    () =>
      onCardFunded((p) => {
        if (p.serial !== serial) return;
        setArrival({ amount: p.amount, signature: p.signature });
        load();
      }),
    [onCardFunded, serial, load],
  );

  if (error && !card) {
    return (
      <Panel tone="pink" className="space-y-3">
        <ErrorNote message={error.notFound ? `Card ${formatSerial(serial)} is not registered.` : error.message} onRetry={error.notFound ? undefined : load} />
      </Panel>
    );
  }
  if (!card) return <Skeleton className="h-64" />;

  const spentPct = card.dailyLimit ? Math.min(100, (card.spentToday / card.dailyLimit) * 100) : 0;
  const history = card.recentAttempts.map(fromRecord);

  return (
    <div className="space-y-5">
      <Panel tone="lime" className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-muted">Balance</div>
          <div className="tabular text-[40px] leading-none font-extrabold tracking-[-0.04em]">
            {formatAmount(card.balance)}
            <span className="ml-1.5 text-base font-bold tracking-normal text-muted">fUSDC</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {card.locked ? <Badge tone="decline">Locked</Badge> : <Badge tone="approve">Active</Badge>}
          {card.fundingMode === "generated" ? <DemoBadge /> : <Badge tone="brand">Linked wallet</Badge>}
          <Badge>
            <span className="font-mono">{formatSerial(card.serial)}</span>
          </Badge>
        </div>
      </Panel>

      {arrival && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-approve/40 bg-approve-bg p-3 text-sm text-approve">
          <span>Deposit confirmed: +{formatToken(arrival.amount)}</span>
          {mode === "real" && arrival.signature && <ExplorerLink url={explorerTxUrl(arrival.signature)} />}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <Panel tone="peach">
          <PanelTitle>Limits</PanelTitle>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted">Spent today (UTC)</span>
            <span className="tabular">
              {formatAmount(card.spentToday)} / {formatAmount(card.dailyLimit)}
            </span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-raised" role="progressbar" aria-valuenow={Math.round(spentPct)} aria-valuemin={0} aria-valuemax={100} aria-label="Daily limit used">
            <div className={cx("h-full rounded-full", spentPct >= 90 ? "bg-decline" : "bg-brand")} style={{ width: `${spentPct}%` }} />
          </div>
          <p className="mt-2 text-xs text-faint">Taps that would exceed the daily limit are declined with code 3.</p>
          <LockControl card={card} onChanged={load} />
        </Panel>
        <FundingPanel card={card} onChanged={load} />
      </div>

      <Panel tone="paper">
        <PanelTitle aside={<Button variant="ghost" size="sm" onClick={load}>Refresh</Button>}>History</PanelTitle>
        {history.length === 0 ? (
          <Empty>No payments yet.</Empty>
        ) : (
          <ul className="space-y-1">
            {history.map((a) => (
              <AttemptRow key={a.attemptId} a={a} show="card" />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** Runs a linked-wallet action: API prepares, wallet signs, API submits. */
function useLinkedAction(serial: string) {
  const { signTransaction } = useWallet();
  return useCallback(
    async (prepared: PreparedTx, receivedAt: number) => {
      const signedTx = await signPrepared(prepared, receivedAt, signTransaction);
      return flicc.submit(serial, prepared.txId, signedTx);
    },
    [serial, signTransaction],
  );
}

function LockControl({ card, onChanged }: { card: CardDetail; onChanged: () => void }) {
  const { publicKey } = useWallet();
  const runLinked = useLinkedAction(card.serial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linkedMismatch = card.fundingMode === "linked" && publicKey?.toBase58() !== card.owner;

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await flicc.setStatus(card.serial, !card.locked);
      const receivedAt = Date.now();
      const prepared = PreparedTxSchema.safeParse(res);
      if (prepared.success) await runLinked(prepared.data, receivedAt);
      onChanged();
    } catch (e) {
      setError(e instanceof SignFlowError ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="font-semibold">{card.locked ? "Card is locked" : "Card is active"}</div>
          <p className="text-xs text-muted">{card.locked ? "All taps are declined (code 1)." : "Lock it instantly if it is lost."}</p>
        </div>
        <Button variant={card.locked ? "primary" : "danger"} onClick={toggle} loading={busy} disabled={linkedMismatch}>
          {card.locked ? "Unlock" : "Lock"}
        </Button>
      </div>
      {linkedMismatch && <p className="mt-2 text-xs text-warn">Connect the owner wallet ({shortId(card.owner, 4, 4)}) to change status.</p>}
      {error && (
        <div className="mt-2">
          <ErrorNote message={error} />
        </div>
      )}
    </div>
  );
}

function FundingPanel({ card, onChanged }: { card: CardDetail; onChanged: () => void }) {
  const { mode } = useAppState();
  const { publicKey } = useWallet();
  const runLinked = useLinkedAction(card.serial);
  const [funding, setFunding] = useState<FundingDetails | null>(null);
  const [fundingErr, setFundingErr] = useState<string | null>(null);
  const [amount, setAmount] = useState("10");
  const [busy, setBusy] = useState<"deposit" | "faucet" | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string; sig?: string | null } | null>(null);
  const parsed = parseAmount(amount);
  const linked = card.fundingMode === "linked";
  const walletIsOwner = publicKey?.toBase58() === card.owner;

  useEffect(() => {
    if (linked) return;
    flicc
      .funding(card.serial)
      .then(setFunding)
      .catch((e) => setFundingErr(errorMessage(e)));
  }, [card.serial, linked]);

  const deposit = async () => {
    if (parsed === null) return;
    setBusy("deposit");
    setMsg(null);
    try {
      const res = await flicc.deposit(card.serial, parsed);
      const receivedAt = Date.now();
      const prepared = PreparedTxSchema.safeParse(res);
      if (prepared.success) {
        const sub = await runLinked(prepared.data, receivedAt);
        setMsg({ tone: "ok", text: `Deposit submitted (${sub.status}). Balance updates once it confirms on-chain.`, sig: sub.signature });
      } else {
        setMsg({ tone: "ok", text: `Loaded ${formatToken(parsed)} from the funding wallet.`, sig: "signature" in res ? res.signature : null });
      }
      onChanged();
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof SignFlowError ? e.message : errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const faucet = async () => {
    const address = linked ? publicKey?.toBase58() : funding?.address;
    if (!address) return;
    setBusy("faucet");
    setMsg(null);
    try {
      const r = await flicc.faucet({ address });
      const sol = typeof r.solSent === "number" && r.solSent > 0 ? ` and ${r.solSent} devnet SOL for fees` : "";
      const mock = mode === "mock" ? " (mock mode: nothing was minted on-chain)" : "";
      setMsg({ tone: "ok", text: `Faucet sent ${formatToken(r.amount)}${sol} to ${shortId(address, 4, 4)}${mock}.`, sig: r.signature });
    } catch (e) {
      setMsg({ tone: "err", text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel tone="lavender">
      <PanelTitle aside={linked ? <Badge tone="brand">Linked wallet</Badge> : <DemoBadge />}>Load money</PanelTitle>

      {linked ? (
        <div className="mb-4 space-y-2 text-sm">
          <p className="text-muted">
            Owner <span className="font-mono">{shortId(card.owner, 6, 6)}</span>. Deposits are signed in your wallet; Flicc pays the network fee.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <WalletButton />
            {publicKey && !walletIsOwner && <span className="text-xs text-warn">Connected wallet is not this card&apos;s owner.</span>}
          </div>
        </div>
      ) : (
        <FundingAddress funding={funding} error={fundingErr} />
      )}

      <div className="flex gap-2">
        <label htmlFor="dep" className="sr-only">
          Amount to load in fUSDC
        </label>
        <input
          id="dep"
          value={amount}
          inputMode="decimal"
          onChange={(e) => setAmount(e.target.value)}
          className="tabular h-11 w-28 rounded-xl border border-line bg-raised px-3 outline-none focus:border-brand"
        />
        <Button onClick={deposit} loading={busy === "deposit"} disabled={parsed === null || busy !== null || (linked && !walletIsOwner)} className="flex-1">
          Load {parsed !== null ? formatAmount(parsed) : ""} fUSDC
        </Button>
      </div>
      <Button variant="ghost" size="sm" className="mt-2" onClick={faucet} loading={busy === "faucet"} disabled={busy !== null || (linked ? !publicKey : !funding)}>
        Get test fUSDC
      </Button>
      {msg && (
        <div className={cx("mt-3 rounded-xl p-3 text-sm", msg.tone === "ok" ? "bg-approve-bg text-approve" : "bg-decline-bg text-decline")} role="status">
          {msg.text}
          {msg.sig && mode === "real" && (
            <div className="mt-1">
              <ExplorerLink url={explorerTxUrl(msg.sig)} />
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

function FundingAddress({ funding, error }: { funding: FundingDetails | null; error: string | null }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!funding) return;
    QRCode.toString(funding.tokenAccount, { type: "svg", margin: 1, color: { dark: "#0a0d12", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [funding]);

  if (error) return <ErrorNote message={error} />;
  if (!funding) return <Skeleton className="mb-4 h-28" />;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(funding.tokenAccount);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  return (
    <div className="mb-4 flex gap-3">
      {qr && <div className="size-24 shrink-0 overflow-hidden rounded-lg bg-white p-1" aria-label="QR code of funding token account" role="img" dangerouslySetInnerHTML={{ __html: qr }} />}
      <div className="min-w-0 space-y-1 text-sm">
        <p className="text-xs text-muted">Send fUSDC to this card&apos;s funding token account. It is swept into the card when it arrives.</p>
        <div className="flex items-center gap-2">
          <code className="truncate rounded bg-raised px-2 py-1 text-xs">{funding.tokenAccount}</code>
          <Button variant="secondary" size="sm" onClick={copy} aria-live="polite">
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <a href={explorerAddressUrl(funding.address)} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-faint hover:text-muted">
          Wallet {shortId(funding.address, 6, 6)} · mint {shortId(funding.mint, 4, 4)}
        </a>
      </div>
    </div>
  );
}
