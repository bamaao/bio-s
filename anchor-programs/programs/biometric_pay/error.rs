/**
 * Error types for Biometric Pay program
 */

use anchor_lang::prelude::*;

#[error_code]
pub enum BioPayError {
    #[msg("Invalid Secp256r1 signature")]
    InvalidSignature,

    #[msg("Signature verification failed")]
    SignatureVerificationFailed,

    #[msg("Insufficient USDC balance")]
    InsufficientBalance,

    #[msg("Invalid amount")]
    InvalidAmount,

    #[msg("User account not initialized")]
    UserNotInitialized,

    #[msg("Invalid public key format")]
    InvalidPublicKey,

    #[msg("Invalid recovery ID")]
    InvalidRecoveryId,

    #[msg("User account is disabled")]
    UserDisabled,

    #[msg("Daily payment limit exceeded")]
    DailyLimitExceeded,

    #[msg("Invalid token mint")]
    InvalidTokenMint,

    #[msg("Invalid recipient")]
    InvalidRecipient,

    #[msg("Transfer failed")]
    TransferFailed,

    #[msg("Missing required signature")]
    MissingSignature,

    #[msg("Message hash mismatch")]
    MessageHashMismatch,

    #[msg("Invalid message format")]
    InvalidMessageFormat,
}
