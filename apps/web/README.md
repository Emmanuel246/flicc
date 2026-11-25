# @flicc/web

Mobile-first Next.js (App Router, Tailwind 4) frontend for Flicc. Consumes only the Part A contracts through `@flicc/shared` and the REST/WS API in `apps/api`.

## Routes

| Route | What it does |
|---|---|
| `/kiosk` | Merchant select → order (amount keypad or items) → summary → pay (Web NFC or **Simulate tap** with demo cards) → result and receipt (Explorer link, or MOCK note) → new order. |
| `/merchant` | Settled balance, sales today, attempts, declines, amount kept from fraud (codes 4 and 5), transactions with Explorer links, CSV export. Live from the WS feed. |
| `/dashboard` | Live feed, network counters, money-in-transit meter (pending attempts and measured confirm times), risk scatter with the 8,000 bps threshold line, signal explanation bars, attack simulator and demo reset. |
| `/card` | Open a card (serial, NFC tap or demo card) or issue one (NFC or generated serial; linked wallet or generated custodial funding address). Load, lock/unlock, limits, history including declines, test-token faucet. |
| `/spike` | Fee-payer spike (A7b): paste a base64 tx, sign with Phantom/Solflare, submit to devnet, record pass/fail. Test page only. |

## Run

```bash
cp apps/web/.env.example apps/web/.env.local   # set DEMO_ADMIN_TOKEN to the API's value
pnpm --filter @flicc/api start                 # API on :4000 (CHAIN_MODE=mock works without Mongo)
pnpm --filter @flicc/web dev                   # web on :3000
```

Web NFC needs Chrome on Android over HTTPS. Use a tunnel or a deployed preview to test on a phone. Everywhere else the kiosk falls back to **Simulate tap**, which is labeled in the UI and sent with `tapSource: "simulated"`.

## Rules this app follows

- **Contract only.** Reason codes, EN/Pidgin text, and request/event schemas come from `@flicc/shared`. Every request body and every response and WS event is validated with zod; invalid data is rejected and logged, never rendered.
- **No admin token in the browser.** `/sim/attack`, `/demo/reset` and `/faucet` go through `app/api/admin/[...path]/route.ts`, which holds `DEMO_ADMIN_TOKEN` (server-only), allow-lists the three paths and re-validates bodies.
- **No chain calls** outside `/spike`. Linked-wallet deposit and lock/unlock: the API returns a partially signed tx, the wallet signs, the app posts it to `/cards/:serial/submit`. Wallet rejection and the 90 s expiry are handled.
- **Honest labels.** MOCK badge whenever `/health` reports `chainMode: "mock"`; "Simulated tap" wherever a simulated tap is used; "Demo · custodial" on generated funding wallets; "Pidgin (draft)" while any reason code is `reviewed: false`.
- **Amounts** are integer base units (6 decimals); parsing and formatting never use floats.
- **Serials** from Web NFC are normalized to 14 lowercase hex chars; anything else is rejected.

## Response schemas not yet in `@flicc/shared`

`lib/schemas.ts` holds zod schemas for responses that the shared package does not define yet (health, orders, merchants, card detail, funding, stats, attack result). They should move into `packages/shared` through a contract PR.
