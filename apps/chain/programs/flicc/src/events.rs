use anchor_lang::prelude::*;

/// Emitted by every `pay` invocation (approve or decline).
#[event]
pub struct PayEvent {
    /// Card serial (7 bytes).
    pub serial: [u8; 7],
    /// Merchant slug.
    pub merchant_id: String,
    /// Requested payment amount in base units.
    pub amount: u64,
    /// Order nonce supplied by the API.
    pub order_id: u64,
    /// 1 = approved, 0 = declined.
    pub decision: u8,
    /// Reason code 0–7 (0 = approved).
    pub reason_code: u8,
    /// Risk score in basis points supplied by the issuer.
    pub risk_score_bps: u16,
    /// Unix timestamp from the Solana Clock sysvar.
    pub ts: i64,
}
