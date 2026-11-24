use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::errors::FliccError;
use crate::state::{Card, Config};

/// Deposit supports a fee payer that differs from the card owner
/// (the issuer pays transaction fees so cardholders need no SOL).
#[derive(Accounts)]
pub struct Deposit<'info> {
    /// The card owner who authorises the token transfer.
    pub owner: Signer<'info>,

    /// Fee payer — may be the issuer or the owner themselves.
    #[account(mut)]
    pub fee_payer: Signer<'info>,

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

    /// The owner's token account holding fUSDC.
    #[account(
        mut,
        constraint = owner_token_account.mint == config.mint,
        constraint = owner_token_account.owner == owner.key(),
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    /// The shared vault.
    #[account(
        mut,
        seeds = [b"vault"],
        bump = config.vault_bump,
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require!(amount > 0, FliccError::InvalidAmount);

    // Transfer tokens: owner wallet → vault
    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.owner_token_account.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            },
        ),
        amount,
    )?;

    // Credit the card's accounting balance
    let card = &mut ctx.accounts.card;
    card.balance = card.balance.checked_add(amount).ok_or(FliccError::Overflow)?;

    Ok(())
}
