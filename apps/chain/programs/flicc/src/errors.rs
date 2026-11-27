use anchor_lang::prelude::*;

#[error_code]
pub enum FliccError {
    #[msg("Invalid amount: must be greater than zero")]
    InvalidAmount,
    #[msg("Invalid risk score: must be 0–10 000")]
    InvalidRiskScore,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Invalid merchant ID: must be 3–32 bytes of [a-z0-9-]")]
    InvalidMerchantId,
    #[msg("Invalid card serial: must be exactly 7 bytes")]
    InvalidSerial,
    #[msg("Card status must be 0 (active) or 1 (locked)")]
    InvalidCardStatus,
    #[msg("Insufficient card balance for this operation")]
    InsufficientBalance,
    #[msg("Unauthorized: signer is not the card owner")]
    Unauthorized,
    #[msg("Token account does not match the configured mint")]
    InvalidMint,
    #[msg("Merchant token account does not match the registered one")]
    InvalidMerchantTokenAccount,
}
