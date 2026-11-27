use anchor_lang::prelude::*;
use spl_token::state::{Account as TokenAccount, Mint};

use crate::state::Config;

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub issuer: Signer<'info>,

    #[account(
        init,
        payer = issuer,
        space = 8 + Config::INIT_SPACE,
        seeds = [b"config"],
        bump,
    )]
    pub config: Account<'info, Config>,

    /// Existing SPL vault token account for this mint.
    #[account(mut)]
    pub vault: AccountInfo<'info>,

    /// Existing SPL mint account.
    pub mint: AccountInfo<'info>,

    /// SPL Token program.
    pub token_program: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<InitConfig>,
    risk_threshold_bps: u16,
    velocity_window_secs: i64,
) -> Result<()> {
    let mint = Mint::unpack(&ctx.accounts.mint.data.borrow())
        .map_err(|_| error!(crate::errors::FliccError::InvalidMerchantId))?;
    require!(mint.is_initialized, crate::errors::FliccError::InvalidMerchantId);

    let vault = TokenAccount::unpack(&ctx.accounts.vault.data.borrow())
        .map_err(|_| error!(crate::errors::FliccError::InvalidMerchantId))?;
    require!(vault.is_initialized, crate::errors::FliccError::InvalidMerchantId);
    require!(vault.mint == ctx.accounts.mint.key(), crate::errors::FliccError::InvalidMerchantId);

    let config = &mut ctx.accounts.config;
    config.issuer = ctx.accounts.issuer.key();
    config.mint = ctx.accounts.mint.key();
    config.risk_threshold_bps = risk_threshold_bps;
    config.velocity_window_secs = velocity_window_secs;
    config.bump = ctx.bumps.config;
    config.vault_bump = ctx.bumps.vault;
    Ok(())
}
