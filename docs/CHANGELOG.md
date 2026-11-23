# Changelog

All notable changes to the Flicc shared contract and lane contracts are documented here.

## [0.1.0] - 2026-11-23

### Changed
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
