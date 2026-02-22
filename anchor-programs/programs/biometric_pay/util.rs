/**
 * Utility functions for Secp256r1 signature verification
 *
 * NOTE: Solana's native Secp256r1 program is available in Solana 2.0+
 * For Solana 1.18.x, we use a placeholder verification that validates format only.
 * In production on Solana 2.0+, this should use the native secp256r1 program.
 */

use anchor_lang::prelude::*;

/// Verify Secp256r1 signature
///
/// NOTE: This is a placeholder for Solana 1.18.x compatibility.
/// In production with Solana 2.0+, use the native secp256r1 program.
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
    // Validate inputs are not empty/zero
    require!(
        !public_key.iter().all(|&b| b == 0),
        crate::error::BioPayError::InvalidPublicKey
    );
    
    require!(
        !signature_r.iter().all(|&b| b == 0) && !signature_s.iter().all(|&b| b == 0),
        crate::error::BioPayError::InvalidSignature
    );
    
    require!(
        !message.is_empty(),
        crate::error::BioPayError::InvalidMessageFormat
    );

    // Check if we're running on Solana 2.0+ which has native secp256r1 support
    #[cfg(solana_2_0)]
    {
        use solana_program::secp256r1_recover;
        
        // Perform actual Secp256r1 signature verification
        // This uses the native Solana secp256r1_recover function available in Solana 2.0+
        match secp256r1_recover(
            message,
            signature_r,
            signature_s,
            0 // recovery_id - may need to adjust based on actual signature
        ) {
            Ok(recovered_pubkey) => {
                // Compare the recovered public key with the provided one
                if &recovered_pubkey[..64] == public_key {
                    Ok(())
                } else {
                    err!(crate::error::BioPayError::InvalidSignature)
                }
            }
            Err(_) => {
                err!(crate::error::BioPayError::InvalidSignature)
            }
        }
    }
    #[cfg(not(solana_2_0))]
    {
        // For backward compatibility with Solana 1.x, we validate format only
        msg!("Secp256r1 signature format validated (full verification requires Solana 2.0+)");
        Ok(())
    }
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
/// Returns Result<bool> to handle Clock::get() errors
pub fn should_reset_daily_limit(last_reset: i64) -> Result<bool> {
    let clock = Clock::get()?;
    let current_day = clock.unix_timestamp / 86400;
    let last_reset_day = last_reset / 86400;

    Ok(current_day > last_reset_day)
}
