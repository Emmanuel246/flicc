use anchor_lang::prelude::*;
use anchor_lang::solana_program::program::invoke_signed;
use spl_token::instruction::transfer_checked;
use spl_token::state::{Account as TokenAccount, Mint};

use crate::errors::FliccError;
use crate::state::{Card, Config};

/// Phase 2 instruction — withdraw tokens from the vault back to the owner.
/// Only implemented after all other instructions are verified.
#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [b"card", card.serial.as_ref()],
        bump = card.bump,
        constraint = card.owner == owner.key() @ FliccError::Unauthorized,
    )]
    pub card: Account<'info, Card>,

    #[account(mut, seeds = [b"vault"], bump = config.vault_bump)]
    pub vault: AccountInfo<'info>,

    /// The owner's token account that will receive the withdrawn tokens.
    #[account(mut)]
    pub owner_token_account: AccountInfo<'info>,

    pub mint: AccountInfo<'info>,
    pub token_program: AccountInfo<'info>,
}

pub fn handler(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    require!(amount > 0, FliccError::InvalidAmount);

    let card = &mut ctx.accounts.card;
    require!(card.balance >= amount, FliccError::InsufficientBalance);

    let owner_token = TokenAccount::unpack(&ctx.accounts.owner_token_account.data.borrow())
        .map_err(|_| error!(FliccError::InvalidMerchantId))?;
    require!(owner_token.owner == ctx.accounts.owner.key(), FliccError::Unauthorized);
    require!(owner_token.mint == ctx.accounts.config.mint, FliccError::InvalidMerchantId);

    let mint = Mint::unpack(&ctx.accounts.mint.data.borrow())
        .map_err(|_| error!(FliccError::InvalidMerchantId))?;

    let ix = transfer_checked(
        ctx.accounts.token_program.key,
        ctx.accounts.vault.key,
        ctx.accounts.mint.key,
        ctx.accounts.owner_token_account.key,
        ctx.accounts.vault.key,
        &[],
        amount,
        mint.decimals,
    )?;

    let vault_bump = ctx.accounts.config.vault_bump;
    let vault_seeds: &[&[u8]] = &[b"vault", &[vault_bump]];
    invoke_signed(
        &ix,
        &[
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.mint.to_account_info(),
            ctx.accounts.owner_token_account.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
        ],
        &[vault_seeds],
    )?;

    card.balance = card.balance.checked_sub(amount).ok_or(FliccError::Overflow)?;
    Ok(())
}
