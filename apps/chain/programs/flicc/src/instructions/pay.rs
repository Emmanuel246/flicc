use anchor_lang::prelude::*;
use anchor_spl::token::{transfer_checked, Mint, Token, TokenAccount, TransferChecked};

use crate::errors::FliccError;
use crate::events::PayEvent;
use crate::state::{Card, Config, Merchant};

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

#[derive(Accounts)]
#[instruction(order_id: u64, amount: u64, risk_score_bps: u16)]
pub struct Pay<'info> {
    /// The issuer/authority that submits payment attempts.
    #[account(mut)]
    pub issuer: Signer<'info>,

    #[account(
        seeds = [b"config"],
        bump = config.bump,
        has_one = issuer,
        has_one = mint,
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [b"card", card.serial.as_ref()],
        bump = card.bump,
    )]
    pub card: Account<'info, Card>,

    #[account(
        mut,
        seeds = [b"merchant", merchant.id.as_bytes()],
        bump = merchant.bump,
    )]
    pub merchant: Account<'info, Merchant>,

    /// The shared vault (PDA-signed authority for outgoing transfers).
    #[account(
        mut,
        seeds = [b"vault"],
        bump = config.vault_bump,
    )]
    pub vault: Account<'info, TokenAccount>,

    /// The merchant's receiving token account (must match merchant.token_account).
    #[account(
        mut,
        constraint = merchant_token_account.key() == merchant.token_account
            @ FliccError::InvalidMerchantTokenAccount,
        constraint = merchant_token_account.mint == config.mint @ FliccError::InvalidMint,
    )]
    pub merchant_token_account: Account<'info, TokenAccount>,

    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
}

// ---------------------------------------------------------------------------
// Handler — eight-check sequence per A6
// ---------------------------------------------------------------------------

pub fn handler(
    ctx: Context<Pay>,
    order_id: u64,
    amount: u64,
    risk_score_bps: u16,
) -> Result<()> {
    let card = &mut ctx.accounts.card;
    let merchant = &mut ctx.accounts.merchant;
    let config = &ctx.accounts.config;
    let clock = Clock::get()?;
    let ts = clock.unix_timestamp;

    // Validate arguments (hard errors, not declines)
    require!(amount > 0, FliccError::InvalidAmount);
    require!(risk_score_bps <= 10_000, FliccError::InvalidRiskScore);

    // Capture values needed for the event (before any moves)
    let serial = card.serial;
    let mid = merchant.id.clone();
    let merchant_key = merchant.key();

    // -----------------------------------------------------------------------
    // Check 2: order_id > card.last_order_id  →  code 7 (NO state written)
    // -----------------------------------------------------------------------
    if order_id <= card.last_order_id {
        emit!(PayEvent {
            serial,
            merchant_id: mid,
            amount,
            order_id,
            decision: 0,
            reason_code: 7,
            risk_score_bps,
            ts,
        });
        return Ok(());
    }

    // -----------------------------------------------------------------------
    // Day rollover — happens right after the order-ID check.
    // Kept even if a later check declines the payment.
    // -----------------------------------------------------------------------
    let current_day = ts / 86400;
    if current_day != card.day_index {
        card.day_index = current_day;
        card.spent_today = 0;
    }

    // -----------------------------------------------------------------------
    // Check 3: Card active  →  code 1
    // -----------------------------------------------------------------------
    if card.status != 0 {
        card.last_order_id = order_id;
        emit!(PayEvent {
            serial,
            merchant_id: mid,
            amount,
            order_id,
            decision: 0,
            reason_code: 1,
            risk_score_bps,
            ts,
        });
        return Ok(());
    }

    // -----------------------------------------------------------------------
    // Check 4: Merchant active  →  code 6
    // -----------------------------------------------------------------------
    if !merchant.active {
        card.last_order_id = order_id;
        emit!(PayEvent {
            serial,
            merchant_id: mid,
            amount,
            order_id,
            decision: 0,
            reason_code: 6,
            risk_score_bps,
            ts,
        });
        return Ok(());
    }

    // -----------------------------------------------------------------------
    // Check 5: Sufficient balance  →  code 2
    // -----------------------------------------------------------------------
    if card.balance < amount {
        card.last_order_id = order_id;
        emit!(PayEvent {
            serial,
            merchant_id: mid,
            amount,
            order_id,
            decision: 0,
            reason_code: 2,
            risk_score_bps,
            ts,
        });
        return Ok(());
    }

    // -----------------------------------------------------------------------
    // Check 6: Daily spending limit  →  code 3
    // -----------------------------------------------------------------------
    let new_spent = card
        .spent_today
        .checked_add(amount)
        .ok_or(FliccError::Overflow)?;
    if new_spent > card.daily_limit {
        card.last_order_id = order_id;
        emit!(PayEvent {
            serial,
            merchant_id: mid,
            amount,
            order_id,
            decision: 0,
            reason_code: 3,
            risk_score_bps,
            ts,
        });
        return Ok(());
    }

    // -----------------------------------------------------------------------
    // Check 7: Velocity — two different merchants within window  →  code 5
    // Same-merchant repeats are NOT velocity violations.
    // -----------------------------------------------------------------------
    if card.last_merchant != Pubkey::default()
        && card.last_merchant != merchant_key
        && (ts - card.last_ts) < config.velocity_window_secs
    {
        card.last_order_id = order_id;
        emit!(PayEvent {
            serial,
            merchant_id: mid,
            amount,
            order_id,
            decision: 0,
            reason_code: 5,
            risk_score_bps,
            ts,
        });
        return Ok(());
    }

    // -----------------------------------------------------------------------
    // Check 8: Risk score  →  code 4
    // -----------------------------------------------------------------------
    if risk_score_bps >= config.risk_threshold_bps {
        card.last_order_id = order_id;
        emit!(PayEvent {
            serial,
            merchant_id: mid,
            amount,
            order_id,
            decision: 0,
            reason_code: 4,
            risk_score_bps,
            ts,
        });
        return Ok(());
    }

    // =======================================================================
    // APPROVE — PDA-signed transfer: vault → merchant token account
    // =======================================================================
    let bump = [config.vault_bump];
    let seeds: &[&[u8]] = &[b"vault", &bump];
    let signer = &[seeds];
    transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.merchant_token_account.to_account_info(),
                authority: ctx.accounts.vault.to_account_info(),
            },
            signer,
        ),
        amount,
        ctx.accounts.mint.decimals,
    )?;

    // Update card state (only approvals update last_merchant and last_ts)
    card.balance = card
        .balance
        .checked_sub(amount)
        .ok_or(FliccError::Overflow)?;
    card.spent_today = new_spent;
    card.last_order_id = order_id;
    card.last_merchant = merchant_key;
    card.last_ts = ts;

    // Update merchant state
    merchant.settled_total = merchant
        .settled_total
        .checked_add(amount)
        .ok_or(FliccError::Overflow)?;

    emit!(PayEvent {
        serial,
        merchant_id: mid,
        amount,
        order_id,
        decision: 1,
        reason_code: 0,
        risk_score_bps,
        ts,
    });

    Ok(())
}
