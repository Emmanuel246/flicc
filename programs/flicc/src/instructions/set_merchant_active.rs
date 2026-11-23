use anchor_lang::prelude::*;

use crate::state::{Config, Merchant};

#[derive(Accounts)]
pub struct SetMerchantActive<'info> {
    pub issuer: Signer<'info>,

    #[account(
        seeds = [b"config"],
        bump = config.bump,
        has_one = issuer,
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [b"merchant", merchant.id.as_bytes()],
        bump = merchant.bump,
    )]
    pub merchant: Account<'info, Merchant>,
}

pub fn handler(ctx: Context<SetMerchantActive>, active: bool) -> Result<()> {
    ctx.accounts.merchant.active = active;
    Ok(())
}
