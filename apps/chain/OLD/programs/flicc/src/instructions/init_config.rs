use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use crate::state::Config;

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub issuer: Signer<'info>,

    #[account(init, payer = issuer, space = 8 + Config::INIT_SPACE,
              seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,

    pub mint: Account<'info, Mint>,

    #[account(init, payer = issuer, seeds = [b"vault"], bump,
              token::mint = mint, token::authority = vault)]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitConfig>, risk_threshold_bps: u16, velocity_window_secs: i64) -> Result<()> {
    let c = &mut ctx.accounts.config;
    c.issuer = ctx.accounts.issuer.key();
    c.mint = ctx.accounts.mint.key();
    c.risk_threshold_bps = risk_threshold_bps;
    c.velocity_window_secs = velocity_window_secs;
    c.bump = ctx.bumps.config;
    c.vault_bump = ctx.bumps.vault;
    Ok(())
}