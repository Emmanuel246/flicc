const { Connection, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const RPC_URL = process.env.RPC_URL || "https://api.devnet.solana.com";

async function checkAndTopup(pubkeyString) {
  console.log(`Checking balance on Solana devnet for: ${pubkeyString}`);
  try {
    const connection = new Connection(RPC_URL, "confirmed");
    const pubkey = new PublicKey(pubkeyString);
    const balance = await connection.getBalance(pubkey);
    const solBalance = balance / LAMPORTS_PER_SOL;
    console.log(`Current Balance: ${solBalance} SOL`);

    if (solBalance < 5.0) {
      console.log(`Balance below 5 SOL threshold. Requesting 2 SOL airdrop...`);
      try {
        const sig = await connection.requestAirdrop(pubkey, 2 * LAMPORTS_PER_SOL);
        await connection.confirmTransaction(sig);
        console.log(`Airdrop confirmed with signature: ${sig}`);
      } catch (err) {
        console.warn(`Devnet CLI airdrop failed or rate-limited: ${err.message}. Please use web faucet.`);
      }
    } else {
      console.log("Balance is sufficient (>= 5 SOL).");
    }
  } catch (err) {
    console.error("Failed to connect or fetch balance:", err.message);
  }
}

if (require.main === module) {
  const target = process.argv[2] || process.env.ISSUER_PUBKEY || "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS";
  checkAndTopup(target);
}

module.exports = { checkAndTopup };
