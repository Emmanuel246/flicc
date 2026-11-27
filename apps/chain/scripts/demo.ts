/**
 * Flicc devnet demo — runs the whole flow live and prints Explorer links.
 *   anchor build && anchor deploy   (once)
 *   npx ts-node scripts/demo.ts
 * Uses the IDL from target/idl/flicc.json, so it exercises exactly the
 * interface the backend uses.
 */
import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
  getOrCreateAssociatedTokenAccount,
} from "@solana/spl-token";
import * as fs from "fs";

const FUSDC = new PublicKey(
  process.env.FUSDC_MINT ?? "CXk2AMBfi3TwaEL2468s6zP8xq9NxTXjp9gjMgzeUynM"
);

const provider = anchor.AnchorProvider.env();
anchor.setProvider(provider);
const conn = provider.connection;
const wallet = provider.wallet as anchor.Wallet;

const idl = JSON.parse(fs.readFileSync("target/idl/flicc.json", "utf8"));
const program = new Program(idl, provider) as Program<any>;

const tx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], program.programId);
const [vaultPda] = PublicKey.findProgramAddressSync([Buffer.from("vault")], program.programId);

async function showPayEvent(sig: string) {
  const t = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  const parser = new anchor.EventParser(program.programId, program.coder);
  for (const e of parser.parseLogs(t?.meta?.logMessages ?? [])) {
    const d: any = e.data;
    console.log(
      `   PayEvent: decision=${d.decision} reason=${d.reasonCode} amount=${d.amount} order=${d.orderId} risk=${d.riskScoreBps}`
    );
  }
}

(async () => {
  console.log("Program :", program.programId.toBase58());
  console.log("Wallet  :", wallet.publicKey.toBase58());
  console.log("fUSDC   :", FUSDC.toBase58());

  // The program uses the classic SPL Token program.
  const mintAcc = await conn.getAccountInfo(FUSDC);
  if (!mintAcc) throw new Error("fUSDC mint not found on devnet");
  if (!mintAcc.owner.equals(TOKEN_PROGRAM_ID))
    throw new Error(`Mint is owned by ${mintAcc.owner.toBase58()}, not the classic Token program`);
  const decimals = (await getMint(conn, FUSDC)).decimals;
  const unit = 10 ** decimals;
  console.log("decimals:", decimals);

  // 1. init_config (once)
  if (!(await conn.getAccountInfo(configPda))) {
    const s = await program.methods
      .initConfig(5000, new BN(60))
      .accounts({
        issuer: wallet.publicKey, config: configPda, vault: vaultPda, mint: FUSDC,
        tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log("1. init_config      ", tx(s));
  } else console.log("1. init_config      already done");

  // 2. register merchant
  const merchantId = "demo-" + Math.random().toString(36).slice(2, 8);
  const merchantOwner = Keypair.generate();
  const merchantAta = await getOrCreateAssociatedTokenAccount(conn, (wallet as any).payer, FUSDC, merchantOwner.publicKey);
  const [merchantPda] = PublicKey.findProgramAddressSync([Buffer.from("merchant"), Buffer.from(merchantId)], program.programId);
  let s = await program.methods
    .registerMerchant(merchantId)
    .accounts({
      issuer: wallet.publicKey, config: configPda, merchant: merchantPda,
      merchantTokenAccount: merchantAta.address, systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log("2. register_merchant", merchantId, tx(s));

  // 3. register card
  const serial = Array.from(Keypair.generate().publicKey.toBytes().slice(0, 7));
  const [cardPda] = PublicKey.findProgramAddressSync([Buffer.from("card"), Buffer.from(serial)], program.programId);
  s = await program.methods
    .registerCard(serial, wallet.publicKey, new BN(50 * unit))
    .accounts({ issuer: wallet.publicKey, config: configPda, card: cardPda, systemProgram: SystemProgram.programId })
    .rpc();
  console.log("3. register_card    ", Buffer.from(serial).toString("hex"), tx(s));

  // 4. deposit (up to 10 fUSDC, limited to what the wallet holds)
  const ownerAta = getAssociatedTokenAddressSync(FUSDC, wallet.publicKey);
  const held = Number((await getAccount(conn, ownerAta)).amount);
  const dep = Math.min(10 * unit, held);
  if (dep === 0) throw new Error("Wallet has no fUSDC in its associated token account");
  s = await program.methods
    .deposit(new BN(dep))
    .accounts({
      owner: wallet.publicKey, feePayer: wallet.publicKey, config: configPda, card: cardPda,
      ownerTokenAccount: ownerAta, vault: vaultPda, mint: FUSDC,
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log("4. deposit          ", dep / unit, "fUSDC", tx(s));

  const payAccounts = {
    issuer: wallet.publicKey, config: configPda, card: cardPda, merchant: merchantPda,
    vault: vaultPda, merchantTokenAccount: merchantAta.address, mint: FUSDC, tokenProgram: TOKEN_PROGRAM_ID,
  };

  // 5. approved payment (low risk)
  const amt = Math.max(1, Math.floor(dep / 5));
  s = await program.methods.pay(new BN(1), new BN(amt), 1000).accounts(payAccounts).rpc();
  console.log("5. pay (low risk)   ", tx(s));
  await showPayEvent(s);

  // 6. declined payment (high risk -> reason 4)
  s = await program.methods.pay(new BN(2), new BN(amt), 9000).accounts(payAccounts).rpc();
  console.log("6. pay (high risk)  ", tx(s));
  await showPayEvent(s);

  // 7. replayed order id -> reason 7
  s = await program.methods.pay(new BN(2), new BN(amt), 1000).accounts(payAccounts).rpc();
  console.log("7. pay (replay)     ", tx(s));
  await showPayEvent(s);

  const card: any = await (program.account as any).card.fetch(cardPda);
  const merch = await getAccount(conn, merchantAta.address);
  console.log(`\nCard balance: ${Number(card.balance) / unit} fUSDC | Merchant received: ${Number(merch.amount) / unit} fUSDC`);
  console.log("Program on Explorer:", `https://explorer.solana.com/address/${program.programId.toBase58()}?cluster=devnet`);
})().catch((e) => { console.error(e); process.exit(1); });
