use anchor_lang::prelude::*;

/// Global configuration — one per program instance.
/// Seeds: ["config"]
#[account]
#[derive(InitSpace)]
pub struct Config {
    /// The authority that signs administrative instructions (register, pay).
    pub issuer: Pubkey,
    /// SPL mint for the payment token (fUSDC).
    pub mint: Pubkey,
    /// Risk score at or above which a payment is declined (basis points, 0–10 000).
    pub risk_threshold_bps: u16,
    /// Minimum seconds between approved payments at different merchants before
    /// a velocity decline (code 5) fires.  Default 60; configurable for tests.
    pub velocity_window_secs: i64,
    /// PDA bump for this Config account.
    pub bump: u8,
    /// PDA bump for the shared vault token account (seeds: ["vault"]).
    pub vault_bump: u8,
}

/// A registered merchant that can receive payments.
/// Seeds: ["merchant", id.as_bytes()]
#[account]
#[derive(InitSpace)]
pub struct Merchant {
    /// Slug identifier: [a-z0-9-], 3–32 bytes.  Used as a PDA seed.
    #[max_len(32)]
    pub id: String,
    /// The merchant's SPL token account that receives approved transfers.
    pub token_account: Pubkey,
    /// Whether this merchant may currently accept payments.
    pub active: bool,
    /// Running total of tokens settled to this merchant (approved pay amounts).
    pub settled_total: u64,
    /// PDA bump.
    pub bump: u8,
}

/// A registered contactless card.
/// Seeds: ["card", serial (7 bytes)]
#[account]
#[derive(InitSpace)]
pub struct Card {
    /// 7-byte NFC serial stored as raw bytes (displayed as 14 hex chars).
    pub serial: [u8; 7],
    /// The wallet pubkey that owns this card (signs deposit / lock / unlock / withdraw).
    pub owner: Pubkey,
    /// 0 = active, 1 = locked.
    pub status: u8,
    /// Accounting balance on this card (tokens held in the shared vault).
    pub balance: u64,
    /// Maximum tokens the card may spend per UTC day.
    pub daily_limit: u64,
    /// Tokens already spent in the current UTC day.
    pub spent_today: u64,
    /// UTC day index (unix_timestamp / 86 400) of the last reset.
    pub day_index: i64,
    /// Key of the Merchant PDA from the last *approved* pay.
    /// Pubkey::default() means "no previous merchant."
    pub last_merchant: Pubkey,
    /// Unix timestamp of the last *approved* pay.
    pub last_ts: i64,
    /// The nonce of the last order processed (approve or decline, except code 7).
    pub last_order_id: u64,
    /// PDA bump.
    pub bump: u8,
}
