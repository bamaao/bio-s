/**
 * State structures for Biometric Pay program
 */

use anchor_lang::prelude::*;

/// User account structure
#[account]
pub struct User {
    /// User's authority (signer)
    pub authority: Pubkey,
    /// User's public key for Secp256r1 (64 bytes: x + y coordinates)
    pub secp256r1_public_key: [u8; 64],
    /// Display name
    pub name: String,
    /// Daily payment limit (in smallest units, 0 = unlimited)
    pub max_daily_amount: u64,
    /// Total amount paid today (resets at UTC midnight)
    pub daily_amount_paid: u64,
    /// Last payment timestamp (Unix timestamp)
    pub last_payment_timestamp: i64,
    /// Whether the user account is enabled
    pub enabled: bool,
    /// Bump seed for PDA
    pub bump: u8,
}

impl User {
    /// Maximum size of User account
    pub const LEN: usize = 8 + // discriminator
        32 + // authority
        64 + // secp256r1_public_key
        4 + 32 + // name (string)
        8 + // max_daily_amount
        8 + // daily_amount_paid
        8 + // last_payment_timestamp
        1 + // enabled
        1;  // bump

    /// Derive PDA for user account
    pub fn pda(seeds: &[&[u8]]) -> (Pubkey, u8) {
        Pubkey::find_program_address(seeds, &crate::ID)
    }
}

/// Payment record for tracking
#[account]
pub struct PaymentRecord {
    /// Payment recipient
    pub recipient: Pubkey,
    /// Payment amount
    pub amount: u64,
    /// Timestamp
    pub timestamp: i64,
    /// Reference account (for Solana Pay)
    pub reference: Pubkey,
    /// Signature hash (for verification)
    pub signature_hash: [u8; 32],
    /// Bump seed
    pub bump: u8,
}

impl PaymentRecord {
    pub const LEN: usize = 8 + // discriminator
        32 + // recipient
        8 + // amount
        8 + // timestamp
        32 + // reference
        32 + // signature_hash
        1;  // bump
}
