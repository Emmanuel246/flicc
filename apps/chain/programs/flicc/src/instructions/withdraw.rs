use anchor_lang::prelude::*;
use anchor_spl::token::{transfer_checked, Mint, Token, TokenAccount, TransferChecked};

use crate::errors::FliccError;
use crate::state::{Card, Config};

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [b"config"], bump = config.bump, has_one = mint)]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [b"card", card.serial.as_ref()],
        bump = card.bump,
        constraint = card.owner == owner.key() @ FliccError::Unauthorized,
    )]
    pub card: Account<'info, Card>,

    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = owner,
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    require!(amount > 0, FliccError::InvalidAmount);
    require!(
        ctx.accounts.card.balance >= amount,
        FliccError::InsufficientBalance
    );

    // Debit first (checks-effects-interactions).
    let card = &mut ctx.accounts.card;
    card.balance = card.balance.checked_sub(amount).ok_or(FliccError::Overflow)?;

    let bump = [ctx.accounts.config.vault_bump];
    let seeds: &[&[u8]] = &[b"vault", &bump];
    let signer = &[seeds];

    transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.owner_token_account.to_account_info(),
                authority: ctx.accounts.vault.to_account_info(),
            },
            signer,
        ),
        amount,
        ctx.accounts.mint.decimals,
    )?;
    Ok(())
}
