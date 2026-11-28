# Flicc: Running the Program Front to Back

This guide starts Flicc locally in mock mode, verifies the backend and fraud engine, and then explains the devnet switch.

## 1. Prerequisites

- Windows 10/11 or WSL2
- Node.js 20+ (Node 24 recommended)
- Corepack enabled
- MongoDB is optional only for local mock development; production requires a reachable MongoDB database.
- For real devnet mode:
  - Solana CLI 1.18+ or 2.x
  - Anchor 0.30.x
  - Rust toolchain
  - A devnet keypair funded with devnet SOL

Enable pnpm:

```powershell
corepack enable
corepack pnpm --version
```

From the repository root:

```powershell
cd C:\Users\user\Desktop\Hack\Dev3pack\flicc
corepack pnpm install
```

## 2. Choose the runtime mode

The backend supports two chain modes:

- `CHAIN_MODE=mock` — local in-memory payment simulation. No keypair or Solana deployment required.
- `CHAIN_MODE=real` — Solana devnet via the Anchor program and configured mint.

Create a root environment file from the example:

```powershell
Copy-Item .env.example .env
```

For the default local demo, confirm these values:

```env
CHAIN_MODE=mock
PORT=4000
CORS_ORIGIN=http://localhost:3000
DEMO_MODE=true
DEMO_ADMIN_TOKEN=demo_admin_secret_token_12345
NEXT_PUBLIC_API_URL=http://localhost:4000/api
NEXT_PUBLIC_WS_URL=ws://localhost:4000/feed
NEXT_PUBLIC_CLUSTER=devnet
```

The Next.js server also reads `API_URL` for server-side proxy routes. It is optional when the API is at `http://localhost:4000/api`.

## 3. Start local MongoDB in Docker

Docker starts a persistent MongoDB 7 container on port `27017`:

```powershell
npm run db:start
npm run db:logs
```

The API uses:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/flicc_dev
MONGODB_DB_NAME=flicc
```

Stop it with `npm run db:stop`. MongoDB data persists in the `flicc-mongo-data` Docker volume.

## 4. Verify the implementation

Run the pure chain scenarios:

```powershell
corepack pnpm test:chain
```

Run the backend integration suite:

```powershell
corepack pnpm test:api
```

Run the fraud engine suite:

```powershell
corepack pnpm test:fraud
```

Run all JavaScript suites:

```powershell
corepack pnpm test:all
```

To verify Python/JavaScript feature parity:

```powershell
python apps/fraud-checker/scripts/verify_parity.py
```

## 5. Start the backend

Terminal 1:

```powershell
cd C:\Users\user\Desktop\Hack\Dev3pack\flicc
corepack pnpm --filter @flicc/api dev
```

The API is available at:

- REST: `http://localhost:4000/api`
- Health: `http://localhost:4000/api/health`
- WebSocket: `ws://localhost:4000/feed`

With no reachable MongoDB, the terminal reports memory-database fallback and the application remains runnable.

In production, the API refuses to start without MongoDB and `/api/health` returns `503` when MongoDB or the configured real-chain RPC is unavailable.

## 6. Start the frontend PWA

Terminal 2:

```powershell
cd C:\Users\user\Desktop\Hack\Dev3pack\flicc
corepack pnpm --filter @flicc/web dev
```

Open:

- `http://localhost:3000`
- Kiosk: `http://localhost:3000/kiosk`
- Merchant: `http://localhost:3000/merchant`
- Dashboard: `http://localhost:3000/dashboard`
- Card: `http://localhost:3000/card`

The Next build can also be verified with:

```powershell
corepack pnpm --filter @flicc/web build
corepack pnpm --filter @flicc/web start
```

## 7. Reset and run a mock demo

You can reset from the dashboard, or call the server-protected demo proxy directly:

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/proxy/demo/reset"
```

Recommended kiosk flow:

1. Open `/kiosk`.
2. Select a merchant.
3. Choose preset items or enter a custom fUSDC amount.
4. Select `Charge Tap`.
5. Choose `Card A`, `Card B`, or `Card C` under simulated cards.
6. Verify the approved or declined receipt.
7. Open `/merchant` and `/dashboard` to confirm live settlement and event updates.

Demo card serials:

- `04a1b2c3d4e5f6`
- `04b2c3d4e5f6a1`
- `04c3d4e5f6a1b2`

`/card` can register or load these cards, fund DEMO cards, lock/unlock cards, and view recent attempts.

## 8. Switch to real Solana devnet

### 8.1 Configure and deploy the Anchor program

Set a Solana devnet wallet:

```powershell
solana config set --url devnet
solana-keygen new -o $env:USERPROFILE\.config\solana\id.json
solana airdrop 2
solana balance
cd apps/chain
anchor build
anchor deploy --provider.cluster devnet
```

Record the deployed program ID and update these locations:

- `apps/chain/programs/flicc/src/lib.rs`
- `apps/chain/Anchor.toml`
- `packages/shared/src/deployment/devnet.json`
- `.env` as `PROGRAM_ID`
- `docs/versions.md` if the published address changes

### 8.2 Initialize the devnet test mint and chain accounts

Create or reuse an SPL mint with six decimals for fUSDC. Set `MINT_ADDRESS` in `.env` and deploy the shared configuration, card, merchant, and vault accounts through the owner/issuer workflow.

Do not commit keypairs or `.env` files. `ISSUER_KEYPAIR` must contain the 64-byte secret key as a JSON array only in local or server secrets.

### 8.3 Configure real backend mode

Set:

```env
CHAIN_MODE=real
SOLANA_CLUSTER=devnet
RPC_URL=https://api.devnet.solana.com
RPC_URL_FALLBACK=<working devnet RPC URL>
ISSUER_KEYPAIR=[64 secret-key bytes]
PROGRAM_ID=<deployed program id>
MINT_ADDRESS=<deployed mint address>
```

Generated custodial cards accept Devnet SOL at their funding wallet address. The backend reads Coinbase's current SOL/USD spot price and mints the equivalent amount of test fUSDC, then sweeps it into the card. The quote is cached briefly and recorded with each conversion. Devnet SOL itself has no market or redemption value; this is a demo credit calculation, not a market swap.

Restart the backend. A real tap should return:

- `mode="real"`
- A non-null `signature`
- A Solana Explorer URL ending with `?cluster=devnet`

### 8.4 PWA/HTTPS NFC setup

Web NFC requires Chrome on a supported Android device and a secure context:

- `localhost` is accepted for local testing.
- Public Android testing requires HTTPS. Use a dev tunnel or deployed HTTPS preview.
- On the Card page, issue/load a card and choose **Write card details to blank NFC** while holding a writable NDEF tag near the Android phone. The app writes its 14-character card serial in a Flicc MIME record; the serial and balance remain associated with the on-chain card, not stored as balance data on the tag.
- At the kiosk, **Start contactless NFC tap** is the primary payment action. It reads the Flicc record; a registered seven-byte physical UID is also accepted as a fallback.
- **Use simulated tap instead** remains available as a secondary option when a physical tag or supported browser is unavailable.

## 9. PWA installation and offline behavior

The PWA shell includes:

- `public/manifest.json`
- `public/sw.js`
- SVG app icons at `public/icons/`
- Service-worker registration in `apps/web/src/app/layout.jsx`

To test installation:

1. Serve the frontend over HTTPS or `localhost`.
2. Open Chrome DevTools → Application.
3. Confirm the manifest is detected and a service worker is registered.
4. Reload once, go offline, and navigate to a previously cached route.

API, WebSocket, and mutating requests bypass the PWA cache. Offline live payments must not be represented as settled transactions.

## 10. Practical verification checklist

- [ ] Backend health endpoint returns `status: ok`
- [ ] Frontend loads on mobile-width viewport
- [ ] Kiosk creates an order
- [ ] Simulated tap returns approved or declined state
- [ ] Merchant view updates after settlement
- [ ] Dashboard receives live WebSocket events
- [ ] Card route issues, funds, locks, and unlocks a card
- [ ] Admin attack/reset actions work through Next server proxies
- [ ] PWA manifest and service worker register
- [ ] Real mode uses the deployed program ID and real mint
- [ ] Every real receipt has a working devnet Explorer link

## 11. Deploy the backend to Render

The repository root contains a `render.yaml` Blueprint for the API service. Connect the GitHub repository in Render and create a Blueprint from that file. It installs the pnpm workspace from the repository root, starts `@flicc/api`, and uses `/api/health` as the service health check. The Blueprint is configured for **Devnet** and disables demo-only endpoints by default.

Before the first deploy:

1. In MongoDB Atlas, create a **database access user** and copy the Node.js driver connection string. Set it as Render's `MONGODB_URI`; do not use your Atlas website login. The password must be percent-encoded in the URI if it contains reserved characters. The service explicitly selects the `flicc` database with `MONGODB_DB_NAME`.
2. In Atlas Network Access, allow the outbound IP ranges shown for this Render service. Avoid opening access to `0.0.0.0/0`. Render lists service egress ranges under **Connect → Outbound**.
3. Set `CORS_ORIGIN` to the exact deployed frontend origin, without a trailing slash.
4. Set `RPC_URL` and `RPC_URL_FALLBACK` to working Solana Devnet RPC endpoints, and provide the deployed Devnet `PROGRAM_ID`, six-decimal test `MINT_ADDRESS`, and issuer's 64-byte JSON-array `ISSUER_KEYPAIR`.
5. Generate a fresh 32-byte hex seed with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and set it as `FUNDING_MASTER_SEED`. Keep it secret and preserve it: changing it changes every derived custodial funding address.
6. Render generates `DEMO_ADMIN_TOKEN` from the Blueprint. If you deploy the web frontend separately, configure its server-only token consistently if you enable demo admin routes. Keep `DEMO_MODE=false` for a public deployment unless you intentionally want the demo faucet, simulated gateway, attack, and reset functions.

The current local Atlas URI returned `Authentication failed`. Replace its credentials with the Atlas database user's current password, correctly URI-encode reserved password characters, and verify the Atlas IP access list before deploying. The API now fails startup instead of silently switching to memory storage when production MongoDB connection, authentication, or index setup fails.

The Blueprint deploys the API only. For a separately hosted frontend, set `NEXT_PUBLIC_API_URL` to `https://<render-service>.onrender.com/api`, `NEXT_PUBLIC_WS_URL` to `wss://<render-service>.onrender.com/feed`, and the web server's `API_URL` to the same HTTPS API base. This is a Devnet demo deployment, not a production real-money card service.
