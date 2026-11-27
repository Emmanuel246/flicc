use anchor_lang::prelude::*;
use spl_token::state::Account as TokenAccount;

use crate::errors::FliccError;
use crate::state::{Config, Merchant};

#[derive(Accounts)]
#[instruction(merchant_id: String)]
pub struct RegisterMerchant<'info> {
    #[account(mut)]
    pub issuer: Signer<'info>,

    #[account(seeds = [b"config"], bump = config.bump, has_one = issuer)]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = issuer,
        space = 8 + Merchant::INIT_SPACE,
        seeds = [b"merchant", merchant_id.as_bytes()],
        bump,
    )]
    pub merchant: Account<'info, Merchant>,

    pub merchant_token_account: AccountInfo<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<RegisterMerchant>, merchant_id: String) -> Result<()> {
    require!(merchant_id.len() >= 3 && merchant_id.len() <= 32, FliccError::InvalidMerchantId);
    require!(merchant_id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'), FliccError::InvalidMerchantId);

    let token = TokenAccount::unpack(&ctx.accounts.merchant_token_account.data.borrow())
        .map_err(|_| error!(FliccError::InvalidMerchantId))?;
    require!(token.mint == ctx.accounts.config.mint, FliccError::InvalidMerchantId);

    let merchant = &mut ctx.accounts.merchant;
    merchant.id = merchant_id;
    merchant.token_account = ctx.accounts.merchant_token_account.key();
    merchant.active = true;
    merchant.settled_total = 0;
    merchant.bump = ctx.bumps.merchant;
    Ok(())
}
