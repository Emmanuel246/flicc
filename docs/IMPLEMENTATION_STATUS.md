# Implementation Status

| Lane | Component / Instruction | Status | Evidence / Notes |
|---|---|---|---|
| **Chain** | Scaffolding & Toolchain | **IMPLEMENTED** | Monorepo layout, Cargo workspaces, Anchor.toml |
| **Chain** | Program State & Accounts | **IMPLEMENTED** | Config, Merchant, Card PDAs in `programs/flicc/src/state.rs` |
| **Chain** | Errors & Events | **IMPLEMENTED** | FliccError enum, PayEvent in `programs/flicc/src/` |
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
| **Chain** | Devnet Deployment | **IN PROGRESS** | Ready for devnet keypair & deploy transaction |
| **Chain** | Test Suite (Anchor/JS) | **VERIFIED** | Data-driven JS scenario runner for `pay-scenarios.json` passing 100% |
