# Flicc Application Flow

## 1. Runtime Overview

Flicc is a contactless card payment demo built on Solana devnet.

- **Frontend:** Next.js PWA
- **Backend:** Express REST API and WebSocket feed
- **Database:** MongoDB in Docker
- **Fraud engine:** JavaScript feature and rule/ML scoring
- **Chain:** Anchor/Solana program on devnet
- **Payment token:** Six-decimal SPL fUSDC mint

## 2. Local Services

Start Docker MongoDB:

```powershell
npm run db:start
```

Start the backend:

```powershell
node apps/api/src/index.js
```

Start the frontend:

```powershell
npm run dev --workspace=@flicc/web
```

Service URLs:

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Card page | http://localhost:3000/card |
| Kiosk | http://localhost:3000/kiosk |
| Merchant dashboard | http://localhost:3000/merchant |
| Operations dashboard | http://localhost:3000/dashboard |
| REST API | http://localhost:4000/api |
| Health check | http://localhost:4000/api/health |
| WebSocket feed | ws://localhost:4000/feed |

## 3. Core Data Flow

```text
Kiosk / Card UI
      |
      v
Next.js API proxy or direct REST request
      |
      v
Express API routes
      |
      +--> MongoDB: orders, cards, merchants, attempts
      |
      +--> Fraud checker: features, rules, ML score
      |
      v
Solana real-chain or mock-chain client
      |
      v
Anchor Flicc program on Solana devnet
      |
      v
Card / merchant PDAs and SPL token vault
```

## 4. Card Onboarding Flow

### 4.1 Open the Card page

Navigate to:

```text
http://localhost:3000/card
```

The page loads the default serial:

```text
04a1b2c3d4e5f6
```

### 4.2 Choose a funding owner

The demo uses a custodial generated owner derived from the card serial and server seed. The browser never receives or holds the generated private key. Linked-wallet deposits are not exposed in the UI because wallet `signTransaction` submission is not implemented.

### 4.3 Issue/register the card

From the Card page, **Issue new card** creates a random seven-byte serial. The serial field can also be set to a physical NFC card's 14-character UID. The frontend calls:

```text
POST /api/cards
```

The API:

1. Derives or accepts the card owner public key.
2. Ensures the owner's associated fUSDC token account exists.
3. Registers or loads the on-chain card PDA.
4. Stores card metadata in MongoDB.
5. Returns the registration signature and devnet Explorer URL for a newly issued card.

`GET /api/cards` enumerates the card PDAs from the active chain. The Card page and kiosk use this list, so a newly issued card is available after reload and does not depend on the fixed demo-card fixture.

The on-chain serial is exactly seven bytes, displayed as 14 hexadecimal characters.

### 4.4 Write to a physical NFC tag or use the kiosk demo

Open any registered card and choose **Write to NFC tag**. On a supported Android phone in Chrome over HTTPS, Web NFC writes the card serial and optional name as NDEF records to a blank or rewritable tag. The kiosk reads Flicc NDEF records as well as compatible seven-byte NFC UIDs, so the written tag can select the card for a payment.

**Emulate at kiosk** opens the software simulation with that card preselected. It records a simulated tap and does not make the phone transmit NFC. Web NFC reads and writes NDEF tags; it does not implement card emulation. Actual phone-as-card behavior requires a native NFC host-card-emulation implementation and terminal protocol support.

### 4.5 Get test fUSDC

The frontend calls:

```text
POST /api/faucet
```

In real mode, the API:

1. Derives or receives the owner address.
2. Creates the owner's associated token account when needed.
3. Mints test fUSDC from the configured issuer mint authority.
4. Returns a confirmed transaction signature.

The result should be verified on Solana Explorer in the devnet cluster.

### 4.6 Fund with Devnet SOL

Generated custodial funding addresses also accept native Devnet SOL. With `SOLANA_CLUSTER=devnet`, the API scans confirmed transactions for each generated card owner every 10 seconds. Positive SOL balance deltas are recorded by transaction signature. The issuer fetches a current Coinbase SOL/USD spot quote, computes the USD equivalent at 1 fUSDC per USD, and mints that test fUSDC amount to the owner's associated token account. The quote and computed amount are stored with each deposit for recovery and audit. Devnet SOL itself has no market or redemption value and remains in the custodial wallet; this is a demo credit calculation, not a market swap. If no recent quote can be fetched, conversion waits until pricing recovers. The conversion worker is disabled when `SOLANA_CLUSTER` is not `devnet`.

After minting, the existing fUSDC sweeper deposits the token into the card PDA and broadcasts `card.funded`, so the card balance refreshes automatically. Direct fUSDC transfers to the associated token account are also swept. The SOL conversion is only active in real-chain mode; mock mode does not monitor external wallet transfers.

### 4.7 Deposit fUSDC

The frontend calls:

```text
POST /api/cards/:serial/deposit
```

In real generated-custodial mode, this is two separate confirmed transactions:

1. **Get test fUSDC** creates the owner ATA if needed and mints test tokens from the configured issuer.
2. **Deposit** verifies the ATA already holds the requested amount.
3. The API signs the deposit instruction with the generated owner and issuer fee payer.
4. The program transfers fUSDC from the owner ATA to its vault and credits the card PDA.
5. The API returns the confirmed transaction signature, Explorer URL, and updated balance.

The backend's legacy linked-wallet prepare/submit endpoints remain placeholders; the card UI does not offer that path.

### 4.8 Simulated payment gateway

The Card page offers a simulated checkout in NGN, USD, EUR, or GBP. It uses the latest USD-base rates from ExchangeRate-API's keyless endpoint, cached by the API for 24 hours. The user confirms a fiat amount; the backend recomputes the USD-equivalent fUSDC amount and mints the test token to the generated card's funding account before depositing it into the card. A payment ID prevents the same simulated checkout from being applied twice. This is a demo flow: it does not charge fiat or integrate a payment processor. The provider updates rates daily, so this is a latest daily reference quote, not a real-time market rate.

## 5. Merchant Setup Flow

The default merchants are:

- `coffee-shop`
- `kiosk-lagos`

A real merchant setup requires:

1. A merchant fUSDC associated token account.
2. A merchant PDA derived from:

```text
["merchant", merchant_id]
```

3. Registration through `registerMerchant`.
4. An active merchant status.

Approved payments transfer fUSDC from the shared vault PDA to the merchant ATA.

## 6. Order Flow

The merchant or kiosk creates an order:

```text
POST /api/orders
```

The order contains:

- Merchant ID
- Amount in base units
- Optional item metadata

The API creates an order document in MongoDB and returns an `orderId`.

## 7. Tap Payment Flow

### 7.1 Submit the tap

A simulated or NFC tap calls:

```text
POST /api/tap
```

Request example:

```json
{
  "serial": "04a1b2c3d4e5f6",
  "merchantId": "coffee-shop",
  "orderId": "ord_example",
  "tapSource": "simulated"
}
```

Valid tap sources are:

- `nfc`
- `simulated`

### 7.2 Load payment context

The API loads:

- Card account from the chain
- Merchant account from the chain
- Recent attempts from MongoDB
- Order amount and nonce from MongoDB

### 7.3 Build fraud features

The fraud system calculates eight signals:

1. Amount versus usual
2. Amount share of balance
3. Amount share of limit
4. Transactions in five minutes
5. Transactions in one hour
6. Distinct merchants in ten minutes
7. Seconds since last payment
8. First-time merchant category

### 7.4 Determine risk score

The fraud checker:

1. Evaluates deterministic rule flags.
2. Computes the rule score.
3. Loads `apps/fraud-checker/models/risk-model.json`.
4. Executes the logistic regression model in JavaScript.
5. Uses the higher of the rule and model scores.
6. Sends the final basis-point score to the Solana program.

A score equal to or above the configured threshold is declined by on-chain risk check 8.

### 7.5 Execute the chain payment

The API calls the real or mock chain client's `pay` method.

The on-chain program executes Spec A6 checks:

| Check | Decline code |
|---|---:|
| Order replay | 7 |
| Card locked | 1 |
| Merchant inactive | 6 |
| Insufficient balance | 2 |
| Daily limit exceeded | 3 |
| Cross-merchant velocity | 5 |
| Fraud score threshold | 4 |
| All checks passed | 0 |

On approval, the vault transfers fUSDC to the merchant and updates:

- Card balance
- Daily spent amount
- Last merchant
- Last timestamp
- Last order ID
- Merchant settled total

### 7.6 Record and notify

After confirmation, the API:

1. Records the attempt in MongoDB.
2. Emits WebSocket attempt events.
3. Returns the decision and reason code.
4. Returns the transaction signature and devnet Explorer URL.

The event sequence is:

```text
attempt.created
attempt.scored
attempt.settled
```

## 8. Frontend Page Responsibilities

### Card page

- Register/load card
- Generate or connect owner
- Request test fUSDC
- Deposit fUSDC
- Lock/unlock card
- Show balance and recent attempts

### Kiosk page

- Create an order
- Submit a simulated or NFC tap
- Display decision, fraud score, and receipt

### Merchant page

- Show merchant status
- Show sales and decline summary
- Show recent transaction history

### Dashboard page

- Show live attempt events
- Show network statistics
- Trigger attack simulations
- Show fraud and settlement activity

## 9. Fraud System Status

The fraud system is active in both mock and real payment paths.

Verified behavior:

- Risk model loaded and active.
- Eight feature signals calculated.
- Rule flags and top signals returned.
- Final score sent to the on-chain `pay` instruction.
- Attempt score and signals stored in MongoDB.

The fraud system is not a separate external service. It is a module loaded directly by the Express API.

## 10. Real-Chain Status

Configured for real Solana devnet mode:

```env
CHAIN_MODE=real
PROGRAM_ID=4bzn5Qn7u5MzMxShxWTqRdRxxtR2U2zmFHk34Gk9Fxnh
MINT_ADDRESS=2NwN9GJ3Qsm14D6etJwVk69RunYhGiSMoqZkYpdvfMLN
```

Initialized on-chain state:

- Config PDA
- Shared vault PDA
- Default card PDA
- `coffee-shop` merchant PDA
- `kiosk-lagos` merchant PDA
- Card owner associated token account
- Merchant associated token account

## 11. Smoke-Test Sequence

Run these steps before a hackathon presentation:

1. Start Docker MongoDB.
2. Start the API and verify `/api/health`.
3. Start the frontend and open `/card`.
4. Register the default card.
5. Request test fUSDC.
6. Deposit 10 fUSDC.
7. Open `/kiosk`.
8. Create an order for `coffee-shop`.
9. Submit a simulated tap for 1 fUSDC.
10. Confirm an approved response and fraud score.
11. Open the transaction Explorer link.
12. Open `/merchant` and verify sales and transaction history.
13. Open `/dashboard` and confirm the live event appeared.

## 12. Recommended Decline Demonstration

To demonstrate fraud protection:

- Replay the same order ID: code 7
- Lock the card: code 1
- Inactivate a merchant: code 6
- Pay more than the card balance: code 2
- Exceed the daily limit: code 3
- Pay a second merchant within 60 seconds: code 5
- Use a score at or above 8000 basis points: code 4

## 13. Current Demo Limitations

Before production use, replace or complete:

- Placeholder linked-wallet unsigned deposit transactions.
- The demo reset endpoint's mock card seeding behavior.
- Real merchant creation UI.
- External email/push notifications.
- Authentication and account confirmation.
- Robust real-time payment result parsing for all decline types.
- Production RPC secrets and keypair storage.
- NFT/NFC physical-card identity integration.
- Persistent card-owner ATA metadata for every card.

## 14. Presentation State

For a stable hackathon demo:

- Keep `CHAIN_MODE=real`.
- Keep MongoDB running.
- Keep the backend running.
- Keep the frontend running.
- Pre-fund the default card.
- Pre-register both default merchants.
- Use one known serial and merchant for the primary demo.
- Keep an approval transaction and its Explorer URL open in advance.
