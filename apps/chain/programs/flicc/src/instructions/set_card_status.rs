use anchor_lang::prelude::*;

use crate::errors::FliccError;
use crate::state::Card;

#[derive(Accounts)]
pub struct SetCardStatus<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"card", card.serial.as_ref()],
        bump = card.bump,
        constraint = card.owner == owner.key() @ FliccError::Unauthorized,
    )]
    pub card: Account<'info, Card>,
}

pub fn handler(ctx: Context<SetCardStatus>, status: u8) -> Result<()> {
    require!(status <= 1, FliccError::InvalidCardStatus);
    ctx.accounts.card.status = status;
    Ok(())
}
