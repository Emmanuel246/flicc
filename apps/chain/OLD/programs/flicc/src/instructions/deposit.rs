use anchor_lang::prelude::*;
use anchor_lang::solana_program::program::invoke;
use spl_token::instruction::transfer_checked;
use spl_token::state::Account as TokenAccount;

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
    #[account(mut)]
    pub owner_token_account: AccountInfo<'info>,

    /// The shared vault.
    #[account(
        mut,
        seeds = [b"vault"],
        bump = config.vault_bump,
    )]
    pub vault: AccountInfo<'info>,

    pub mint: AccountInfo<'info>,
    pub token_program: AccountInfo<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require!(amount > 0, FliccError::InvalidAmount);

    let owner_token = TokenAccount::unpack(&ctx.accounts.owner_token_account.data.borrow())
        .map_err(|_| error!(FliccError::InvalidMerchantId))?;
    let vault_token = TokenAccount::unpack(&ctx.accounts.vault.data.borrow())
        .map_err(|_| error!(FliccError::InvalidMerchantId))?;

    require!(owner_token.owner == ctx.accounts.owner.key(), FliccError::Unauthorized);
    require!(owner_token.mint == ctx.accounts.config.mint, FliccError::InvalidMerchantId);
    require!(vault_token.mint == ctx.accounts.config.mint, FliccError::InvalidMerchantId);

    let mint = spl_token::state::Mint::unpack(&ctx.accounts.mint.data.borrow())
        .map_err(|_| error!(FliccError::InvalidMerchantId))?;

    let ix = transfer_checked(
        ctx.accounts.token_program.key,
        ctx.accounts.owner_token_account.key,
        ctx.accounts.mint.key,
        ctx.accounts.vault.key,
        ctx.accounts.owner.key,
        &[],
        amount,
        mint.decimals,
    )?;

    invoke(
        &ix,
        &[
            ctx.accounts.owner_token_account.to_account_info(),
            ctx.accounts.mint.to_account_info(),
            ctx.accounts.vault.to_account_info(),
            ctx.accounts.owner.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
        ],
    )?;

    let card = &mut ctx.accounts.card;
    card.balance = card.balance.checked_add(amount).ok_or(FliccError::Overflow)?;
    Ok(())
}
