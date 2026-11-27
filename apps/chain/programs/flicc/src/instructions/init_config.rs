use anchor_lang::prelude::*;
use anchor_lang::system_program::{create_account, CreateAccount};
use anchor_spl::token::{initialize_account3, InitializeAccount3, Mint, Token};

use crate::state::Config;

/// Size of an SPL token account.
const TOKEN_ACCOUNT_LEN: usize = 165;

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

    /// CHECK: PDA ["vault"]. Created in the handler as an SPL token account
    /// for `mint` whose authority is the vault PDA itself.
    #[account(mut, seeds = [b"vault"], bump)]
    pub vault: UncheckedAccount<'info>,

    pub mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<InitConfig>,
    risk_threshold_bps: u16,
    velocity_window_secs: i64,
) -> Result<()> {
    let vault_bump = ctx.bumps.vault;
    let bump_arr = [vault_bump];
    let seeds: &[&[u8]] = &[b"vault", &bump_arr];
    let signer = &[seeds];

    // 1. Allocate the vault PDA, owned by the token program.
    let lamports = Rent::get()?.minimum_balance(TOKEN_ACCOUNT_LEN);
    create_account(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            CreateAccount {
                from: ctx.accounts.issuer.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
            signer,
        ),
        lamports,
        TOKEN_ACCOUNT_LEN as u64,
        &ctx.accounts.token_program.key(),
    )?;

    // 2. Initialise it as a token account for `mint`, authority = the vault PDA.
    initialize_account3(CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        InitializeAccount3 {
            account: ctx.accounts.vault.to_account_info(),
            mint: ctx.accounts.mint.to_account_info(),
            authority: ctx.accounts.vault.to_account_info(),
        },
    ))?;

    let config = &mut ctx.accounts.config;
    config.issuer = ctx.accounts.issuer.key();
    config.mint = ctx.accounts.mint.key();
    config.risk_threshold_bps = risk_threshold_bps;
    config.velocity_window_secs = velocity_window_secs;
    config.bump = ctx.bumps.config;
    config.vault_bump = vault_bump;
    Ok(())
}
