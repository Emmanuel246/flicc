# Flicc REST & WebSocket API Documentation

Base URL: `http://localhost:4000/api`  
WebSocket Feed: `ws://localhost:4000/feed`

All endpoints accept and return JSON. Numeric token amounts are in integer base units (6 decimals: 1 fUSDC = 1,000,000 base units).

---

## 1. System Health

### `GET /api/health`
Returns system operational status and connected subsystem statuses.

**Response (200 OK):**
```json
{
  "status": "ok",
  "chainMode": "mock",
  "mongo ok": true,
  "rpc ok": true
}
```

---

## 2. Order Management

### `POST /api/orders`
Creates a payment order for a merchant with a public `orderId`.

**Request Body:**
```json
{
  "merchantId": "coffee-shop",
  "amount": 2500000,
  "items": [
    { "name": "Latte", "qty": 1, "price": 2500000 }
  ]
}
```

**Response (201 Created):**
```json
{
  "orderId": "ord_1732400000_a1b2",
  "merchantId": "coffee-shop",
  "amount": 2500000,
  "items": [{ "name": "Latte", "qty": 1, "price": 2500000 }],
  "createdAt": "2026-11-23T22:00:00.000Z"
}
```

---

## 3. Contactless Card Tap Processing

### `POST /api/tap`
Processes a contactless NFC tap or simulated tap against an order. Evaluates ML/rule-based risk scoring, day rollover, card status, merchant status, balance, spending limits, velocity, and executes token settlement.

Rate Limit: 60 requests/minute per IP (bypassed with `x-demo-admin`).

**Request Body:**
```json
{
  "serial": "04a1b2c3d4e5f6",
  "merchantId": "coffee-shop",
  "orderId": "ord_1732400000_a1b2",
  "tapSource": "nfc"
}
```

**Response (200 OK - Approved):**
```json
{
  "attemptId": "att_1732400001_c3d4",
  "orderId": "ord_1732400000_a1b2",
  "decision": 1,
  "reasonCode": 0,
  "reasonKey": "approved",
  "messages": {
    "en": "Payment approved.",
    "pidgin": "Payment don go through."
  },
  "scoreBps": 1250,
  "topSignals": [
    { "name": "amount_vs_usual", "contributionBps": 360, "detail": "unusual purchase amount (20%)" },
    { "name": "amount_share_balance", "contributionBps": 180, "detail": "depleting most of card balance (10%)" }
  ],
  "ruleFlags": [],
  "signature": null,
  "confirmMs": 14,
  "explorerUrl": null,
  "mode": "mock",
  "tapSource": "nfc"
}
```

**Response (200 OK - Declined):**
```json
{
  "attemptId": "att_1732400002_e5f6",
  "orderId": "ord_1732400000_a1b2",
  "decision": 0,
  "reasonCode": 7,
  "reasonKey": "replayed_order",
  "messages": {
    "en": "Order already used or out of date. Start a new order.",
    "pidgin": "Dis order don already use or e don old. Start new order."
  },
  "scoreBps": 1250,
  "topSignals": [],
  "ruleFlags": [],
  "signature": null,
  "confirmMs": 5,
  "explorerUrl": null,
  "mode": "mock",
  "tapSource": "nfc"
}
```

### Reason Codes Reference (Spec A5):
| Code | Key | English | Nigerian Pidgin |
|---|---|---|---|
| 0 | `approved` | Payment approved. | Payment don go through. |
| 1 | `card_locked` | This card is locked. Unlock it in the app. | Dis card dey locked. Unlock am for di app. |
| 2 | `insufficient_balance` | Not enough balance on this card. | Money for di card no reach. Load am first. |
| 3 | `daily_limit_exceeded` | Daily spending limit reached. | You don reach di limit wey you fit spend today. |
| 4 | `risk_threshold` | Blocked: payment looks risky. | We block dis payment, e look like say something no correct. |
| 5 | `velocity_two_merchants` | Blocked: card used at two merchants within 60 seconds. | We block am: dis card just pay for another shop small time ago. |
| 6 | `merchant_inactive` | This merchant is not active. | Dis shop no dey active now. Try another one. |
| 7 | `replayed_order` | Order already used or out of date. Start a new order. | Dis order don already use or e don old. Start new order. |

---

## 4. Cardholder & Funding Management

### `POST /api/cards`
Registers a card with an NFC serial. If `owner` is omitted, generates a custodial funding address.

**Request Body:**
```json
{
  "serial": "04a1b2c3d4e5f6",
  "owner": "7Yw... (optional)",
  "dailyLimit": 100000000,
  "name": "Travel"
}
```

Card names are optional and can be changed later with `PATCH /api/cards/:serial/name` and `{ "name": "Travel" }`. Names are limited to 32 characters and appear on the card carousel.

### `GET /api/cards/:serial`
Returns card status, balance, daily limits, and recent transaction history.

### `POST /api/cards/:serial/deposit`
- For **generated** custodial demo cards: sweeps tokens server-side.
- For **linked** cardholder wallets: returns base64 transaction with issuer as fee payer (90s expiry).

### `POST /api/cards/:serial/status`
Locks (`locked: true`) or unlocks (`locked: false`) a card.

### `GET /api/cards/:serial/funding`
Returns the derived custodial wallet address, associated fUSDC token account, and mint. In real Devnet mode it also returns the latest SOL/USD spot quote used for the demo fUSDC credit calculation.

### `GET /api/funding/rate?currency=NGN`
Returns the latest cached daily FX quote for USD, NGN, EUR, or GBP. Rates are fetched and cached server-side from ExchangeRate-API.

### `POST /api/admin/gateway/simulate`
Simulates a fiat checkout and credits the USD-equivalent test fUSDC to a generated custodial card. Requires the server-side demo admin proxy. No fiat payment is collected.

---

## 5. Merchant View

### `GET /api/merchants`
Lists registered merchants.

### `GET /api/merchants/:id/summary`
Returns merchant sales today, transaction count, declines, and amount preserved from fraud.

### `GET /api/merchants/:id/transactions`
Returns merchant's transaction attempts with devnet Solana Explorer links.

---

## 6. Network Analytics

### `GET /api/network/stats`
Returns aggregate platform statistics:
- `volume`: Total approved settlement amount (in base units)
- `count`: Total transaction attempts
- `approved`: Total approved transactions
- `declined`: Total declined transactions
- `avgConfirmMs`: Average confirmation latency in milliseconds
- `ruleStops`: Number of declines stopped by deterministic rule flags
- `modelStops`: Number of declines stopped by risk score model threshold
- `pendingCount`: Current in-transit transaction count
- `pendingAmount`: Current in-transit monetary volume

---

## 7. Attack Simulator & Demo Controls

### `POST /api/sim/attack`
Executes controlled attack patterns against test cards to verify fraud stop guarantees:
- `card_testing`: >= 4 rapid micro-taps on one merchant -> Code 4
- `clone`: Rapid multi-merchant tap with anomalous amount -> Code 5
- `drain`: Rapid balance depletion tap -> Code 4 or 3
- `burst`: Cross-merchant velocity bursts -> Code 5

*Requires `x-demo-admin: $DEMO_ADMIN_TOKEN`.*

### `POST /api/demo/reset`
Resets the system state to a pristine demo configuration, registering fresh demo cards from fixtures.

### `POST /api/faucet`
Dispenses test fUSDC tokens to an address (up to 1,000 fUSDC per request).

---

## 8. WebSocket Event Feed (`/feed`)

All clients connected to `ws://localhost:4000/feed` receive real-time JSON envelopes:
```json
{
  "type": "attempt.created | attempt.scored | attempt.settled | card.funded",
  "attemptId": "att_...",
  "ts": "2026-11-23T22:00:00.000Z",
  "payload": { ... }
}
```
Emitted strictly in sequence: `attempt.created` → `attempt.scored` → `attempt.settled`.
