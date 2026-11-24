# Changelog

All notable changes to the Flicc shared contract and lane contracts are documented here.

## [0.2.0] - 2026-11-23

### Added
- **Backend Application (`apps/api`)**:
  - Express.js REST application in standard Vanilla JavaScript (Node.js CommonJS).
  - Routes for `/api/health`, `/api/orders`, `/api/tap`, `/api/cards`, `/api/merchants`, `/api/network/stats`, `/api/sim/attack`, `/api/demo/reset`, `/api/faucet`.
  - Rate limiting (60/min for `/tap`, 10/min for `/sim/attack`) with admin-token bypass (`x-demo-admin`).
  - Order nonce generator enforcing sequential monotonically increasing u64 nonces.
  - Spec A6 Mock Chain Client passing all 12 test vectors from `pay-scenarios.json`.
  - Devnet Real Chain Client using Anchor IDL and `@solana/web3.js` with fallback RPC handling.
  - Spec A10 Feature Builder generating 8 normalized risk signals in fixed order.
  - Risk Scoring engine with rule flag triggers (`card_testing`, `clone`, `drain`, `burst`, `velocity`) and English & Nigerian Pidgin translations.
  - WebSocket `/feed` broadcasting `attempt.created`, `attempt.scored`, `attempt.settled`, and `card.funded` with money-in-transit metrics.
  - Database layer for MongoDB Atlas with auto-indexes and resilient fallback for local tests.
  - Cardholder funding service supporting linked wallets (prepare-and-submit with 90s expiry) and generated custodial wallets derived from `FUNDING_MASTER_SEED` via HMAC-SHA256.
  - Attack test scripts in `scripts/attacks/` (`card-testing.js`, `clone.js`, `drain.js`, `burst.js`, `run-all.js`).
  - Demo seed script in `scripts/demo/seed.js` and Solana devnet topup script in `scripts/demo/topup.js`.
  - Latency testing benchmark script in `scripts/testing/latency.js` measuring p50, p95, mean, and error rates over 30 taps.
  - Master 10-scenario automated test runner in `apps/api/tests/api.test.js` verifying all required on-chain and API edge cases.
  - Complete REST and WebSocket documentation in `docs/API.md`.

## [0.1.0] - 2026-11-23

### Added
- Implemented Fraud Checker module in `apps/fraud-checker` with feature builder, deterministic rule engine, and pure-JS ML model evaluator.
- Added 8-signal feature spec and test fixtures in `packages/shared/fixtures/feature-vectors.json` matching both Python and JavaScript implementations within 1e-4 tolerance.
- Added synthetic data generator producing 1,050 time-ordered transactions covering normal behavior, `card_testing`, `clone`, `drain`, and `burst` attack scenarios.
- Generated `demo_history.json` seed records for demo initialization.
- Trained regularized Logistic Regression classifier and exported parameters to `models/risk-model.json` for sub-millisecond evaluation in Node.js.
- Integrated Fraud Checker with Backend (`apps/api/src/services/scoring.js`) while strictly maintaining Spec A10 invariant: `Math.max(ruleScore, modelScore)`.
- Reorganized chain workspace into `apps/chain/` containing `programs/`, `tests/`, `migrations/`, `Anchor.toml`, `Cargo.toml`, and `@flicc/chain` package manifest.
- Converted all client, migration, test, and shared package modules from TypeScript to standard JavaScript (CommonJS).
- Updated `Anchor.toml` test runner from `ts-mocha` to standard `mocha`.
- Removed TypeScript build steps from `@flicc/shared` in favor of direct JS runtime usage.

### Added
- Monorepo scaffold with Anchor workspace, package manifests, and pnpm workspace configuration.
- Anchor program `flicc` with 8 instructions:
  - `init_config`: Initializes config PDA and shared token vault PDA.
  - `register_merchant`: Registers merchant slug PDA and verifies linked SPL token account.
  - `set_merchant_active`: Allows issuer to toggle merchant active status (for reason code 6 testing).
  - `register_card`: Registers 7-byte serial Card PDA with daily limit.
  - `deposit`: Credits card balance via owner-signed token transfer into vault; supports separate fee payer.
  - `set_card_status`: Owner lock/unlock.
  - `pay`: Contactless card tap processing with 8-check sequence, day rollover, and PayEvent emission.
  - `withdraw`: Card owner withdrawal from vault back to owner token account.
- Shared package `@flicc/shared` with:
  - Reason codes (0-7) with English and Pidgin draft strings.
  - Zod schemas for `TapRequest`, `TapResponse`, serial, merchant ID, amount, and risk score.
  - Initial IDL `packages/shared/src/idl/flicc.json`.
  - Devnet deployment parameters `packages/shared/src/deployment/devnet.json`.
  - Comprehensive test fixture `packages/shared/fixtures/pay-scenarios.json` covering all reason codes and edge cases.
