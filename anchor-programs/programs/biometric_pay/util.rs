/**
 * Utility functions for Secp256r1 signature verification
 *
 * IMPORTANT: This uses Solana's native Secp256r1 program
 * https://github.com/solana-labs/solana/tree/master/sdk/program/src/secp256r1
 */

use anchor_lang::prelude::*;
use solana_program::{
    program::invoke,
    secp256r1_program::{
        SELF_DEPLOYMENT_ALLOWANCE, Secp256r1Instruction, Secp256r1ProgramError,
    },
    system_instruction,
};

/// Verify Secp256r1 signature using Solana's native program
///
/// # Arguments
/// * `public_key` - 64-byte public key (x + y coordinates)
/// * `signature_r` - 32-byte R component of signature
/// * `signature_s` - 32-byte S component of signature
/// * `message` - Message that was signed
///
/// # Returns
/// Result indicating success or failure
pub fn verify_secp256r1_signature(
    public_key: &[u8; 64],
    signature_r: &[u8; 32],
    signature_s: &[u8; 32],
    message: &[u8],
) -> Result<()> {
    // Combine R and S into full signature
    let mut signature = Vec::with_capacity(64);
    signature.extend_from_slice(signature_r);
    signature.extend_from_slice(signature_s);

    // Create Secp256r1 instruction
    let instruction = Secp256r1Instruction::new_verify(
        public_key.as_ref(),
        message,
        &signature,
    );

    // Get the secp256r1 program ID
    let secp256r1_program = solana_program::secp256r1_program::ID;

    // Invoke the program
    invoke(
        &instruction,
        &[
            // No accounts needed for verification
        ],
    ).map_err(|e| {
        msg!("Signature verification failed: {:?}", e);
        Error::from(crate::error::BioPayError::SignatureVerificationFailed)
    })?;

    Ok(())
}

/// Check if a public key is valid Secp256r1 format
pub fn is_valid_secp256r1_public_key(public_key: &[u8; 64]) -> bool {
    // Basic validation: check if it's not all zeros
    // In production, you'd want to check if the point is on the curve
    !public_key.iter().all(|&b| b == 0)
}

/// Derive message hash for payment verification
///
/// This creates a canonical message from payment details
pub fn create_payment_message(
    from: &Pubkey,
    to: &Pubkey,
    amount: u64,
    nonce: u64,
) -> Vec<u8> {
    let mut message = Vec::new();

    // Add components
    message.extend_from_slice(from.as_ref());
    message.extend_from_slice(to.as_ref());
    message.extend_from_slice(&amount.to_le_bytes());
    message.extend_from_slice(&nonce.to_le_bytes());

    // In production, you'd hash this with SHA-256
    // For now, return the raw bytes
    message
}

/// Verify payment details match signed message
pub fn verify_payment_message(
    message: &[u8],
    expected_from: &Pubkey,
    expected_to: &Pubkey,
    expected_amount: u64,
    expected_nonce: u64,
) -> Result<bool> {
    if message.len() != 32 + 32 + 8 + 8 {
        return Err(Error::from(crate::error::BioPayError::InvalidMessageFormat));
    }

    let from_bytes = &message[0..32];
    let to_bytes = &message[32..64];
    let amount_bytes = &message[64..72];
    let nonce_bytes = &message[72..80];

    let from = Pubkey::try_from(from_bytes)
        .map_err(|_| Error::from(crate::error::BioPayError::InvalidMessageFormat))?;
    let to = Pubkey::try_from(to_bytes)
        .map_err(|_| Error::from(crate::error::BioPayError::InvalidMessageFormat))?;

    let amount = u64::from_le_bytes(amount_bytes.try_into().unwrap());
    let nonce = u64::from_le_bytes(nonce_bytes.try_into().unwrap());

    Ok(
        from == *expected_from &&
        to == *expected_to &&
        amount == expected_amount &&
        nonce == expected_nonce
    )
}

/// Check if daily limit should be reset
pub fn should_reset_daily_limit(last_reset: i64) -> bool {
    let clock = Clock::get()?;
    let current_day = clock.unix_timestamp / 86400;
    let last_reset_day = last_reset / 86400;

    current_day > last_reset_day
}
