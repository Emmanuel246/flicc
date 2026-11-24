use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::errors::FliccError;
use crate::state::{Card, Config};

/// Phase 2 instruction — withdraw tokens from the vault back to the owner.
/// Only implemented after all other instructions are verified.
#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,

    #[account(
        seeds = [b"config"],
        bump = config.bump,
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [b"card", card.serial.as_ref()],
        bump = card.bump,
        constraint = card.owner == owner.key() @ FliccError::Unauthorized,
    )]
    pub card: Account<'info, Card>,

    #[account(
        mut,
        seeds = [b"vault"],
        bump = config.vault_bump,
    )]
    pub vault: Account<'info, TokenAccount>,

    /// The owner's token account that will receive the withdrawn tokens.
    #[account(
        mut,
        constraint = owner_token_account.mint == config.mint,
        constraint = owner_token_account.owner == owner.key(),
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    require!(amount > 0, FliccError::InvalidAmount);

    let card = &mut ctx.accounts.card;
    require!(card.balance >= amount, FliccError::InsufficientBalance);

    // PDA-signed transfer: vault → owner wallet
    let vault_bump = ctx.accounts.config.vault_bump;
    let seeds: &[&[u8]] = &[b"vault", &[vault_bump]];
    let signer_seeds = &[seeds];

    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.owner_token_account.to_account_info(),
                authority: ctx.accounts.vault.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
    )?;

    card.balance = card
        .balance
        .checked_sub(amount)
        .ok_or(FliccError::Overflow)?;

    Ok(())
}
