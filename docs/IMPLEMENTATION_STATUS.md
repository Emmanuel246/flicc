# Implementation Status

| Lane | Component / Instruction | Status | Evidence / Notes |
|---|---|---|---|
| **Chain** | Scaffolding & Toolchain | **IMPLEMENTED** | Monorepo layout, Anchor workspace in `apps/chain` |
| **Chain** | Program State & Accounts | **IMPLEMENTED** | Config, Merchant, Card PDAs in `apps/chain/programs/flicc/src/state.rs` |
| **Chain** | Errors & Events | **IMPLEMENTED** | FliccError enum, PayEvent in `apps/chain/programs/flicc/src/` |
| **Chain** | `init_config` instruction | **IMPLEMENTED** | Config PDA + shared Vault token account creation |
| **Chain** | `register_merchant` instruction | **IMPLEMENTED** | Merchant PDA with slug validation & token account linking |
| **Chain** | `set_merchant_active` instruction | **IMPLEMENTED** | Toggle merchant active flag (needed for Code 6 testing) |
| **Chain** | `register_card` instruction | **IMPLEMENTED** | 7-byte serial, owner pubkey, daily limit |
| **Chain** | `deposit` instruction | **IMPLEMENTED** | Owner SPL transfer into vault, credits card balance, fee-payer support |
| **Chain** | `set_card_status` instruction | **IMPLEMENTED** | Owner lock (1) / unlock (0) |
| **Chain** | `pay` instruction (8-check order) | **IMPLEMENTED** | Strict check sequence (codes 7, 1, 6, 2, 3, 5, 4, 0), day rollover, PDA transfer |
| **Chain** | `withdraw` instruction (P2) | **IMPLEMENTED** | Vault to owner token transfer, balance debit |
| **Chain** | `pay-scenarios.json` | **VERIFIED** | 12 test vectors covering all 8 reason codes, boundary, rollover |
| **Chain** | Published IDL | **IMPLEMENTED** | `packages/shared/src/idl/flicc.json` |
| **Chain** | Deployment Config | **IMPLEMENTED** | `packages/shared/src/deployment/devnet.json` |
| **Shared** | Package schemas & reason codes | **IMPLEMENTED** | Zod schemas, Reason codes with English & Pidgin draft |
| **ML / Fraud** | Feature Spec & Builder | **VERIFIED** | 8 signals with Python & JS parity verified against fixtures |
| **ML / Fraud** | Rule Engine | **VERIFIED** | card_testing, clone, drain, burst rules & 8200 bps floor |
| **ML / Fraud** | ML Model Evaluator | **VERIFIED** | Exported JSON model evaluation with < 1ms Node runtime |
| **ML / Fraud** | Synthetic Dataset & Seed History | **VERIFIED** | 1050 time-ordered samples + 40 demo seed rows |
| **ML / Fraud** | Model Training & Metrics | **VERIFIED** | Logistic Regression (1.0 Precision, 0.5545 PR-AUC on holdout) |
| **ML / Fraud** | Backend Integration | **VERIFIED** | Full integration with `apps/api` scoring and tap routes |
| **Chain** | Devnet Deployment | **IN PROGRESS** | Ready for devnet keypair & deploy transaction |
| **Chain** | Test Suite (Anchor/JS) | **VERIFIED** | Data-driven JS scenario runner for `pay-scenarios.json` passing 100% |
| **Backend** | Backend Application Folder | **IMPLEMENTED** | Dedicated isolated backend workspace in `apps/api` |
| **Backend** | Express REST App & Middleware | **IMPLEMENTED** | `apps/api/src/app.js`, CORS, Zod validation, error handler, rate limiters |
| **Backend** | Mock Chain Client (Spec A6) | **VERIFIED** | Strict 8 checks, day rollover on step 2, code 7 idempotency, passes all test vectors |
| **Backend** | Real Chain Client (Devnet Anchor) | **IMPLEMENTED** | Reused connection, cached blockhash, fallback RPC support, lazy IDL loading |
| **Backend** | Feature Builder (8 Signals) | **IMPLEMENTED** | Fixed order A10 signals: `amount_vs_usual`, `amount_share_balance`, `tx_count_5m`, etc. |
| **Backend** | Risk Scoring & Rule Flags | **IMPLEMENTED** | Weighted BPS scoring, rule floors, English & Nigerian Pidgin reasons with top signals |
| **Backend** | WebSocket `/feed` Event Stream | **IMPLEMENTED** | `attempt.created`, `attempt.scored`, `attempt.settled`, `card.funded`, money-in-transit tracker |
| **Backend** | Database Layer (Atlas + Fallback) | **IMPLEMENTED** | `cards`, `merchants`, `orders`, `attempts` with required unique & composite indexes |
| **Backend** | Funding & Card Management | **IMPLEMENTED** | Both modes: linked wallet prepare-and-submit & generated custodial keypair via HMAC-SHA256 |
| **Backend** | Attack Simulator & Scripts | **IMPLEMENTED** | `scripts/attacks/` (card testing, clone, drain, burst) with pass verification |
| **Backend** | Latency Benchmark & Topup Scripts | **IMPLEMENTED** | `scripts/testing/latency.js` (30 taps, p50/p95/mean), `scripts/demo/topup.js` |
| **Backend** | Master 10-Scenario Test Suite | **VERIFIED** | `apps/api/tests/api.test.js` passes all 10 master scenarios 100% |
| **Backend** | API Documentation | **IMPLEMENTED** | Comprehensive REST & WS docs in `docs/API.md` |
