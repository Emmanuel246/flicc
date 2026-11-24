use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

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

    /// The shared vault that holds all card balances.
    /// Its authority is itself (PDA-signed transfers in `pay`).
    #[account(
        init,
        payer = issuer,
        seeds = [b"vault"],
        bump,
        token::mint = mint,
        token::authority = vault,
    )]
    pub vault: Account<'info, TokenAccount>,

    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<InitConfig>,
    risk_threshold_bps: u16,
    velocity_window_secs: i64,
) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.issuer = ctx.accounts.issuer.key();
    config.mint = ctx.accounts.mint.key();
    config.risk_threshold_bps = risk_threshold_bps;
    config.velocity_window_secs = velocity_window_secs;
    config.bump = ctx.bumps.config;
    config.vault_bump = ctx.bumps.vault;
    Ok(())
}
