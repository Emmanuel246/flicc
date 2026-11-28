"use client";
/**
 * Fee-payer spike (A7b). Throwaway test page: paste a base64 transaction built
 * by the Backend spike script (issuer as fee payer, partially signed), sign it
 * with Phantom or Solflare, submit it to devnet and wait for "confirmed".
 * This is the only page that talks to the RPC directly, by design of the spike.
 */
import { useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Transaction, VersionedTransaction } from "@solana/web3.js";
import { decodeTx } from "@/lib/wallet-sign";
import { explorerTxUrl } from "@/lib/serial";
import { Badge, Button, ErrorNote, ExplorerLink, Panel } from "@/components/ui";
import { WalletButton } from "@/components/wallet";
export default function SpikePage() {
    const { connection } = useConnection();
    const { publicKey, signTransaction, wallet } = useWallet();
    const [b64, setB64] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [sig, setSig] = useState(null);
    const [log, setLog] = useState([]);
    const push = (text) => setLog((l) => [...l, { t: Date.now(), text }]);
    const run = async () => {
        setBusy(true);
        setError(null);
        setSig(null);
        setLog([]);
        try {
            if (!signTransaction)
                throw new Error("Connected wallet cannot sign transactions.");
            const tx = decodeTx(b64.trim());
            const feePayer = tx instanceof VersionedTransaction ? tx.message.staticAccountKeys[0] : tx.feePayer;
            push(`Decoded ${tx instanceof VersionedTransaction ? "v0" : "legacy"} tx · fee payer ${feePayer?.toBase58()}`);
            push(`Wallet ${wallet?.adapter.name} · ${publicKey?.toBase58()}`);
            const started = performance.now();
            const signed = await signTransaction(tx);
            push(`Signed in wallet (${Math.round(performance.now() - started)} ms)`);
            const raw = signed instanceof Transaction ? signed.serialize() : signed.serialize();
            const sendStart = performance.now();
            const signature = await connection.sendRawTransaction(raw, { preflightCommitment: "confirmed" });
            push(`Sent · ${signature}`);
            const res = await connection.confirmTransaction(signature, "confirmed");
            if (res.value.err)
                throw new Error(`Transaction failed: ${JSON.stringify(res.value.err)}`);
            push(`Confirmed in ${Math.round(performance.now() - sendStart)} ms (send start → confirmed)`);
            setSig(signature);
        }
        catch (e) {
            const msg = e.message || String(e);
            push(`FAILED: ${msg}`);
            setError(msg);
        }
        finally {
            setBusy(false);
        }
    };
    return (<div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold">Fee-payer spike</h1>
        <Badge tone="warn">Test page · devnet</Badge>
      </div>
      <p className="text-sm text-muted">
        Paste the base64 transaction from the Backend spike script. Pass means the wallet signs without a blocking warning and
        the transaction confirms. Record the result per wallet.
      </p>
      <Panel className="space-y-3">
        <WalletButton />
        <label htmlFor="tx" className="block text-sm font-semibold">
          Base64 transaction
        </label>
        <textarea id="tx" value={b64} onChange={(e) => setB64(e.target.value)} rows={5} spellCheck={false} className="w-full rounded-xl border border-line bg-raised p-3 font-mono text-xs outline-none focus:border-brand"/>
        <Button onClick={run} loading={busy} disabled={!publicKey || !b64.trim()}>
          Sign and submit
        </Button>
        {error && <ErrorNote message={error}/>}
        {sig && (<p className="text-sm text-approve">
            Confirmed. <ExplorerLink url={explorerTxUrl(sig)}/>
          </p>)}
        {log.length > 0 && (<pre className="overflow-x-auto rounded-xl bg-bg p-3 text-xs text-muted">{log.map((l) => l.text).join("\n")}</pre>)}
      </Panel>
    </div>);
}
