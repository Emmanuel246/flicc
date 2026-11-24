use anchor_lang::prelude::*;

use crate::errors::FliccError;
use crate::state::{Card, Config};

#[derive(Accounts)]
#[instruction(serial: [u8; 7])]
pub struct RegisterCard<'info> {
    #[account(mut)]
    pub issuer: Signer<'info>,

    #[account(
        seeds = [b"config"],
        bump = config.bump,
        has_one = issuer,
    )]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = issuer,
        space = 8 + Card::INIT_SPACE,
        seeds = [b"card", serial.as_ref()],
        bump,
    )]
    pub card: Account<'info, Card>,

    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<RegisterCard>,
    serial: [u8; 7],
    owner: Pubkey,
    daily_limit: u64,
) -> Result<()> {
    require!(daily_limit > 0, FliccError::InvalidAmount);

    let card = &mut ctx.accounts.card;
    card.serial = serial;
    card.owner = owner;
    card.status = 0; // active
    card.balance = 0;
    card.daily_limit = daily_limit;
    card.spent_today = 0;
    card.day_index = 0;
    card.last_merchant = Pubkey::default();
    card.last_ts = 0;
    card.last_order_id = 0;
    card.bump = ctx.bumps.card;
    Ok(())
}
