use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

use instructions::*;

// TODO: replace with the real program ID after first `anchor deploy`
declare_id!("4bzn5Qn7u5MzMxShxWTqRdRxxtR2U2zmFHk34Gk9Fxnh");

#[program]
pub mod flicc {
    use super::*;

    /// Create the global Config account and the shared vault token account.
    pub fn init_config(
        ctx: Context<InitConfig>,
        risk_threshold_bps: u16,
        velocity_window_secs: i64,
    ) -> Result<()> {
        instructions::init_config::handler(ctx, risk_threshold_bps, velocity_window_secs)
    }

    /// Register a new merchant PDA and link its token account.
    pub fn register_merchant(
        ctx: Context<RegisterMerchant>,
        merchant_id: String,
    ) -> Result<()> {
        instructions::register_merchant::handler(ctx, merchant_id)
    }

    /// Enable or disable a merchant.
    pub fn set_merchant_active(
        ctx: Context<SetMerchantActive>,
        active: bool,
    ) -> Result<()> {
        instructions::set_merchant_active::handler(ctx, active)
    }

    /// Register a new card PDA with the given owner and daily limit.
    pub fn register_card(
        ctx: Context<RegisterCard>,
        serial: [u8; 7],
        owner: Pubkey,
        daily_limit: u64,
    ) -> Result<()> {
        instructions::register_card::handler(ctx, serial, owner, daily_limit)
    }

    /// Transfer tokens from the card owner's wallet into the vault and credit the card.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// Lock (1) or unlock (0) a card.  Only the card owner may call this.
    pub fn set_card_status(ctx: Context<SetCardStatus>, status: u8) -> Result<()> {
        instructions::set_card_status::handler(ctx, status)
    }

    /// Process a contactless payment attempt.
    /// Runs the eight-check sequence defined in A6; emits a PayEvent for every outcome.
    pub fn pay(
        ctx: Context<Pay>,
        order_id: u64,
        amount: u64,
        risk_score_bps: u16,
    ) -> Result<()> {
        instructions::pay::handler(ctx, order_id, amount, risk_score_bps)
    }

    /// Withdraw tokens from the vault back to the card owner's wallet.
    /// Phase 2 — only implemented if everything else is verified.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::withdraw::handler(ctx, amount)
    }
}
